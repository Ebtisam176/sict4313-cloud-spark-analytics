const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data/demo");
const repositoryPath = path.join(repositoryDirectory, "tasks.json");
let writeQueue = Promise.resolve();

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
    const tasks = JSON.parse(await fs.readFile(repositoryPath, "utf8"));
    if (!Array.isArray(tasks)) throw new Error("Demo task repository has an invalid structure.");
    return tasks;
}

async function findById(taskId) {
    return (await readAll()).find((task) => task.task_id === taskId) || null;
}

async function create(task) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const tasks = await readAll();
        tasks.push(task);
        await fs.writeFile(`${repositoryPath}.tmp`, JSON.stringify(tasks, null, 2), "utf8");
        await fs.rename(`${repositoryPath}.tmp`, repositoryPath);
        return task;
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

async function update(taskId, changes) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const tasks = await readAll();
        const index = tasks.findIndex((task) => task.task_id === taskId);
        if (index < 0) return null;
        tasks[index] = { ...tasks[index], ...changes, task_id: taskId };
        await fs.writeFile(`${repositoryPath}.tmp`, JSON.stringify(tasks, null, 2), "utf8");
        await fs.rename(`${repositoryPath}.tmp`, repositoryPath);
        return tasks[index];
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

module.exports = {
    readAll,
    findById,
    create,
    update,
    repositoryPath
};
