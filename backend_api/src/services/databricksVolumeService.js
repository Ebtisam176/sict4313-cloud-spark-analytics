const https = require("https");
const http = require("http");

function createError(code, message, status = 502) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function normalizeHost(host) {
    const withProtocol = /^https?:\/\//i.test(host) ? host : `https://${host}`;
    const parsed = new URL(withProtocol);
    if (!["http:", "https:"].includes(parsed.protocol)) {
        throw createError("DATABRICKS_HOST_INVALID", "The configured Databricks host is invalid.", 500);
    }
    if (parsed.protocol === "http:" &&
        !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
        throw createError("DATABRICKS_HOST_INSECURE", "Remote Databricks hosts must use HTTPS.", 500);
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
        throw createError("DATABRICKS_HOST_INVALID", "The configured Databricks host is invalid.", 500);
    }
    parsed.search = "";
    parsed.hash = "";
    parsed.pathname = "";
    return parsed;
}

function getConfiguration() {
    const host = process.env.DATABRICKS_HOST;
    const token = process.env.DATABRICKS_TOKEN;
    if (!host) throw createError("DATABRICKS_HOST_MISSING", "Databricks host configuration is missing.", 500);
    if (!token) throw createError("DATABRICKS_TOKEN_MISSING", "Databricks authentication configuration is missing.", 500);
    return { host, token };
}

function request(method, apiPath, body, expectedSuccess) {
    const { host, token } = getConfiguration();
    const baseUrl = normalizeHost(host);
    const queryIndex = apiPath.indexOf("?");
    if (queryIndex >= 0) {
        baseUrl.pathname = apiPath.slice(0, queryIndex);
        baseUrl.search = apiPath.slice(queryIndex);
    } else {
        baseUrl.pathname = apiPath;
    }
    const transport = baseUrl.protocol === "http:" ? http : https;

    return new Promise((resolve, reject) => {
        const requestOptions = {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: method === "HEAD" ? "*/*" : "application/json"
            },
            timeout: 30000
        };
        if (body) {
            requestOptions.headers["Content-Type"] = "application/octet-stream";
            requestOptions.headers["Content-Length"] = body.length;
        }

        const outgoing = transport.request(baseUrl, requestOptions, (response) => {
            const chunks = [];
            response.on("data", (chunk) => chunks.push(chunk));
            response.on("end", () => {
                if (!expectedSuccess.includes(response.statusCode)) {
                    resolve({
                        statusCode: response.statusCode,
                        headers: response.headers,
                        body: Buffer.concat(chunks)
                    });
                    return;
                }
                resolve({
                    statusCode: response.statusCode,
                    headers: response.headers,
                    body: Buffer.concat(chunks)
                });
            });
        });
        outgoing.on("timeout", () => outgoing.destroy(createError("DATABRICKS_TIMEOUT", "Databricks request timed out.", 504)));
        outgoing.on("error", (error) => {
            if (error.code && String(error.code).startsWith("DATABRICKS_")) {
                reject(error);
                return;
            }
            reject(createError("DATABRICKS_NETWORK_ERROR", "Unable to reach Databricks.", 502));
        });
        if (body) outgoing.write(body);
        outgoing.end();
    });
}

function encodeVolumePath(volumePath) {
    if (typeof volumePath !== "string" || !volumePath.startsWith("/Volumes/")) {
        throw createError("DATABRICKS_VOLUME_PATH_INVALID", "Invalid Unity Catalog Volume path.", 400);
    }
    return volumePath.split("/").map((segment, index) =>
        index === 0 ? "" : encodeURIComponent(segment)
    ).join("/");
}

async function uploadFile(volumePath, buffer, overwrite = false) {
    if (!Buffer.isBuffer(buffer)) {
        throw createError("DATABRICKS_UPLOAD_INVALID", "Upload body must be raw bytes.", 400);
    }
    const encodedPath = encodeVolumePath(volumePath);
    const baseUrlPath = `/api/2.0/fs/files${encodedPath}?overwrite=${overwrite ? "true" : "false"}`;
    return request("PUT", baseUrlPath, buffer, [204]);
}

async function headFile(volumePath) {
    return request("HEAD", `/api/2.0/fs/files${encodeVolumePath(volumePath)}`, null, [200, 206]);
}

async function downloadFile(volumePath) {
    return request("GET", `/api/2.0/fs/files${encodeVolumePath(volumePath)}`, null, [200, 206]);
}

async function listDirectory(volumePath, pageToken) {
    let apiPath = `/api/2.0/fs/directories${encodeVolumePath(volumePath)}`;
    if (pageToken) {
        apiPath += `?page_token=${encodeURIComponent(pageToken)}`;
    }
    return request("GET", apiPath, null, [200]);
}

async function createDirectory(volumePath) {
    const normalizedPath = volumePath.endsWith("/") ? volumePath : `${volumePath}/`;
    return request("PUT", `/api/2.0/fs/directories${encodeVolumePath(normalizedPath)}`, null, [204]);
}

async function headDirectory(volumePath) {
    return request("HEAD", `/api/2.0/fs/directories${encodeVolumePath(volumePath)}`, null, [200]);
}

module.exports = {
    uploadFile,
    headFile,
    downloadFile,
    listDirectory,
    createDirectory,
    headDirectory
};
