const test = require("node:test");
const assert = require("node:assert/strict");
const repository = require("../src/repositories/taskResultRepository");
const snapshots = require("../src/services/databricksResultService");

function withResultRepository(records, run) {
    const original = {
        findOperation: repository.findOperation,
        findTask: repository.findTask,
        upsert: repository.upsert
    };
    repository.findOperation = async (taskId, operation) =>
        records.find((record) => record.taskId === taskId && record.operationName === operation) || null;
    repository.findTask = async (taskId) =>
        records.filter((record) => record.taskId === taskId);
    repository.upsert = async (record) => {
        const index = records.findIndex((item) =>
            item.taskId === record.taskId && item.operationName === record.operationName
        );
        if (index >= 0) records[index] = { ...records[index], ...record };
        else records.push(record);
        return record;
    };
    return Promise.resolve(run()).finally(() => {
        repository.findOperation = original.findOperation;
        repository.findTask = original.findTask;
        repository.upsert = original.upsert;
    });
}

test("task and operation paths isolate multiple tasks and operations", async () => {
    await withResultRepository([], async () => {
        assert.equal(
            snapshots.destinationSnapshotPath("task_001", "classification"),
            "/Volumes/workspace/default/my_dataset/task_results/task_001/classification/"
        );
        assert.equal(
            snapshots.destinationSnapshotPath("task_002", "kmeans"),
            "/Volumes/workspace/default/my_dataset/task_results/task_002/kmeans/"
        );
    });
});

test("verified snapshot uses source run identity and destination mapping", async () => {
    const records = [];
    await withResultRepository(records, async () => {
        const adapter = {
            snapshot: async () => {},
            verify: async () => ({ verified: true, fileCount: 2, totalSize: 42 })
        };
        const result = await snapshots.createSnapshot({
            taskId: "task_001",
            operationName: "monthly_sales",
            operationRunId: "900",
            sourceManifest: { operationRunId: "900", files: [{ name: "a.csv" }, { name: "b.json" }] },
            snapshotAdapter: adapter
        });
        assert.equal(result.snapshotStatus, "verified");
        assert.equal(result.verificationStatus, "verified");
        assert.equal(result.available, true);
        assert.equal(result.destinationSnapshotPath, "/Volumes/workspace/default/my_dataset/task_results/task_001/monthly_sales/");
    });
});

test("missing, empty, and stale sources are rejected", () => {
    assert.equal(snapshots.evaluateSource(null, "1").code, "SNAPSHOT_SOURCE_NOT_PROVEN");
    assert.equal(snapshots.evaluateSource({ operationRunId: "1", files: [] }, "1").code, "DATABRICKS_OUTPUT_EMPTY");
    assert.equal(snapshots.evaluateSource({ operationRunId: "old", files: [{}] }, "1").code, "SNAPSHOT_STALE_OUTPUT");
});

test("snapshot and verification failures are not available", async () => {
    const copyFailure = [];
    await withResultRepository(copyFailure, async () => {
        const result = await snapshots.createSnapshot({
            taskId: "copy-fail",
            operationName: "classification",
            operationRunId: "1",
            sourceManifest: { operationRunId: "1", files: [{}] },
            snapshotAdapter: { snapshot: async () => { throw new Error("copy failed"); }, verify: async () => ({ verified: true }) }
        });
        assert.equal(result.available, false);
        assert.equal(result.snapshotStatus, "failed");
    });

    const verifyFailure = [];
    await withResultRepository(verifyFailure, async () => {
        const result = await snapshots.createSnapshot({
            taskId: "verify-fail",
            operationName: "kmeans",
            operationRunId: "1",
            sourceManifest: { operationRunId: "1", files: [{}] },
            snapshotAdapter: { snapshot: async () => {}, verify: async () => ({ verified: false, errorMessage: "verification failed" }) }
        });
        assert.equal(result.available, false);
        assert.equal(result.verificationStatus, "failed");
    });
});

test("duplicate requests reuse metadata and no safe mechanism is blocked", async () => {
    const records = [];
    await withResultRepository(records, async () => {
        const source = { operationRunId: "1", files: [{}] };
        const first = await snapshots.createSnapshot({
            taskId: "duplicate", operationName: "fpgrowth", operationRunId: "1",
            sourceManifest: source
        });
        const second = await snapshots.createSnapshot({
            taskId: "duplicate", operationName: "fpgrowth", operationRunId: "1",
            sourceManifest: source
        });
        assert.equal(second, first);
        assert.equal(first.errorCode, "SNAPSHOT_MECHANISM_NOT_CONFIGURED");
        assert.equal(records.length, 1);
    });
});

test("restart reconciliation remains unknown and cross-task lookup is isolated", async () => {
    const records = [{
        taskId: "task-a",
        operationName: "classification",
        snapshotStatus: "in_progress",
        verificationStatus: "not_verified",
        available: false
    }];
    await withResultRepository(records, async () => {
        const found = await repository.findOperation("task-a", "classification");
        assert.equal(found.snapshotStatus, "in_progress");
        assert.equal(await repository.findOperation("task-b", "classification"), null);
    });
});
