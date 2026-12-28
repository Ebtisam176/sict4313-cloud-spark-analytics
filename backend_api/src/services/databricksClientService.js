const https = require("https");
const http = require("http");
const databricksJobConfig = require("../config/databricksJobConfig");

function createError(code, message, status) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

function getDatabricksConfiguration(operation = "classification") {
    const host = process.env.DATABRICKS_HOST;
    const token = process.env.DATABRICKS_TOKEN;
    const configuredJob = databricksJobConfig.getConfiguredJobId(operation);
    const jobId = configuredJob.jobId;

    if (!host) {
        throw createError(
            "DATABRICKS_HOST_MISSING",
            "Databricks host configuration is missing.",
            500
        );
    }
    if (!token) {
        throw createError(
            "DATABRICKS_TOKEN_MISSING",
            "Databricks authentication configuration is missing.",
            500
        );
    }
    if (!jobId) {
        throw createError(
            configuredJob.errorCode || "DATABRICKS_JOB_ID_MISSING",
            configuredJob.environmentVariable
                ? `Databricks job configuration is missing for ${configuredJob.environmentVariable}.`
                : "The requested Databricks operation is invalid.",
            500
        );
    }

    if (!/^\d+$/.test(jobId)) {
        throw createError(
            "DATABRICKS_JOB_ID_INVALID",
            "The configured Databricks job ID is invalid.",
            500
        );
    }

    return { host, token, jobId };
}

function normalizeHost(host) {
    const withProtocol = /^https?:\/\//i.test(host) ? host : `https://${host}`;
    const parsed = new URL(withProtocol);
    if (!["http:", "https:"].includes(parsed.protocol)) {
        throw createError(
            "DATABRICKS_HOST_INVALID",
            "The configured Databricks host is invalid.",
            500
        );
    }
    if (parsed.protocol === "http:" &&
        !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
        throw createError(
            "DATABRICKS_HOST_INSECURE",
            "Remote Databricks hosts must use HTTPS.",
            500
        );
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
        throw createError(
            "DATABRICKS_HOST_INVALID",
            "The configured Databricks host is invalid.",
            500
        );
    }
    parsed.pathname = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed;
}

function parseResponseBody(body) {
    if (!body) return null;
    try {
        return JSON.parse(body);
    } catch {
        return null;
    }
}

function requestDatabricks(method, apiPath, body, idempotencyKey) {
    const host = process.env.DATABRICKS_HOST;
    const token = process.env.DATABRICKS_TOKEN;

    if (!host) {
        throw createError("DATABRICKS_HOST_MISSING", "Databricks host configuration is missing.", 500);
    }
    if (!token) {
        throw createError("DATABRICKS_TOKEN_MISSING", "Databricks authentication configuration is missing.", 500);
    }

    let baseUrl;
    try {
        baseUrl = normalizeHost(host);
    } catch (error) {
        if (error.code) throw error;
        throw createError("DATABRICKS_HOST_INVALID", "The configured Databricks host is invalid.", 500);
    }

    baseUrl.pathname = apiPath;
    if (apiPath === "/api/2.2/jobs/runs/get" && body?.runId) {
        baseUrl.search = `?run_id=${encodeURIComponent(body.runId)}`;
    }

    const transport = baseUrl.protocol === "http:" ? http : https;
    const requestBody = method === "POST" ? JSON.stringify(body) : null;
    const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
    };
    if (requestBody) {
        headers["Content-Type"] = "application/json";
        headers["Content-Length"] = Buffer.byteLength(requestBody);
    }
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

    return new Promise((resolve, reject) => {
        const request = transport.request(baseUrl, {
            method,
            headers,
            timeout: 15000
        }, (response) => {
            let responseBody = "";
            response.on("data", (chunk) => {
                responseBody += chunk;
                if (responseBody.length > 1024 * 1024) response.destroy();
            });
            response.on("end", () => {
                resolve({
                    statusCode: response.statusCode,
                    body: parseResponseBody(responseBody)
                });
            });
        });

        request.on("timeout", () => {
            request.destroy(createError("DATABRICKS_TIMEOUT", "The Databricks request timed out.", 504));
        });
        request.on("error", (error) => {
            if (error.code && String(error.code).startsWith("DATABRICKS_")) {
                reject(error);
                return;
            }
            reject(createError("DATABRICKS_NETWORK_ERROR", "Unable to reach the configured Databricks workspace.", 502));
        });
        if (requestBody) request.write(requestBody);
        request.end();
    });
}

async function runNow(jobId, idempotencyKey) {
    if (!/^\d+$/.test(String(jobId || ""))) {
        throw createError("DATABRICKS_JOB_ID_INVALID", "The configured Databricks job ID is invalid.", 500);
    }
    return requestDatabricks(
        "POST",
        "/api/2.2/jobs/run-now",
        { job_id: Number(jobId) },
        idempotencyKey
    );
}

async function getRun(runId) {
    if (!/^\d+$/.test(String(runId || ""))) {
        throw createError("DATABRICKS_RUN_ID_INVALID", "The Databricks run ID is invalid.", 500);
    }
    return requestDatabricks("GET", "/api/2.2/jobs/runs/get", { runId: String(runId) });
}

function getJob(jobId) {
    const { host, token } = getDatabricksConfiguration();
    let baseUrl;

    try {
        baseUrl = normalizeHost(host);
    } catch (error) {
        if (error.code) throw error;
        throw createError(
            "DATABRICKS_HOST_INVALID",
            "The configured Databricks host is invalid.",
            500
        );
    }

    baseUrl.pathname = "/api/2.2/jobs/get";
    baseUrl.search = `?job_id=${encodeURIComponent(jobId)}`;

    const transport = baseUrl.protocol === "http:" ? http : https;

    return new Promise((resolve, reject) => {
        const request = transport.request(baseUrl, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json"
            },
            timeout: 15000
        }, (response) => {
            let responseBody = "";
            response.on("data", (chunk) => {
                responseBody += chunk;
                if (responseBody.length > 1024 * 1024) {
                    response.destroy();
                }
            });
            response.on("end", () => {
                resolve({
                    statusCode: response.statusCode,
                    body: parseResponseBody(responseBody)
                });
            });
        });

        request.on("timeout", () => {
            request.destroy(createError(
                "DATABRICKS_TIMEOUT",
                "The Databricks request timed out.",
                504
            ));
        });
        request.on("error", (error) => {
            if (error.code && String(error.code).startsWith("DATABRICKS_")) {
                reject(error);
                return;
            }
            reject(createError(
                "DATABRICKS_NETWORK_ERROR",
                "Unable to reach the configured Databricks workspace.",
                502
            ));
        });

        request.end();
    });
}

module.exports = {
    getDatabricksConfiguration,
    getJob,
    runNow,
    getRun
};
