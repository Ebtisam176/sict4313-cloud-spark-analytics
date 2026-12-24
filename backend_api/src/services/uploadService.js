const path = require("path");
const { randomUUID } = require("crypto");
const localStorageService = require("./storage/localStorageService");

async function uploadFile(file) {
    const extension = path.extname(file.originalname).toLowerCase();
    const fileId = randomUUID();
    await localStorageService.save(file, fileId, extension);

    return {
        file_id: fileId,
        file_name: file.originalname,
        file_size: file.size,
        file_format: extension.slice(1),
        upload_status: "success"
    };
}

async function fileExists(fileId) {
    return localStorageService.exists(fileId);
}

module.exports = {
    uploadFile,
    fileExists
};
