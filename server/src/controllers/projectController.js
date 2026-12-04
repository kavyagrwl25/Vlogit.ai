import * as projectRepository from '../repositories/projectRepository.js'

// Match the frontend rules, including exact hostnames and an 11-character video ID.
function isYouTubeVideoLink(value) {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol)) return false

    let videoId = ''
    if (['youtu.be', 'www.youtu.be'].includes(url.hostname)) {
      videoId = url.pathname.slice(1)
    } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
      if (url.pathname === '/watch') videoId = url.searchParams.get('v') || ''
      const videoPath = url.pathname.match(/^\/(shorts|live|embed)\/([^/]+)\/?$/)
      if (videoPath) videoId = videoPath[2]
    }

    return /^[a-zA-Z0-9_-]{11}$/.test(videoId)
  } catch {
    return false
  }
}

export async function createProject(request, response) {
  const details = request.body
  const errors = {}

  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return response.status(400).json({
      success: false,
      message: 'Project validation failed',
      errors: { body: 'Request body must be a JSON object.' },
    })
  }

  if (!Array.isArray(details.clipNames)) {
    errors.clipNames = 'Clip names must be an array.'
  } else if (details.clipNames.length < 1 || details.clipNames.length > 3) {
    errors.clipNames = 'Choose between 1 and 3 MP4 clips.'
  } else if (details.clipNames.some((name) => typeof name !== 'string' || !/\.mp4$/i.test(name.trim()))) {
    errors.clipNames = 'Every clip name must be a non-empty string ending in .mp4.'
  }

  if (details.referenceLink !== undefined) {
    if (typeof details.referenceLink !== 'string') {
      errors.referenceLink = 'Reference link must be a string.'
    } else if (details.referenceLink.trim() && !isYouTubeVideoLink(details.referenceLink.trim())) {
      errors.referenceLink = 'Enter a valid YouTube video link from youtube.com or youtu.be.'
    }
  }

  if (details.editingPrompt !== undefined && typeof details.editingPrompt !== 'string') {
    errors.editingPrompt = 'Editing prompt must be a string.'
  }
  if (!Number.isInteger(details.duration) || details.duration <= 0) {
    errors.duration = 'Duration must be a positive whole number.'
  } else if (details.duration > 2147483647) {
    errors.duration = 'Duration must be no greater than 2147483647 seconds (PostgreSQL INTEGER limit).'
  }

  if (Object.keys(errors).length > 0) {
    return response.status(400).json({ success: false, message: 'Project validation failed', errors })
  }

  // Select recognized fields explicitly; never store arbitrary client-supplied fields.
  const project = await projectRepository.createProject({
    clipNames: details.clipNames.map((name) => name.trim()),
    referenceLink: (details.referenceLink || '').trim(),
    editingPrompt: (details.editingPrompt || '').trim(),
    duration: details.duration,
  })

  response.status(201).json({ success: true, message: 'Project created successfully', project })
}

export async function getProjectById(request, response) {
  const project = await projectRepository.getProjectById(request.params.projectId)
  if (!project) {
    return response.status(404).json({ success: false, message: 'Project not found' })
  }

  response.status(200).json({ success: true, project })
}
