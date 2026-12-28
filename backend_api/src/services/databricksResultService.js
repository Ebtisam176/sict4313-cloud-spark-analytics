const taskResultRepository = require("../repositories/taskResultRepository");

const operationOutputPaths = Object.freeze({
    classification: "/Volumes/workspace/default/my_dataset/classification_predictions",
    kmeans: "/Volumes/workspace/default/my_dataset/customer_segments",
    fpgrowth: "/Volumes/workspace/default/my_dataset/fpgrowth_results",
    monthly_sales: "/Volumes/workspace/default/my_dataset/monthly_sales_analysis"
});

const TASK_RESULTS_ROOT = "/Volumes/workspace/default/my_dataset/task_results";

function destinationSnapshotPath(taskId, operation) {
    return `${TASK_RESULTS_ROOT}/${taskId}/${operation}/`;
}

function createError(code, message, status = 503) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function evaluateSource(sourceManifest, operationRunId) {
    if (!sourceManifest) {
        return { ok: false, code: "SNAPSHOT_SOURCE_NOT_PROVEN", message: "No verified source manifest is available; fixed shared output may be stale." };
    }
    if (!sourceManifest.operationRunId || String(sourceManifest.operationRunId) !== String(operationRunId)) {
        return { ok: false, code: "SNAPSHOT_STALE_OUTPUT", message: "The source output is not proven to belong to the current operation run." };
    }
    if (!sourceManifest.files || sourceManifest.files.length === 0) {
        return { ok: false, code: "DATABRICKS_OUTPUT_EMPTY", message: "The operation output directory is empty." };
    }
    return { ok: true };
}

async function createSnapshot({ taskId, operationName, operationRunId, sourceManifest, snapshotAdapter }) {
    const sourceOutputPath = operationOutputPaths[operationName];
    if (!taskId || !sourceOutputPath) {
        throw createError("DATABRICKS_RESULT_REQUEST_INVALID", "Task ID or operation is invalid.", 400);
    }
    const destination = destinationSnapshotPath(taskId, operationName);
    const existing = await taskResultRepository.findOperation(taskId, operationName);
    if (existing) return existing;

    const now = new Date().toISOString();
    const base = {
        taskId,
        operationName,
        sourceOutputPath,
        destinationSnapshotPath: destination,
        sourceRunId: operationRunId ? String(operationRunId) : null,
        snapshotStatus: "blocked",
        verificationStatus: "not_verified",
        fileCount: null,
        totalSize: null,
        createdAt: now,
        errorCode: null,
        errorMessage: null,
        available: false
    };

    const sourceEvaluation = evaluateSource(sourceManifest, operationRunId);
    if (!sourceEvaluation.ok) {
        const metadata = {
            ...base,
            snapshotStatus: "failed",
            errorCode: sourceEvaluation.code,
            errorMessage: sourceEvaluation.message
        };
        await taskResultRepository.upsert(metadata);
        return metadata;
    }
    if (!snapshotAdapter ||
        typeof snapshotAdapter.snapshot !== "function" ||
        typeof snapshotAdapter.verify !== "function") {
        const metadata = {
            ...base,
            errorCode: "SNAPSHOT_MECHANISM_NOT_CONFIGURED",
            errorMessage: "No safe supported Databricks compute/notebook snapshot orchestrator is configured."
        };
        await taskResultRepository.upsert(metadata);
        return metadata;
    }

    const inProgress = { ...base, snapshotStatus: "in_progress" };
    await taskResultRepository.upsert(inProgress);
    try {
        await snapshotAdapter.snapshot({
            sourceOutputPath,
            destinationSnapshotPath: destination,
            sourceManifest
        });
        const verification = await snapshotAdapter.verify({
            destinationSnapshotPath: destination,
            sourceManifest
        });
        if (!verification?.verified) {
            throw new Error(verification?.errorMessage || "Snapshot verification failed.");
        }
        const metadata = {
            ...inProgress,
            snapshotStatus: "verified",
            verificationStatus: "verified",
            fileCount: verification.fileCount,
            totalSize: verification.totalSize,
            available: true
        };
        await taskResultRepository.upsert(metadata);
        return metadata;
    } catch (error) {
        const metadata = {
            ...inProgress,
            snapshotStatus: "failed",
            verificationStatus: "failed",
            available: false,
            errorCode: "SNAPSHOT_FAILED",
            errorMessage: error.message || "Snapshot creation or verification failed."
        };
        await taskResultRepository.upsert(metadata);
        return metadata;
    }
}

async function createBlockedSnapshot(taskId, operationName, operationRunId) {
    const sourceOutputPath = operationOutputPaths[operationName];
    if (!taskId || !sourceOutputPath) {
        throw createError("DATABRICKS_RESULT_REQUEST_INVALID", "Task ID or operation is invalid.", 400);
    }
    const existing = await taskResultRepository.findOperation(taskId, operationName);
    if (existing) return existing;
    const metadata = {
        taskId,
        operationName,
        sourceOutputPath,
        destinationSnapshotPath: destinationSnapshotPath(taskId, operationName),
        sourceRunId: operationRunId ? String(operationRunId) : null,
        snapshotStatus: "blocked",
        verificationStatus: "not_verified",
        fileCount: null,
        totalSize: null,
        createdAt: new Date().toISOString(),
        errorCode: "SNAPSHOT_MECHANISM_NOT_CONFIGURED",
        errorMessage: "No safe supported Databricks compute/notebook snapshot orchestrator is configured.",
        available: false
    };
    await taskResultRepository.upsert(metadata);
    return metadata;
}

async function retrieveOperationResult(taskId, operation) {
    if (!taskId || !operationOutputPaths[operation]) {
        throw createError("DATABRICKS_RESULT_REQUEST_INVALID", "Task ID or operation is invalid.", 400);
    }
    throw createError(
        "DATABRICKS_RESULTS_NOT_TASK_ISOLATED",
        "Databricks result retrieval is blocked: fixed shared output directories cannot be safely associated with this task without verified task-specific snapshot preservation.",
        503
    );
}

async function listOutputDirectory(operation) {
    if (!operationOutputPaths[operation]) {
        throw createError("DATABRICKS_OPERATION_INVALID", "Unsupported operation.", 400);
    }
    throw createError("DATABRICKS_RESULTS_NOT_TASK_ISOLATED", "Direct fixed-output directory listing is blocked.", 503);
}

module.exports = {
    operationOutputPaths,
    TASK_RESULTS_ROOT,
    destinationSnapshotPath,
    evaluateSource,
    createSnapshot,
    createBlockedSnapshot,
    retrieveOperationResult,
    listOutputDirectory
};
