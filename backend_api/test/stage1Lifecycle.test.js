const test = require("node:test");
const assert = require("node:assert/strict");
const databricks = require("../src/services/databricksClientService");
const repository = require("../src/repositories/taskRepository");
const resultRepository = require("../src/repositories/taskResultRepository");
const executor = require("../src/services/taskExecutorService");

function mockRepository() {
    const original = repository.update;
    const originalFind = resultRepository.findOperation;
    const originalUpsert = resultRepository.upsert;
    repository.update = async (taskId, changes) => ({ ...changes, task_id: taskId });
    resultRepository.findOperation = async () => null;
    resultRepository.upsert = async (record) => record;
    return () => {
        repository.update = original;
        resultRepository.findOperation = originalFind;
        resultRepository.upsert = originalUpsert;
    };
}

test("one operation completes", async () => {
    const restore = mockRepository();
    const originalGet = databricks.getRun;
    databricks.getRun = async () => ({
        statusCode: 200,
        body: { state: { life_cycle_state: "TERMINATED", result_state: "SUCCESS" } }
    });
    try {
        const task = await executor.refreshTask({
            task_id: "one",
            operations: ["classification"],
            status: "running",
            operation_states: [{ operation: "classification", job_id: "1", run_id: "10", status: "running" }]
        });
        assert.equal(task.status, "blocked");
        assert.equal(task.operation_states[0].status, "completed");
    } finally {
        databricks.getRun = originalGet;
        restore();
    }
});

test("four operations progress only sequentially", async () => {
    const originalRunNow = databricks.runNow;
    const restore = mockRepository();
    let submissions = 0;
    databricks.runNow = async (jobId) => {
        submissions += 1;
        return { statusCode: 200, body: { run_id: String(submissions) } };
    };
    try {
        let task = {
            task_id: "four",
            operations: ["classification", "kmeans", "fpgrowth", "monthly_sales"],
            status: "pending",
            operation_states: [
                { operation: "classification", job_id: "1", run_id: null, status: "pending" },
                { operation: "kmeans", job_id: "2", run_id: null, status: "pending" },
                { operation: "fpgrowth", job_id: "3", run_id: null, status: "pending" },
                { operation: "monthly_sales", job_id: "4", run_id: null, status: "pending" }
            ]
        };
        task = await executor.startNextOperation(task);
        assert.equal(submissions, 1);
        assert.equal(task.operation_states.filter((operation) => operation.run_id).length, 1);
    } finally {
        databricks.runNow = originalRunNow;
        restore();
    }
});

test("two operations progress only sequentially", async () => {
    const originalRunNow = databricks.runNow;
    const restore = mockRepository();
    let submissions = 0;
    databricks.runNow = async () => {
        submissions += 1;
        return { statusCode: 200, body: { run_id: String(submissions) } };
    };
    try {
        const task = await executor.startNextOperation({
            task_id: "two",
            operations: ["classification", "kmeans"],
            status: "pending",
            operation_states: [
                { operation: "classification", job_id: "1", run_id: null, status: "pending" },
                { operation: "kmeans", job_id: "2", run_id: null, status: "pending" }
            ]
        });
        assert.equal(submissions, 1);
        assert.equal(task.operation_states.filter((operation) => operation.run_id).length, 1);
        const retry = await executor.startNextOperation(task);
        assert.equal(submissions, 1);
        assert.equal(retry.operation_states[0].run_id, "1");
    } finally {
        databricks.runNow = originalRunNow;
        restore();
    }
});

test("submission pending survives duplicate starts and restart without resubmission", async () => {
    const restore = mockRepository();
    const originalRunNow = databricks.runNow;
    let submissions = 0;
    databricks.runNow = async () => {
        submissions += 1;
        return { statusCode: 200, body: {} };
    };
    try {
        let task = {
            task_id: "restart-submission",
            operations: ["classification"],
            status: "pending",
            operation_states: [{ operation: "classification", job_id: "1", run_id: null, status: "pending" }]
        };
        task = await executor.startNextOperation(task);
        assert.equal(submissions, 1);
        assert.equal(task.operation_states[0].status, "unknown");

        const restarted = await executor.startNextOperation({
            ...task,
            operation_states: [{
                ...task.operation_states[0],
                status: "submission_pending",
                run_id: null
            }]
        });
        assert.equal(submissions, 1);
        assert.equal(restarted.operation_states[0].status, "submission_pending");
    } finally {
        databricks.runNow = originalRunNow;
        restore();
    }
});

test("submission key prevents retry duplicate and unknown is fail-safe", async () => {
    const restore = mockRepository();
    const originalRunNow = databricks.runNow;
    databricks.runNow = async () => ({ statusCode: 200, body: {} });
    try {
        let task = {
            task_id: "retry",
            operations: ["classification"],
            status: "pending",
            operation_states: [{ operation: "classification", job_id: "1", run_id: null, status: "pending" }]
        };
        task = await executor.startNextOperation(task);
        const retry = await executor.startNextOperation(task);
        assert.equal(retry.operation_states[0].submission_key, task.operation_states[0].submission_key);
        assert.equal(retry.operation_states[0].status, "unknown");
    } finally {
        databricks.runNow = originalRunNow;
        restore();
    }
});

test("restart states remain recoverable or blocked", async () => {
    const restore = mockRepository();
    const originalGet = databricks.getRun;

    databricks.getRun = async (runId) => {
        if (runId === "failed") return {
            statusCode: 200,
            body: { state: { life_cycle_state: "TERMINATED", result_state: "FAILED" } }
        };
        if (runId === "unknown") return { statusCode: 500, body: null };
        return {
            statusCode: 200,
            body: { state: { life_cycle_state: "RUNNING", result_state: null } }
        };
    };
    try {
        const failed = await executor.refreshTask({
            task_id: "restart-failed",
            operations: ["classification"],
            status: "running",
            operation_states: [{ operation: "classification", run_id: "failed", status: "running" }]
        });
        assert.equal(failed.status, "failed");

        const unknown = await executor.refreshTask({
            task_id: "restart-unknown",
            operations: ["classification"],
            status: "running",
            operation_states: [{ operation: "classification", run_id: "unknown", status: "running" }]
        });
        assert.equal(unknown.operation_states[0].status, "unknown");

        const running = await executor.refreshTask({
            task_id: "restart-running",
            operations: ["classification"],
            status: "running",
            operation_states: [{ operation: "classification", run_id: "123", status: "running" }]
        });
        assert.equal(running.status, "running");
    } finally {
        databricks.getRun = originalGet;
        restore();
    }
});
