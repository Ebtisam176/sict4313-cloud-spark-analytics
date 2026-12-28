import { useState } from 'react'
import './TaskStatus.css'

const taskSamples = {
  pending: {
    id: 'TASK-2051',
    operations: ['Association Rule Mining using FP-Growth'],
    status: 'Pending',
    startTime: '—',
    endTime: '—',
  },
  running: {
    id: 'TASK-2050',
    operations: ['Customer Segmentation using K-Means', 'Association Rule Mining using FP-Growth'],
    status: 'Running',
    startTime: 'Today, 10:24 AM',
    endTime: '—',
  },
  completed: {
    id: 'TASK-2049',
    operations: ['Classification using Logistic Regression', 'Monthly Sales Analysis'],
    status: 'Completed',
    startTime: 'Today, 9:48 AM',
    endTime: 'Today, 9:53 AM',
  },
  failed: {
    id: 'TASK-2048',
    operations: ['Classification using Logistic Regression'],
    status: 'Failed',
    startTime: 'Yesterday, 4:12 PM',
    endTime: 'Yesterday, 4:14 PM',
  },
}

function TaskStatus({ dataset, selectedOperations }) {
  const [statusKey, setStatusKey] = useState('running')
  const task = {
    ...taskSamples[statusKey],
    operations:
      selectedOperations.length > 0
        ? selectedOperations
        : taskSamples[statusKey].operations,
  }

  return (
    <section className="task-status-page">
      <h1 className="page-heading">Task Status</h1>
      <p className="page-description">Monitor your cloud processing tasks.</p>

      <div className="status-preview">
        <label htmlFor="status-preview-select">Preview task status</label>
        <select
          id="status-preview-select"
          value={statusKey}
          onChange={(event) => setStatusKey(event.target.value)}
        >
          <option value="pending">Pending</option>
          <option value="running">Running</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      <div className="card task-card">
        <div className="task-card-header">
          <div>
            <span className="task-id">{task.id}</span>
            <h2>Student Records Processing</h2>
          </div>
          <span className={`status-badge ${task.status.toLowerCase()}`}>
            {task.status}
          </span>
        </div>

        <div className="task-details">
          <div className="task-detail">
            <span>Dataset</span>
            <strong>{dataset?.name || 'No dataset selected'}</strong>
          </div>
          <div className="task-detail">
            <span>Selected operations</span>
            <strong>{task.operations.join(', ')}</strong>
          </div>
          <div className="task-detail">
            <span>Start time</span>
            <strong>{task.startTime}</strong>
          </div>
          <div className="task-detail">
            <span>End time</span>
            <strong>{task.endTime}</strong>
          </div>
        </div>

        {task.status === 'Running' && (
          <div className="running-progress" aria-label="Task is running">
            <div className="progress-label">
              <span>Task is running</span>
              <small>Progress updates will appear here</small>
            </div>
            <div className="progress-track">
              <div className="progress-bar" />
            </div>
          </div>
        )}

        {task.status === 'Failed' && (
          <div className="task-error" role="alert">
            <strong>Task failed</strong>
            <p>
              The analysis could not be completed because the dataset contains
              missing values in a required numerical column.
            </p>
          </div>
        )}

        <div className="task-info">
          <span aria-hidden="true">i</span>
          <p>
            Task details are refreshed when new status information is available.
            No live processing is connected yet.
          </p>
        </div>
      </div>
    </section>
  )
}

export default TaskStatus
