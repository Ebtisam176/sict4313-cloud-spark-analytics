const express = require("express");
const datasetValidationController = require("../controllers/datasetValidationController");

const router = express.Router();

router.post("/databricks/datasets/existing/validate", datasetValidationController.validateExisting);

module.exports = router;
