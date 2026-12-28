const express = require("express");
const datasetRegistryService = require("../services/datasetRegistryService");

const router = express.Router();

router.get("/datasets", async (req, res, next) => {
    try {
        const records = await datasetRegistryService.readAll();
        return res.status(200).json({
            datasets: await Promise.all(records.map(datasetRegistryService.publicRecord))
        });
    } catch (error) {
        return next(error);
    }
});

router.get("/datasets/:id", async (req, res, next) => {
    try {
        const record = await datasetRegistryService.findById(req.params.id);
        if (!record) {
            return res.status(404).json({ error: "Dataset not found.", code: "DATASET_NOT_FOUND" });
        }
        return res.status(200).json(await datasetRegistryService.publicRecord(record));
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
