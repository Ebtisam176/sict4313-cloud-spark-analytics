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
  onNavigate,
}) {
  const [message, setMessage] = useState(null)

  const toggleOperation = (operationId) => {
    onSelectedOperationsChange((current) =>
      current.includes(operationId)
        ? current.filter((id) => id !== operationId)
        : [...current, operationId],
    )
    setMessage(null)
  }

  const runAnalysis = () => {
    if (selectedOperationIds.length === 0) {
      setMessage({ type: 'error', text: 'Please select at least one operation.' })
      return
    }

    setMessage({
      type: 'success',
      text: `Analysis task started with ${selectedOperationIds.length} operation${selectedOperationIds.length > 1 ? 's' : ''}.`,
    })
    window.setTimeout(() => onNavigate?.('status'), 600)
  }

  return (
    <section className="operations-page">
      <h1 className="page-heading">Select Operations</h1>
      <p className="page-description">Choose the analysis tasks you want to run.</p>

      <div className="dataset-summary">
        <span className="dataset-icon" aria-hidden="true">CSV</span>
        <div>
          <small>Uploaded dataset</small>
          <strong>{dataset?.name || 'No dataset selected'}</strong>
        </div>
      </div>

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

      <div className="actions-row">
        <button className="primary-button" type="button" onClick={runAnalysis}>
          Run Analysis
        </button>
      </div>
    </section>
  )
}

export default Operations
