const fs = require("fs/promises");
const path = require("path");

const repositoryDirectory = path.resolve(__dirname, "../../data");
const repositoryPath = path.join(repositoryDirectory, "tasks.json");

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
    return JSON.parse(contents);
}

async function findById(taskId) {
    const tasks = await findAll();
    return tasks.find((task) => task.task_id === taskId) || null;
}

async function create(task) {
    await ensureRepository();
    const tasks = await findAll();
    tasks.push(task);
    await fs.writeFile(repositoryPath, JSON.stringify(tasks, null, 2), "utf8");
    return task;
}

module.exports = {
    findAll,
    findById,
    create
};
