const { randomUUID } = require("crypto");
const uploadService = require("./uploadService");
const taskRepository = require("../repositories/taskRepository");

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
    "failed"
]);

function createError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
}

async function createTask({ file_id: fileId, operations }) {
    if (!fileId || typeof fileId !== "string") {
        throw createError("INVALID_FILE_ID", "A valid file_id is required.");
    }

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

    if (!(await uploadService.fileExists(fileId))) {
        throw createError("FILE_NOT_FOUND", "Uploaded file not found.");
    }

    const task = {
        task_id: randomUUID(),
        file_id: fileId,
        operations,
        status: "pending",
        created_at: new Date().toISOString(),
        start_time: null,
        end_time: null,
        error_message: null,
        result_path: null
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

    return task;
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
    allowedStatuses,
    allowedOperations
};
