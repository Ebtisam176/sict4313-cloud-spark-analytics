const apiUrl = () => import.meta.env.VITE_API_URL || 'http://localhost:5000'

async function request(path, options) {
  const response = await fetch(`${apiUrl()}${path}`, options)
  const result = await response.json()
  if (!response.ok) {
    const error = new Error(result.error || 'Workspace request failed.')
    error.status = response.status
    error.code = result.code
    throw error
  }
  return result
}

export const demoApi = {
  status: () => request('/api/demo/status'),
  datasets: () => request('/api/demo/datasets'),
  loadSample: () => request('/api/demo/datasets/sample/load', { method: 'POST' }),
  createTask: (datasetId, operations) => request('/api/demo/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataset_id: datasetId, operations }),
  }),
  startTask: (taskId) => request(`/api/demo/tasks/${taskId}/start`, { method: 'POST' }),
  task: (taskId) => request(`/api/demo/tasks/${taskId}`),
  tasks: () => request('/api/demo/tasks'),
  results: (taskId) => request(`/api/demo/tasks/${taskId}/results`),
  operationResult: (taskId, operation) => request(`/api/demo/tasks/${taskId}/results/${operation}`),
  downloadUrl: (taskId, format) => `${apiUrl()}/api/demo/tasks/${taskId}/download?format=${format}`,
}
