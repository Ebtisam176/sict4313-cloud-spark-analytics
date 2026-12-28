const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");
const repository = require("../src/repositories/taskRepository");

const tasksPath = path.resolve(__dirname, "../data/tasks.json");

test("task repository create and update persist operation state", async () => {
    const original = await fs.readFile(tasksPath, "utf8");
    try {
        await fs.writeFile(tasksPath, "[]", "utf8");
        const task = await repository.create({
            task_id: "repository-test",
            status: "pending",
            operations: ["classification"]
        });
        assert.equal(task.task_id, "repository-test");

        const updated = await repository.update("repository-test", {
            status: "running",
            operation_states: [{
                operation: "classification",
                run_id: "123",
                status: "running"
            }]
        });
        assert.equal(updated.status, "running");
        assert.equal(updated.operation_states[0].run_id, "123");
        assert.equal((await repository.findById("repository-test")).status, "running");
    } finally {
        await fs.writeFile(tasksPath, original, "utf8");
    }
});
