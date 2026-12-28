const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function source(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("Stage 2 Prompt 8: frontend API endpoint and payload contracts are present", () => {
  const app = source("src/App.jsx");
  const upload = source("src/pages/Upload/Upload.jsx");
  const operations = source("src/pages/Operations/Operations.jsx");
  const status = source("src/pages/TaskStatus/TaskStatus.jsx");
  const history = source("src/pages/TaskHistory/TaskHistory.jsx");
  const results = source("src/pages/Results/Results.jsx");

  for (const page of ["Upload", "Operations", "TaskStatus", "TaskHistory", "Results"]) {
    assert.match(app, new RegExp(page));
  }
  assert.match(upload, /\/api\/upload/);
  assert.match(upload, /formData\.append\('file'/);
  assert.match(operations, /\/api\/datasets\/original_dataset\/prepare/);
  assert.match(operations, /\/api\/databricks\/datasets\/existing\/validate/);
  assert.match(operations, /\/api\/tasks/);
  assert.match(operations, /dataset_source:/);
  assert.match(operations, /databricks_volume_path:/);
  assert.match(status, /\/api\/tasks\/\$\{taskId\}/);
  assert.match(status, /setInterval\(fetchTask, 5000\)/);
  assert.match(history, /\/api\/tasks\$\{statusQuery\}/);
  assert.match(results, /\/api\/tasks\/\$\{taskId\}\/results/);
  assert.match(results, /download\?format=/);
});

test("Stage 2 Prompt 8: frontend has loading, error, empty/blocked, and disabled download states", () => {
  const upload = source("src/pages/Upload/Upload.jsx");
  const operations = source("src/pages/Operations/Operations.jsx");
  const status = source("src/pages/TaskStatus/TaskStatus.jsx");
  const history = source("src/pages/TaskHistory/TaskHistory.jsx");
  const results = source("src/pages/Results/Results.jsx");

  assert.match(upload, /isUploading \? 'Uploading\.\.\.'/);
  assert.match(upload, /role=\{message\.type === 'error' \? 'alert' : 'status'\}/);
  assert.match(operations, /Dataset preparation is not ready|not ready/);
  assert.match(status, /Loading task information/);
  assert.match(status, /role="alert"/);
  assert.match(status, /No task has been selected/);
  assert.match(history, /Loading task history/);
  assert.match(history, /role="alert"/);
  assert.match(results, /Loading task results/);
  assert.match(results, /Results are unavailable or blocked/);
  assert.match(results, /disabled=\{!availableFormats\.includes\('csv'\)\}/);
  assert.match(results, /disabled=\{!availableFormats\.includes\('json'\)\}/);
  assert.doesNotMatch(results, /DATABRICKS_TOKEN|DATABRICKS_HOST/);
});
