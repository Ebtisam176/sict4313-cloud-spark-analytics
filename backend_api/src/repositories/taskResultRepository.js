const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data");
const repositoryPath = path.join(repositoryDirectory, "task-results.json");
let writeQueue = Promise.resolve();

async function ensureRepository() {
    await fs.mkdir(repositoryDirectory, { recursive: true });
    try {
        await fs.access(repositoryPath);
    } catch {
        await fs.writeFile(repositoryPath, "[]", "utf8");
    }
}

async function findAll() {
    await ensureRepository();
    let results;
    try {
        results = JSON.parse(await fs.readFile(repositoryPath, "utf8"));
    } catch {
        const error = new Error("The task result repository contains corrupted JSON.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    if (!Array.isArray(results)) {
        const error = new Error("The task result repository has an invalid structure.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    return results;
}

async function findTask(taskId) {
    const results = await findAll();
    return results.filter((result) => result.taskId === taskId);
}

async function findOperation(taskId, operationName) {
    const results = await findAll();
    return results.find((result) =>
        result.taskId === taskId && result.operationName === operationName
    ) || null;
}

async function upsert(result) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const results = await findAll();
        const index = results.findIndex((item) =>
            item.taskId === result.taskId && item.operationName === result.operationName
        );
        if (index >= 0) results[index] = { ...results[index], ...result };
        else results.push(result);

        const temporaryPath = `${repositoryPath}.tmp`;
        await fs.writeFile(temporaryPath, JSON.stringify(results, null, 2), "utf8");
        await fs.rename(temporaryPath, repositoryPath);
        return index >= 0 ? results[index] : result;
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

module.exports = {
    findAll,
    findTask,
    findOperation,
    upsert
};
