const express = require("express");
const taskController = require("../controllers/taskController");

const router = express.Router();

router.post("/tasks", taskController.create);
router.get("/tasks", taskController.list);
router.get("/tasks/:id/results", taskController.results);
router.get("/tasks/:id/download", taskController.download);
router.get("/tasks/:id", taskController.getById);

module.exports = router;
