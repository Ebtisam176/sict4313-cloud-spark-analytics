# Databricks Integration

## Workspace integration approach

The backend has separate Databricks services for:

- Workspace Jobs API;
- Unity Catalog Volume Files API;
- SQL Warehouse/SQL Statement API.

Cloud calls require environment configuration and, in deployed use, appropriate Databricks permissions.

## Unity Catalog location

The implementation uses catalog `workspace`, schema `default`, and Volume `my_dataset`:

```text
/Volumes/workspace/default/my_dataset
```

Prepared fixed input:

```text
/Volumes/workspace/default/my_dataset/prepared_data
```

Uploaded staging directories are under:

```text
/Volumes/workspace/default/my_dataset/uploads/<datasetId>
```

The original/fixed dataset must not be modified by the application.

## SQL Warehouse integration

Existing dataset validation:

- requires `DATABRICKS_SQL_WAREHOUSE_ID`;
- looks up warehouse state;
- lists root prepared-data Parquet files;
- validates metadata and schema;
- submits a `read_files` statement for the fixed prepared-data directory.

## Jobs integration

The job configuration maps operations to environment variables:

| Operation | Environment variable |
|---|---|
| `classification` | `DATABRICKS_CLASSIFICATION_JOB_ID` |
| `kmeans` | `DATABRICKS_KMEANS_JOB_ID` |
| `fpgrowth` | `DATABRICKS_FPGROWTH_JOB_ID` |
| `monthly_sales` | `DATABRICKS_MONTHLY_SALES_JOB_ID` |

Job IDs are read from code-defined environment variables. No job ID values are documented here.

The backend has job lookup, run-now, and run polling request support. Real execution is independently gated by `DATABRICKS_EXECUTION_ENABLED=true`.

## Upload and verification flow

If host/token are configured, upload attempts:

1. create staging directory;
2. HEAD directory;
3. upload bytes;
4. HEAD uploaded file;
5. compare content length when reported.

Configured cloud staging is not execution readiness.

## Required and optional environment names

Backend:

- `DATABRICKS_HOST`
- `DATABRICKS_TOKEN`
- `DATABRICKS_SQL_WAREHOUSE_ID`
- `DATABRICKS_CLASSIFICATION_JOB_ID`
- `DATABRICKS_KMEANS_JOB_ID`
- `DATABRICKS_FPGROWTH_JOB_ID`
- `DATABRICKS_MONTHLY_SALES_JOB_ID`
- `DATABRICKS_EXECUTION_ENABLED`
- `UPLOAD_MAX_SIZE_MB`
- `CORS_ALLOWED_ORIGINS`
- `PORT`

Frontend:

- `VITE_API_URL`

No values or secrets are documented.

## Protected Python scripts

1. [01_classification.py](../backend/databricks/01_classification.py) - Classification.
2. [02_kmeans.py](../backend/databricks/02_kmeans.py) - Customer segmentation.
3. [03_fpgrowth.py](../backend/databricks/03_fpgrowth.py) - Association rule mining.
4. [04_monthly_sales.py](../backend/databricks/04_monthly_sales.py) - Monthly sales analysis.

Fixed input:

```text
/Volumes/workspace/default/my_dataset/prepared_data
```

Fixed outputs:

- `/Volumes/workspace/default/my_dataset/classification_predictions`
- `/Volumes/workspace/default/my_dataset/customer_segments`
- `/Volumes/workspace/default/my_dataset/fpgrowth_results`
- `/Volumes/workspace/default/my_dataset/monthly_sales_analysis`

These scripts and paths must remain unchanged.

## Current limitations

- Preparation orchestration is not implemented.
- Newly uploaded datasets are not safely staged to the fixed prepared-data input.
- Real execution is disabled by the application policy unless correctly configured.
- The production task-specific snapshot adapter is unavailable.
- Databricks mocked tests are not real cloud integration.
- Actual real-cloud execution was not verified.

