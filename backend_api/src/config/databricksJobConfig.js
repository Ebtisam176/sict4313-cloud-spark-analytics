const operationJobEnvironmentVariables = Object.freeze({
    classification: "DATABRICKS_CLASSIFICATION_JOB_ID",
    kmeans: "DATABRICKS_KMEANS_JOB_ID",
    fpgrowth: "DATABRICKS_FPGROWTH_JOB_ID",
    monthly_sales: "DATABRICKS_MONTHLY_SALES_JOB_ID"
});

function getJobEnvironmentVariable(operation) {
    return operationJobEnvironmentVariables[operation] || null;
}

function getConfiguredJobId(operation) {
    const environmentVariable = getJobEnvironmentVariable(operation);
    if (!environmentVariable) {
        return {
            errorCode: "DATABRICKS_OPERATION_INVALID",
            environmentVariable: null,
            jobId: null
        };
    }

    const jobId = process.env[environmentVariable];
    return {
        errorCode: jobId ? null : "DATABRICKS_JOB_ID_MISSING",
        environmentVariable,
        jobId: jobId || null
    };
}

module.exports = {
    operationJobEnvironmentVariables,
    getJobEnvironmentVariable,
    getConfiguredJobId
};
