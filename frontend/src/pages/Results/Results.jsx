import { useEffect, useState } from 'react'
import './Results.css'

function Results({ dataset, taskId }) {
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(Boolean(taskId))
  const [errorMessage, setErrorMessage] = useState(
    taskId ? null : 'No task has been selected.',
  )

  useEffect(() => {
    if (!taskId) return

    const controller = new AbortController()
    const fetchResults = async () => {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
        const response = await fetch(`${apiUrl}/api/tasks/${taskId}/results`, {
          signal: controller.signal,
        })
        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error || 'Unable to retrieve task results.')
        }

        setResults(result)
        setErrorMessage(null)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setResults(null)
          setErrorMessage(error.message || 'Unable to retrieve task results.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    fetchResults()
    return () => controller.abort()
  }, [taskId])

  const download = (format) => {
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
    window.location.assign(
      `${apiUrl}/api/tasks/${taskId}/download?format=${format}`,
    )
  }

  if (loading) {
    return (
      <section className="results-page">
        <h1 className="page-heading">Analysis Results</h1>
        <p role="status">Loading task results...</p>
      </section>
    )
  }

  if (errorMessage) {
    return (
      <section className="results-page">
        <h1 className="page-heading">Analysis Results</h1>
        <p className="page-description">Explore and download your data processing results.</p>
        <p className="results-state error" role="alert">{errorMessage}</p>
      </section>
    )
  }

  const availableFormats = results?.available_results?.map((result) => result.format) || []
  const resultsUnavailable = results?.result_status === "unavailable" ||
    results?.available_results?.length === 0

  if (resultsUnavailable) {
    return (
      <section className="results-page">
        <h1 className="page-heading">Analysis Results</h1>
        <p className="page-description">Explore and download your data processing results.</p>
        <p className="results-state" role="status">
          Results are unavailable or blocked until a task-specific, verified snapshot exists.
        </p>
        {Array.isArray(results.operation_results) && results.operation_results.length > 0 && (
          <div className="card results-table-wrap">
            <table className="results-table">
              <thead>
                <tr><th>Operation</th><th>Result status</th><th>Available</th></tr>
              </thead>
              <tbody>
                {results.operation_results.map((operation) => (
                  <tr key={operation.operation}>
                    <td>{operation.operation}</td>
                    <td>{({
                      verified: 'Available and verified',
                      in_progress: 'Snapshot in progress',
                      failed: 'Snapshot failed',
                      blocked: 'Blocked: no safe snapshot mechanism',
                      unavailable: 'Result unavailable',
                      unknown: 'Unknown — reconciliation required',
                    })[operation.status] || operation.status}</td>
                    <td>{operation.available ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="results-page">
      <h1 className="page-heading">Analysis Results</h1>
      <p className="page-description">
        Explore and download your data processing results.
      </p>

      <div className="card result-meta">
        <div>
          <span>Task ID</span>
          <strong>{results.task_id}</strong>
        </div>
        <div>
          <span>Dataset</span>
          <strong>{dataset?.name || 'No dataset selected'}</strong>
        </div>
        <div>
          <span>Completion status</span>
          <strong className="completed-status">{results.status}</strong>
        </div>
        {results.result_path && (
          <div>
            <span>Result path</span>
            <strong>{results.result_path}</strong>
          </div>
        )}
      </div>

      <section className="results-section" aria-labelledby="results-heading">
        <div className="section-header">
          <h2 id="results-heading" className="section-heading">Available results</h2>
          <div className="download-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={!availableFormats.includes('csv')}
              onClick={() => download('csv')}
            >
              Download CSV
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={!availableFormats.includes('json')}
              onClick={() => download('json')}
            >
              Download JSON
            </button>
          </div>
        </div>

        {results.available_results.length > 0 ? (
          <div className="card results-table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Format</th>
                  <th>Size</th>
                </tr>
              </thead>
              <tbody>
                {results.available_results.map((result) => (
                  <tr key={`${result.format}-${result.file_name}`}>
                    <td>{result.file_name}</td>
                    <td>{result.format.toUpperCase()}</td>
                    <td>{result.file_size} bytes</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="results-state">No result files are available.</p>
        )}
      </section>
    </section>
  )
}

export default Results
