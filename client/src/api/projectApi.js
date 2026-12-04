const apiUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, '')

async function requestProject(path, options) {
  if (!apiUrl) {
    throw new Error('The API URL is missing. Set VITE_API_URL in client/.env and restart the frontend.')
  }

  let response
  try {
    response = await fetch(`${apiUrl}${path}`, options)
  } catch {
    throw new Error('Cannot reach the Vlogit.AI backend. Make sure the server is running and try again.')
  }

  let data
  try {
    data = await response.json()
  } catch {
    throw new Error('The backend returned an unreadable response. Check the server and try again.')
  }

  if (!response.ok) {
    const error = new Error(data.message || `Request failed (${response.status}). Please try again.`)
    // Keep field-specific validation messages available to the UI.
    error.errors = data.errors || {}
    throw error
  }

  return data.project
}

export async function createProject(projectDetails) {
  return await requestProject('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(projectDetails),
  })
}

export async function getProjectById(projectId) {
  return await requestProject(`/api/projects/${encodeURIComponent(projectId)}`)
}
