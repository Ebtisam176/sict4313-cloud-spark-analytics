const fs = require("fs/promises");
const path = require("path");

const uploadDirectory = path.resolve(__dirname, "../../../uploads");

async function ensureUploadDirectory() {
    await fs.mkdir(uploadDirectory, { recursive: true });
}

async function save(file, fileId, extension) {
    await ensureUploadDirectory();
    const storedFileName = `${fileId}${extension}`;
    const storedPath = path.join(uploadDirectory, storedFileName);
    await fs.writeFile(storedPath, file.buffer);
    return storedPath;
}

async function exists(fileId) {
    await ensureUploadDirectory();
    const files = await fs.readdir(uploadDirectory);
    return files.some((fileName) =>
        [".csv", ".json", ".parquet"].some(
            (extension) => fileName === `${fileId}${extension}`
        )
    );
}

async function getPath(fileId) {
    await ensureUploadDirectory();
    const files = await fs.readdir(uploadDirectory);
    const match = files.find((fileName) =>
        [".csv", ".json", ".parquet"].some(
            (extension) => fileName === `${fileId}${extension}`
        )
    );
    return match ? path.join(uploadDirectory, match) : null;
}

module.exports = {
    save,
    exists,
    getPath
};
