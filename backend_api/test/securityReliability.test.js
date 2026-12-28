const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");

const taskRepository = require("../src/repositories/taskRepository");
const taskResultRepository = require("../src/repositories/taskResultRepository");
const uploadMiddleware = require("../src/middleware/uploadMiddleware");

const backendData = path.resolve(__dirname, "../data");

test("upload MIME validation rejects mismatched executable content", () => {
    uploadMiddleware.fileFilter(
        {},
        { originalname: "dataset.csv", mimetype: "application/x-msdownload" },
        (error) => assert.equal(error.code, "UNSUPPORTED_MIME_TYPE")
    );
});

test("upload MIME validation permits common CSV, JSON, and Parquet types", () => {
    const files = [
        { originalname: "dataset.csv", mimetype: "text/csv" },
        { originalname: "dataset.json", mimetype: "application/json" },
        { originalname: "dataset.parquet", mimetype: "application/octet-stream" }
    ];
    for (const file of files) {
        uploadMiddleware.fileFilter({}, file, (error) => assert.equal(error, null));
    }
});

test("corrupted task repository fails safely instead of parsing as an empty store", async () => {
    const repositoryPath = path.join(backendData, "tasks.json");
    const originalReadFile = fs.readFile;
    fs.readFile = async (target, ...args) => {
        if (path.resolve(target) === repositoryPath) return "{";
        return originalReadFile(target, ...args);
    };
    try {
        await assert.rejects(
            taskRepository.findAll(),
            (error) => error.code === "DATA_REPOSITORY_CORRUPTED"
        );
    } finally {
        fs.readFile = originalReadFile;
    }
});

test("corrupted task result repository fails safely", async () => {
    const repositoryPath = path.join(backendData, "task-results.json");
    const originalReadFile = fs.readFile;
    fs.readFile = async (target, ...args) => {
        if (path.resolve(target) === repositoryPath) return "null";
        return originalReadFile(target, ...args);
    };
    try {
        await assert.rejects(
            taskResultRepository.findAll(),
            (error) => error.code === "DATA_REPOSITORY_CORRUPTED"
        );
    } finally {
        fs.readFile = originalReadFile;
    }
});

test("API rejects malformed JSON and adds baseline security headers", async () => {
    const app = require("../src/app");
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
        const malformed = await fetch(`${baseUrl}/api/tasks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{"
        });
        assert.equal(malformed.status, 400);
        assert.equal((await malformed.json()).code, "INVALID_JSON");

        const health = await fetch(`${baseUrl}/api/health`);
        assert.equal(health.headers.get("x-content-type-options"), "nosniff");
        assert.equal(health.headers.get("x-frame-options"), "DENY");
        assert.equal(health.headers.get("referrer-policy"), "no-referrer");
    } finally {
        await new Promise((resolve, reject) =>
            server.close((error) => error ? reject(error) : resolve()));
    }
});
