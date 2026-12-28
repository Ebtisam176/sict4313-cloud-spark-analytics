
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const uploadRoutes = require("./routes/uploadRoutes");
const taskRoutes = require("./routes/taskRoutes");
const databricksRoutes = require("./routes/databricksRoutes");
const datasetValidationRoutes = require("./routes/datasetValidationRoutes");
const datasetRoutes = require("./routes/datasetRoutes");
const datasetPreparationRoutes = require("./routes/datasetPreparationRoutes");
const demoRoutes = require("./routes/demoRoutes");
const demoExecutorService = require("./services/demoExecutorService");

const app = express();
void demoExecutorService.recoverInterruptedTasks();

app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (req.secure || req.headers["x-forwarded-proto"] === "https") {
        res.setHeader("Strict-Transport-Security", "max-age=31536000");
    }
    next();
});

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
app.use(allowedOrigins.length > 0
    ? cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
            return callback(null, false);
        }
    })
    : cors());
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (req, res) => {
    res.json({
        message: "CloudFlow API is running!",
        status: "success"
    });
});

app.use("/api", uploadRoutes);
app.use("/api", taskRoutes);
app.use("/api", databricksRoutes);
app.use("/api", datasetValidationRoutes);
app.use("/api", datasetRoutes);
app.use("/api", datasetPreparationRoutes);
app.use("/api", demoRoutes);

app.use((error, req, res, next) => {
    void next;
    if (error.type === "entity.parse.failed" || error instanceof SyntaxError) {
        return res.status(400).json({
            error: "The request body contains invalid JSON.",
            code: "INVALID_JSON"
        });
    }
    if (error.type === "entity.too.large") {
        return res.status(413).json({
            error: "Request body size exceeded.",
            code: "REQUEST_BODY_TOO_LARGE"
        });
    }
    if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
            error: "File size exceeded.",
            code: "FILE_SIZE_EXCEEDED"
        });
    }
    if (error.code === "FILE_SIZE_EXCEEDED") {
        return res.status(413).json({
            error: error.message,
            code: "FILE_SIZE_EXCEEDED"
        });
    }

    if (error.code === "UNSUPPORTED_FILE_FORMAT") {
        return res.status(400).json({
            error: error.message,
            code: "UNSUPPORTED_FILE_FORMAT"
        });
    }
    if (error.code === "INVALID_DATASET_INTEGRITY") {
        return res.status(400).json({
            error: error.message,
            code: "INVALID_DATASET_INTEGRITY"
        });
    }
    if (error.code === "UNSUPPORTED_MIME_TYPE") {
        return res.status(415).json({
            error: error.message,
            code: "UNSUPPORTED_MIME_TYPE"
        });
    }

    const taskErrors = {
        DEMO_NO_OPERATIONS_SELECTED: 400,
        DEMO_UNSUPPORTED_OPERATION: 400,
        DEMO_DUPLICATE_OPERATION: 400,
        DEMO_DATASET_NOT_FOUND: 404,
        DEMO_TASK_NOT_FOUND: 404,
        DEMO_TASK_ALREADY_STARTED: 409,
        DEMO_RESULT_NOT_AVAILABLE: 409,
        DEMO_UNSUPPORTED_DOWNLOAD_FORMAT: 400,
        INVALID_FILE_ID: 400,
        NO_OPERATIONS_SELECTED: 400,
        UNSUPPORTED_OPERATION: 400,
        INVALID_TASK_ID: 400,
        UNSUPPORTED_STATUS: 400,
        UNSUPPORTED_DOWNLOAD_FORMAT: 400,
        UNSAFE_RESULT_PATH: 400,
        DATABRICKS_VOLUME_DATASET_NOT_CONFIRMED: 409,
        DATABRICKS_DATASET_NOT_VALIDATED: 409,
        DATABRICKS_DATASET_CHANGED: 409,
        DATABRICKS_DATASET_VALIDATION_REQUIRED: 409,
        DATABRICKS_RESULTS_NOT_TASK_ISOLATED: 503,
        SNAPSHOT_MECHANISM_NOT_CONFIGURED: 503,
        SNAPSHOT_SOURCE_NOT_PROVEN: 409,
        SNAPSHOT_STALE_OUTPUT: 409,
        DATABRICKS_OUTPUT_EMPTY: 409,
        SNAPSHOT_FAILED: 502,
        SNAPSHOT_RECONCILIATION_REQUIRED: 409,
        DATABRICKS_WAREHOUSE_NOT_RUNNING: 409,
        DATABRICKS_WAREHOUSE_ID_MISSING: 500,
        DATABRICKS_INCOMPLETE_VALIDATION: 503,
        DATABRICKS_DATASET_MISSING_FILES: 404,
        DATABRICKS_SCHEMA_MISSING_COLUMNS: 409,
        DATABRICKS_SCHEMA_INCOMPATIBLE: 409,
        DATABRICKS_STATEMENT_FAILED: 502,
        DATABRICKS_STATEMENT_TIMEOUT: 504,
        DATABRICKS_API_ERROR: 502,
        DATABRICKS_INVALID_CREDENTIALS: 502,
        DATABRICKS_INSUFFICIENT_PERMISSIONS: 403,
        DATABRICKS_DATASET_VALIDATION_BLOCKED: 503,
        DATABRICKS_DATASET_VALIDATION_NOT_IMPLEMENTED: 503,
        DATABRICKS_NEW_DATASET_NOT_READY: 409,
        DATABRICKS_VOLUME_LOCKED: 409,
        DATABRICKS_EXECUTION_DISABLED: 503,
        DATASET_PREPARATION_NOT_IMPLEMENTED: 503,
        DATASET_PREPARATION_NOT_READY: 409,
        DATASET_PREPARATION_IN_PROGRESS: 409,
        DATASET_PREPARATION_NOT_FOUND: 404,
        DATABRICKS_JOB_ID_MISSING: 500,
        DATABRICKS_JOB_ID_INVALID: 500,
        DATABRICKS_RUN_START_FAILED: 502,
        DATABRICKS_UNEXPECTED_RESPONSE: 502,
        FILE_NOT_FOUND: 404,
        TASK_NOT_FOUND: 404,
        RESULT_FILE_NOT_FOUND: 404,
        RESULTS_UNAVAILABLE: 404,
        TASK_NOT_COMPLETED: 409,
        DATA_REPOSITORY_CORRUPTED: 503
    };
    if (taskErrors[error.code]) {
        return res.status(taskErrors[error.code]).json({
            error: error.message,
            code: error.code
        });
    }

    console.error(error);
    return res.status(500).json({
        error: "An unexpected server error occurred.",
        code: "INTERNAL_SERVER_ERROR"
    });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = app;
