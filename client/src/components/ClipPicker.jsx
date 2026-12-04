import { useState } from 'react'
import { FileVideo, Upload, X } from 'lucide-react'

export default function ClipPicker({ clips, onChange, error, disabled = false }) {
  const [isDragging, setIsDragging] = useState(false)

  function addClips(selectedFiles) {
    if (disabled || selectedFiles.length === 0) return

    // Add more clips without losing the earlier selection. Ignore duplicates.
    const nextClips = [...clips]
    for (const file of selectedFiles) {
      const alreadySelected = nextClips.some((clip) =>
        clip.name === file.name && clip.size === file.size && clip.lastModified === file.lastModified,
      )
      if (!alreadySelected) nextClips.push(file)
    }
    onChange(nextClips)
  }

  function removeClip(clipIndex) {
    onChange(clips.filter((_, index) => index !== clipIndex))
  }

  return (
    <div className="field-group">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="clips">Your footage <span className="required-mark">*</span></label>
        <span className="field-meta">1–3 clips</span>
      </div>
      <p className="field-hint" id="clips-hint">The moments you want to turn into a story.</p>
      <div
        className={`upload-zone relative ${isDragging ? 'is-dragging' : ''} ${error ? 'has-error' : ''}`}
        onDragOver={(event) => { event.preventDefault(); if (!disabled) setIsDragging(true) }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setIsDragging(false)
          addClips(Array.from(event.dataTransfer.files))
        }}
      >
        <input
          id="clips" name="clips" type="file" accept=".mp4,video/mp4" multiple
          aria-describedby={`clips-hint${error ? ' clips-error' : ''}`}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            addClips(Array.from(event.target.files))
            event.target.value = ''
          }}
        />
        <div className="upload-icon"><Upload size={23} strokeWidth={1.6} /></div>
        <p><span>{clips.length ? 'Choose more clips' : 'Click to choose clips'}</span> or drag and drop</p>
        <span className="upload-meta">MP4 files · Up to 3 clips</span>
      </div>
      {clips.length > 0 && (
        <ul className="clip-list" aria-label="Selected clips">
          {clips.map((clip, index) => (
            <li key={`${clip.name}-${clip.size}-${clip.lastModified}`} className="clip-row flex items-center gap-3">
              <div className="clip-file-icon"><FileVideo size={18} strokeWidth={1.6} /></div>
              <div className="min-w-0 flex-1"><p className="truncate" title={clip.name}>{clip.name}</p><span>{(clip.size / 1024 / 1024).toFixed(1)} MB</span></div>
              <button type="button" className="remove-clip" onClick={() => removeClip(index)} aria-label={`Remove ${clip.name}`}><X size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {error && <p id="clips-error" className="field-error" role="alert">{error}</p>}
    </div>
  )
}
