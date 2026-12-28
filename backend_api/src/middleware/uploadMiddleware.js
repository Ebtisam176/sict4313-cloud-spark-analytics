const multer = require("multer");
const path = require("path");

const allowedExtensions = new Set([".csv", ".json", ".parquet"]);
const maxSizeMb = Number.parseInt(process.env.UPLOAD_MAX_SIZE_MB || "50", 10);
const allowedMimeTypes = {
    ".csv": new Set(["text/csv", "application/vnd.ms-excel", "text/plain", "application/octet-stream"]),
    ".json": new Set(["application/json", "text/json", "text/plain", "application/octet-stream"]),
    ".parquet": new Set(["application/vnd.apache.parquet", "application/x-parquet", "application/octet-stream"])
};

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: maxSizeMb * 1024 * 1024
    },
    fileFilter: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();

        if (!allowedExtensions.has(extension)) {
            const error = new Error("Unsupported file format. Allowed formats: CSV, JSON, and Parquet.");
            error.code = "UNSUPPORTED_FILE_FORMAT";
            return callback(error);
        }
        const mimeType = String(file.mimetype || "").toLowerCase().split(";")[0].trim();
        if (mimeType && !allowedMimeTypes[extension].has(mimeType)) {
            const error = new Error("The uploaded file MIME type does not match its extension.");
            error.code = "UNSUPPORTED_MIME_TYPE";
            return callback(error);
        }

        callback(null, true);
    }
});

module.exports = upload;
