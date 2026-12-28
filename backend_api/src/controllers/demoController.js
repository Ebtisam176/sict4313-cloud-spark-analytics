const demoDatasetRepository = require("../repositories/demoDatasetRepository");
const demoTaskService = require("../services/demoTaskService");
const demoResultService = require("../services/demoResultService");

async function status(req, res) {
    return res.status(200).json({
        mode: "demo",
        enabled: process.env.DEMO_MODE_ENABLED === "true",
        synthetic: true,
        disclaimer: "Illustrative simulation — not Spark or Databricks output."
    });
}

async function datasets(req, res, next) {
    try {
        return res.status(200).json({ datasets: await demoDatasetRepository.readAll() });
    } catch (error) {
        return next(error);
    }
}

async function datasetById(req, res, next) {
    try {
        const dataset = await demoDatasetRepository.findById(req.params.id);
        if (!dataset) {
            const error = new Error("Demo dataset not found.");
            error.code = "DEMO_DATASET_NOT_FOUND";
            error.status = 404;
            throw error;
        }
        return res.status(200).json(dataset);
    } catch (error) {
        return next(error);
    }
}

async function loadSample(req, res, next) {
    try {
        return res.status(200).json(await demoDatasetRepository.loadSample());
    } catch (error) {
        return next(error);
    }
}

async function createTask(req, res, next) {
    try {
        return res.status(201).json(await demoTaskService.createTask(req.body));
    } catch (error) {
        return next(error);
    }
}

async function startTask(req, res, next) {
    try {
        return res.status(202).json(await demoTaskService.startTask(req.params.id));
    } catch (error) {
        return next(error);
    }
}

async function listTasks(req, res, next) {
    try {
        return res.status(200).json(await demoTaskService.listTasks());
    } catch (error) {
        return next(error);
    }
}

async function getTask(req, res, next) {
    try {
        return res.status(200).json(await demoTaskService.getTask(req.params.id));
    } catch (error) {
        return next(error);
    }
}

async function results(req, res, next) {
    try {
        return res.status(200).json(await demoResultService.getTaskResults(req.params.id));
    } catch (error) {
        return next(error);
    }
}

async function operationResult(req, res, next) {
    try {
        return res.status(200).json(await demoResultService.getOperationResult(req.params.id, req.params.operation));
    } catch (error) {
        return next(error);
    }
}

async function download(req, res, next) {
    try {
        const format = (req.query.format || "").toLowerCase();
        const filePath = await demoResultService.getDownloadFile(req.params.id, format);
        return res.download(filePath, `demo-task-${req.params.id}.${format}`, (error) => {
            if (error) return next(error);
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    status,
    datasets,
    datasetById,
    loadSample,
    createTask,
    startTask,
    listTasks,
    getTask,
    results,
    operationResult,
    download
};
