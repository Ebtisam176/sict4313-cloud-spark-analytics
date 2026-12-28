import { useState } from 'react'
import Navbar from './components/Navbar/Navbar'
import Sidebar from './components/Sidebar/Sidebar'
import Upload from './pages/Upload/Upload'
import Operations from './pages/Operations/Operations'
import TaskStatus from './pages/TaskStatus/TaskStatus'
import TaskHistory from './pages/TaskHistory/TaskHistory'
import Results from './pages/Results/Results'
import './App.css'

const pages = {
  upload: { label: 'Upload File', Component: Upload },
  operations: { label: 'Select Operations', Component: Operations },
  status: { label: 'Task Status', Component: TaskStatus },
  history: { label: 'Task History', Component: TaskHistory },
  results: { label: 'Results', Component: Results },
}

function App() {
  const [activePage, setActivePage] = useState(() => {
    if (localStorage.getItem('cloudflow-demo-mode') === 'true' &&
      localStorage.getItem('cloudflow-demo-task-id')) return 'status'
    return 'upload'
  })
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [dataset, setDataset] = useState(null)
  const [selectedOperationIds, setSelectedOperationIds] = useState([])
  const [demoMode, setDemoMode] = useState(() => localStorage.getItem('cloudflow-demo-mode') === 'true')
  const [currentTaskId, setCurrentTaskId] = useState(() =>
    demoMode ? localStorage.getItem('cloudflow-demo-task-id') : null
  )
  const { label, Component } = pages[activePage]

  const navigate = (page) => {
    setActivePage(page)
    setSidebarOpen(false)
  }

  const changeDemoMode = (enabled) => {
    setDemoMode(enabled)
    localStorage.setItem('cloudflow-demo-mode', String(enabled))
    if (enabled) {
      setCurrentTaskId(localStorage.getItem('cloudflow-demo-task-id'))
    } else {
      setCurrentTaskId(null)
      localStorage.removeItem('cloudflow-demo-task-id')
    }
  }

  const selectTask = (taskId) => {
    setCurrentTaskId(taskId)
    if (demoMode) localStorage.setItem('cloudflow-demo-task-id', taskId)
  }

  const operationNames = {
    classification: 'Classification using Logistic Regression',
    kmeans: 'Customer Segmentation using K-Means',
    fpgrowth: 'Association Rule Mining using FP-Growth',
    monthly_sales: 'Monthly Sales Analysis',
  }
  const selectedOperations = selectedOperationIds.map(
    (operationId) => operationNames[operationId],
  )

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-overlay"
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <Sidebar
        activePage={activePage}
        onNavigate={navigate}
        open={sidebarOpen}
        demoMode={demoMode}
        onDemoModeChange={changeDemoMode}
      />
      <div className="app-main">
        <Navbar
          title={label}
          onMenuClick={() => setSidebarOpen(true)}
          menuOpen={sidebarOpen}
        />
        <main className="page-content">
          <Component
            demoMode={demoMode}
            dataset={dataset}
            onDatasetChange={setDataset}
            selectedOperationIds={selectedOperationIds}
            onSelectedOperationsChange={setSelectedOperationIds}
            selectedOperations={selectedOperations}
            taskId={currentTaskId}
            onTaskCreated={selectTask}
            onTaskSelect={selectTask}
            onNavigate={navigate}
          />
        </main>
      </div>
    </div>
  )
}

export default App
