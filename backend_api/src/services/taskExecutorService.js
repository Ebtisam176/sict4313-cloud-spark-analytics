const databricksClientService = require("./databricksClientService");
const taskRepository = require("../repositories/taskRepository");
const executionLockService = require("./executionLockService");
const datasetValidationService = require("./datasetValidationService");
const datasetPreparationService = require("./datasetPreparationService");
const databricksResultService = require("./databricksResultService");
const taskResultRepository = require("../repositories/taskResultRepository");
const { randomUUID } = require("crypto");

const ACTIVE_STATES = new Set([
    "PENDING",
    "QUEUED",
    "RUNNING",
    "TERMINATING",
    "BLOCKED"
]);

const SUCCESS_STATES = new Set(["TERMINATED"]);

const FAILED_STATES = new Set([
    "INTERNAL_ERROR",
    "SKIPPED",
    "TIMEDOUT",
    "CANCELED"
]);

function createError(code, message, status = 409) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function mapRunState(lifeCycleState, resultState) {
    if (lifeCycleState && ACTIVE_STATES.has(lifeCycleState)) return "running";
    if (lifeCycleState === "TERMINATED" && resultState === "SUCCESS") return "completed";
    if (lifeCycleState === "TERMINATED" && resultState) return "failed";
    if (lifeCycleState && FAILED_STATES.has(lifeCycleState)) return "failed";
    return "running";
}

function calculateTaskStatus(operationStates) {
    const states = operationStates.map((operation) => operation.status);
    if (states.includes("failed")) return "failed";
    if (states.every((status) => status === "completed")) return "completed";
    if (states.includes("unknown") || states.includes("submission_pending")) return "running";
    if (states.includes("completed") && states.some((status) => status === "pending" || status === "running")) {
        return "running";
    }
    if (states.some((status) => status === "running")) return "running";
    return "pending";
}

async function refreshTask(task) {
    if (!task.operation_states || task.operation_states.length === 0) return task;

    let changed = false;
    const operationStates = [];

    for (const operation of task.operation_states) {
        if (!operation.run_id) {
            operationStates.push(operation);
            continue;
        }

        const response = await databricksClientService.getRun(operation.run_id);
        if (response.statusCode !== 200) {
            operationStates.push({
                ...operation,
                status: "unknown",
                error_information: "Databricks run status could not be retrieved."
            });
            changed = true;
            continue;
        }

        const run = response.body || {};
        const state = run.state || {};
        const lifecycle = state.life_cycle_state || state.lifecycle_state;
        if (!lifecycle) {
            operationStates.push({
                ...operation,
                status: "unknown",
                error_information: "Databricks returned an incomplete run state."
            });
            changed = true;
            continue;
        }
        const status = mapRunState(lifecycle, state.result_state);
        const nextOperation = {
            ...operation,
            status,
            result_availability: operation.result_availability || "unverified",
            databricks_lifecycle_state: lifecycle || null,
            databricks_result_state: state.result_state || null,
            error_information: status === "failed"
                ? state.state_message || "Databricks run did not complete successfully."
                : null
        };
        if (JSON.stringify(nextOperation) !== JSON.stringify(operation)) changed = true;
        operationStates.push(nextOperation);
    }

    for (const operation of operationStates) {
        if (operation.status !== "completed") continue;
        const snapshot = await taskResultRepository.findOperation(task.task_id, operation.operation);
        if (!snapshot) {
            await databricksResultService.createBlockedSnapshot(
                task.task_id,
                operation.operation,
                operation.run_id
            );
        }
    }

    let status = calculateTaskStatus(operationStates);
    const snapshots = await Promise.all(operationStates.map((operation) =>
        taskResultRepository.findOperation(task.task_id, operation.operation)
    ));
    if (operationStates.some((operation, index) =>
        operation.status === "completed" &&
        snapshots[index]?.snapshotStatus !== "verified"
    )) {
        status = "blocked";
    }
    const nextTask = {
        ...task,
        operation_states: operationStates,
        status,
        start_time: task.start_time || (status === "running" ? new Date().toISOString() : task.start_time),
        end_time: ["completed", "failed"].includes(status)
            ? task.end_time || new Date().toISOString()
            : null
    };

    let persistedTask = nextTask;
    if (changed || nextTask.status !== task.status) {
        persistedTask = await taskRepository.update(task.task_id, nextTask);
    }

    if (["completed", "failed"].includes(persistedTask.status)) {
        await executionLockService.release(persistedTask.task_id);
        return persistedTask;
    }

    if (persistedTask.status === "running") {
        const active = persistedTask.operation_states.find((operation) =>
            ["running", "queued", "pending"].includes(operation.status) && operation.run_id
        );
        const nextPending = persistedTask.operation_states.find((operation) =>
            operation.status === "pending" && !operation.run_id
        );
        if (!active && nextPending) {
            return startNextOperation(persistedTask);
        }
    }

    return persistedTask;
}

async function startTask(task) {
    if (process.env.DATABRICKS_EXECUTION_ENABLED !== "true") {
        throw createError(
            "DATABRICKS_EXECUTION_DISABLED",
            "Databricks execution is disabled in this Backend configuration.",
            503
        );
    }
    if (task.dataset_source === "existing") {
        const preparation = await datasetPreparationService.getStatus("original_dataset");
        if (!preparation ||
            preparation.executionReady !== true ||
            preparation.status !== "completed" ||
            preparation.recoveryRequired === true) {
            throw createError(
                "DATASET_PREPARATION_NOT_READY",
                "The existing dataset is not execution-ready because successful preparation is required.",
                409
            );
        }
    }

    await executionLockService.acquire(task.task_id);

    if (!task.databricks_volume_path || task.databricks_volume_path !== "/Volumes/workspace/default/my_dataset") {
        await executionLockService.release(task.task_id);
        throw createError(
            "DATABRICKS_VOLUME_DATASET_NOT_CONFIRMED",
            "No confirmed Databricks Volume dataset path is associated with this task."
        );
    }
    if (task.databricks_volume_confirmed !== true) {
        await executionLockService.release(task.task_id);
        throw createError(
            "DATABRICKS_VOLUME_DATASET_NOT_CONFIRMED",
            "The uploaded dataset has not been confirmed in the Databricks Volume."
        );
    }
    if (task.databricks_dataset_validated !== true) {
        await executionLockService.release(task.task_id);
        throw createError(
            "DATABRICKS_DATASET_NOT_VALIDATED",
            "The existing Databricks dataset has not passed Backend validation.",
            409
        );
    }
    if (task.dataset_source === "existing") {
        let currentValidation;
        try {
            currentValidation = await datasetValidationService.validateExistingDataset();
        } catch (error) {
            await executionLockService.release(task.task_id);
            throw error;
        }
        if (!currentValidation ||
            currentValidation.dataset_identity !== task.databricks_dataset_identity) {
            await executionLockService.release(task.task_id);
            throw createError(
                "DATABRICKS_DATASET_CHANGED",
                "The approved Databricks dataset changed since task validation.",
                409
            );
        }
    }

    const existingStates = Array.isArray(task.operation_states)
        ? task.operation_states
        : [];
    const operationStates = task.operations.map((operation) => {
        const existing = existingStates.find((state) => state.operation === operation);
        if (existing?.run_id) return existing;

        const jobId = databricksClientService.getDatabricksConfiguration(operation).jobId;
        return existing ? {
            ...existing,
            operation,
            job_id: existing.job_id || jobId,
            run_id: null,
            status: ["failed", "unknown", "submission_pending"].includes(existing.status)
                ? existing.status
                : "pending",
            result_availability: existing.result_availability || "unverified"
        } : {
            operation,
            job_id: jobId,
            run_id: null,
            status: "pending",
            result_availability: "unverified",
            error_information: null
        };
    });

    if (operationStates.some((operation) => operation.run_id)) {
        await executionLockService.acquire(task.task_id);
        const persisted = await taskRepository.update(task.task_id, {
            ...task,
            operation_states: operationStates,
            status: calculateTaskStatus(operationStates)
        });
        return refreshTask(persisted);
    }

    const nextTask = await taskRepository.update(task.task_id, {
        ...task,
        operation_states: operationStates,
        status: "pending"
    });

    return startNextOperation(nextTask);
}

async function startNextOperation(task) {
    const active = task.operation_states.find((operation) =>
        ["running", "queued", "pending"].includes(operation.status) && operation.run_id
    );
    if (active) return task;

    const nextIndex = task.operation_states.findIndex((operation) =>
        operation.status === "pending" && !operation.run_id
    );
    if (nextIndex < 0) return task;
    const next = task.operation_states[nextIndex];
    if (nextIndex > 0) {
        const previous = task.operation_states[nextIndex - 1];
        const snapshot = await taskResultRepository.findOperation(task.task_id, previous.operation);
        if (snapshot?.snapshotStatus !== "verified") return task;
    }
    if (!next) return task;
    if (next.submission_key) {
        return task;
    }

    const submissionKey = randomUUID();
    const pendingStates = task.operation_states.map((operation) =>
        operation.operation === next.operation
            ? { ...operation, submission_key: submissionKey, status: "submission_pending" }
            : operation
    );
    let submissionTask = await taskRepository.update(task.task_id, {
        ...task,
        operation_states: pendingStates,
        status: "running"
    });

    const response = await databricksClientService.runNow(next.job_id, submissionKey);
    if (response.statusCode >= 200 && response.statusCode < 300) {
        const runId = response.body?.run_id;
        if (!runId) {
            const unknownStates = submissionTask.operation_states.map((operation) =>
                operation.operation === next.operation
                    ? { ...operation, status: "unknown", error_information: "Databricks accepted submission but did not return a run ID." }
                    : operation
            );
            return taskRepository.update(task.task_id, {
                ...submissionTask,
                operation_states: unknownStates,
                status: "running"
            });
        }
        const operationStates = submissionTask.operation_states.map((operation) =>
            operation.operation === next.operation
                ? { ...operation, run_id: String(runId), status: "running" }
                : operation
        );
        const nextTask = {
            ...submissionTask,
            operation_states: operationStates,
            status: "running",
            start_time: submissionTask.start_time || new Date().toISOString()
        };
        nextTask.databricks_run_id = String(runId);
        nextTask.databricks_job_id = next.job_id;
        return taskRepository.update(task.task_id, nextTask);
    }

    const unknownStates = submissionTask.operation_states.map((operation) =>
        operation.operation === next.operation
            ? { ...operation, status: "unknown", error_information: "Databricks run submission could not be confirmed." }
            : operation
    );
    return taskRepository.update(task.task_id, {
        ...submissionTask,
        operation_states: unknownStates,
        status: "running"
    });
}

module.exports = {
    ACTIVE_STATES,
    SUCCESS_STATES,
    FAILED_STATES,
    mapRunState,
    calculateTaskStatus,
    refreshTask,
    startTask,
    startNextOperation
};
