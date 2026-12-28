# CloudFlow - Cloud Data Processing Platform

CloudFlow is a university project for uploading datasets, preparing Databricks processing workflows, creating tasks, monitoring execution, and retrieving task-scoped results.

## Main objectives

- Provide a React interface for dataset upload and operation selection.
- Preserve uploaded datasets locally and attempt Databricks Volume staging/verification.
- Apply backend gates before existing-dataset task creation and execution.
- Execute supported operations sequentially when real execution is enabled.
- Keep task result metadata and snapshots task-specific.

## Technology stack

- Frontend: React 19, JavaScript, Vite.
- Backend: Node.js, Express 5.
- Cloud: Databricks REST APIs, Databricks SQL API, Unity Catalog Managed Volumes.
- Processing: PySpark jobs represented by the four protected Python scripts.
- Persistence: JSON repository files and local filesystem state.

## Key features

- CSV, JSON, and Parquet upload handling.
- Dataset registry and local upload storage.
- Databricks Volume upload and HEAD verification attempts.
- Dataset validation for the existing `/Volumes/workspace/default/my_dataset/prepared_data` dataset.
- Dataset preparation control-plane requests (currently blocked because safe orchestration is unavailable).
- Task creation, status, history, start, result metadata, operation result, and download routes.
- Sequential operation execution support.
- Local execution lock and task-scoped result repository.

These features have differing implementation status; see [Current limitations](#current-limitations).

## Architecture

The React frontend calls the Express API. The backend coordinates JSON repositories, local upload storage, Databricks REST/SQL services, task lifecycle services, and result services.

Detailed architecture:

- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Dataset lifecycle](docs/DATASET_LIFECYCLE.md)
- [Tasks and results](docs/TASKS_AND_RESULTS.md)
- [Databricks integration](docs/DATABRICKS.md)

## Frontend responsibilities

- Upload page: file selection, upload request, and upload-status display.
- Operations page: operation/dataset-source selection, preparation/validation requests, task creation, and task start.
- Task Status: polling selected task status.
- Task History: task listing/filtering and navigation.
- Results: result retrieval and format download controls.

The frontend can present restricted states but cannot bypass backend gates.

## Backend responsibilities

- Route/controller request handling.
- Multer upload validation.
- Dataset registry/public status.
- Local upload storage.
- Databricks Files/SQL/Jobs API services.
- Preparation and validation control.
- Task repository and lifecycle.
- Execution lock.
- Task result repository and download gating.

## Dataset lifecycle

New uploads are locally registered and may be staged to Databricks, but they are not automatically execution-ready. Existing-dataset task creation requires successful preparation state and dataset validation. Preparation is currently blocked in the implemented code.

The fixed prepared-data input is `/Volumes/workspace/default/my_dataset/prepared_data`. The application must not modify the original/fixed dataset.

## Task execution workflow

1. Create a task for a supported operation set.
2. For existing datasets, backend preparation readiness and validation gates must succeed.
3. Start a task.
4. With real execution enabled, the executor can submit operations sequentially and poll run state.
5. Execution and result publication are subject to separate restrictions.

Real execution is disabled unless `DATABRICKS_EXECUTION_ENABLED=true`, and the supported preparation/snapshot mechanisms must still be available.

## Prerequisites

- Node.js and npm.
- Databricks configuration only for cloud-facing, configured integration tests or validation.
- A SQL Warehouse ID for existing dataset SQL validation.
- Job IDs for Databricks job operations when those integrations are configured.

Do not enable real execution for normal local/test use.

## Installation

From the repository root:

```bash
npm install
cd backend
npm install
cd ..
```

## Configuration

Backend variables are listed in [backend/.env.example](backend/.env.example). Frontend `VITE_API_URL` is optional and defaults to `http://localhost:5000`. Root/frontend `.env.example` is also provided for this variable.

Never place backend secrets in frontend environment variables or source code.

## Running

Backend:

```bash
cd backend
npm run dev
# or
npm start
```

Frontend:

```bash
npm run dev
```

Default frontend API URL: `http://localhost:5000`.

## Testing and build

Backend suite:

```bash
cd backend
npm test
```

Frontend static integration contracts:

```bash
npm run test:frontend
```

React production build:

```bash
npm run build
```

Latest verified repository results: 46 backend tests passed, 2 frontend static tests passed, and the React build succeeded. Browser-based end-to-end tests were not executed.

## Current limitations

- Dataset preparation orchestration is not implemented and preparation remains blocked.
- Newly uploaded datasets are not safely staged and switched to the fixed execution input.
- Real Databricks execution is disabled/not relied on for local tests.
- Production task-specific snapshot adaptation is unavailable.
- JSON persistence and local locking are not distributed/multi-instance safe.
- No authentication or authorization/user ownership model was found.
- Mocked Databricks tests are not real cloud integration.
- No real Databricks Job run or Spark operation occurred during documentation/testing.

## Protected Python scripts

The following scripts and fixed input/output paths are not to be modified:

- `backend/databricks/01_classification.py`
- `backend/databricks/02_kmeans.py`
- `backend/databricks/03_fpgrowth.py`
- `backend/databricks/04_monthly_sales.py`

Fixed input: `/Volumes/workspace/default/my_dataset/prepared_data`

