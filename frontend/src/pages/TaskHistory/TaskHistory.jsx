import { useMemo, useState } from 'react'
import './TaskHistory.css'

const initialTasks = [
  {
    id: 'TASK-2051',
    operations: ['Association Rule Mining using FP-Growth'],
    status: 'Pending',
    startTime: '—',
    endTime: '—',
  },
  {
    id: 'TASK-2050',
    operations: ['Customer Segmentation using K-Means', 'Association Rule Mining using FP-Growth'],
    status: 'Running',
    startTime: 'Dec 21, 2026 10:24 AM',
    endTime: '—',
  },
  {
    id: 'TASK-2049',
    operations: ['Classification using Logistic Regression', 'Monthly Sales Analysis'],
    status: 'Completed',
    startTime: 'Dec 21, 2026 9:48 AM',
    endTime: 'Dec 21, 2026 9:53 AM',
  },
  {
    id: 'TASK-2048',
    operations: ['Classification using Logistic Regression'],
    status: 'Failed',
    startTime: 'Dec 20, 2026 4:12 PM',
    endTime: 'Dec 20, 2026 4:14 PM',
  },
]

function TaskHistory({ onNavigate }) {
  const [tasks] = useState(initialTasks)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()

    return tasks.filter((task) => {
      const matchesStatus =
        statusFilter === 'All' || task.status === statusFilter
      const searchableText =
        `${task.id} ${task.operations.join(' ')} ${task.status}`.toLowerCase()

      return matchesStatus && (!query || searchableText.includes(query))
    })
  }, [tasks, searchQuery, statusFilter])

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
            placeholder="Search task ID or operation"
          />
        </label>
        <label className="status-filter">
          <span>Status</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option>All</option>
            <option>Pending</option>
            <option>Running</option>
            <option>Completed</option>
            <option>Failed</option>
          </select>
        </label>
      </div>

      {filteredTasks.length > 0 ? (
        <div className="card history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Task ID</th>
                <th>Operations</th>
                <th>Status</th>
                <th>Start Time</th>
                <th>End Time</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredTasks.map((task) => (
                <tr key={task.id}>
                  <td><strong>{task.id}</strong></td>
                  <td>
                    <div className="operation-list">
                      {task.operations.map((operation) => (
                        <span key={operation}>{operation}</span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className={`status-badge ${task.status.toLowerCase()}`}>
                      {task.status}
                    </span>
                  </td>
                  <td>{task.startTime}</td>
                  <td>{task.endTime}</td>
                  <td>
                    <button
                      className="view-button"
                      type="button"
                      onClick={() =>
                        onNavigate?.(
                          task.status === 'Completed' ? 'results' : 'status',
                        )
                      }
                    >
                      View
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
          <h2>No previous tasks found</h2>
          <p>Try changing the search or status filter.</p>
        </div>
      )}
    </section>
  )
}

export default TaskHistory
