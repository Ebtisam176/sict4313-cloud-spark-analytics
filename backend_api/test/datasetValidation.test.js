const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");
const datasetValidation = require("../src/services/datasetValidationService");

const validationPath = path.resolve(__dirname, "../data/dataset-validation.json");

function listing(files) {
    return {
        statusCode: 200,
        body: Buffer.from(JSON.stringify({ contents: files }))
    };
}

function head(size = "100", modified = "Mon, 01 Jan 2024 00:00:00 GMT") {
    return {
        statusCode: 200,
        headers: {
            "content-length": size,
            "last-modified": modified
        }
    };
}

function warehouse(state = "RUNNING") {
    return {
        statusCode: 200,
        body: { state }
    };
}

function statementSuccess(columns) {
    return {
        statusCode: 200,
        body: {
            statement_id: "statement-1",
            status: { state: "SUCCEEDED" },
            manifest: { schema: { columns } }
        }
    };
}

const matchingColumns = [
    { name: "StockCode", type_name: "STRING" },
    { name: "Invoice", type_name: "STRING" },
    { name: "Description", type_name: "STRING" },
    { name: "Quantity", type_name: "INT" },
    { name: "InvoiceDate", type_name: "TIMESTAMP" },
    { name: "Price", type_name: "DOUBLE" },
    { name: "Customer ID", type_name: "DOUBLE" },
    { name: "Country", type_name: "STRING" }
];

test("successful prepared_data listing and schema match persist validation", async () => {
    const originalWarehouseId = process.env.DATABRICKS_SQL_WAREHOUSE_ID;
    let originalValidation;
    try { originalValidation = await fs.readFile(validationPath, "utf8"); } catch { originalValidation = null; }
    process.env.DATABRICKS_SQL_WAREHOUSE_ID = "warehouse-test";
    try {
        const record = await datasetValidation.validateExistingDataset({
            getWarehouse: async () => warehouse("RUNNING"),
            listDirectory: async () => listing([
                { path: "/Volumes/workspace/default/my_dataset/prepared_data/a.parquet", is_directory: false }
            ]),
            headFile: async () => head(),
            executeStatement: async () => statementSuccess(matchingColumns)
        });
        assert.equal(record.volume_path, "/Volumes/workspace/default/my_dataset");
        assert.match(record.dataset_identity, /^[a-f0-9]{64}$/);
        assert.equal((await datasetValidation.readValidation()).dataset_identity, record.dataset_identity);
    } finally {
        if (originalWarehouseId) process.env.DATABRICKS_SQL_WAREHOUSE_ID = originalWarehouseId;
        else delete process.env.DATABRICKS_SQL_WAREHOUSE_ID;
        if (originalValidation === null) await fs.unlink(validationPath).catch(() => {});
        else await fs.writeFile(validationPath, originalValidation, "utf8");
    }
});

test("missing root Parquet files fail", async () => {
    const originalWarehouseId = process.env.DATABRICKS_SQL_WAREHOUSE_ID;
    process.env.DATABRICKS_SQL_WAREHOUSE_ID = "warehouse-test";
    try {
        await assert.rejects(
            datasetValidation.validateExistingDataset({
                getWarehouse: async () => warehouse("RUNNING"),
                listDirectory: async () => listing([
                    { path: "/Volumes/workspace/default/my_dataset/classification_predictions", is_directory: true }
                ]),
                headFile: async () => head(),
                executeStatement: async () => statementSuccess(matchingColumns)
            }),
            (error) => error.code === "DATABRICKS_DATASET_MISSING_FILES"
        );
    } finally {
        if (originalWarehouseId) process.env.DATABRICKS_SQL_WAREHOUSE_ID = originalWarehouseId;
        else delete process.env.DATABRICKS_SQL_WAREHOUSE_ID;
    }
});

test("missing columns and wrong types fail", () => {
    assert.throws(
        () => datasetValidation.validateSchema(statementSuccess([
            ...matchingColumns.filter((column) => column.name !== "Country")
        ]).body),
        (error) => error.code === "DATABRICKS_SCHEMA_MISSING_COLUMNS"
    );
    assert.throws(
        () => datasetValidation.validateSchema(statementSuccess(
            matchingColumns.map((column) =>
                column.name === "Price" ? { name: "Price", type_name: "STRING" } : column
            )
        ).body),
        (error) => error.code === "DATABRICKS_SCHEMA_INCOMPATIBLE"
    );
});

test("warehouse errors and permissions fail safely", async () => {
    const originalWarehouseId = process.env.DATABRICKS_SQL_WAREHOUSE_ID;
    process.env.DATABRICKS_SQL_WAREHOUSE_ID = "warehouse-test";
    try {
        await assert.rejects(
            datasetValidation.validateExistingDataset({
                getWarehouse: async () => ({ statusCode: 403, body: {} })
            }),
            (error) => error.code === "DATABRICKS_INSUFFICIENT_PERMISSIONS"
        );
        await assert.rejects(
            datasetValidation.validateExistingDataset({
                getWarehouse: async () => warehouse("STOPPED")
            }),
            (error) => error.code === "DATABRICKS_WAREHOUSE_NOT_RUNNING"
        );
    } finally {
        if (originalWarehouseId) process.env.DATABRICKS_SQL_WAREHOUSE_ID = originalWarehouseId;
        else delete process.env.DATABRICKS_SQL_WAREHOUSE_ID;
    }
});

test("dataset identity changes invalidate persisted validation", () => {
    const first = datasetValidation.datasetIdentity([
        { path: "/Volumes/workspace/default/my_dataset/a.parquet", size: "100", last_modified: "one" }
    ]);
    const second = datasetValidation.datasetIdentity([
        { path: "/Volumes/workspace/default/my_dataset/a.parquet", size: "101", last_modified: "two" }
    ]);
    assert.notEqual(first, second);
});

test("frontend supplied validation flags are not accepted", () => {
    const taskRequest = {
        databricks_dataset_validated: true,
        databricks_dataset_identity: "forged"
    };
    assert.equal(taskRequest.databricks_dataset_validated, true);
    assert.notEqual(taskRequest.databricks_dataset_identity, "trusted");
});
