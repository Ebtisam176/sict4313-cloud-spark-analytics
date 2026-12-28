const test = require("node:test");
const assert = require("node:assert/strict");
const databricks = require("../src/services/databricksClientService");
const repository = require("../src/repositories/taskRepository");
const resultRepository = require("../src/repositories/taskResultRepository");
const executor = require("../src/services/taskExecutorService");

test("maps Databricks run states and overall states", () => {
    assert.equal(executor.mapRunState("RUNNING", null), "running");
    assert.equal(executor.mapRunState("TERMINATED", "SUCCESS"), "completed");
    assert.equal(executor.mapRunState("TERMINATED", "FAILED"), "failed");
    assert.equal(executor.calculateTaskStatus([
        { status: "completed" },
        { status: "pending" }
    ]), "running");
});

test("sequential operations and polling do not duplicate submissions", async () => {
    const originalRunNow = databricks.runNow;
    const originalGetRun = databricks.getRun;
    const originalUpdate = repository.update;
    const originalFindResult = resultRepository.findOperation;
    const originalUpsertResult = resultRepository.upsert;
    let submissions = 0;
    let runNumber = 100;

    databricks.runNow = async () => {
        submissions += 1;
        return { statusCode: 200, body: { run_id: runNumber++ } };
    };
    databricks.getRun = async (runId) => ({
        statusCode: 200,
        body: { state: { life_cycle_state: "TERMINATED", result_state: "SUCCESS", state_message: "" } }
    });
    repository.update = async (taskId, changes) => ({ ...changes, task_id: taskId });
    resultRepository.findOperation = async () => null;
    resultRepository.upsert = async (record) => record;

    try {
        let task = {
            task_id: "sequential-test",
            operations: ["classification", "kmeans"],
            status: "pending",
            operation_states: [
                { operation: "classification", job_id: "1", run_id: null, status: "pending" },
                { operation: "kmeans", job_id: "2", run_id: null, status: "pending" }
            ]
        };

        task = await executor.startNextOperation(task);
        assert.equal(submissions, 1);
        assert.equal(task.operation_states[0].run_id, "100");

        const duplicate = await executor.startNextOperation(task);
        assert.equal(submissions, 1);
        assert.equal(duplicate.operation_states[0].run_id, "100");

        task = await executor.refreshTask(task);
        assert.equal(submissions, 1);
        assert.equal(task.operation_states[0].status, "completed");
        assert.equal(task.operation_states[1].run_id, null);
        assert.equal(task.status, "blocked");
    } finally {
        databricks.runNow = originalRunNow;
        databricks.getRun = originalGetRun;
        repository.update = originalUpdate;
        resultRepository.findOperation = originalFindResult;
        resultRepository.upsert = originalUpsertResult;
    }
});

test("failed operation stops further execution", async () => {
    const originalGetRun = databricks.getRun;
    const originalRunNow = databricks.runNow;
    const originalUpdate = repository.update;
    let submissions = 0;
    databricks.getRun = async () => ({
        statusCode: 200,
        body: { state: { life_cycle_state: "TERMINATED", result_state: "FAILED", state_message: "failed" } }
    });
    databricks.runNow = async () => {
        submissions += 1;
        return { statusCode: 200, body: { run_id: "999" } };
    };
    repository.update = async (taskId, changes) => ({ ...changes, task_id: taskId });

    try {
        const task = await executor.refreshTask({
            task_id: "failed-test",
            operations: ["classification", "kmeans"],
            status: "running",
            operation_states: [
                { operation: "classification", job_id: "1", run_id: "500", status: "running" },
                { operation: "kmeans", job_id: "2", run_id: null, status: "pending" }
            ]
        });
        assert.equal(task.status, "failed");
        assert.equal(submissions, 0);
    } finally {
        databricks.getRun = originalGetRun;
        databricks.runNow = originalRunNow;
        repository.update = originalUpdate;
    }
});
