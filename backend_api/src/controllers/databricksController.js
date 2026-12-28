const databricksClientService = require("../services/databricksClientService");

function sendDatabricksError(res, error) {
    const status = error.status || 502;
    return res.status(status).json({
        error: error.message,
        code: error.code || "DATABRICKS_REQUEST_FAILED"
    });
}

async function connectionTest(req, res) {
    try {
        const { jobId } = databricksClientService.getDatabricksConfiguration();
        const response = await databricksClientService.getJob(jobId);

        if (response.statusCode === 200) {
            const jobName = response.body?.settings?.name ||
                response.body?.job_name ||
                null;

            if (!jobName) {
                return res.status(502).json({
                    error: "Databricks returned a successful response without a job name.",
                    code: "DATABRICKS_JOB_NAME_UNAVAILABLE"
                });
            }

            return res.status(200).json({
                status: "success",
                message: "Databricks connection test succeeded.",
                job_id: jobId,
                job_name: jobName
            });
        }

        if (response.statusCode === 401) {
            return res.status(502).json({
                error: "Databricks rejected the configured credentials.",
                code: "DATABRICKS_INVALID_CREDENTIALS"
            });
        }
        if (response.statusCode === 403) {
            return res.status(502).json({
                error: "The configured Databricks identity lacks permission to read this job.",
                code: "DATABRICKS_INSUFFICIENT_PERMISSIONS"
            });
        }
        if (response.statusCode === 404) {
            return res.status(404).json({
                error: "The configured Databricks job was not found.",
                code: "DATABRICKS_JOB_NOT_FOUND"
            });
        }
        if (response.statusCode === 400) {
            return res.status(502).json({
                error: "Databricks rejected the configured job ID.",
                code: "DATABRICKS_INVALID_JOB_ID"
            });
        }

        return res.status(502).json({
            error: "Databricks returned an unexpected response.",
            code: "DATABRICKS_REQUEST_FAILED"
        });
    } catch (error) {
        return sendDatabricksError(res, error);
    }
}

module.exports = {
    connectionTest
};
