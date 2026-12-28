const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");
const lockService = require("../src/services/executionLockService");

const lockPath = path.resolve(__dirname, "../data/execution-lock.json");

test("lock blocks concurrent tasks and same-task acquire is idempotent", async () => {
    await fs.unlink(lockPath).catch(() => {});
    await lockService.acquire("task-a");
    await assert.rejects(
        lockService.acquire("task-b"),
        (error) => error.code === "DATABRICKS_VOLUME_LOCKED"
    );
    assert.deepEqual((await lockService.acquire("task-a")).task_id, "task-a");
    await lockService.release("task-a");
});

test("lock recovery does not release running or unknown tasks", async () => {
    await fs.unlink(lockPath).catch(() => {});
    await lockService.acquire("task-running");
    const running = await lockService.recover({
        task_id: "task-running",
        status: "running"
    });
    assert.equal(running.recovered, false);

    const unknown = await lockService.recover({
        task_id: "task-running",
        status: "pending"
    });
    assert.equal(unknown.recovered, false);
    await lockService.release("task-running");
});

test("lock recovery releases only terminal tasks", async () => {
    await fs.unlink(lockPath).catch(() => {});
    await lockService.acquire("task-failed");
    const result = await lockService.recover({
        task_id: "task-failed",
        status: "failed"
    });
    assert.equal(result.recovered, true);
    assert.equal(await lockService.readLock(), null);
});

test("pending, missing-run, and unknown states keep lock", async () => {
    await fs.unlink(lockPath).catch(() => {});
    await lockService.acquire("task-pending");
    for (const status of ["pending", "running", "unknown"]) {
        const result = await lockService.recover({
            task_id: "task-pending",
            status
        });
        assert.equal(result.recovered, false);
    }
    await lockService.release("task-pending");
});
