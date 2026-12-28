const taskService = require("../services/taskService");
const resultService = require("../services/resultService");

async function create(req, res, next) {
    try {
        const task = await taskService.createTask(req.body);
        return res.status(201).json(task);
    } catch (error) {
        return next(error);
    }
}

async function getById(req, res, next) {
    try {
        const task = await taskService.getTask(req.params.id);
        return res.status(200).json(task);
    } catch (error) {
        return next(error);
    }
}

async function list(req, res, next) {
    try {
        const tasks = await taskService.listTasks(req.query.status);
        return res.status(200).json(tasks);
    } catch (error) {
        return next(error);
    }
}

async function start(req, res, next) {
    try {
        const task = await taskService.startTask(req.params.id);
        return res.status(202).json(task);
    } catch (error) {
        return next(error);
    }
}

async function results(req, res, next) {
    try {
        const result = await resultService.getTaskResults(req.params.id);
        return res.status(200).json(result);
    } catch (error) {
        return next(error);
    }
}

async function operationResult(req, res, next) {
    try {
        const result = await resultService.getTaskOperationResult(
            req.params.id,
            req.params.operation
        );
        return res.status(200).json(result);
    } catch (error) {
        return next(error);
    }
}

async function download(req, res, next) {
    try {
        const format = (req.query.format || "").toLowerCase();
        const filePath = await resultService.getDownloadFile(req.params.id, format);
        const filename = `task-${req.params.id}.${format}`;
        return res.download(filePath, filename, (error) => {
            if (error) return next(error);
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    create,
    getById,
    list,
    start,
    results,
    operationResult,
    download
};
