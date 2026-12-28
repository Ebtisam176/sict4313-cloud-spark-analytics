const path = require("path");
const { randomUUID, createHash } = require("crypto");
const fs = require("fs/promises");
const localStorageService = require("./storage/localStorageService");
const databricksVolumeService = require("./databricksVolumeService");
const datasetRegistryService = require("./datasetRegistryService");

const APPROVED_VOLUME_ROOT = "/Volumes/workspace/default/my_dataset";
const MAX_UPLOAD_BYTES = (Number.parseInt(process.env.UPLOAD_MAX_SIZE_MB || "50", 10) || 50) * 1024 * 1024;

function createError(code, message, status = 400) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function validateIntegrity(format, buffer) {
    if (!buffer || buffer.length === 0) {
        throw createError("INVALID_DATASET_INTEGRITY", "The uploaded file is empty.");
    }
    if (format === "json") {
        try {
            JSON.parse(buffer.toString("utf8"));
        } catch {
            throw createError("INVALID_DATASET_INTEGRITY", "The uploaded JSON file could not be parsed.");
        }
    }
    if (format === "csv") {
        const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
        const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
        if (lines.length < 2) {
            throw createError("INVALID_DATASET_INTEGRITY", "The uploaded CSV must contain a header and at least one data row.");
        }
        if (lines[0].includes("\0")) {
            throw createError("INVALID_DATASET_INTEGRITY", "The uploaded CSV contains invalid binary data.");
        }
    }
    if (format === "parquet") {
        if (buffer.length < 12 ||
            buffer.subarray(0, 4).toString("ascii") !== "PAR1" ||
            buffer.subarray(buffer.length - 4).toString("ascii") !== "PAR1") {
            throw createError("INVALID_DATASET_INTEGRITY", "The uploaded Parquet file has an invalid Parquet signature.");
        }
    }
}

function publicDatasetStatus(record) {
    return {
        datasetId: record.datasetId,
        file_id: record.datasetId,
        file_name: record.originalFilename,
        file_format: record.fileFormat,
        file_size: record.fileSize,
        upload_status: record.uploadStatus,
        local_upload_status: record.localUploadStatus,
        databricks_upload_status: record.databricksUploadStatus,
        databricks_verification_status: record.databricksVerificationStatus,
        dataset_registration_status: record.registrationStatus,
        validation_status: record.validationStatus,
        databricks_execution_eligible: false,
        execution_ready: false,
        preparation_status: record.preparationStatus || "not_started",
        preparation_error: record.preparationError || null,
        databricks_error: record.databricksError || null,
        checksum_sha256: record.checksumSha256
    };
}

async function uploadFile(file) {
    const extension = path.extname(file.originalname).toLowerCase();
    const format = extension.slice(1);
    if (!Buffer.isBuffer(file.buffer) || file.buffer.length > MAX_UPLOAD_BYTES) {
        throw createError("FILE_SIZE_EXCEEDED", "File size exceeded.", 413);
    }
    const datasetId = randomUUID();
    const now = new Date().toISOString();
    const checksum = createHash("sha256").update(file.buffer).digest("hex");
    validateIntegrity(format, file.buffer);

    const datasetDirectory = `${APPROVED_VOLUME_ROOT}/uploads/${datasetId}`;
    const cloudStoragePath = `${datasetDirectory}/${datasetId}${extension}`;
    const record = {
        datasetId,
        datasetType: "upload",
        originalFilename: file.originalname,
        fileFormat: format,
        fileSize: file.size,
        localStoragePath: null,
        cloudStoragePath,
        uploadStatus: "pending",
        localUploadStatus: "pending",
        databricksUploadStatus: "pending",
        databricksVerificationStatus: "not_attempted",
        registrationStatus: "pending",
        validationStatus: "not_validated",
        executionReady: false,
        preparationStatus: "not_started",
        preparationError: null,
        checksumSha256: checksum,
        databricksError: null,
        createdAt: now,
        updatedAt: now
    };

    await datasetRegistryService.upsert(record);

    try {
        record.localStoragePath = await localStorageService.save(file, datasetId, extension);
        record.localUploadStatus = "saved";
    } catch (error) {
        record.localUploadStatus = "failed";
        record.uploadStatus = "failed";
        record.registrationStatus = "registered";
        record.updatedAt = new Date().toISOString();
        await datasetRegistryService.upsert(record);
        throw error;
    }

    if (!process.env.DATABRICKS_HOST || !process.env.DATABRICKS_TOKEN) {
        record.databricksUploadStatus = "not_configured";
        record.databricksVerificationStatus = "not_configured";
        record.uploadStatus = "partial";
        record.registrationStatus = "registered";
        record.updatedAt = new Date().toISOString();
        await datasetRegistryService.upsert(record);
        return publicDatasetStatus(record);
    }

    try {
        const directoryResponse = await databricksVolumeService.createDirectory(datasetDirectory);
        if (![204, 200].includes(directoryResponse.statusCode)) {
            throw createError("DATABRICKS_DIRECTORY_CREATE_FAILED",
                `Databricks directory creation returned HTTP ${directoryResponse.statusCode}.`, 502);
        }
        const directoryHead = await databricksVolumeService.headDirectory(datasetDirectory);
        if (directoryHead.statusCode !== 200) {
            throw createError("DATABRICKS_DIRECTORY_VERIFY_FAILED",
                `Databricks directory verification returned HTTP ${directoryHead.statusCode}.`, 502);
        }

        record.databricksUploadStatus = "uploading";
        record.updatedAt = new Date().toISOString();
        const uploadResponse = await databricksVolumeService.uploadFile(cloudStoragePath, file.buffer, false);
        if (uploadResponse.statusCode !== 204) {
            record.databricksUploadStatus = "failed";
            record.databricksVerificationStatus = "not_attempted";
            record.databricksError = `Databricks upload returned HTTP ${uploadResponse.statusCode}.`;
            record.uploadStatus = "partial";
            record.registrationStatus = "registered";
            record.updatedAt = new Date().toISOString();
            await datasetRegistryService.upsert(record);
            return publicDatasetStatus(record);
        }

        const verification = await databricksVolumeService.headFile(cloudStoragePath);
        const length = Number(verification.headers?.["content-length"]);
        if (verification.statusCode !== 200 ||
            (Number.isFinite(length) && length !== file.buffer.length)) {
            record.databricksUploadStatus = "failed";
            record.databricksVerificationStatus = "failed";
            record.databricksError = "Databricks staging upload could not be verified.";
            record.uploadStatus = "partial";
            record.registrationStatus = "registered";
            record.updatedAt = new Date().toISOString();
            await datasetRegistryService.upsert(record);
            return publicDatasetStatus(record);
        }

        record.databricksUploadStatus = "uploaded";
        record.databricksVerificationStatus = "verified";
        record.uploadStatus = "completed";
        record.registrationStatus = "registered";
        record.updatedAt = new Date().toISOString();
        await datasetRegistryService.upsert(record);
        return publicDatasetStatus(record);
    } catch (error) {
        record.databricksUploadStatus = "failed";
        record.databricksVerificationStatus = "failed";
        record.databricksError = error.code || error.message;
        record.uploadStatus = "partial";
        record.registrationStatus = "registered";
        record.updatedAt = new Date().toISOString();
        await datasetRegistryService.upsert(record);
        return publicDatasetStatus(record);
    }
}

async function fileExists(fileId) {
    return localStorageService.exists(fileId);
}

module.exports = {
    uploadFile,
    fileExists,
    publicDatasetStatus,
    APPROVED_VOLUME_ROOT
};
