import { useEffect, useState } from 'react'
import { demoApi } from '../../services/demoApi'
import './Results.css'

function Results({ dataset, taskId, demoMode }) {
  const [results, setResults] = useState(null)
  const [demoOperationDetails, setDemoOperationDetails] = useState({})
  const [loading, setLoading] = useState(Boolean(taskId))
  const [errorMessage, setErrorMessage] = useState(
    taskId ? null : 'No task has been selected.',
  )

  useEffect(() => {
    if (!taskId) return

    const controller = new AbortController()
    const fetchResults = async () => {
      try {
        let result
        if (demoMode) {
          result = await demoApi.results(taskId)
          const details = {}
          await Promise.all((result.operation_results || []).map(async (operation) => {
            if (!operation.available) return
            try {
              details[operation.operation] = await demoApi.operationResult(taskId, operation.operation)
            } catch (error) {
              details[operation.operation] = { error: error.message }
            }
          }))
          if (!controller.signal.aborted) setDemoOperationDetails(details)
        } else {
          const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
          const response = await fetch(`${apiUrl}/api/tasks/${taskId}/results`, {
            signal: controller.signal,
          })
          result = await response.json()
          if (!response.ok) {
            throw new Error(result.error || 'Unable to retrieve task results.')
          }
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
  }, [taskId, demoMode])

  const download = (format) => {
    if (demoMode) {
      window.location.assign(demoApi.downloadUrl(taskId, format))
      return
    }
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

  if (demoMode) {
    const operationResults = results?.operation_results || []
    const resultRows = (detail) => {
      const fixture = detail?.result
      if (!fixture) return []
      return fixture.rows || fixture.clusters || fixture.rules || []
    }
    const headings = (rows) => rows.length > 0 ? Object.keys(rows[0]) : []

    return (
      <section className="results-page">
        <h1 className="page-heading">Analysis Results</h1>
        <p className="page-description">Explore and download your analysis results.</p>
        <div className="download-actions">
          <button className="secondary-button" type="button" onClick={() => download('csv')}>
            Download CSV
          </button>
          <button className="primary-button" type="button" onClick={() => download('json')}>
            Download JSON
          </button>
        </div>
        {operationResults.map((operation) => {
          const detail = demoOperationDetails[operation.operation]
          const rows = resultRows(detail)
          const labels = headings(rows)
          return (
            <section className="results-section" key={operation.operation}>
              <h2 className="section-heading">{operation.operation}</h2>
              {!operation.available ? (
                <p className="results-state" role="status">
                  Result unavailable — this operation has not completed.
                </p>
              ) : detail?.error ? (
                <p className="results-state error" role="alert">{detail.error}</p>
              ) : (
                <>
                  {operation.operation === 'classification' && detail.result.accuracy !== undefined && (
                    <p><strong>Illustrative accuracy:</strong> {detail.result.accuracy}</p>
                  )}
                  {rows.length > 0 && (
                    <div className="card results-table-wrap">
                      <table className="results-table">
                        <thead>
                          <tr>{labels.map((label) => <th key={label}>{label.replaceAll('_', ' ')}</th>)}</tr>
                        </thead>
                        <tbody>
                          {rows.map((row, index) => (
                            <tr key={index}>
                              {labels.map((label) => (
                                <td key={label}>
                                  {Array.isArray(row[label]) ? row[label].join(', ') : String(row[label] ?? '')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>
          )
        })}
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
