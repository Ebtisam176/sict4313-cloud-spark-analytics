const multer = require("multer");
const path = require("path");

const allowedExtensions = new Set([".csv", ".json", ".parquet"]);
const maxSizeMb = Number.parseInt(process.env.UPLOAD_MAX_SIZE_MB || "50", 10);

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

        callback(null, true);
    }
});

module.exports = upload;
