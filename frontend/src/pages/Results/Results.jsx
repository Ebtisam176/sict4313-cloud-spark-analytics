import './Results.css'

const sampleResults = [
  {
    studentId: 'ST-1042',
    name: 'Alex Morgan',
    department: 'Computer Science',
    score: 92,
  },
  {
    studentId: 'ST-1043',
    name: 'Sam Rivera',
    department: 'Engineering',
    score: 88,
  },
  {
    studentId: 'ST-1044',
    name: 'Jordan Lee',
    department: 'Mathematics',
    score: 95,
  },
]

const chartData = [
  { label: 'Computer Science', value: 92 },
  { label: 'Engineering', value: 88 },
  { label: 'Mathematics', value: 95 },
]

function downloadFile(contents, type, filename) {
  const blob = new Blob([contents], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function downloadCsv() {
  const headers = ['Student ID', 'Name', 'Department', 'Score']
  const rows = sampleResults.map((row) => [
    row.studentId,
    row.name,
    row.department,
    row.score,
  ])
  const csv = [headers, ...rows]
    .map((row) =>
      row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','),
    )
    .join('\n')

  downloadFile(csv, 'text/csv;charset=utf-8', 'analysis-results.csv')
}

function downloadJson() {
  downloadFile(
    JSON.stringify(sampleResults, null, 2),
    'application/json;charset=utf-8',
    'analysis-results.json',
  )
}

function Results({ dataset, selectedOperations }) {
  return (
    <section className="results-page">
      <h1 className="page-heading">Analysis Results</h1>
      <p className="page-description">
        Explore and download your data processing results.
      </p>

      <div className="card result-meta">
        <div>
          <span>Task ID</span>
          <strong>TASK-2049</strong>
        </div>
        <div>
          <span>Dataset</span>
          <strong>{dataset?.name || 'No dataset selected'}</strong>
        </div>
        <div>
          <span>Analysis operation</span>
          <strong>
            {selectedOperations.length > 0
              ? selectedOperations.join(', ')
              : 'Classification / Regression'}
          </strong>
        </div>
        <div>
          <span>Completion status</span>
          <strong className="completed-status">Completed</strong>
        </div>
      </div>

      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="section-heading">Result Summary</h2>
        <p className="sample-label">Illustrative sample statistics</p>
        <div className="result-summary">
          <div className="card summary-card">
            <span>Records shown</span>
            <strong>3</strong>
          </div>
          <div className="card summary-card">
            <span>Highest score</span>
            <strong>95</strong>
          </div>
          <div className="card summary-card">
            <span>Average score</span>
            <strong>91.7</strong>
          </div>
        </div>
      </section>

      <section className="results-section" aria-labelledby="table-heading">
        <div className="section-header">
          <h2 id="table-heading" className="section-heading">Results Table</h2>
          <div className="download-actions">
            <button className="secondary-button" type="button" onClick={downloadCsv}>
              Download CSV
            </button>
            <button className="primary-button" type="button" onClick={downloadJson}>
              Download JSON
            </button>
          </div>
        </div>
        <div className="card results-table-wrap">
          <table className="results-table">
            <thead>
              <tr>
                <th>Student ID</th>
                <th>Name</th>
                <th>Department</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {sampleResults.map((row) => (
                <tr key={row.studentId}>
                  <td>{row.studentId}</td>
                  <td>{row.name}</td>
                  <td>{row.department}</td>
                  <td>{row.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="results-section" aria-labelledby="chart-heading">
        <h2 id="chart-heading" className="section-heading">Visual Summary</h2>
        <p className="sample-label">Illustrative sample chart</p>
        <div className="card chart-card">
          <div className="chart" role="img" aria-label="Sample scores by department">
            {chartData.map((item) => (
              <div className="chart-row" key={item.label}>
                <span className="chart-label">{item.label}</span>
                <div className="chart-track">
                  <div
                    className="chart-bar"
                    style={{ width: `${item.value}%` }}
                  >
                    {item.value}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </section>
  )
}

export default Results
