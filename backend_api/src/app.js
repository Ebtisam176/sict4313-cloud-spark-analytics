
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const uploadRoutes = require("./routes/uploadRoutes");
const taskRoutes = require("./routes/taskRoutes");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
    res.json({
        message: "CloudFlow API is running!",
        status: "success"
    });
});

app.use("/api", uploadRoutes);
app.use("/api", taskRoutes);

app.use((error, req, res, next) => {
    void next;
    if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
            error: "File size exceeded.",
            code: "FILE_SIZE_EXCEEDED"
        });
    }

    if (error.code === "UNSUPPORTED_FILE_FORMAT") {
        return res.status(400).json({
            error: error.message,
            code: "UNSUPPORTED_FILE_FORMAT"
        });
    }

    const taskErrors = {
        INVALID_FILE_ID: 400,
        NO_OPERATIONS_SELECTED: 400,
        UNSUPPORTED_OPERATION: 400,
        INVALID_TASK_ID: 400,
        UNSUPPORTED_STATUS: 400,
        UNSUPPORTED_DOWNLOAD_FORMAT: 400,
        UNSAFE_RESULT_PATH: 400,
        FILE_NOT_FOUND: 404,
        TASK_NOT_FOUND: 404,
        RESULT_FILE_NOT_FOUND: 404,
        RESULTS_UNAVAILABLE: 404,
        TASK_NOT_COMPLETED: 409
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

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
