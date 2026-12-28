const datasetValidationService = require("../services/datasetValidationService");

async function validateExisting(req, res, next) {
    try {
        await datasetValidationService.validateExistingDataset();
        return res.status(200).json({
            status: "validated",
            volume_path: datasetValidationService.APPROVED_VOLUME_PATH
        });
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    validateExisting
};
