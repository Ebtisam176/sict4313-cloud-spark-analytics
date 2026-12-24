const uploadService = require("../services/uploadService");

async function upload(req, res, next) {
    if (!req.file) {
        return res.status(400).json({
            error: "No file selected.",
            code: "NO_FILE_SELECTED"
        });
    }

    try {
        const uploadedFile = await uploadService.uploadFile(req.file);
        return res.status(201).json(uploadedFile);
    } catch (error) {
        return next(error);
    }
}

module.exports = {
    upload
};
