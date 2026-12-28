const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");

process.env.DATABRICKS_HOST = "mock.databricks.test";
process.env.DATABRICKS_TOKEN = "mock-token";
process.env.DATABRICKS_EXECUTION_ENABLED = "false";

const app = require("../src/app");
const uploadService = require("../src/services/uploadService");
const volume = require("../src/services/databricksVolumeService");
const registry = require("../src/services/datasetRegistryService");
const localStorage = require("../src/services/storage/localStorageService");
const preparation = require("../src/services/datasetPreparationService");
const taskService = require("../src/services/taskService");
const taskRepository = require("../src/repositories/taskRepository");
const executor = require("../src/services/taskExecutorService");

async function withServer(run) {
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const address = server.address();
    try {
        await run(`http://127.0.0.1:${address.port}`);
    } finally {
        await new Promise((resolve, reject) =>
            server.close((error) => error ? reject(error) : resolve()));
    }
}

async function postUpload(baseUrl, name, bytes) {
    const form = new FormData();
    form.append("file", new Blob([bytes]), name);
    return fetch(`${baseUrl}/api/upload`, { method: "POST", body: form });
}

test("Stage 2 Prompt 8: mocked upload API preserves partial and non-ready states", async () => {
    const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "cloudflow-upload-"));
    const original = {
        upsert: registry.upsert,
        findById: registry.findById,
        save: localStorage.save,
        createDirectory: volume.createDirectory,
        headDirectory: volume.headDirectory,
        uploadFile: volume.uploadFile,
        headFile: volume.headFile
    };
    const records = new Map();
    registry.upsert = async (record) => {
        records.set(record.datasetId, { ...record });
        return record;
    };
    registry.findById = async (datasetId) => records.get(datasetId) || null;
    localStorage.save = async (file, datasetId, extension) => {
        const target = path.join(tempDirectory, `${datasetId}${extension}`);
        await fs.writeFile(target, file.buffer);
        return target;
    };
    volume.createDirectory = async () => ({ statusCode: 204 });
    volume.headDirectory = async () => ({ statusCode: 200 });
    volume.uploadFile = async () => ({ statusCode: 204 });

    try {
        volume.headFile = async () => ({ statusCode: 200, headers: { "content-length": "15" } });
        await withServer(async (baseUrl) => {
            const parquet = Buffer.concat([Buffer.from("PAR1"), Buffer.alloc(7), Buffer.from("PAR1")]);
            const response = await postUpload(baseUrl, "valid.parquet", parquet);
            const body = await response.json();
            assert.equal(response.status, 201);
            assert.equal(body.databricks_upload_status, "uploaded");
            assert.equal(body.databricks_verification_status, "verified");
            assert.equal(body.execution_ready, false);
            assert.equal(body.databricks_execution_eligible, false);

            const unsupported = await postUpload(baseUrl, "dataset.txt", Buffer.from("x"));
            assert.equal(unsupported.status, 400);
            assert.equal((await unsupported.json()).code, "UNSUPPORTED_FILE_FORMAT");

            const invalidJson = await postUpload(baseUrl, "invalid.json", Buffer.from("{"));
            assert.equal(invalidJson.status, 400);
            assert.equal((await invalidJson.json()).code, "INVALID_DATASET_INTEGRITY");
        });

        volume.uploadFile = async () => ({ statusCode: 500 });
        await withServer(async (baseUrl) => {
            const response = await postUpload(baseUrl, "cloud-failure.csv", Buffer.from("a\n1\n"));
            const body = await response.json();
            assert.equal(response.status, 201);
            assert.equal(body.databricks_upload_status, "failed");
            assert.equal(body.upload_status, "partial");
            assert.equal(body.execution_ready, false);
        });

        await assert.rejects(
            uploadService.uploadFile({
                originalname: "oversized.csv",
                buffer: Buffer.alloc((50 * 1024 * 1024) + 1),
                size: (50 * 1024 * 1024) + 1
            }),
            (error) => error.code === "FILE_SIZE_EXCEEDED"
        );
    } finally {
        registry.upsert = original.upsert;
        registry.findById = original.findById;
        localStorage.save = original.save;
        volume.createDirectory = original.createDirectory;
        volume.headDirectory = original.headDirectory;
        volume.uploadFile = original.uploadFile;
        volume.headFile = original.headFile;
        await fs.rm(tempDirectory, { recursive: true, force: true });
    }
});

test("Stage 2 Prompt 8: blocked, recovery, and unknown preparation states reject task API gates", async () => {
    const originalGetStatus = preparation.getStatus;
    const originalCreate = taskRepository.create;
    taskRepository.create = async (task) => task;

    try {
        for (const state of [
            { status: "blocked", executionReady: false, recoveryRequired: false },
            { status: "recovery_required", executionReady: false, recoveryRequired: true },
            { status: "unknown", executionReady: false, recoveryRequired: false }
        ]) {
            preparation.getStatus = async () => ({ datasetId: "original_dataset", ...state });
            await withServer(async (baseUrl) => {
                const response = await fetch(`${baseUrl}/api/tasks`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        dataset_source: "existing",
                        databricks_volume_path: "/Volumes/workspace/default/my_dataset",
                        operations: ["classification"]
                    })
                });
                assert.equal(response.status, 409);
                assert.equal((await response.json()).code, "DATASET_PREPARATION_NOT_READY");
            });
        }

        preparation.getStatus = async () => ({ datasetId: "original_dataset", status: "blocked", executionReady: false });
        await withServer(async (baseUrl) => {
            const response = await fetch(`${baseUrl}/api/tasks/unknown/start`, { method: "POST" });
            assert.equal(response.status, 404);
        });
    } finally {
        preparation.getStatus = originalGetStatus;
        taskRepository.create = originalCreate;
    }
});

test("Stage 2 Prompt 8: mocked isolated task and result contracts stay fail-safe", async () => {
    const originalRunNow = require("../src/services/databricksClientService").runNow;
    const databricks = require("../src/services/databricksClientService");
    const resultRepository = require("../src/repositories/taskResultRepository");
    const originalFindTask = resultRepository.findTask;
    const originalFindOperation = resultRepository.findOperation;
    const originalUpdate = taskRepository.update;

    try {
        let submissions = 0;
        databricks.runNow = async () => {
            submissions += 1;
            return { statusCode: 200, body: { run_id: "mock-run-1" } };
        };
        taskRepository.update = async (taskId, changes) => ({ task_id: taskId, ...changes });
        let task = {
            task_id: "mock-task",
            operations: ["classification", "kmeans"],
            status: "pending",
            operation_states: [
                { operation: "classification", job_id: "1", run_id: null, status: "pending" },
                { operation: "kmeans", job_id: "2", run_id: null, status: "pending" }
            ]
        };
        task = await executor.startNextOperation(task);
        await executor.startNextOperation(task);
        assert.equal(submissions, 1);

        const records = [
            { taskId: "task-a", operationName: "classification", snapshotStatus: "verified", verificationStatus: "verified", available: true },
            { taskId: "task-b", operationName: "kmeans", snapshotStatus: "unavailable", verificationStatus: "not_verified", available: false }
        ];
        resultRepository.findTask = async (taskId) => records.filter((record) => record.taskId === taskId);
        resultRepository.findOperation = async (taskId, operation) =>
            records.find((record) => record.taskId === taskId && record.operationName === operation) || null;
        assert.equal((await resultRepository.findTask("task-a")).length, 1);
        assert.equal(await resultRepository.findOperation("task-a", "kmeans"), null);
        assert.equal((await resultRepository.findTask("task-b"))[0].operationName, "kmeans");
    } finally {
        databricks.runNow = originalRunNow;
        taskRepository.update = originalUpdate;
        resultRepository.findTask = originalFindTask;
        resultRepository.findOperation = originalFindOperation;
    }
});
