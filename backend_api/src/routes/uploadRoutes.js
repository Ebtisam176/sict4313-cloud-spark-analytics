const express = require("express");
const uploadMiddleware = require("../middleware/uploadMiddleware");
const uploadController = require("../controllers/uploadController");

const router = express.Router();

router.post(
    "/upload",
    uploadMiddleware.single("file"),
    uploadController.upload
);

module.exports = router;
