const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data/demo");
const repositoryPath = path.join(repositoryDirectory, "results.json");

async function ensureRepository() {
    await fs.mkdir(repositoryDirectory, { recursive: true });
    try {
        await fs.access(repositoryPath);
    } catch {
        await fs.writeFile(repositoryPath, "[]", "utf8");
    }
}

async function readAll() {
    await ensureRepository();
    const results = JSON.parse(await fs.readFile(repositoryPath, "utf8"));
    if (!Array.isArray(results)) throw new Error("Demo result repository has an invalid structure.");
    return results;
}

async function findTask(taskId) {
    return (await readAll()).filter((result) => result.task_id === taskId);
}

async function upsert(result) {
    await ensureRepository();
    const results = await readAll();
    const index = results.findIndex((item) =>
        item.task_id === result.task_id && item.operation === result.operation
    );
    if (index >= 0) results[index] = { ...results[index], ...result };
    else results.push(result);
    await fs.writeFile(`${repositoryPath}.tmp`, JSON.stringify(results, null, 2), "utf8");
    await fs.rename(`${repositoryPath}.tmp`, repositoryPath);
    return results[index >= 0 ? index : results.length - 1];
}

module.exports = { readAll, findTask, upsert, repositoryPath };
