const test = require("node:test");
const assert = require("node:assert/strict");
const preparation = require("../src/services/datasetPreparationService");
const validation = require("../src/services/datasetValidationService");
const taskRepository = require("../src/repositories/taskRepository");
const taskService = require("../src/services/taskService");

test("existing dataset task creation cannot bypass blocked preparation", async () => {
    const originalPreparationStatus = preparation.getStatus;
    const originalValidation = validation.validateExistingDataset;
    const originalCreate = taskRepository.create;
    let validationCalls = 0;
    let createCalls = 0;

    preparation.getStatus = async () => ({
        datasetId: "original_dataset",
        status: "blocked",
        executionReady: false,
        recoveryRequired: false
    });
    validation.validateExistingDataset = async () => {
        validationCalls += 1;
        return { dataset_identity: "should-not-be-used" };
    };
    taskRepository.create = async (task) => {
        createCalls += 1;
        return task;
    };

    try {
        await assert.rejects(
            taskService.createTask({
                dataset_source: "existing",
                databricks_volume_path: "/Volumes/workspace/default/my_dataset",
                operations: ["classification"]
            }),
            (error) => error.code === "DATASET_PREPARATION_NOT_READY"
        );
        assert.equal(validationCalls, 0);
        assert.equal(createCalls, 0);
    } finally {
        preparation.getStatus = originalPreparationStatus;
        validation.validateExistingDataset = originalValidation;
        taskRepository.create = originalCreate;
    }
});

test("preparation recovery state cannot create an existing-dataset task", async () => {
    const originalPreparationStatus = preparation.getStatus;
    preparation.getStatus = async () => ({
        datasetId: "original_dataset",
        status: "recovery_required",
        executionReady: false,
        recoveryRequired: true
    });
    try {
        await assert.rejects(
            taskService.createTask({
                dataset_source: "existing",
                databricks_volume_path: "/Volumes/workspace/default/my_dataset",
                operations: ["kmeans"]
            }),
            (error) => error.code === "DATASET_PREPARATION_NOT_READY"
        );
    } finally {
        preparation.getStatus = originalPreparationStatus;
    }
});
