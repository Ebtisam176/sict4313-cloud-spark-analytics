const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data");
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

async function findAll() {
    await ensureRepository();
    const contents = await fs.readFile(repositoryPath, "utf8");
    let tasks;
    try {
        tasks = JSON.parse(contents);
    } catch {
        const error = new Error("The task repository contains corrupted JSON.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    if (!Array.isArray(tasks)) {
        const error = new Error("The task repository has an invalid structure.");
        error.code = "DATA_REPOSITORY_CORRUPTED";
        throw error;
    }
    return tasks;
}

async function findById(taskId) {
    const tasks = await findAll();
    return tasks.find((task) => task.task_id === taskId) || null;
}

async function create(task) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const tasks = await findAll();
        tasks.push(task);
        const temporaryPath = `${repositoryPath}.tmp`;
        await fs.writeFile(temporaryPath, JSON.stringify(tasks, null, 2), "utf8");
        await fs.rename(temporaryPath, repositoryPath);
        return task;
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

async function update(taskId, changes) {
    const operation = writeQueue.then(async () => {
        await ensureRepository();
        const tasks = await findAll();
        const index = tasks.findIndex((task) => task.task_id === taskId);
        if (index === -1) return null;

        const updatedTask = { ...tasks[index], ...changes, task_id: taskId };
        tasks[index] = updatedTask;
        const temporaryPath = `${repositoryPath}.tmp`;
        await fs.writeFile(temporaryPath, JSON.stringify(tasks, null, 2), "utf8");
        await fs.rename(temporaryPath, repositoryPath);
        return updatedTask;
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

module.exports = {
    findAll,
    findById,
    create,
    update
};
