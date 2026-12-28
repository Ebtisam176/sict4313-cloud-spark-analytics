const { randomUUID } = require("crypto");
const uploadService = require("./uploadService");
const taskRepository = require("../repositories/taskRepository");
const taskExecutorService = require("./taskExecutorService");
const datasetValidationService = require("./datasetValidationService");
const datasetPreparationService = require("./datasetPreparationService");

const allowedOperations = new Set([
    "classification",
    "kmeans",
    "fpgrowth",
    "monthly_sales"
]);

const allowedStatuses = new Set([
    "pending",
    "running",
    "completed",
    "failed",
    "unknown",
    "blocked"
]);

function createError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
}

async function createTask({
    file_id: fileId,
    operations,
    databricks_volume_path: databricksVolumePath,
    databricks_volume_confirmed: databricksVolumeConfirmed,
    dataset_source: datasetSource
}) {
    if (!Array.isArray(operations) || operations.length === 0) {
        throw createError("NO_OPERATIONS_SELECTED", "Select at least one operation.");
    }

    const unsupportedOperations = operations.filter(
        (operation) => !allowedOperations.has(operation)
    );
    if (unsupportedOperations.length > 0) {
        throw createError(
            "UNSUPPORTED_OPERATION",
            `Unsupported operation: ${unsupportedOperations.join(", ")}.`
        );
    }

    const source = datasetSource || (fileId ? "upload" : "existing");
    let databricksVolumeValidated = null;

    if (source === "existing") {
        if (databricksVolumePath !== "/Volumes/workspace/default/my_dataset") {
            throw createError(
                "DATABRICKS_VOLUME_DATASET_NOT_CONFIRMED",
                "Existing dataset execution requires confirmed Volume path /Volumes/workspace/default/my_dataset."
            );
        }
        const preparation = await datasetPreparationService.getStatus("original_dataset");
        if (!preparation ||
            preparation.executionReady !== true ||
            preparation.status !== "completed" ||
            preparation.recoveryRequired === true) {
            throw createError(
                "DATASET_PREPARATION_NOT_READY",
                "The existing dataset is not execution-ready because successful preparation is required."
            );
        }
        const validation = await datasetValidationService.validateExistingDataset();
        databricksVolumeConfirmed = true;
        databricksVolumeValidated = validation.dataset_identity;
    } else if (source === "upload") {
        if (!fileId || typeof fileId !== "string") {
            throw createError("INVALID_FILE_ID", "A valid file_id is required.");
        }
        if (!(await uploadService.fileExists(fileId))) {
            throw createError("FILE_NOT_FOUND", "Uploaded file not found.");
        }
        throw createError(
            "DATABRICKS_NEW_DATASET_NOT_READY",
            "Newly uploaded datasets are preserved locally but are not yet safely staged and switched at the fixed Volume input root."
        );
    } else {
        throw createError("INVALID_DATASET_SOURCE", "dataset_source must be existing or upload.");
    }

    const task = {
        task_id: randomUUID(),
        file_id: fileId || null,
        dataset_source: source,
        operations,
        status: "pending",
        created_at: new Date().toISOString(),
        start_time: null,
        end_time: null,
        error_message: null,
        result_path: null,
        databricks_volume_path: databricksVolumePath,
        databricks_volume_confirmed: databricksVolumeConfirmed,
        databricks_dataset_validated: source === "existing",
        databricks_dataset_identity: databricksVolumeValidated || null,
        operation_states: operations.map((operation) => ({
            operation,
            job_id: null,
            run_id: null,
            status: "pending",
            result_availability: "unverified",
            error_information: null
        }))
    };

    return taskRepository.create(task);
}

async function getTask(taskId) {
    if (!taskId || typeof taskId !== "string") {
        throw createError("INVALID_TASK_ID", "A valid task_id is required.");
    }

    const task = await taskRepository.findById(taskId);
    if (!task) {
        throw createError("TASK_NOT_FOUND", "Task not found.");
    }

    return taskExecutorService.refreshTask(task);
}

async function startTask(taskId) {
    if (!taskId || typeof taskId !== "string") {
        throw createError("INVALID_TASK_ID", "A valid task_id is required.");
    }
    const task = await taskRepository.findById(taskId);
    if (!task) {
        throw createError("TASK_NOT_FOUND", "Task not found.");
    }
    return taskExecutorService.startTask(task);
}

async function listTasks(status) {
    if (status && !allowedStatuses.has(status)) {
        throw createError(
            "UNSUPPORTED_STATUS",
            `Unsupported status filter: ${status}.`
        );
    }

    let tasks = await taskRepository.findAll();
    if (status) {
        tasks = tasks.filter((task) => task.status === status);
    }

    return tasks.sort(
        (first, second) =>
            new Date(second.created_at).getTime() -
            new Date(first.created_at).getTime()
    );
}

module.exports = {
    createTask,
    getTask,
    listTasks,
    startTask,
    allowedStatuses,
    allowedOperations
};
