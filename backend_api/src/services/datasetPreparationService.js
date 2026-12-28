const fs = require("fs/promises");
const path = require("path");
const datasetRegistry = require("./datasetRegistryService");
const executionLock = require("./executionLockService");

const repositoryDirectory = path.resolve(__dirname, "../../data");
const repositoryPath = path.join(repositoryDirectory, "dataset-preparation.json");
const activePreparations = new Map();

async function ensureRepository() {
    await fs.mkdir(repositoryDirectory, { recursive: true });
    try {
        await fs.access(repositoryPath);
    } catch {
        await fs.writeFile(repositoryPath, "{}", "utf8");
    }
}

async function readStates() {
    await ensureRepository();
    let states;
    try {
        states = JSON.parse(await fs.readFile(repositoryPath, "utf8"));
    } catch {
        const error = new Error("The dataset preparation repository contains corrupted JSON.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    if (!states || typeof states !== "object" || Array.isArray(states)) {
        const error = new Error("The dataset preparation repository has an invalid structure.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    return states;
}

async function persistState(datasetId, state) {
    const states = await readStates();
    states[datasetId] = state;
    await fs.writeFile(`${repositoryPath}.tmp`, JSON.stringify(states, null, 2), "utf8");
    await fs.rename(`${repositoryPath}.tmp`, repositoryPath);
}

async function persistBlockedDataset(datasetId, state) {
    const dataset = await datasetRegistry.findById(datasetId);
    if (!dataset) return;
    await datasetRegistry.upsert({
        ...dataset,
        executionReady: false,
        preparationStatus: state.status,
        preparationError: state.error,
        preparationCreatedAt: dataset.preparationCreatedAt || state.createdAt,
        updatedAt: new Date().toISOString()
    });
}

function blockedState(datasetId, dataset, error = null) {
    const now = new Date().toISOString();
    return {
        datasetId,
        status: "blocked",
        phase: "not_implemented",
        executionReady: false,
        recoveryRequired: false,
        error: error || "Safe Databricks dataset preparation orchestration is not implemented.",
        datasetIdentity: null,
        createdAt: dataset?.preparationCreatedAt || now,
        updatedAt: now
    };
}

async function getStatus(datasetId) {
    const states = await readStates();
    if (states[datasetId]?.phase === "preparing" ||
        states[datasetId]?.phase === "staging" ||
        states[datasetId]?.phase === "activating") {
        const state = {
            ...states[datasetId],
            status: "recovery_required",
            recoveryRequired: true,
            error: "Backend restarted or did not observe preparation completion; fixed prepared_data state is unverified.",
            updatedAt: new Date().toISOString()
        };
        await persistState(datasetId, state);
        return state;
    }
    return states[datasetId] || null;
}

async function prepare(datasetId) {
    const dataset = await datasetRegistry.findById(datasetId);
    if (!dataset) {
        const error = new Error("Dataset not found.");
        error.code = "DATASET_NOT_FOUND";
        error.status = 404;
        throw error;
    }
    if (activePreparations.has(datasetId)) {
        const error = new Error("Preparation for this dataset is already in progress.");
        error.code = "DATASET_PREPARATION_IN_PROGRESS";
        error.status = 409;
        throw error;
    }

    const existingLock = await executionLock.readLock();
    if (existingLock) {
        const state = blockedState(datasetId, dataset,
            "The shared fixed input/execution transaction is locked.");
        await persistState(datasetId, state);
        await persistBlockedDataset(datasetId, state);
        const error = new Error(state.error);
        error.code = "DATABRICKS_VOLUME_LOCKED";
        error.status = 409;
        error.preparation = state;
        throw error;
    }

    activePreparations.set(datasetId, true);
    try {
        const state = blockedState(datasetId, dataset,
            "Safe Databricks preparation orchestration is unavailable. No fixed-directory mutation or execution readiness claim was made.");
        await persistState(datasetId, state);
        await persistBlockedDataset(datasetId, state);
        const error = new Error(state.error);
        error.code = "DATASET_PREPARATION_NOT_IMPLEMENTED";
        error.status = 503;
        error.preparation = state;
        throw error;
    } finally {
        activePreparations.delete(datasetId);
    }
}

module.exports = {
    prepare,
    getStatus,
    repositoryPath
};
