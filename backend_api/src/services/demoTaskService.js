const { randomUUID } = require("crypto");
const demoTaskRepository = require("../repositories/demoTaskRepository");
const demoDatasetRepository = require("../repositories/demoDatasetRepository");
const demoExecutorService = require("./demoExecutorService");

const allowedOperations = new Set([
    "classification",
    "kmeans",
    "fpgrowth",
    "monthly_sales"
]);

function createError(code, message, status = 400) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

async function createTask(body = {}) {
    const operations = body.operations;
    if (!Array.isArray(operations) || operations.length === 0) {
        throw createError("DEMO_NO_OPERATIONS_SELECTED", "Select at least one demo operation.");
    }
    const unsupported = operations.filter((operation) => !allowedOperations.has(operation));
    if (unsupported.length > 0) {
        throw createError("DEMO_UNSUPPORTED_OPERATION", `Unsupported demo operation: ${unsupported.join(", ")}.`);
    }
    if (new Set(operations).size !== operations.length) {
        throw createError("DEMO_DUPLICATE_OPERATION", "Demo operations must not be duplicated.");
    }
    const datasetId = body.dataset_id || "demo-synthetic-retail";
    const dataset = await demoDatasetRepository.findById(datasetId);
    if (!dataset) {
        throw createError("DEMO_DATASET_NOT_FOUND", "Demo dataset not found.", 404);
    }
    const now = new Date().toISOString();
    const task = {
        task_id: `demo-${randomUUID()}`,
        dataset_id: datasetId,
        status: "pending",
        operations,
        operation_states: operations.map((operation) => ({
            operation,
            status: "pending",
            started_at: null,
            completed_at: null,
            error_information: null
        })),
        created_at: now,
        start_time: null,
        end_time: null,
        mode: "demo",
        synthetic: true
    };
    return demoTaskRepository.create(task);
}

async function getTask(taskId) {
    const task = await demoTaskRepository.findById(taskId);
    if (!task) throw createError("DEMO_TASK_NOT_FOUND", "Demo task not found.", 404);
    return task;
}

async function listTasks() {
    return (await demoTaskRepository.readAll()).sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
}

async function startTask(taskId) {
    const task = await getTask(taskId);
    if (task.status !== "pending") {
        throw createError("DEMO_TASK_ALREADY_STARTED", "Demo task has already been started.", 409);
    }
    return demoExecutorService.startTask(task);
}

module.exports = { createTask, getTask, listTasks, startTask, allowedOperations };
