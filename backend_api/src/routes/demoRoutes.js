const express = require("express");
const demoController = require("../controllers/demoController");

const router = express.Router();

router.use((req, res, next) => {
    if (process.env.DEMO_MODE_ENABLED !== "true") {
        return res.status(404).json({ error: "Demo Mode is unavailable.", code: "DEMO_MODE_DISABLED" });
    }
    return next();
});

router.get("/demo/status", demoController.status);
router.get("/demo/datasets", demoController.datasets);
router.post("/demo/datasets/sample/load", demoController.loadSample);
router.get("/demo/datasets/:id", demoController.datasetById);
router.post("/demo/tasks", demoController.createTask);
router.post("/demo/tasks/:id/start", demoController.startTask);
router.get("/demo/tasks", demoController.listTasks);
router.get("/demo/tasks/:id/results", demoController.results);
router.get("/demo/tasks/:id/results/:operation", demoController.operationResult);
router.get("/demo/tasks/:id/download", demoController.download);
router.get("/demo/tasks/:id", demoController.getTask);

module.exports = router;
