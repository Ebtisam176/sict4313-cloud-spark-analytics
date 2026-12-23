import { useRef, useState } from 'react'
import './Upload.css'

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function Upload({ dataset, onDatasetChange, onNavigate }) {
  const fileInputRef = useRef(null)
  const [selectedFile, setSelectedFile] = useState(dataset)
  const [message, setMessage] = useState(null)
  const [isDragging, setIsDragging] = useState(false)

  const selectFile = (file) => {
    if (!file) return

    if (!/\.csv$/i.test(file.name)) {
      setSelectedFile(null)
      onDatasetChange(null)
      setMessage({ type: 'error', text: 'Please select a CSV file.' })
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
    selectFile(event.dataTransfer.files?.[0])
  }

  const handleUpload = () => {
    if (!selectedFile) {
      setMessage({ type: 'error', text: 'Choose a CSV file before uploading.' })
      return
    }

    setMessage({
      type: 'success',
      text: `${selectedFile.name} is ready to be processed.`,
    })
    window.setTimeout(() => onNavigate?.('operations'), 600)
  }

  return (
    <section className="upload-page">
      <h1 className="page-heading">Upload Your Dataset</h1>
      <p className="page-description">
        Upload a CSV dataset to CloudFlow for cloud processing.
      </p>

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
        <h2>Drag and drop your CSV file here</h2>
        <p>or choose a file from your device</p>
        <input
          ref={fileInputRef}
          className="file-input"
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileInput}
        />
        <button
          className="primary-button browse-button"
          type="button"
          onClick={() => fileInputRef.current?.click()}
        >
          Browse Files
        </button>
        <span className="upload-limit">CSV files only</span>
      </div>

      {selectedFile && (
        <div className="card selected-file-card">
          <div className="file-type">CSV</div>
          <div className="selected-file-info">
            <strong>{selectedFile.name}</strong>
            <small>{formatFileSize(selectedFile.size)}</small>
          </div>
        </div>
      )}

      {message && (
        <p className={`upload-message ${message.type}`} role="status">
          {message.text}
        </p>
      )}

      <div className="upload-actions">
        <button className="primary-button" type="button" onClick={handleUpload}>
          Upload File
        </button>
      </div>
    </section>
  )
}

export default Upload
