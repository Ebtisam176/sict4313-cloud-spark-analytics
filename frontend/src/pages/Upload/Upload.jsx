import { useEffect, useRef, useState } from 'react'
import { demoApi } from '../../services/demoApi'
import './Upload.css'

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getFileFormat(fileName) {
  return fileName?.split('.').pop()?.toUpperCase() || ''
}

function Upload({ dataset, onDatasetChange, onNavigate, demoMode }) {
  const fileInputRef = useRef(null)
  const [selectedFile, setSelectedFile] = useState(dataset)
  const [message, setMessage] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadResult, setUploadResult] = useState(null)
  const [demoDatasets, setDemoDatasets] = useState([])

  useEffect(() => {
    if (!demoMode) return
    let cancelled = false
    demoApi.datasets()
      .then((result) => {
        if (!cancelled) setDemoDatasets(result.datasets || [])
      })
      .catch((error) => setMessage({ type: 'error', text: error.message }))
    return () => { cancelled = true }
  }, [demoMode])

  const loadDemoDataset = async () => {
    if (isUploading) return
    setIsUploading(true)
    setMessage(null)
    try {
      const loaded = await demoApi.loadSample()
      setUploadResult({ demo: true, ...loaded })
      onDatasetChange({
        name: loaded.name,
        dataset_id: loaded.dataset_id,
        format: loaded.format,
        synthetic: true,
        prepared: loaded.prepared,
      })
      setDemoDatasets((current) =>
        current.some((item) => item.dataset_id === loaded.dataset_id)
          ? current
          : [...current, loaded],
      )
      setMessage({ type: 'success', text: `${loaded.name} loaded successfully.` })
    } catch (error) {
      setMessage({ type: 'error', text: error.message })
    } finally {
      setIsUploading(false)
    }
  }

  const selectFile = (file) => {
    if (!file) return

    if (!/\.(csv|json|parquet)$/i.test(file.name)) {
      setSelectedFile(null)
      onDatasetChange(null)
      setMessage({
        type: 'error',
        text: 'Please select a CSV, JSON, or Parquet file.',
      })
      return
    }

    setSelectedFile(file)
    onDatasetChange({ name: file.name, size: file.size })
    setMessage(null)
  }

  const handleFileInput = (event) => {
    selectFile(event.target.files?.[0])
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setIsDragging(false)
    if (isUploading) return
    selectFile(event.dataTransfer.files?.[0])
  }

  const handleUpload = async () => {
    if (!(selectedFile instanceof File)) {
      setMessage({
        type: 'error',
        text: 'Choose a CSV, JSON, or Parquet file before uploading.',
      })
      return
    }

    const formData = new FormData()
    formData.append('file', selectedFile)
    setIsUploading(true)
    setMessage(null)

    try {
      const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        body: formData,
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Upload failed.')
      }

      onDatasetChange({
        name: result.file_name,
        size: result.file_size,
        file_id: result.file_id,
        format: result.file_format,
        databricksUploadStatus: result.databricks_upload_status,
        databricksExecutionEligible: result.databricks_execution_eligible,
      })
      setUploadResult(result)
      setMessage({
        type: 'success',
        text: `${result.file_name} upload request completed. Cloud and preparation status are shown below; uploaded files are not execution-ready.`,
      })
      window.setTimeout(() => onNavigate?.('operations'), 1200)
    } catch (error) {
      setMessage({
        type: 'error',
        text: error.message || 'Upload failed.',
      })
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <section className="upload-page">
      <h1 className="page-heading">Upload Your Dataset</h1>
      <p className="page-description">
        Upload a CSV, JSON, or Parquet dataset to CloudFlow for cloud processing.
      </p>

      {demoMode ? (
        <>
          <div className="card upload-status-card">
            <strong>Sample Retail Dataset</strong>
            <p>Load the included retail sample for analysis.</p>
            <button
              className="primary-button"
              type="button"
              onClick={loadDemoDataset}
              disabled={isUploading}
            >
              {isUploading ? 'Loading...' : 'Load Sample Retail Dataset'}
            </button>
          </div>
          {demoDatasets.length > 0 && (
            <div className="card selected-file-card">
              <div className="file-type">CSV</div>
              <div className="selected-file-info">
                <strong>Available sample datasets</strong>
                {demoDatasets.map((item) => (
                  <small key={item.dataset_id}>Sample Retail Dataset — CSV</small>
                ))}
              </div>
            </div>
          )}
          {uploadResult?.demo && (
            <div className="card upload-status-card" role="status">
              <strong>Dataset status: Sample Retail Dataset</strong>
              <small>Format: {uploadResult.format} · Status: Prepared</small>
            </div>
          )}
        </>
      ) : (
      <div
        className={`card upload-card${isDragging ? ' dragging' : ''}`}
        onDragEnter={(event) => {
          event.preventDefault()
          setIsDragging(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          event.preventDefault()
          setIsDragging(false)
        }}
        onDrop={handleDrop}
      >
        <div className="cloud-upload-icon" aria-hidden="true">
          <svg viewBox="0 0 64 64" role="img">
            <path d="M20 49h27a10 10 0 0 0 1.1-19.9A16 16 0 0 0 17.4 25 12 12 0 0 0 20 49Z" />
            <path d="M32 43V25M32 25l-7 7M32 25l7 7" />
          </svg>
        </div>
        <h2>Drag and drop your dataset file here</h2>
        <p>or choose a file from your device</p>
        <input
          ref={fileInputRef}
          className="file-input"
          type="file"
          accept=".csv,.json,.parquet"
          disabled={isUploading}
          onChange={handleFileInput}
        />
        <button
          className="primary-button browse-button"
          type="button"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
        >
          Browse Files
        </button>
        <span className="upload-limit">CSV, JSON, or Parquet files only</span>
      </div>
      )}

      {!demoMode && selectedFile && (
        <div className="card selected-file-card">
          <div className="file-type">{getFileFormat(selectedFile.name)}</div>
          <div className="selected-file-info">
            <strong>{selectedFile.name}</strong>
            <small>{formatFileSize(selectedFile.size)}</small>
          </div>
        </div>
      )}

      {!demoMode && uploadResult && (
        <div className="card upload-status-card" role="status">
          <div className="selected-file-info">
            <strong>Dataset status: {uploadResult.file_name}</strong>
            <small>Format: {uploadResult.file_format?.toUpperCase()} · Size: {formatFileSize(uploadResult.file_size)}</small>
          </div>
          <div className="upload-status-grid">
            <small>Local upload <strong>{uploadResult.local_upload_status || uploadResult.upload_status}</strong></small>
            <small>Cloud upload <strong>{uploadResult.databricks_upload_status}</strong></small>
            <small>Cloud verification <strong>{uploadResult.databricks_verification_status}</strong></small>
            <small>Registration <strong>{uploadResult.dataset_registration_status}</strong></small>
            <small>Preparation <strong>Not execution-ready</strong></small>
          </div>
        </div>
      )}

      {message && (
        <p className={`upload-message ${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      {!demoMode && <div className="upload-actions">
        <button
          className="primary-button"
          type="button"
          onClick={handleUpload}
          disabled={isUploading || !(selectedFile instanceof File)}
        >
          {isUploading ? 'Uploading...' : 'Upload File'}
        </button>
      </div>}
    </section>
  )
}

export default Upload
