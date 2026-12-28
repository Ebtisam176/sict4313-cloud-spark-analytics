const express = require("express");
const preparationService = require("../services/datasetPreparationService");

const router = express.Router();

router.post("/datasets/:id/prepare", async (req, res, next) => {
    try {
        await preparationService.prepare(req.params.id);
        return res.status(200).json({ status: "blocked" });
    } catch (error) {
        if (error.preparation) {
            return res.status(error.status || 503).json({
                error: error.message,
                code: error.code,
                preparation: error.preparation
            });
        }
        return next(error);
    }
});

router.get("/datasets/:id/preparation", async (req, res, next) => {
    try {
        const status = await preparationService.getStatus(req.params.id);
        if (!status) {
            return res.status(404).json({
                error: "Preparation status not found.",
                code: "DATASET_PREPARATION_NOT_FOUND"
            });
        }
        return res.status(200).json(status);
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
