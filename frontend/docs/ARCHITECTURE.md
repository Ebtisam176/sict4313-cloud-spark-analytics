# CloudFlow Architecture

## High-level architecture

```mermaid
flowchart LR
    UI[React frontend] -->|HTTP JSON / multipart| API[Express API]
    API --> Upload[Upload and registry services]
    API --> Prep[Preparation and validation services]
    API --> Tasks[Task services and executor]
    API --> Results[Result services]
    Upload --> Local[(Local uploads JSON registry)]
    Prep --> LocalState[(JSON state/repositories)]
    Tasks --> TaskJSON[(tasks.json)]
    Tasks --> Lock[(execution-lock.json)]
    Results --> ResultJSON[(task-results.json)]
    Upload -->|Files API| DB[Databricks workspace]
    Prep -->|SQL / Files API| DB
    Tasks -->|Jobs API| DB
    Results -.->|No supported production adapter| DB
```

## Frontend/backend communication

The frontend uses `VITE_API_URL` or `http://localhost:5000`, direct `fetch` calls, JSON bodies, and multipart upload. It does not contain Databricks credentials in the inspected implementation. Backend responses and status codes remain authoritative.

Main frontend pages:

- Upload
- Operations
- Task Status
- Task History
- Results

Navigation is in-memory React state rather than URL routes.

## Application layers

### Frontend

- Page components call backend endpoints directly.
- State is component/local React state.
- Task status polling uses a five-second interval with an in-flight guard.
- Downloads navigate through the backend download URL.

### Express backend

- Routes map HTTP paths to controllers or service functions.
- Controllers format responses.
- Middleware validates multipart upload files.
- Services implement domain behavior.
- Repositories persist JSON state.

## Important services

- `uploadService`: integrity, registry, local save, Databricks staging.
- `datasetRegistryService`: dataset JSON registry and public records.
- `datasetPreparationService`: preparation control plane; currently blocked.
- `datasetValidationService`: existing prepared-data validation.
- `taskService`: task creation and retrieval gates.
- `taskExecutorService`: execution and sequential operation state.
- `executionLockService`: local shared execution lock.
- `taskRepository`, `taskResultRepository`: JSON persistence.
- `resultService`: task result metadata/download restrictions.
- `databricksClientService`, `databricksVolumeService`, `databricksSqlService`: Databricks API boundaries.

## Dataset lifecycle

1. An uploaded file passes Multer extension/MIME checks and service integrity checks.
2. A UUID dataset ID is created and registry state is persisted.
3. Local storage is attempted.
4. If Databricks is configured, a Volume directory/upload/HEAD verification flow is attempted.
5. Upload success does not mean execution-ready.
6. Existing datasets require separate preparation and validation gates.

Newly uploaded datasets are not safely switched to the fixed prepared-data execution root.

## Task lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Running: start
    Running --> Running: operation transitions
    Running --> Completed: all operations successful
    Running --> Failed: operation failure
    Running --> Blocked: lock/restriction/reconciliation
    Pending --> Blocked: preparation/execution gate
    Running --> Unknown: uncertain state
```

Task statuses are persisted with per-operation states. Supported operations:

- `classification`
- `kmeans`
- `fpgrowth`
- `monthly_sales`

## Execution sequence

The executor is intended to submit only one operation at a time. Subsequent operations wait until the active operation reaches a terminal state. Submission keys/state prevent a known pending submission from being resubmitted. Real execution is additionally gated by `DATABRICKS_EXECUTION_ENABLED=true` and other preparation/execution conditions.

## Databricks boundaries

- Volume Files API: upload and verification.
- SQL API: existing dataset/warehouse validation.
- Jobs API: job lookup and run-now/polling support.
- No real run was performed for this documentation or verified test campaign.

The fixed input for the protected scripts is `/Volumes/workspace/default/my_dataset/prepared_data`. The application must not modify that original dataset or the scripts.

## Result isolation architecture

Task result metadata is associated with `taskId` and `operationName`. Fixed-output listing is blocked; a supported task-specific snapshot adapter is required before results can be available. The current production snapshot adapter is unavailable.

## Persistence

- JSON files under `backend/data/`.
- Local uploads under `backend/uploads/`.
- In-process write queues serialize writes in one Node process.
- Atomic temporary-file rename is used for many repositories, but crash and cross-process edge cases remain.
- The execution lock is a JSON file and is not a distributed lock.
- Multi-process/multi-instance correctness is not guaranteed.

## Design decisions and limitations

- Backend gates are considered authoritative over frontend controls.
- Unknown/recovery states fail closed rather than becoming successful.
- Uploaded datasets are never claimed execution-ready merely because upload/registry/cloud staging succeeded.
- No authentication or authorization/user ownership model was found.
- No claim of production readiness is made.

