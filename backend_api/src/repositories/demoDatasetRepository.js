const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data/demo");
const repositoryPath = path.join(repositoryDirectory, "datasets.json");

const sampleDataset = {
    dataset_id: "demo-synthetic-retail",
    name: "Synthetic Retail Sample",
    format: "CSV",
    synthetic: true,
    prepared: true,
    mode: "demo",
    description: "Deterministic fictional retail data for demonstration only."
};

async function ensureRepository() {
    await fs.mkdir(repositoryDirectory, { recursive: true });
    try {
        await fs.access(repositoryPath);
    } catch {
        await fs.writeFile(repositoryPath, JSON.stringify([sampleDataset], null, 2), "utf8");
    }
}

async function readAll() {
    await ensureRepository();
    const records = JSON.parse(await fs.readFile(repositoryPath, "utf8"));
    if (!Array.isArray(records)) throw new Error("Demo dataset repository has an invalid structure.");
    return records;
}

async function findById(datasetId) {
    return (await readAll()).find((record) => record.dataset_id === datasetId) || null;
}

async function loadSample() {
    await ensureRepository();
    const records = await readAll();
    if (!records.some((record) => record.dataset_id === sampleDataset.dataset_id)) {
        records.push(sampleDataset);
        await fs.writeFile(repositoryPath, JSON.stringify(records, null, 2), "utf8");
    }
    return sampleDataset;
}

module.exports = {
    readAll,
    findById,
    loadSample,
    sampleDataset,
    repositoryPath
};
