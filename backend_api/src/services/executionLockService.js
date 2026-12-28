const fs = require("fs/promises");
const path = require("path");

const lockDirectory = path.resolve(__dirname, "../../data");
const lockPath = path.join(lockDirectory, "execution-lock.json");

function createError(code, message, status = 409) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

async function readLock() {
    await fs.mkdir(lockDirectory, { recursive: true });
    try {
        return JSON.parse(await fs.readFile(lockPath, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") return null;
        if (error instanceof SyntaxError) {
            const repositoryError = new Error("The execution lock repository contains corrupted JSON.");
            repositoryError.code = "DATA_REPOSITORY_CORRUPTED";
            throw repositoryError;
        }
        throw error;
    }
}

async function acquire(taskId) {
    const existing = await readLock();
    if (existing) {
        if (existing.task_id === taskId) return existing;
        throw createError(
            "DATABRICKS_VOLUME_LOCKED",
            "Another task is currently using the shared Databricks Volume.",
            409
        );
    }

    const lock = {
        task_id: taskId,
        acquired_at: new Date().toISOString()
    };
    const temporaryPath = `${lockPath}.tmp`;
    await fs.writeFile(temporaryPath, JSON.stringify(lock, null, 2), "utf8");
    await fs.rename(temporaryPath, lockPath);
    await fs.unlink(temporaryPath).catch(() => {});
    return lock;
}

async function release(taskId) {
    const existing = await readLock();
    if (!existing || existing.task_id !== taskId) return;
    await fs.unlink(lockPath).catch((error) => {
        if (error.code !== "ENOENT") throw error;
    });
}

async function recover(task) {
    const existing = await readLock();
    if (!existing || existing.task_id !== task.task_id) {
        return { recovered: false, reason: "not_owned_or_no_lock" };
    }

    if (["completed", "failed"].includes(task.status)) {
        await release(task.task_id);
        return { recovered: true, reason: "terminal_task" };
    }

    return {
        recovered: false,
        reason: "task_may_still_be_processing"
    };
}

module.exports = {
    acquire,
    release,
    readLock,
    recover
};
