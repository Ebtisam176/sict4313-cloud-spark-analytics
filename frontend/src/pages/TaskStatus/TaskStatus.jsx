import { useEffect, useState } from 'react'
import { demoApi } from '../../services/demoApi'
import './TaskStatus.css'

const operationLabels = {
  classification: 'Classification using Logistic Regression',
  kmeans: 'Customer Segmentation using K-Means',
  fpgrowth: 'Association Rule Mining using FP-Growth',
  monthly_sales: 'Monthly Sales Analysis',
}

const statusLabels = {
  pending: 'Waiting',
  running: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  unknown: 'Unknown',
  blocked: 'Blocked',
}

function formatTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function TaskStatus({ dataset, taskId, demoMode }) {
  const [task, setTask] = useState(null)
  const [loading, setLoading] = useState(Boolean(taskId))
  const [errorMessage, setErrorMessage] = useState(
    taskId ? null : 'No task has been selected.',
  )

  useEffect(() => {
    if (!taskId) return

    let intervalId
    let cancelled = false
    let requestInFlight = false

    const fetchTask = async () => {
      if (requestInFlight) return
      requestInFlight = true
      try {
        let result
        if (demoMode) {
          result = await demoApi.task(taskId)
        } else {
          const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
          const response = await fetch(`${apiUrl}/api/tasks/${taskId}`)
          result = await response.json()
          if (!response.ok) {
            if (response.status === 404) throw new Error('Task not found.')
            throw new Error(result.error || 'Unable to retrieve task information.')
          }
        }

        if (!cancelled) {
          setTask(result)
          setErrorMessage(null)
          setLoading(false)
          if (['completed', 'failed', 'blocked'].includes(result.status) && intervalId) {
            window.clearInterval(intervalId)
          }
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error.message || 'Unable to retrieve task information.')
          setLoading(false)
          if (intervalId) window.clearInterval(intervalId)
        }
      } finally {
        requestInFlight = false
      }
    }

    fetchTask()
    intervalId = demoMode
      ? window.setInterval(fetchTask, 1500)
      : window.setInterval(fetchTask, 5000)

    return () => {
      cancelled = true
      if (intervalId) window.clearInterval(intervalId)
    }
  }, [taskId, demoMode])

  if (loading) {
    return (
      <section className="task-status-page">
        <h1 className="page-heading">Task Status</h1>
        <p className="page-description">Monitor your cloud processing tasks.</p>
        <p role="status">Loading task information...</p>
      </section>
    )
  }

  if (errorMessage) {
    return (
      <section className="task-status-page">
        <h1 className="page-heading">Task Status</h1>
        <p className="page-description">Monitor your cloud processing tasks.</p>
        <p className="task-error" role="alert">{errorMessage}</p>
      </section>
    )
  }

  const status = task?.status || 'pending'
  const statusLabel = statusLabels[status] || status

  return (
    <section className="task-status-page">
      <h1 className="page-heading">Task Status</h1>
      <p className="page-description">Monitor your cloud processing tasks.</p>

      <div className="card task-card">
        <div className="task-card-header">
          <div>
            <span className="task-id">{task.task_id.replace(/^demo-/, '')}</span>
            <h2>Dataset Processing</h2>
          </div>
          <span className={`status-badge ${status}`}>{statusLabel}</span>
        </div>

        <div className="task-details">
          <div className="task-detail">
            <span>Dataset</span>
            <strong>{demoMode ? 'Sample Retail Dataset' : dataset?.name || 'No dataset selected'}</strong>
          </div>
          <div className="task-detail">
            <span>Selected operations</span>
            <strong>
              {task.operations.map((operation) => operationLabels[operation] || operation).join(', ')}
            </strong>
          </div>
          <div className="task-detail">
            <span>Creation time</span>
            <strong>{formatTime(task.created_at)}</strong>
          </div>
          <div className="task-detail">
            <span>Start time</span>
            <strong>{formatTime(task.start_time)}</strong>
          </div>
          <div className="task-detail">
            <span>End time</span>
            <strong>{formatTime(task.end_time)}</strong>
          </div>
        </div>

        {Array.isArray(task.operation_states) && task.operation_states.length > 0 && (
          <div className="operation-statuses">
            <span>Operation statuses</span>
            <div className="operation-status-list">
              {task.operation_states.map((operation) => (
                <div className="operation-status-row" key={operation.operation}>
                  <strong>{operationLabels[operation.operation] || operation.operation}</strong>
                  <span className={`status-badge ${operation.status || 'unknown'}`}>
                    {statusLabels[operation.status] || operation.status || 'Unknown'}
                  </span>
                  {operation.error_information && (
                    <small>{operation.error_information}</small>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {task.error_message && (
          <div className="task-error" role="alert">
            <strong>Task failed</strong>
            <p>{task.error_message}</p>
          </div>
        )}

        <div className="task-info">
          <span aria-hidden="true">i</span>
          <p>Task status is loaded from the saved task record.</p>
        </div>
      </div>
    </section>
  )
}

export default TaskStatus
