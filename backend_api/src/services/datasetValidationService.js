const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const volumeService = require("./databricksVolumeService");
const sqlService = require("./databricksSqlService");

const APPROVED_VOLUME_PATH = "/Volumes/workspace/default/my_dataset";
const REQUIRED_SCHEMA = Object.freeze({
    StockCode: "string",
    Invoice: "string",
    Description: "string",
    Quantity: "integer",
    InvoiceDate: "timestamp",
    Price: "double",
    "Customer ID": "double",
    Country: "string"
});
const OUTPUT_DIRECTORIES = new Set([
    "classification_predictions",
    "customer_segments",
    "fpgrowth_results",
    "monthly_sales_analysis"
]);
const repositoryDirectory = path.resolve(__dirname, "../../data");
const validationPath = path.join(repositoryDirectory, "dataset-validation.json");

function createError(code, message, status = 503) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function parseJsonBuffer(buffer) {
    if (!buffer || buffer.length === 0) return null;
    try {
        return JSON.parse(buffer.toString("utf8"));
    } catch {
        return null;
    }
}

function entryPath(entry) {
    return entry.path || entry.path_url || entry.name || "";
}

function entryIsDirectory(entry) {
    return entry.is_directory === true || entry.type === "DIRECTORY";
}

async function listRootParquetFiles(overrides = {}) {
    const listDirectory = overrides.listDirectory || volumeService.listDirectory;
    const headFile = overrides.headFile || volumeService.headFile;
    const entries = [];
    let pageToken = null;

    do {
        const response = await listDirectory(`${APPROVED_VOLUME_PATH}/prepared_data`, pageToken);
        if (response.statusCode !== 200) {
            if (response.statusCode === 401) throw createError("DATABRICKS_INVALID_CREDENTIALS", "Databricks rejected the configured credentials.", 502);
            if (response.statusCode === 403) throw createError("DATABRICKS_INSUFFICIENT_PERMISSIONS", "The configured identity lacks permission to list/read the Volume.", 403);
            throw createError("DATABRICKS_API_ERROR", `Databricks Files API returned HTTP ${response.statusCode}.`, 502);
        }
        const body = parseJsonBuffer(response.body);
        const pageEntries = body?.contents || body?.entries || (Array.isArray(body) ? body : []);
        entries.push(...pageEntries);
        pageToken = body?.next_page_token || null;
    } while (pageToken);

    const parquetFiles = [];
    for (const entry of entries) {
        const absolutePath = entryPath(entry);
        const name = absolutePath.split("/").filter(Boolean).pop() || "";
        if (entryIsDirectory(entry) || OUTPUT_DIRECTORIES.has(name)) continue;
        if (!name.toLowerCase().endsWith(".parquet")) continue;

        const head = await headFile(absolutePath);
        if (head.statusCode !== 200 && head.statusCode !== 206) {
            if (head.statusCode === 403) throw createError("DATABRICKS_INSUFFICIENT_PERMISSIONS", "The configured identity lacks permission to read the Volume.", 403);
            throw createError("DATABRICKS_API_ERROR", `Unable to inspect Parquet file ${name}.`, 502);
        }
        const headers = head.headers || {};
        const length = headers["content-length"];
        const modified = headers["last-modified"];
        if (!length || !modified) {
            throw createError("DATABRICKS_INCOMPLETE_VALIDATION", `Incomplete metadata for root Parquet file ${name}.`, 503);
        }
        parquetFiles.push({
            path: absolutePath,
            name,
            size: String(length),
            last_modified: String(modified)
        });
    }

    if (parquetFiles.length === 0) {
        throw createError("DATABRICKS_DATASET_MISSING_FILES", "No Parquet files were found in prepared_data.", 404);
    }
    return parquetFiles;
}

function datasetIdentity(files) {
    const canonical = files
        .slice()
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((file) => `${file.path}|${file.size}|${file.last_modified}`)
        .join("\n");
    return crypto.createHash("sha256").update(canonical).digest("hex");
}

function normalizeType(typeName) {
    const type = String(typeName || "").toUpperCase().replace(/\s+/g, "");
    if (["STRING", "CHAR", "VARCHAR"].includes(type)) return "string";
    if (["INT", "INTEGER", "SMALLINT", "TINYINT", "BIGINT"].includes(type)) return "integer";
    if (type === "DOUBLE") return "double";
    if (type === "FLOAT") return "float";
    if (["TIMESTAMP", "TIMESTAMP_NTZ"].includes(type)) return "timestamp";
    return type.toLowerCase();
}

function validateSchema(statementResult) {
    const manifest = statementResult?.manifest;
    const columns = manifest?.schema?.columns;
    if (!Array.isArray(columns) || columns.length === 0) {
        throw createError("DATABRICKS_INCOMPLETE_VALIDATION", "Databricks did not return a schema.", 503);
    }

    const actual = {};
    for (const column of columns) {
        actual[column.name] = normalizeType(column.type_name || column.type_text);
    }

    const missing = Object.keys(REQUIRED_SCHEMA).filter((name) => !(name in actual));
    if (missing.length > 0) {
        throw createError("DATABRICKS_SCHEMA_MISSING_COLUMNS", `Missing required columns: ${missing.join(", ")}.`, 409);
    }

    const incompatible = Object.keys(REQUIRED_SCHEMA).filter((name) =>
        REQUIRED_SCHEMA[name] !== actual[name]
    );
    if (incompatible.length > 0) {
        throw createError(
            "DATABRICKS_SCHEMA_INCOMPATIBLE",
            `Incompatible types: ${incompatible.map((name) => `${name} (expected ${REQUIRED_SCHEMA[name]}, found ${actual[name] || "unknown"})`).join(", ")}.`,
            409
        );
    }
    return actual;
}

async function readStatement(statementId, overrides = {}) {
    const getStatement = overrides.getStatement || sqlService.getStatement;
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
        const response = await getStatement(statementId);
        if (response.statusCode !== 200) {
            throw createError("DATABRICKS_API_ERROR", `Statement status returned HTTP ${response.statusCode}.`, 502);
        }
        const state = response.body?.status?.state;
        if (state === "SUCCEEDED") return response.body;
        if (["FAILED", "CANCELED", "CLOSED"].includes(state)) {
            const message = response.body?.status?.error?.message || "Databricks SQL statement failed.";
            throw createError("DATABRICKS_STATEMENT_FAILED", message, 502);
        }
        if (!["PENDING", "RUNNING"].includes(state)) {
            throw createError("DATABRICKS_INCOMPLETE_VALIDATION", "Databricks returned an unknown statement state.", 503);
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw createError("DATABRICKS_STATEMENT_TIMEOUT", "Databricks SQL statement timed out.", 504);
}

async function persistValidation(record) {
    await fs.mkdir(repositoryDirectory, { recursive: true });
    await fs.writeFile(`${validationPath}.tmp`, JSON.stringify(record, null, 2), "utf8");
    await fs.rename(`${validationPath}.tmp`, validationPath);
}

async function readValidation() {
    try {
        const validation = JSON.parse(await fs.readFile(validationPath, "utf8"));
        if (!validation || typeof validation !== "object" || Array.isArray(validation)) {
            const error = new Error("The dataset validation repository has an invalid structure.");
            error.code = "DATA_REPOSITORY_CORRUPTED";
            throw error;
        }
        return validation;
    } catch (error) {
        if (error.code === "ENOENT") return null;
        if (error instanceof SyntaxError) {
            const repositoryError = new Error("The dataset validation repository contains corrupted JSON.");
            repositoryError.code = "DATA_REPOSITORY_CORRUPTED";
            throw repositoryError;
        }
        throw error;
    }
}

async function validateExistingDataset(overrides = {}) {
    const warehouseId = process.env.DATABRICKS_SQL_WAREHOUSE_ID;
    if (!warehouseId) {
        throw createError("DATABRICKS_WAREHOUSE_ID_MISSING", "DATABRICKS_SQL_WAREHOUSE_ID is not configured.", 500);
    }
    const getWarehouse = overrides.getWarehouse || sqlService.getWarehouse;
    const executeStatement = overrides.executeStatement || sqlService.executeStatement;
    const warehouseResponse = await getWarehouse(warehouseId);
    if (warehouseResponse.statusCode !== 200) {
        if (warehouseResponse.statusCode === 401) throw createError("DATABRICKS_INVALID_CREDENTIALS", "Databricks rejected the configured credentials.", 502);
        if (warehouseResponse.statusCode === 403) throw createError("DATABRICKS_INSUFFICIENT_PERMISSIONS", "The configured identity lacks permission to use the SQL Warehouse.", 403);
        throw createError("DATABRICKS_API_ERROR", `Warehouse lookup returned HTTP ${warehouseResponse.statusCode}.`, 502);
    }
    if (warehouseResponse.body?.state !== "RUNNING") {
        throw createError("DATABRICKS_WAREHOUSE_NOT_RUNNING", `SQL Warehouse is ${warehouseResponse.body?.state || "in an unknown state"}.`, 409);
    }

    const files = await listRootParquetFiles(overrides);
    const identity = datasetIdentity(files);
    const statement = `SELECT * FROM read_files('/Volumes/workspace/default/my_dataset/prepared_data/', format => 'parquet') LIMIT 0`;
    const submit = await executeStatement(warehouseId, statement);
    if (submit.statusCode !== 200) {
        if (submit.statusCode === 401) throw createError("DATABRICKS_INVALID_CREDENTIALS", "Databricks rejected the configured credentials.", 502);
        if (submit.statusCode === 403) throw createError("DATABRICKS_INSUFFICIENT_PERMISSIONS", "The configured identity lacks permission to use the Volume/Warehouse.", 403);
        throw createError("DATABRICKS_API_ERROR", `SQL statement submission returned HTTP ${submit.statusCode}.`, 502);
    }
    const statementId = submit.body?.statement_id;
    if (!statementId) throw createError("DATABRICKS_INCOMPLETE_VALIDATION", "Databricks did not return a SQL statement ID.", 503);

    const result = submit.body?.status?.state === "SUCCEEDED"
        ? submit.body
        : await readStatement(statementId, overrides);
    const schema = validateSchema(result);
    const record = {
        volume_path: APPROVED_VOLUME_PATH,
        dataset_identity: identity,
        warehouse_id: warehouseId,
        validated_at: new Date().toISOString(),
        files: files.map((file) => ({ path: file.path, size: file.size, last_modified: file.last_modified })),
        schema
    };
    await persistValidation(record);
    return record;
}

async function isCurrentValidation() {
    const record = await readValidation();
    if (!record || record.volume_path !== APPROVED_VOLUME_PATH) return null;
    const files = await listRootParquetFiles();
    const identity = datasetIdentity(files);
    return identity === record.dataset_identity ? record : null;
}

module.exports = {
    APPROVED_VOLUME_PATH,
    REQUIRED_SCHEMA,
    validateExistingDataset,
    readValidation,
    isCurrentValidation,
    datasetIdentity,
    validateSchema,
    listRootParquetFiles
};
