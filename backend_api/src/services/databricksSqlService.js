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
    parsed.search = "";
    parsed.hash = "";
    parsed.pathname = "";
    return parsed;
}

function configuration() {
    const host = process.env.DATABRICKS_HOST;
    const token = process.env.DATABRICKS_TOKEN;
    if (!host) throw createError("DATABRICKS_HOST_MISSING", "Databricks host configuration is missing.", 500);
    if (!token) throw createError("DATABRICKS_TOKEN_MISSING", "Databricks authentication configuration is missing.", 500);
    return { host, token };
}

function request(method, apiPath, body) {
    const { host, token } = configuration();
    const baseUrl = normalizeHost(host);
    baseUrl.pathname = apiPath;
    const transport = baseUrl.protocol === "http:" ? http : https;
    const payload = body ? JSON.stringify(body) : null;

    return new Promise((resolve, reject) => {
        const outgoing = transport.request(baseUrl, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
                ...(payload ? {
                    "Content-Type": "application/json",
                    "Content-Length": Buffer.byteLength(payload)
                } : {})
            },
            timeout: 30000
        }, (response) => {
            let responseBody = "";
            response.on("data", (chunk) => { responseBody += chunk; });
            response.on("end", () => {
                let parsed = null;
                try { parsed = responseBody ? JSON.parse(responseBody) : null; } catch { parsed = null; }
                resolve({ statusCode: response.statusCode, body: parsed, text: responseBody });
            });
        });
        outgoing.on("timeout", () => outgoing.destroy(createError("DATABRICKS_TIMEOUT", "Databricks SQL request timed out.", 504)));
        outgoing.on("error", (error) => {
            if (error.code && String(error.code).startsWith("DATABRICKS_")) {
                reject(error);
                return;
            }
            reject(createError("DATABRICKS_NETWORK_ERROR", "Unable to reach Databricks.", 502));
        });
        if (payload) outgoing.write(payload);
        outgoing.end();
    });
}

async function getWarehouse(warehouseId) {
    return request("GET", `/api/2.0/sql/warehouses/${encodeURIComponent(warehouseId)}`);
}

async function executeStatement(warehouseId, statement) {
    return request("POST", "/api/2.0/sql/statements", {
        statement,
        warehouse_id: warehouseId,
        disposition: "INLINE",
        format: "JSON_ARRAY",
        wait_timeout: "50s",
        on_wait_timeout: "CONTINUE"
    });
}

async function getStatement(statementId) {
    return request("GET", `/api/2.0/sql/statements/${encodeURIComponent(statementId)}`);
}

module.exports = {
    getWarehouse,
    executeStatement,
    getStatement
};
