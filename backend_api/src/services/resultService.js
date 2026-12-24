const fs = require("fs/promises");
const path = require("path");
const taskService = require("./taskService");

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
    if (task.status !== "completed") {
        throw createError("TASK_NOT_COMPLETED", "Results are available only after the task is completed.");
    }

    const resolvedPath = await resolveResultPath(task.result_path);
    const files = await findAvailableFiles(resolvedPath);
    if (files.length === 0) {
        throw createError("RESULT_FILE_NOT_FOUND", "No CSV or JSON result files are available.");
    }

    const available = await Promise.all(files.map(async (file) => {
        const fileStat = await fs.stat(file);
        return {
            format: path.extname(file).slice(1).toLowerCase(),
            file_name: path.basename(file),
            file_size: fileStat.size
        };
    }));

    return {
        task_id: task.task_id,
        status: task.status,
        result_path: task.result_path,
        available_results: available
    };
}

async function getDownloadFile(taskId, format) {
    if (!["csv", "json"].includes(format)) {
        throw createError("UNSUPPORTED_DOWNLOAD_FORMAT", "Download format must be csv or json.");
    }

    const task = await taskService.getTask(taskId);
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
    getDownloadFile
};
