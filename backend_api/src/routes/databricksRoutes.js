const express = require("express");
const databricksController = require("../controllers/databricksController");

const router = express.Router();

router.get("/databricks/connection-test", databricksController.connectionTest);

module.exports = router;
