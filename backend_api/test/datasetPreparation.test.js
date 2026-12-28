const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");
const preparation = require("../src/services/datasetPreparationService");

const statePath = path.resolve(__dirname, "../data/dataset-preparation.json");
const datasetsPath = path.resolve(__dirname, "../data/datasets.json");

test("preparation is blocked and never claims execution readiness", async () => {
    let previous;
    let previousDatasets;
    try { previous = await fs.readFile(statePath, "utf8"); } catch { previous = null; }
    previousDatasets = await fs.readFile(datasetsPath, "utf8");
    await fs.writeFile(statePath, "{}", "utf8");
    try {
        await assert.rejects(
            preparation.prepare("original_dataset"),
            (error) => error.code === "DATASET_PREPARATION_NOT_IMPLEMENTED" &&
                error.preparation.executionReady === false
        );
        const status = await preparation.getStatus("original_dataset");
        assert.equal(status.status, "blocked");
        assert.equal(status.executionReady, false);
    } finally {
        if (previous === null) await fs.unlink(statePath).catch(() => {});
        else await fs.writeFile(statePath, previous, "utf8");
        await fs.writeFile(datasetsPath, previousDatasets, "utf8");
    }
});

test("incomplete active preparation becomes recovery_required", async () => {
    await fs.writeFile(statePath, JSON.stringify({
        "dataset-1": {
            datasetId: "dataset-1",
            status: "in_progress",
            phase: "preparing",
            executionReady: false
        }
    }), "utf8");
    const status = await preparation.getStatus("dataset-1");
    assert.equal(status.status, "recovery_required");
    assert.equal(status.recoveryRequired, true);
    await fs.writeFile(statePath, "{}", "utf8");
});

test("unknown dataset is rejected", async () => {
    await assert.rejects(
        preparation.prepare("missing-dataset"),
        (error) => error.code === "DATASET_NOT_FOUND"
    );
});
