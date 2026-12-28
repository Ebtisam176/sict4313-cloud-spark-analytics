const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data");
const repositoryPath = path.join(repositoryDirectory, "datasets.json");
let writeQueue = Promise.resolve();

async function ensureRepository() {
    await fs.mkdir(repositoryDirectory, { recursive: true });
    try {
        await fs.access(repositoryPath);
    } catch {
        await fs.writeFile(repositoryPath, "[]", "utf8");
    }
}

function originalDatasetRecord() {
    const now = new Date().toISOString();
    return {
        datasetId: "original_dataset",
        datasetType: "original",
        originalFilename: null,
        fileFormat: "parquet",
        fileSize: null,
        localStoragePath: null,
        cloudStoragePath: "/Volumes/workspace/default/my_dataset",
        uploadStatus: "existing",
        validationStatus: "unknown",
        executionReady: false,
        preparationStatus: "not_started",
        preparationError: null,
        checksumSha256: null,
        createdAt: now,
        updatedAt: now
    };
}

async function readAllInternal() {
    await ensureRepository();
    let records;
    try {
        records = JSON.parse(await fs.readFile(repositoryPath, "utf8"));
    } catch {
        const error = new Error("The dataset registry contains corrupted JSON.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    if (!Array.isArray(records)) {
        const error = new Error("The dataset registry has an invalid structure.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    if (!records.some((record) => record.datasetId === "original_dataset")) {
        records.unshift(originalDatasetRecord());
        await fs.writeFile(repositoryPath, JSON.stringify(records, null, 2), "utf8");
    }
    return records;
}

async function readAll() {
    return readAllInternal();
}

async function findById(datasetId) {
    const records = await readAllInternal();
    return records.find((record) => record.datasetId === datasetId) || null;
}

async function upsert(record) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const records = await readAllInternal();
        const index = records.findIndex((item) => item.datasetId === record.datasetId);
        if (index === -1) records.push(record);
        else records[index] = record;
        const temporaryPath = `${repositoryPath}.tmp`;
        await fs.writeFile(temporaryPath, JSON.stringify(records, null, 2), "utf8");
        await fs.rename(temporaryPath, repositoryPath);
        return record;
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

async function removeById(datasetId) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const records = (await readAllInternal()).filter((record) => record.datasetId !== datasetId);
        await fs.writeFile(`${repositoryPath}.tmp`, JSON.stringify(records, null, 2), "utf8");
        await fs.rename(`${repositoryPath}.tmp`, repositoryPath);
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

async function publicRecord(record) {
    if (!record) return null;
    const {
        localStoragePath,
        cloudStoragePath,
        ...publicFields
    } = record;
    void cloudStoragePath;
    return publicFields;
}

module.exports = {
    readAll,
    findById,
    upsert,
    removeById,
    publicRecord,
    repositoryPath
};
