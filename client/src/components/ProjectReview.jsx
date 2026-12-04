import { Check, Clapperboard, Clock3, FileVideo, Film, Sparkles, Youtube } from 'lucide-react'

// The page owns the reviewed snapshot and creation state; this component renders them.
export default function ProjectReview({ reviewedProject, hasUnreviewedChanges, onCreateProject, isCreating, createdProject, apiError }) {
  return (
    <section className={`review-panel ${reviewedProject ? 'is-reviewed' : ''}`} aria-labelledby="review-heading" aria-live="polite">
      <div className="review-heading flex items-center justify-between gap-3">
        <h2 id="review-heading">Project review</h2>
        {reviewedProject && <span className={`review-status ${hasUnreviewedChanges ? 'needs-review' : ''}`}>{hasUnreviewedChanges ? 'Changes to review' : <><Check size={12} /> Reviewed</>}</span>}
      </div>
      {reviewedProject ? (
        <>
          <p className="review-description">{hasUnreviewedChanges ? 'Your last review is below. Click “Preview project details” to update it.' : 'Looking good. Here’s the brief for your next story.'}</p>
          <dl className="review-details">
            <div><dt><Film size={15} /> Footage <span>{reviewedProject.clipNames.length} {reviewedProject.clipNames.length === 1 ? 'clip' : 'clips'}</span></dt><dd><ul>{reviewedProject.clipNames.map((name, index) => <li key={`${index}-${name}`}><FileVideo size={14} /><span>{name}</span></li>)}</ul></dd></div>
            <div><dt><Youtube size={15} /> Reference vlog</dt><dd>{reviewedProject.referenceLink ? <a href={reviewedProject.referenceLink} target="_blank" rel="noopener noreferrer">{reviewedProject.referenceLink}</a> : 'No reference selected'}</dd></div>
            <div><dt><Sparkles size={15} /> Editing prompt</dt><dd className="review-prompt">{reviewedProject.editingPrompt || 'No editing instructions added'}</dd></div>
            <div className="review-duration"><dt><Clock3 size={15} /> Final duration</dt><dd>{reviewedProject.duration} <span>seconds</span></dd></div>
          </dl>
          <p className="review-footnote">Keep refining your idea. Your clips will stay selected.</p>
          <button
            type="button"
            className="review-button create-project-button"
            onClick={onCreateProject}
            disabled={hasUnreviewedChanges || isCreating || Boolean(createdProject)}
            aria-busy={isCreating}
          >
            {isCreating ? 'Creating Project...' : createdProject ? 'Project Created' : 'Create Project'}
          </button>
          {hasUnreviewedChanges && <p className="field-hint">Preview your updated details before creating a project.</p>}
          {apiError && <p className="field-error" role="alert">{apiError}</p>}
          {createdProject && (
            <div className="project-confirmation" role="status">
              <p className="font-semibold">Project created successfully.</p>
              <p>Project ID: <span>{createdProject.projectId}</span></p>
              <p>Status: Awaiting Upload</p>
              <p>Video files remain local. Uploads are coming in a future phase.</p>
            </div>
          )}
        </>
      ) : (
        <div className="review-empty">
          <div className="review-empty-icon"><Clapperboard size={23} strokeWidth={1.4} /></div>
          <h3>A place for the bigger picture.</h3>
          <p>Select your clips, then click<br />“Preview project details” to see it all together.</p>
          <div className="review-empty-line" />
          <span className="flex items-center justify-center gap-1.5"><Check size={13} /> You can change your details anytime</span>
        </div>
      )}
    </section>
  )
}
