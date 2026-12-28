# Dataset Lifecycle

## Existing dataset

The registry seeds `original_dataset` as the existing dataset. Its approved root is `/Volumes/workspace/default/my_dataset`, and validation expects prepared root Parquet files under `/Volumes/workspace/default/my_dataset/prepared_data`.

The fixed input directory must not be modified by the application.

## New dataset uploads

`POST /api/upload` accepts a multipart field named `file`.

Supported extensions:

- `.csv`
- `.json`
- `.parquet`

The Multer middleware checks extension/MIME consistency and size. The upload service additionally checks:

- non-empty content;
- CSV header plus at least one row;
- valid JSON syntax;
- Parquet `PAR1` prefix/suffix signature.

These checks are not a substitute for complete format/malware analysis.

## Local upload storage

Uploads use a UUID dataset ID and are stored in `backend/uploads` under a UUID plus the approved extension. The original filename is registry metadata, not the storage path.

Local write failure marks local upload failed and registry registration behavior remains partial/registered according to the service flow.

## Databricks Volume upload

When both `DATABRICKS_HOST` and `DATABRICKS_TOKEN` are configured, the service attempts:

1. Create `/Volumes/workspace/default/my_dataset/uploads/<datasetId>`.
2. HEAD the directory.
3. Upload `<datasetId><extension>` through the Databricks Files API.
4. HEAD the file and verify status/content length.

Cloud or verification failure is returned as partial upload status and does not imply execution readiness.

## Registry metadata

The public upload status includes dataset ID/file ID, filename, format, size, local/cloud/verification/registration statuses, preparation status, execution-ready flags, and checksum.

Internal local/cloud paths are not included in public dataset records.

## Validation

Existing dataset validation uses the Databricks Files API and SQL Warehouse:

- the fixed prepared-data directory must contain root Parquet files;
- file metadata is recorded;
- required schema/columns and types are checked;
- a SQL `read_files` statement is submitted;
- validation is persisted if successful.

Validation failures and Databricks API failures do not become successful states.

## Preparation request

`POST /api/datasets/:id/prepare` enters the preparation control plane. `GET /api/datasets/:id/preparation` reads state.

The implemented preparation mechanism does not perform safe Databricks preparation. It persists a blocked state and returns 503 when requested. Active/phases are converted to `recovery_required` by status reads.

## Execution readiness

A dataset is not execution-ready merely because:

- local upload succeeded;
- registry persistence succeeded;
- Databricks staging succeeded;
- cloud HEAD verification succeeded.

Existing dataset tasks require preparation status to be `completed`, `executionReady=true`, and no recovery requirement. The current preparation implementation cannot establish that successful state.

## Failure and recovery states

Preparation states include blocked and recovery-required behavior; unknown states must not become successful. Restart while an active preparing/staging/activating phase is observed becomes `recovery_required`.

