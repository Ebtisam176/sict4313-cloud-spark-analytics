const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const volume = require("../src/services/databricksVolumeService");
const uploadService = require("../src/services/uploadService");
const registry = require("../src/services/datasetRegistryService");
const localStorage = require("../src/services/storage/localStorageService");
const uploadMiddleware = require("../src/middleware/uploadMiddleware");

const originals = {};

function mockVolume(overrides = {}) {
    originals.createDirectory = volume.createDirectory;
    originals.headDirectory = volume.headDirectory;
    originals.uploadFile = volume.uploadFile;
    originals.headFile = volume.headFile;
    volume.createDirectory = overrides.createDirectory || (async () => ({ statusCode: 204 }));
    volume.headDirectory = overrides.headDirectory || (async () => ({ statusCode: 200 }));
    volume.uploadFile = overrides.uploadFile || (async () => ({ statusCode: 204 }));
    volume.headFile = overrides.headFile || (async (targetPath) => ({
        statusCode: 200,
        headers: { "content-length": String(overrides.bytesLength || 0) }
    }));
}

function restoreVolume() {
    volume.createDirectory = originals.createDirectory;
    volume.headDirectory = originals.headDirectory;
    volume.uploadFile = originals.uploadFile;
    volume.headFile = originals.headFile;
}

async function cleanup(result) {
    if (!result?.datasetId) return;
    const localPath = await localStorage.getPath(result.datasetId);
    await fs.unlink(localPath).catch(() => {});
    await registry.removeById(result.datasetId);
}

test("valid CSV, JSON and Parquet uploads are registered and cloud-verified", async () => {
    process.env.DATABRICKS_HOST = "example.databricks.test";
    process.env.DATABRICKS_TOKEN = "test-token";
    const cases = [
        ["dataset.csv", "csv", Buffer.from("a,b\n1,2\n")],
        ["dataset.json", "json", Buffer.from("[{\"a\":1}]")],
        ["dataset.parquet", "parquet", Buffer.concat([Buffer.from("PAR1"), Buffer.from([0,0,0,0]), Buffer.from("PAR1")])]
    ];
    for (const [name, format, bytes] of cases) {
        mockVolume({ bytesLength: bytes.length });
        const result = await uploadService.uploadFile({ originalname: name, buffer: bytes, size: bytes.length });
        assert.equal(result.file_format, format);
        assert.equal(result.databricks_verification_status, "verified");
        assert.equal(result.dataset_registration_status, "registered");
        assert.equal(result.execution_ready, false);
        assert.equal((await registry.findById(result.datasetId)).datasetId, result.datasetId);
        await cleanup(result);
        restoreVolume();
    }
    delete process.env.DATABRICKS_HOST;
    delete process.env.DATABRICKS_TOKEN;
});

test("duplicate filenames receive different dataset IDs", async () => {
    process.env.DATABRICKS_HOST = "example.databricks.test";
    process.env.DATABRICKS_TOKEN = "test-token";
    mockVolume();
    const first = await uploadService.uploadFile({ originalname: "same.csv", buffer: Buffer.from("a\n1\n"), size: 4 });
    const second = await uploadService.uploadFile({ originalname: "same.csv", buffer: Buffer.from("a\n1\n"), size: 4 });
    assert.notEqual(first.datasetId, second.datasetId);
    await cleanup(first);
    await cleanup(second);
    restoreVolume();
    delete process.env.DATABRICKS_HOST;
    delete process.env.DATABRICKS_TOKEN;
});

test("directory creation and cloud upload are verified", async () => {
    process.env.DATABRICKS_HOST = "example.databricks.test";
    process.env.DATABRICKS_TOKEN = "test-token";
    let created;
    const bytes = Buffer.from("a\n1\n");
    mockVolume({
        createDirectory: async (target) => { created = target; return { statusCode: 204 }; },
        bytesLength: bytes.length
    });
    const result = await uploadService.uploadFile({ originalname: "directory.csv", buffer: bytes, size: bytes.length });
    assert.ok(created.endsWith(`/uploads/${result.datasetId}`));
    assert.equal(result.databricks_verification_status, "verified");
    await cleanup(result);
    restoreVolume();
    delete process.env.DATABRICKS_HOST;
    delete process.env.DATABRICKS_TOKEN;
});

test("upload failure and HEAD failure remain partial and registered", async () => {
    process.env.DATABRICKS_HOST = "example.databricks.test";
    process.env.DATABRICKS_TOKEN = "test-token";
    const bytes = Buffer.from("a\n1\n");
    mockVolume({ uploadFile: async () => ({ statusCode: 500 }) });
    const uploadFailure = await uploadService.uploadFile({ originalname: "upload.csv", buffer: bytes, size: bytes.length });
    assert.equal(uploadFailure.databricks_upload_status, "failed");
    assert.equal(uploadFailure.upload_status, "partial");
    await cleanup(uploadFailure);
    restoreVolume();

    mockVolume({ headFile: async () => ({ statusCode: 500, headers: {} }) });
    const headFailure = await uploadService.uploadFile({ originalname: "head.csv", buffer: bytes, size: bytes.length });
    assert.equal(headFailure.databricks_verification_status, "failed");
    assert.equal(headFailure.upload_status, "partial");
    await cleanup(headFailure);
    restoreVolume();
    delete process.env.DATABRICKS_HOST;
    delete process.env.DATABRICKS_TOKEN;
});

test("invalid integrity and oversized uploads are rejected", async () => {
    await assert.rejects(
        uploadService.uploadFile({ originalname: "bad.json", buffer: Buffer.from("{"), size: 1 }),
        (error) => error.code === "INVALID_DATASET_INTEGRITY"
    );
    await assert.rejects(
        uploadService.uploadFile({ originalname: "large.csv", buffer: Buffer.alloc((50 * 1024 * 1024) + 1), size: (50 * 1024 * 1024) + 1 }),
        (error) => error.code === "FILE_SIZE_EXCEEDED"
    );
});

test("invalid upload extension is rejected by Multer", () => {
    uploadMiddleware.fileFilter({}, { originalname: "dataset.txt" }, (error) => {
        assert.equal(error.code, "UNSUPPORTED_FILE_FORMAT");
    });
});

test("registry persists across reads and original dataset remains registered", async () => {
    const records = await registry.readAll();
    assert.ok(records.some((record) => record.datasetId === "original_dataset"));
    assert.equal(records.find((record) => record.datasetId === "original_dataset").cloudStoragePath,
        "/Volumes/workspace/default/my_dataset");
});
