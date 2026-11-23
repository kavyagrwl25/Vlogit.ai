import { useState } from 'react'
import { CheckCheck, Clapperboard, Clock3, Link2, LockKeyhole, Youtube } from 'lucide-react'
import ClipPicker from './ClipPicker.jsx'

// Check the actual hostname and video ID, so lookalike websites aren't accepted.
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

export default function ProjectSetupForm({ onReview, onDetailsChange }) {
  // These values belong to the form. File objects stay here; nothing is uploaded.
  const [clips, setClips] = useState([])
  const [referenceLink, setReferenceLink] = useState('')
  const [editingPrompt, setEditingPrompt] = useState('')
  const [duration, setDuration] = useState('93')
  const [errors, setErrors] = useState({})

  function markProjectChanged(fieldName) {
    setErrors((currentErrors) => ({ ...currentErrors, [fieldName]: '' }))
    onDetailsChange()
  }

  function handleClipsChange(nextClips) {
    setClips(nextClips)
    markProjectChanged('clips')
  }

  function handleReviewProject(event) {
    event.preventDefault()
    const nextErrors = {}
    const durationInSeconds = Number(duration)

    if (clips.length < 1 || clips.length > 3) {
      nextErrors.clips = 'Choose between 1 and 3 MP4 clips.'
    } else if (clips.some((clip) => !/\.mp4$/i.test(clip.name))) {
      nextErrors.clips = 'Only MP4 clips are supported. Remove other file types and choose an .mp4 file.'
    }
    if (referenceLink.trim() && !isYouTubeVideoLink(referenceLink.trim())) {
      nextErrors.referenceLink = 'Enter a valid YouTube video link from youtube.com or youtu.be.'
    }
    if (!Number.isInteger(durationInSeconds) || durationInSeconds <= 0) {
      nextErrors.duration = 'Enter a positive whole number of seconds, such as 93.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      // Bring keyboard users to the first field that needs attention.
      event.currentTarget.elements.namedItem(Object.keys(nextErrors)[0]).focus()
      return
    }

    // Send a valid snapshot to the page. Keep the form and its clips intact.
    onReview({
      clipNames: clips.map((clip) => clip.name),
      referenceLink: referenceLink.trim(),
      editingPrompt: editingPrompt.trim(),
      duration: durationInSeconds,
    })
  }

  return (
    <form id="project-form" className="project-form" onSubmit={handleReviewProject} noValidate>
      <div className="form-heading flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5"><Clapperboard size={19} strokeWidth={1.7} /> Project details</h2>
        <span className="setup-badge">New project</span>
      </div>

      <div className="form-fields">
        <ClipPicker clips={clips} onChange={handleClipsChange} error={errors.clips} />

        <div className="field-group">
          <label htmlFor="reference-link">Reference vlog (optional)</label>
          <p className="field-hint" id="reference-hint">Choose a vlog whose pacing or music you like.</p>
          <div className="input-with-icon relative">
            <Youtube className="input-icon" size={19} strokeWidth={1.7} />
            <input
              id="reference-link" name="referenceLink" type="url" placeholder="Paste a YouTube link"
              value={referenceLink}
              onChange={(event) => { setReferenceLink(event.target.value); markProjectChanged('referenceLink') }}
              aria-describedby={`reference-hint${errors.referenceLink ? ' reference-error' : ''}`}
              aria-invalid={Boolean(errors.referenceLink)}
            />
            <Link2 className="input-end-icon" size={16} strokeWidth={1.7} />
          </div>
          {errors.referenceLink && <p id="reference-error" className="field-error" role="alert">{errors.referenceLink}</p>}
        </div>

        <div className="field-group">
          <label htmlFor="editing-prompt">What's the vision? (optional)</label>
          <p className="field-hint" id="prompt-hint">Tell us the mood, the moments, and how it should feel.</p>
          <textarea
            id="editing-prompt" name="editingPrompt" rows={3}
            placeholder="Bring in calm music when the valley appears and end with my wave."
            value={editingPrompt}
            onChange={(event) => { setEditingPrompt(event.target.value); markProjectChanged('editingPrompt') }}
            aria-describedby="prompt-hint"
          />
        </div>

        <div className="field-group duration-group">
          <div>
            <label htmlFor="duration">Final duration <span className="required-mark">*</span></label>
            <p className="field-hint" id="duration-hint">How long should your story be?</p>
          </div>
          <div className="duration-input relative">
            <Clock3 className="input-icon" size={17} strokeWidth={1.7} />
            <input
              id="duration" name="duration" type="number" min="1" step="1" value={duration}
              onChange={(event) => { setDuration(event.target.value); markProjectChanged('duration') }}
              aria-describedby={`duration-hint${errors.duration ? ' duration-error' : ''}`}
              aria-invalid={Boolean(errors.duration)}
            />
            <span>seconds</span>
          </div>
          {errors.duration && <p id="duration-error" className="field-error" role="alert">{errors.duration}</p>}
        </div>
      </div>

      <div className="form-footer">
        <button type="submit" className="review-button flex items-center justify-center gap-2.5"><CheckCheck size={19} strokeWidth={1.8} /> Preview project details</button>
        <p className="flex items-center justify-center gap-1.5"><LockKeyhole size={12} /> Your clips stay on your device.</p>
      </div>
    </form>
  )
}
