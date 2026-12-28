# CloudFlow API

The backend base URL defaults to `http://localhost:5000`. All routes below are mounted under `/api` except where noted. Responses are JSON unless a download is returned.

## `GET /api/health`

Purpose: liveness response.

Response:

```json
{
  "message": "CloudFlow API is running!",
  "status": "success"
}
```

Status: operational.

## `POST /api/upload`

Purpose: upload CSV, JSON, or Parquet multipart file.

Request: `multipart/form-data`, field `file`.

Validation:

- extension `.csv`, `.json`, or `.parquet`;
- compatible MIME type;
- configured maximum upload size, default 50 MB;
- non-empty content and format integrity;
- CSV header plus one row;
- valid JSON;
- Parquet signature.

Success/partial status: normally `201` with public dataset status:

- `datasetId`
- `file_id`
- `file_name`
- `file_format`
- `file_size`
- `upload_status`
- `local_upload_status`
- `databricks_upload_status`
- `databricks_verification_status`
- `dataset_registration_status`
- `validation_status`
- `databricks_execution_eligible`
- `execution_ready`
- `preparation_status`
- `preparation_error`
- `databricks_error`
- `checksum_sha256`

Important codes: `NO_FILE_SELECTED`, `UNSUPPORTED_FILE_FORMAT`, `UNSUPPORTED_MIME_TYPE`, `FILE_SIZE_EXCEEDED`, `INVALID_DATASET_INTEGRITY`.

Status: implemented/partially operational; Databricks staging depends on configuration and cloud availability.

## `GET /api/datasets`

Purpose: list public dataset registry records.

Response:

```json
{
  "datasets": []
}
```

Internal local/cloud storage paths are removed from public records.

Status: operational.

## `GET /api/datasets/:id`

Purpose: retrieve public dataset record.

Unknown ID: `404` with `DATASET_NOT_FOUND`.

Status: operational.

## `POST /api/datasets/:id/prepare`

Purpose: request preparation for a dataset.

Current response:

- 503 preparation-not-implemented error with `preparation` state;
- 409 for an existing execution lock;
- 404 for unknown dataset.

Successful 200 with `{ "status": "blocked" }` is not the normal implemented control-plane result and must not be interpreted as preparation success.

Status: blocked/implemented control plane, safe preparation unavailable.

## `GET /api/datasets/:id/preparation`

Purpose: retrieve persisted preparation state.

Unknown: `404` `DATASET_PREPARATION_NOT_FOUND`.

If an active preparing/staging/activating state is read, it is converted to `recovery_required`.

Status: operational as status control plane; successful preparation unavailable.

## `POST /api/databricks/datasets/existing/validate`

Purpose: validate the existing fixed prepared-data dataset.

Success response:

```json
{
  "status": "validated",
  "volume_path": "/Volumes/workspace/default/my_dataset"
}
```

Actual response can be affected by warehouse/files/SQL configuration and permissions.

Status: implemented but cloud/configuration dependent.

## `GET /api/databricks/connection-test`

Purpose: test configured Databricks job lookup using the default classification job configuration.

Success fields:

- `status`
- `message`
- `job_id`
- `job_name`

Status: partially/configuration-dependent; performs a Databricks API request and is not a real execution test.

## `POST /api/tasks`

Purpose: create a task.

Existing-dataset body:

```json
{
  "dataset_source": "existing",
  "databricks_volume_path": "/Volumes/workspace/default/my_dataset",
  "operations": ["classification"]
}
```

Upload-dataset body:

```json
{
  "dataset_source": "upload",
  "file_id": "<dataset id>",
  "operations": ["classification"]
}
```

Supported operations: `classification`, `kmeans`, `fpgrowth`, `monthly_sales`.

The task response contains task lifecycle fields including:

- `task_id`
- `file_id`
- `dataset_source`
- `operations`
- `status`
- `created_at`
- `start_time`
- `end_time`
- `error_message`
- `result_path`
- `databricks_volume_path`
- `databricks_volume_confirmed`
- `databricks_dataset_validated`
- `databricks_dataset_identity`
- `operation_states`

Important errors include missing operations, unsupported operations, missing/invalid file, unprepared existing dataset, fixed path mismatch, and uploaded dataset not ready.

Status: operational for validation/gates; existing successful preparation and real execution are unavailable, and upload source creation is blocked.

## `POST /api/tasks/:id/start`

Purpose: start or continue an existing task.

Returns `202` task state on success. Real execution disabled or preparation/execution gates can produce 503/409.

Status: implemented, real execution disabled unless separately configured and other restrictions pass.

## `GET /api/tasks`

Purpose: list tasks, optionally filtered by `status` query parameter.

Accepted filters: `pending`, `running`, `completed`, `failed`, `unknown`, `blocked`.

Response: task array sorted newest created time first.

Status: operational.

## `GET /api/tasks/:id`

Purpose: retrieve and refresh task state.

Unknown/invalid task IDs return appropriate 404/400 errors.

Status: operational/polling.

## `GET /api/tasks/:id/results`

Purpose: retrieve task-scoped operation result metadata.

Response fields include:

- `task_id`
- `status`
- `result_status`
- `result_path`
- `available_results`
- `operation_results`

Status: metadata operational; verified available results depend on a snapshot mechanism.

## `GET /api/tasks/:id/results/:operation`

Purpose: retrieve one operation result record.

Missing records return an unavailable/not-verified record rather than claiming success.

Status: metadata operational; snapshot availability restricted.

## `GET /api/tasks/:id/download?format=csv|json`

Purpose: download a verified task-specific result file.

Returns a file attachment for an allowed format. Blocked cases include:

- unsupported format;
- no verified snapshot;
- task not completed;
- missing/unapproved result path;
- missing requested file.

Status: blocked unless a verified task-specific snapshot and completed local result path exist.

## Common error shape

The central error middleware returns:

```json
{
  "error": "Human-readable message.",
  "code": "ERROR_CODE"
}
```

Malformed JSON and oversized request bodies have specific `INVALID_JSON` and `REQUEST_BODY_TOO_LARGE` responses. Multer and upload errors use upload codes.

