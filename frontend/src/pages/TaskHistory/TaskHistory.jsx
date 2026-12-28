import { useEffect, useMemo, useState } from 'react'
import { demoApi } from '../../services/demoApi'
import './TaskHistory.css'

const operationLabels = {
  classification: 'Classification using Logistic Regression',
  kmeans: 'Customer Segmentation using K-Means',
  fpgrowth: 'Association Rule Mining using FP-Growth',
  monthly_sales: 'Monthly Sales Analysis',
}

const statusLabels = {
  pending: 'Pending',
  running: 'Running',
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

function TaskHistory({ onNavigate, onTaskSelect, demoMode }) {
  const [tasks, setTasks] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState(null)

  useEffect(() => {
    const controller = new AbortController()

    const fetchTasks = async () => {
      try {
        let result
        if (demoMode) {
          result = await demoApi.tasks()
        } else {
          const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
          const statusQuery =
            statusFilter === 'All' ? '' : `?status=${statusFilter.toLowerCase()}`
          const response = await fetch(`${apiUrl}/api/tasks${statusQuery}`, {
            signal: controller.signal,
          })
          result = await response.json()
          if (!response.ok) {
            throw new Error(result.error || 'Unable to retrieve task history.')
          }
        }

        setTasks(result)
        setErrorMessage(null)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setErrorMessage(error.message || 'Unable to retrieve task history.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    fetchTasks()
    return () => controller.abort()
  }, [statusFilter, demoMode])

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()

    return tasks.filter((task) => {
      const filename = demoMode
        ? 'Sample Retail Dataset'
        : (task.file_name || task.filename || task.dataset_id || '')
      const searchableText =
        `${task.task_id} ${task.file_id} ${filename}`.toLowerCase()
      const matchesStatus =
        statusFilter === 'All' ||
        task.status?.toLowerCase() === statusFilter.toLowerCase()
      return matchesStatus && (!query || searchableText.includes(query))
    })
  }, [tasks, searchQuery, statusFilter, demoMode])

  const changeStatusFilter = (value) => {
    setStatusFilter(value)
    setLoading(true)
  }

  const viewDetails = (taskId) => {
    onTaskSelect?.(taskId)
    onNavigate?.('status')
  }

  return (
    <section className="history-page">
      <h1 className="page-heading">Task History</h1>
      <p className="page-description">
        View and manage your previous processing tasks.
      </p>

      <div className="history-controls">
        <label className="search-field">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search task ID or filename"
          />
        </label>
        <label className="status-filter">
          <span>Status</span>
          <select
            value={statusFilter}
            onChange={(event) => changeStatusFilter(event.target.value)}
          >
            <option>All</option>
            <option>Pending</option>
            <option>Running</option>
            <option>Completed</option>
            <option>Failed</option>
            <option>Unknown</option>
            <option>Blocked</option>
          </select>
        </label>
      </div>

      {loading ? (
        <p role="status">Loading task history...</p>
      ) : errorMessage ? (
        <p className="history-error" role="alert">{errorMessage}</p>
      ) : filteredTasks.length > 0 ? (
        <div className="card history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Task ID</th>
                <th>File</th>
                <th>Operations</th>
                <th>Status</th>
                <th>Created</th>
                <th>Start Time</th>
                <th>End Time</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredTasks.map((task) => (
                <tr key={task.task_id}>
                  <td>
                    <strong>{task.task_id.replace(/^demo-/, '')}</strong>
                  </td>
                  <td>{demoMode ? 'Sample Retail Dataset' : (task.file_name || task.filename || task.file_id)}</td>
                  <td>
                    <div className="operation-list">
                      {task.operations.map((operation) => (
                        <span key={operation}>
                          {operationLabels[operation] || operation}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className={`status-badge ${task.status}`}>
                      {statusLabels[task.status] || task.status}
                    </span>
                  </td>
                  <td>{formatTime(task.created_at)}</td>
                  <td>{formatTime(task.start_time)}</td>
                  <td>{formatTime(task.end_time)}</td>
                  <td>
                    <button
                      className="view-button"
                      type="button"
                      onClick={() => viewDetails(task.task_id)}
                    >
                      View Details
                    </button>
                    <button
                      className="view-button"
                      type="button"
                      onClick={() => {
                        onTaskSelect?.(task.task_id)
                        onNavigate?.('results')
                      }}
                    >
                      View Results
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card empty-state">
          <div className="empty-icon" aria-hidden="true">⌕</div>
          <h2>No tasks found</h2>
          <p>There are no saved tasks matching this view.</p>
        </div>
      )}
    </section>
  )
}

export default TaskHistory
