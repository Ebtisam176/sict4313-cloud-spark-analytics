const fs = require("fs/promises");
const path = require("path");
const demoTaskService = require("./demoTaskService");
const demoFixtures = require("./demoFixturesService");
const demoResultRepository = require("../repositories/demoResultRepository");

const resultsRoot = path.resolve(__dirname, "../../results-demo");

function createError(code, message, status = 400) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function envelope(extra = {}) {
    return {
        mode: "demo",
        synthetic: true,
        simulation: true,
        disclaimer: demoFixtures.disclaimer,
        ...extra
    };
}

function completedOperation(task, operation) {
    const state = (task.operation_states || []).find((item) => item.operation === operation);
    if (!state || state.status !== "completed") {
        throw createError("DEMO_RESULT_NOT_AVAILABLE", "Demo result is available only after the operation completes.", 409);
    }
}

async function getTaskResults(taskId) {
    const task = await demoTaskService.getTask(taskId);
    const operationResults = [];
    for (const operation of task.operations) {
        const state = task.operation_states.find((item) => item.operation === operation);
        if (state?.status === "completed") {
            operationResults.push({
                operation,
                status: "completed",
                available: true
            });
            await demoResultRepository.upsert({
                task_id: taskId,
                operation,
                available: true,
                updated_at: new Date().toISOString()
            });
        } else {
            operationResults.push({ operation, status: state?.status || "pending", available: false });
        }
    }
    return envelope({
        task_id: task.task_id,
        status: task.status,
        operation_results: operationResults,
        available_results: operationResults.filter((result) => result.available)
    });
}

async function getOperationResult(taskId, operation) {
    if (!demoTaskService.allowedOperations.has(operation)) {
        throw createError("DEMO_UNSUPPORTED_OPERATION", "Unsupported demo operation.", 400);
    }
    const task = await demoTaskService.getTask(taskId);
    completedOperation(task, operation);
    return envelope({
        task_id: task.task_id,
        operation,
        status: "completed",
        result: demoFixtures.getOperationResult(operation)
    });
}

function csvEscape(value) {
    if (value === null || value === undefined) return "";
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function flattenResult(operation, result) {
    if (operation === "classification") {
        return result.rows.map((row) => ({ operation, type: "prediction", accuracy: result.accuracy, ...row }));
    }
    if (operation === "kmeans") {
        return result.clusters.map((row) => ({ operation, type: "cluster", ...row }));
    }
    if (operation === "fpgrowth") {
        return result.rules.map((row) => ({ operation, type: "rule", ...row }));
    }
    return result.rows.map((row) => ({ operation, type: "monthly_sales", ...row }));
}

async function ensureDownloads(taskId) {
    const task = await demoTaskService.getTask(taskId);
    const completed = task.operations.filter((operation) =>
        task.operation_states.find((state) => state.operation === operation)?.status === "completed"
    );
    if (completed.length === 0) {
        throw createError("DEMO_RESULT_NOT_AVAILABLE", "No completed demo operation results are available.", 409);
    }
    const taskDirectory = path.join(resultsRoot, taskId);
    await fs.mkdir(taskDirectory, { recursive: true });
    const rows = [];
    const jsonResults = {};
    for (const operation of completed) {
        const fixture = demoFixtures.getOperationResult(operation);
        jsonResults[operation] = fixture;
        rows.push(...flattenResult(operation, fixture));
    }
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const csv = [columns.join(","), ...rows.map((row) =>
        columns.map((column) => csvEscape(row[column])).join(",")
    )].join("\n") + "\n";
    const json = JSON.stringify(envelope({ task_id: taskId, results: jsonResults }), null, 2) + "\n";
    const csvPath = path.join(taskDirectory, "results.csv");
    const jsonPath = path.join(taskDirectory, "results.json");
    await fs.writeFile(csvPath, csv, "utf8");
    await fs.writeFile(jsonPath, json, "utf8");
    return { csv: csvPath, json: jsonPath };
}

async function getDownloadFile(taskId, format) {
    if (!["csv", "json"].includes(format)) {
        throw createError("DEMO_UNSUPPORTED_DOWNLOAD_FORMAT", "Demo download format must be csv or json.");
    }
    await demoTaskService.getTask(taskId);
    const files = await ensureDownloads(taskId);
    return files[format];
}

module.exports = { getTaskResults, getOperationResult, getDownloadFile, envelope };
