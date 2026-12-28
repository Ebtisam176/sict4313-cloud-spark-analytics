const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");
const { createHash } = require("crypto");

process.env.DEMO_MODE_ENABLED = "true";
const app = require("../src/app");

const realFiles = [
    "data/datasets.json",
    "data/tasks.json",
    "data/task-results.json",
    "data/dataset-preparation.json",
    "data/dataset-validation.json"
];

async function listen() {
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    return { server, port: server.address().port };
}

async function request(port, pathname, options) {
    const response = await fetch(`http://127.0.0.1:${port}${pathname}`, options);
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { response, body };
}

async function directoryHash(directory) {
    async function walk(current) {
        const entries = await fs.readdir(current, { withFileTypes: true });
        const files = [];
        for (const entry of entries) {
            const entryPath = path.join(current, entry.name);
            if (entry.isDirectory()) files.push(...await walk(entryPath));
            else files.push(entryPath);
        }
        return files;
    }
    let files;
    try { files = await walk(directory); } catch { return ""; }
    const hash = createHash("sha256");
    for (const file of files.sort()) {
        hash.update(path.relative(directory, file).replace(/\\/g, "/"));
        hash.update(await fs.readFile(file));
    }
    return hash.digest("hex");
}

test("demo dataset, task lifecycle, results, downloads, and storage isolation", async (t) => {
    const backendRoot = path.resolve(__dirname, "..");
    const before = {};
    for (const relative of realFiles) {
        before[relative] = await fs.readFile(path.join(backendRoot, relative), "utf8");
    }
    const realResultsBefore = await directoryHash(path.join(backendRoot, "results"));

    const { server: httpServer, port } = await listen();
    t.after(() => new Promise((resolve) => httpServer.close(resolve)));

    const status = await request(port, "/api/demo/status");
    assert.equal(status.response.status, 200);
    assert.equal(status.body.mode, "demo");

    const datasets = await request(port, "/api/demo/datasets");
    assert.equal(datasets.response.status, 200);
    assert.equal(datasets.body.datasets[0].dataset_id, "demo-synthetic-retail");
    assert.equal(datasets.body.datasets[0].synthetic, true);

    const load = await request(port, "/api/demo/datasets/sample/load", { method: "POST" });
    assert.equal(load.response.status, 200);
    assert.equal(load.body.synthetic, true);

    const invalid = await request(port, "/api/demo/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset_id: "demo-synthetic-retail", operations: ["not_real"] })
    });
    assert.equal(invalid.response.status, 400);
    assert.equal(invalid.body.code, "DEMO_UNSUPPORTED_OPERATION");

    const created = await request(port, "/api/demo/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset_id: "demo-synthetic-retail", operations: ["classification", "kmeans"] })
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.status, "pending");
    assert.equal(created.body.mode, "demo");
    const taskId = created.body.task_id;

    const unavailable = await request(port, `/api/demo/tasks/${taskId}/results/classification`);
    assert.equal(unavailable.response.status, 409);

    const started = await request(port, `/api/demo/tasks/${taskId}/start`, { method: "POST" });
    assert.equal(started.response.status, 202);
    assert.equal(started.body.operation_states[0].status, "running");

    const duplicate = await request(port, `/api/demo/tasks/${taskId}/start`, { method: "POST" });
    assert.equal(duplicate.response.status, 409);

    await new Promise((resolve) => setTimeout(resolve, 2700));
    const sequential = await request(port, `/api/demo/tasks/${taskId}`);
    assert.equal(sequential.body.operation_states[0].status, "completed");
    assert.equal(sequential.body.operation_states[1].status, "running");

    await new Promise((resolve) => setTimeout(resolve, 2700));
    const completed = await request(port, `/api/demo/tasks/${taskId}`);
    assert.equal(completed.body.status, "completed");

    const history = await request(port, "/api/demo/tasks");
    assert.equal(history.response.status, 200);
    assert.ok(history.body.some((task) => task.task_id === taskId));

    const operationResult = await request(port, `/api/demo/tasks/${taskId}/results/classification`);
    assert.equal(operationResult.response.status, 200);
    assert.equal(operationResult.body.synthetic, true);
    assert.equal(operationResult.body.simulation, true);
    assert.equal(operationResult.body.disclaimer, "Illustrative simulation — not Spark or Databricks output.");

    for (const format of ["csv", "json"]) {
        const download = await request(port, `/api/demo/tasks/${taskId}/download?format=${format}`);
        assert.equal(download.response.status, 200);
        assert.ok(
            (typeof download.body === "string" && download.body.length > 0) ||
            (download.body && typeof download.body === "object")
        );
    }

    const unknown = await request(port, "/api/demo/tasks/demo-not-found");
    assert.equal(unknown.response.status, 404);

    const unknownOperation = await request(port, `/api/demo/tasks/${taskId}/results/not_real`);
    assert.equal(unknownOperation.response.status, 400);

    for (const relative of realFiles) {
        assert.equal(await fs.readFile(path.join(backendRoot, relative), "utf8"), before[relative]);
    }
    assert.equal(await directoryHash(path.join(backendRoot, "results")), realResultsBefore);
});

test("demo routes return unavailable when feature is disabled", async (t) => {
    process.env.DEMO_MODE_ENABLED = "false";
    const { server: httpServer, port } = await listen();
    t.after(() => new Promise((resolve) => httpServer.close(resolve)));
    const result = await request(port, "/api/demo/status");
    assert.equal(result.response.status, 404);
    assert.equal(result.body.code, "DEMO_MODE_DISABLED");
    process.env.DEMO_MODE_ENABLED = "true";
});
