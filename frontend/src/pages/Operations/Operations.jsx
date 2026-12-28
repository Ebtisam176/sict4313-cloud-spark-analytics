import { useEffect, useState } from 'react'
import { demoApi } from '../../services/demoApi'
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
  demoMode,
}) {
  const [message, setMessage] = useState(null)
  const [datasetSource, setDatasetSource] = useState("existing")
  const [executionConfirmed, setExecutionConfirmed] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [validationStatus, setValidationStatus] = useState(
    datasetSource === "existing" ? "not_checked" : "not_required",
  )
  const [demoDatasets, setDemoDatasets] = useState([])
  const [demoDatasetId, setDemoDatasetId] = useState('')

  useEffect(() => {
    if (!demoMode) return
    let cancelled = false
    demoApi.datasets()
      .then((result) => {
        if (cancelled) return
        const datasets = result.datasets || []
        setDemoDatasets(datasets)
        if (datasets.length > 0) setDemoDatasetId(datasets[0].dataset_id)
      })
      .catch((error) => setMessage({ type: 'error', text: error.message }))
    return () => { cancelled = true }
  }, [demoMode])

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

    if (demoMode) {
      if (!demoDatasetId) {
        setMessage({ type: 'error', text: 'Load or select a sample retail dataset.' })
        return
      }
      try {
        setIsSubmitting(true)
        const task = await demoApi.createTask(demoDatasetId, selectedOperationIds)
        onTaskCreated?.(task.task_id)
        await demoApi.startTask(task.task_id)
        setMessage({ type: 'success', text: `Analysis task started. Task ID: ${task.task_id}` })
        window.setTimeout(() => onNavigate?.('status'), 300)
      } catch (error) {
        setMessage({ type: 'error', text: error.message || 'Unable to create analysis task.' })
      } finally {
        setIsSubmitting(false)
      }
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

      {demoMode ? (
        <>
          <div className="dataset-summary">
            <span className="dataset-icon" aria-hidden="true">CSV</span>
            <div>
              <small>Sample dataset</small>
              {demoDatasets.map((item) => (
                <label key={item.dataset_id}>
                  <input
                    type="radio"
                    name="demo-dataset"
                    checked={demoDatasetId === item.dataset_id}
                    onChange={() => setDemoDatasetId(item.dataset_id)}
                  />
                  Sample Retail Dataset
                </label>
              ))}
            </div>
          </div>
          {demoDatasets.length === 0 && (
            <p className="operations-message" role="status">No sample datasets loaded. Load the sample from Upload File.</p>
          )}
        </>
      ) : (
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
      )}

      {!demoMode && <fieldset className="dataset-source">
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
      </fieldset>}

      {!demoMode && datasetSource === "existing" && (
        <p className={`operations-message ${validationStatus === "failed" ? "error" : ""}`} role="status">
          Dataset validation: {
            validationStatus === "checking" ? "checking..." :
            validationStatus === "validated" ? "validated" :
            validationStatus === "failed" ? "failed" :
            "not checked"
          }
        </p>
      )}

      {!demoMode && datasetSource === "existing" && validationStatus !== "validated" && (
        <p className="operations-message" role="status">
          Task creation and execution remain blocked until Backend dataset validation succeeds.
        </p>
      )}

      {!demoMode && datasetSource === "upload" && (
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

      {!demoMode && <label className="execution-confirmation">
        <input
          type="checkbox"
          checked={executionConfirmed}
          onChange={(event) => setExecutionConfirmed(event.target.checked)}
        />
        Confirm Databricks analysis start
      </label>}

      <div className="actions-row">
        <button
          className="primary-button"
          type="button"
          onClick={runAnalysis}
          disabled={isSubmitting || (!demoMode && (datasetSource === "upload" ||
            validationStatus !== "validated"))}
        >
          {isSubmitting ? "Creating Task..." : "Run Analysis"}
        </button>
      </div>
    </section>
  )
}

export default Operations
