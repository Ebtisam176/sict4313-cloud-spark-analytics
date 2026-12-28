import { useState } from 'react'
import './Operations.css'

const operations = [
  {
    id: 'classification',
    name: 'Classification using Logistic Regression',
    description: 'Predict values or classify data using supervised learning.',
    icon: '↗',
  },
  {
    id: 'kmeans',
    name: 'Customer Segmentation using K-Means',
    description: 'Group similar data points into clusters.',
    icon: '◎',
  },
  {
    id: 'fpgrowth',
    name: 'Association Rule Mining using FP-Growth',
    description: 'Discover frequently occurring item combinations and rules.',
    icon: '⌁',
  },
  {
    id: 'monthly_sales',
    name: 'Monthly Sales Analysis',
    description: 'Summarize sales performance by month.',
    icon: '▦',
  },
]

function Operations({
  dataset,
  selectedOperationIds,
  onSelectedOperationsChange,
  onTaskCreated,
  onNavigate,
}) {
  const [message, setMessage] = useState(null)
  const [datasetSource, setDatasetSource] = useState("existing")
  const [executionConfirmed, setExecutionConfirmed] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [validationStatus, setValidationStatus] = useState(
    datasetSource === "existing" ? "not_checked" : "not_required",
  )

  const requirePreparedDataset = async () => {
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
    const response = await fetch(`${apiUrl}/api/datasets/original_dataset/prepare`, {
      method: "POST",
    })
    const result = await response.json()
    if (response.ok) return true
    setValidationStatus("failed")
    setMessage({
      type: "error",
      text: result.error || "Dataset preparation is not ready.",
    })
    return false
  }

  const validateExistingDataset = async () => {
    setValidationStatus("checking")
    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
      const response = await fetch(
        `${apiUrl}/api/databricks/datasets/existing/validate`,
        { method: "POST" },
      )
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || "Backend dataset validation failed.")
      }
      setValidationStatus("validated")
      return true
    } catch (error) {
      setValidationStatus("failed")
      setMessage({ type: "error", text: error.message })
      return false
    }
  }

  const toggleOperation = (operationId) => {
    onSelectedOperationsChange((current) =>
      current.includes(operationId)
        ? current.filter((id) => id !== operationId)
        : [...current, operationId],
    )
    setMessage(null)
  }

  const runAnalysis = async () => {
    if (selectedOperationIds.length === 0) {
      setMessage({ type: 'error', text: 'Please select at least one operation.' })
      return
    }

    if (datasetSource === "upload" && !dataset?.file_id) {
      setMessage({
        type: 'error',
        text: 'No uploaded file found. Upload a file before creating a task.',
      })
      return
    }
    if (!executionConfirmed) {
      setMessage({
        type: 'error',
        text: 'Confirm that you want to start Databricks analysis.',
      })
      return
    }
    if (datasetSource === "existing") {
      const prepared = await requirePreparedDataset()
      if (!prepared) return
      const validated = await validateExistingDataset()
      if (!validated) return
    } else {
      setMessage({
        type: "error",
        text: "New uploaded datasets are blocked until upload staging is implemented.",
      })
      return
    }

    try {
      setIsSubmitting(true)
      const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
      const taskRequest = {
        dataset_source: datasetSource,
        operations: selectedOperationIds,
        ...(datasetSource === "upload"
          ? { file_id: dataset.file_id }
          : {
              databricks_volume_path: "/Volumes/workspace/default/my_dataset",
            }),
      }
      const response = await fetch(`${apiUrl}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(taskRequest),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Unable to create task.')
      }

      setMessage({
        type: 'success',
        text: `Task created successfully. Task ID: ${result.task_id}`,
      })
      onTaskCreated?.(result.task_id)
      const startResponse = await fetch(`${apiUrl}/api/tasks/${result.task_id}/start`, {
        method: 'POST',
      })
      const startResult = await startResponse.json()
      if (!startResponse.ok) {
        throw new Error(startResult.error || "Task was created but could not be started.")
      }
      window.setTimeout(() => onNavigate?.('status'), 600)
    } catch (error) {
      setMessage({
        type: 'error',
        text: error.message || 'Unable to create task.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="operations-page">
      <h1 className="page-heading">Select Operations</h1>
      <p className="page-description">Choose the analysis tasks you want to run.</p>

      <div className="dataset-summary">
        <span className="dataset-icon" aria-hidden="true">CSV</span>
        <div>
          <small>Dataset source</small>
          <strong>
            {datasetSource === "existing"
              ? "/Volumes/workspace/default/my_dataset"
              : dataset?.name || "No uploaded dataset selected"}
          </strong>
        </div>
      </div>

      <fieldset className="dataset-source">
        <legend>Dataset source</legend>
        <label>
          <input
            type="radio"
            checked={datasetSource === "existing"}
            onChange={() => {
              setDatasetSource("existing")
              setValidationStatus("not_checked")
            }}
          />
          Existing Databricks dataset
        </label>
        <label>
          <input
            type="radio"
            checked={datasetSource === "upload"}
            onChange={() => {
              setDatasetSource("upload")
              setValidationStatus("not_required")
            }}
          />
          Newly uploaded dataset
        </label>
      </fieldset>

      {datasetSource === "existing" && (
        <p className={`operations-message ${validationStatus === "failed" ? "error" : ""}`} role="status">
          Dataset validation: {
            validationStatus === "checking" ? "checking..." :
            validationStatus === "validated" ? "validated" :
            validationStatus === "failed" ? "failed" :
            "not checked"
          }
        </p>
      )}

      {datasetSource === "existing" && validationStatus !== "validated" && (
        <p className="operations-message" role="status">
          Task creation and execution remain blocked until Backend dataset validation succeeds.
        </p>
      )}

      {datasetSource === "upload" && (
        <p className="operations-message error" role="alert">
          Newly uploaded datasets are not executable until preparation, schema validation, and safe fixed-root staging are implemented.
          Preparation status: blocked/not implemented.
        </p>
      )}

      {selectedOperationIds.length > 0 && (
        <div className="dataset-summary">
          <div>
            <small>Selected operations</small>
            <strong>
              {operations
                .filter((operation) => selectedOperationIds.includes(operation.id))
                .map((operation) => operation.name)
                .join(", ")}
            </strong>
          </div>
        </div>
      )}

      <div className="operations-grid">
        {operations.map((operation) => {
          const selected = selectedOperationIds.includes(operation.id)

          return (
            <label
              className={`card operation-card${selected ? ' selected' : ''}`}
              key={operation.id}
            >
              <input
                type="checkbox"
                checked={selected}
                onChange={() => toggleOperation(operation.id)}
              />
              <span className="operation-icon" aria-hidden="true">
                {operation.icon}
              </span>
              <span className="operation-copy">
                <strong>{operation.name}</strong>
                <small>{operation.description}</small>
              </span>
            </label>
          )
        })}
      </div>

      {message && (
        <p className={`operations-message ${message.type}`} role="status">
          {message.text}
        </p>
      )}

      <label className="execution-confirmation">
        <input
          type="checkbox"
          checked={executionConfirmed}
          onChange={(event) => setExecutionConfirmed(event.target.checked)}
        />
        Confirm Databricks analysis start
      </label>

      <div className="actions-row">
        <button
          className="primary-button"
          type="button"
          onClick={runAnalysis}
          disabled={isSubmitting || datasetSource === "upload" ||
            validationStatus !== "validated"}
        >
          {isSubmitting ? "Creating Task..." : "Run Analysis"}
        </button>
      </div>
    </section>
  )
}

export default Operations
