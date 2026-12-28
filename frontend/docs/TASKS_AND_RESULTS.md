# Tasks and Results

## Task creation

Supported operations:

- `classification`
- `kmeans`
- `fpgrowth`
- `monthly_sales`

Existing dataset task creation requires:

- approved fixed Volume path;
- successful preparation state;
- successful existing-dataset validation.

Upload-source task creation rejects newly uploaded datasets as not safely staged/execution-ready.

Task creation is persisted in `backend/data/tasks.json`.

## Task statuses

The task API recognizes:

- `pending`
- `running`
- `completed`
- `failed`
- `unknown`
- `blocked`

Per-operation states include pending/running/completed/failed/unknown and similar executor states.

## Sequential execution

The executor starts only one operation at a time. The next operation is not started until the active operation reaches the appropriate terminal state. Operation runs are polled and persisted.

Real execution additionally requires `DATABRICKS_EXECUTION_ENABLED=true`, but enabling that variable alone does not make unavailable preparation or snapshot mechanisms operational.

## Duplicate submission protections

The executor uses submission keys/state to avoid resubmitting a submission that is known pending or uncertain. Repeated task start requests may be treated according to current persisted task/operation state.

Duplicate task submissions at the create-task API are not given an application idempotency key.

## Execution locks

`backend/data/execution-lock.json` implements a local filesystem lock intended to protect a shared fixed Volume transaction. The lock can be same-task idempotent and terminal-task recovery can release it.

This is not distributed or multi-instance locking.

## Restart and recovery

Missing run IDs, submission responses without run IDs, unknown run states, and backend restart states are fail-safe:

- unknown states are not treated as success;
- in-process pending/unknown lock states are retained/recovery-limited;
- preparation active phases become recovery-required.

## Task-scoped result metadata

Result records are associated with `taskId` and `operationName` in `task-results.json`. Task result retrieval includes operation metadata and availability.

Task/operation lookup is scoped, but this is not authentication or user-level authorization.

## Snapshot verification

A snapshot is not available unless a supported task-specific snapshot mechanism:

- proves source identity/run identity;
- maps to task and operation;
- completes snapshot copy;
- verifies output;
- records task-scoped metadata.

Missing, empty, stale, mismatched-run, restart/in-progress, and failed states remain unavailable or require reconciliation.

## Download restrictions

Downloads require:

- supported `csv` or `json` format;
- verified task-scoped snapshot metadata;
- completed task state;
- an existing result file within the approved result root.

The frontend does not bypass these checks.

## Production snapshot status

The supported production snapshot adapter is unavailable. Mocked verified snapshots are test constructs only and must not be described as real Databricks result snapshots.

