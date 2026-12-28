const fs = require("fs/promises");
const path = require("path");
const taskService = require("./taskService");
const taskResultRepository = require("../repositories/taskResultRepository");

const backendRoot = path.resolve(__dirname, "../..");
const resultsRoot = path.join(backendRoot, "results");

function createError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
}

function isWithin(directory, target) {
    const relative = path.relative(directory, target);
    return relative !== "" &&
        !relative.startsWith(`..${path.sep}`) &&
        relative !== ".." &&
        !path.isAbsolute(relative);
}

async function resolveResultPath(resultPath) {
    if (!resultPath || typeof resultPath !== "string") {
        throw createError("RESULTS_UNAVAILABLE", "No result files are available for this task.");
    }

    let resolved;
    if (path.isAbsolute(resultPath)) {
        resolved = path.resolve(resultPath);
    } else {
        const normalized = resultPath.replace(/\\/g, "/").replace(/^\.?\//, "");
        if (normalized === "results" || normalized.startsWith("results/")) {
            resolved = path.resolve(backendRoot, normalized);
        } else if (normalized.startsWith("backend/results/")) {
            resolved = path.resolve(path.dirname(backendRoot), normalized);
        } else {
            resolved = path.resolve(resultsRoot, normalized);
        }
    }

    if (resolved !== resultsRoot && !isWithin(resultsRoot, resolved)) {
        throw createError("UNSAFE_RESULT_PATH", "The task result path is unsafe.");
    }

    try {
        await fs.stat(resolved);
    } catch {
        throw createError("RESULT_FILE_NOT_FOUND", "The configured result file or directory does not exist.");
    }

    return resolved;
}

async function findAvailableFiles(resolvedPath) {
    const stat = await fs.stat(resolvedPath);
    if (stat.isFile()) {
        const extension = path.extname(resolvedPath).slice(1).toLowerCase();
        if (!["csv", "json"].includes(extension)) return [];
        return [resolvedPath];
    }

    if (!stat.isDirectory()) return [];
    const entries = await fs.readdir(resolvedPath, { withFileTypes: true });
    return entries
        .filter((entry) => entry.isFile() && [".csv", ".json"].includes(path.extname(entry.name).toLowerCase()))
        .map((entry) => path.join(resolvedPath, entry.name));
}

async function getTaskResults(taskId) {
    const task = await taskService.getTask(taskId);
    let operationResults = await taskResultRepository.findTask(task.task_id);
    operationResults = operationResults.map((result) => {
        if (result.snapshotStatus === "in_progress") {
            return {
                ...result,
                snapshotStatus: "unknown",
                verificationStatus: "pending",
                available: false,
                errorCode: "SNAPSHOT_RECONCILIATION_REQUIRED",
                errorMessage: "Snapshot state requires reconciliation after a backend restart."
            };
        }
        return result;
    });
    const operationNames = new Set(operationResults.map((result) => result.operationName));
    for (const operation of task.operations || []) {
        if (!operationNames.has(operation)) {
            operationResults.push({
                taskId: task.task_id,
                operationName: operation,
                snapshotStatus: "unavailable",
                verificationStatus: "not_verified",
                available: false
            });
        }
    }
    return {
        task_id: task.task_id,
        status: task.status,
        result_status: operationResults.some((result) => result.available) ? "available" : "unavailable",
        result_path: null,
        available_results: [],
        operation_results: operationResults
            .filter((result) => result.taskId === task.task_id)
            .map((result) => ({
                operation: result.operationName,
                status: result.snapshotStatus,
                verification_status: result.verificationStatus,
                available: result.available === true && result.snapshotStatus === "verified",
                snapshot_status: result.snapshotStatus,
                verificationStatus: result.verificationStatus,
                destination_snapshot_path: result.destinationSnapshotPath || null,
                file_count: result.fileCount ?? null,
                total_size: result.totalSize ?? null,
                error_code: result.errorCode || null,
                error_message: result.errorMessage || null
            }))
    };
}

async function getTaskOperationResult(taskId, operation) {
    await taskService.getTask(taskId);
    const result = await taskResultRepository.findOperation(taskId, operation);
    if (!result) {
        return {
            taskId,
            operationName: operation,
            snapshotStatus: "unavailable",
            verificationStatus: "not_verified",
            available: false
        };
    }
    if (result.snapshotStatus === "in_progress") {
        return {
            ...result,
            snapshotStatus: "unknown",
            verificationStatus: "pending",
            available: false,
            errorCode: "SNAPSHOT_RECONCILIATION_REQUIRED",
            errorMessage: "Snapshot state requires reconciliation after a backend restart."
        };
    }
    return result;
}

async function getDownloadFile(taskId, format) {
    if (!["csv", "json"].includes(format)) {
        throw createError("UNSUPPORTED_DOWNLOAD_FORMAT", "Download format must be csv or json.");
    }

    const task = await taskService.getTask(taskId);
    const snapshots = await taskResultRepository.findTask(taskId);
    if (!snapshots.some((snapshot) =>
        snapshot.available === true &&
        snapshot.snapshotStatus === "verified" &&
        snapshot.verificationStatus === "verified"
    )) {
        throw createError("RESULTS_UNAVAILABLE", "No verified task-specific snapshot is available for download.");
    }
    if (task.status !== "completed") {
        throw createError("TASK_NOT_COMPLETED", "Results can only be downloaded for completed tasks.");
    }

    const resolvedPath = await resolveResultPath(task.result_path);
    const files = await findAvailableFiles(resolvedPath);
    const matches = files.filter(
        (file) => path.extname(file).slice(1).toLowerCase() === format
    );
    if (matches.length === 0) {
        throw createError("RESULT_FILE_NOT_FOUND", `No ${format.toUpperCase()} result file is available.`);
    }

    const stat = await fs.stat(resolvedPath);
    let selected = matches[0];
    if (stat.isDirectory()) {
        const preferredNames = [
            `result.${format}`,
            `${task.task_id}.${format}`
        ];
        selected = matches.find((file) =>
            preferredNames.includes(path.basename(file))
        ) || matches[0];
    }

    return selected;
}

module.exports = {
    getTaskResults,
    getTaskOperationResult,
    getDownloadFile
};
