import { useRef, useState } from 'react'
import { ChevronRight, FolderPlus, HardDrive, Leaf, Plus, ShieldCheck, Sparkles } from 'lucide-react'
import ProjectSetupForm from '../components/ProjectSetupForm.jsx'
import ProjectReview from '../components/ProjectReview.jsx'
import { createProject } from '../api/projectApi.js'

export default function ProjectSetupPage() {
  // Shared review state belongs here, above the form and the summary.
  const [reviewedProject, setReviewedProject] = useState(null)    // 
  const [hasUnreviewedChanges, setHasUnreviewedChanges] = useState(false) 
  const [isCreating, setIsCreating] = useState(false)
  const [createdProject, setCreatedProject] = useState(null)
  const [apiError, setApiError] = useState('')
  // A ref closes the brief gap before React renders the disabled button.
  const creationPending = useRef(false)

  function handleReview(projectDetails) {
    setReviewedProject(projectDetails)
    setHasUnreviewedChanges(false)
  }

  function handleDetailsChange() {
    setHasUnreviewedChanges(true)
    setCreatedProject(null)
    setApiError('')
  }

  async function handleCreateProject() {
    if (!reviewedProject || hasUnreviewedChanges || creationPending.current || createdProject) return

    creationPending.current = true
    setIsCreating(true)
    setApiError('')
    try {
      const project = await createProject(reviewedProject)
      setCreatedProject(project)
    } catch (error) {
      const fieldMessages = Object.values(error.errors || {})
      setApiError([error.message, ...fieldMessages].join(' '))
    } finally {
      creationPending.current = false
      setIsCreating(false)
    }
  }

  return (
    <div className="app-shell min-h-screen">
      <aside className="sidebar flex flex-col" aria-label="Workspace">
        <a href="#main-content" className="brand flex items-center gap-2.5" aria-label="Vlogit.ai home">
          <span className="brand-mark" aria-hidden="true">v<span>✦</span></span>
          <span>vlogit<span className="brand-suffix">.ai</span></span>
        </a>

        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav aria-label="Main navigation">
          <a href="#project-form" aria-current="page" className="nav-item flex items-center gap-3">
            <FolderPlus size={19} strokeWidth={1.7} /> Create project
            <Plus size={16} className="ml-auto" />
          </a>
        </nav>

        <div className="sidebar-note mt-auto">
          <div className="sidebar-note-icon"><Leaf size={19} strokeWidth={1.6} /></div>
          <p>A little inspiration.<br />A story that's all yours.</p>
          <span>Made for the way you create.</span>
        </div>
        <div className="workspace-profile flex items-center gap-3">
          <div className="profile-avatar">C</div>
          <div><p>Creator workspace</p><span>Local session</span></div>
        </div>
      </aside>

      <div className="main-shell min-w-0">
        <header className="topbar flex items-center justify-between gap-4">
          <div className="breadcrumb flex items-center gap-2.5">
            <span>Workspace</span><ChevronRight size={14} /><span>New project</span>
          </div>
          <div className="session-badge flex items-center gap-2"><HardDrive size={14} /> Browser session</div>
        </header>

        <main id="main-content" className="main-content">
          <div className="page-intro">
            <div className="eyebrow flex items-center gap-2"><Sparkles size={14} /> A GOOD STORY STARTS HERE</div>
            <h1>Your footage. <span>Your vision.</span></h1>
            <p>Bring your clips, a little inspiration, and an idea. Let's set the scene.</p>
          </div>

          <div className="project-layout grid items-start">
            <ProjectSetupForm onReview={handleReview} onDetailsChange={handleDetailsChange} disabled={isCreating} />

            <aside className="project-companion" aria-label="Project guide and review">
              <div className="inspiration-panel">
                <div className="inspiration-topline flex items-center gap-2"><span className="tiny-sparkle">✦</span> YOUR NEXT GREAT VLOG</div>
                <h2>Every moment has<br />a story <em>in it.</em></h2>
                <p>You bring the moments.<br />We'll help shape the vision.</p>
                <div className="timeline-illustration" role="img" aria-label="An illustrated editing timeline with three mountain scenes and a music track">
                  <div className="timeline-ruler"><span>00:00</span><span>00:30</span><span>01:00</span></div>
                  <div className="timeline-track flex gap-1.5">
                    <div className="scene scene-one"><div className="scene-sun" /><div className="mountain mountain-back" /><div className="mountain mountain-front" /><span>THE BEGINNING</span></div>
                    <div className="scene scene-two"><div className="scene-sun" /><div className="mountain mountain-back" /><div className="mountain mountain-front" /><span>THE MOMENT</span></div>
                    <div className="scene scene-three"><div className="scene-sun" /><div className="mountain mountain-back" /><div className="mountain mountain-front" /><span>THE FEELING</span></div>
                  </div>
                  <div className="audio-track flex items-center"><span>♫</span><div className="waveform" /></div>
                  <div className="playhead"><span /></div>
                </div>
                <div className="inspiration-footer flex items-center gap-2"><Sparkles size={13} /> A little direction. Endless possibilities.</div>
              </div>

              <ProjectReview
                reviewedProject={reviewedProject}
                hasUnreviewedChanges={hasUnreviewedChanges}
                onCreateProject={handleCreateProject}
                isCreating={isCreating}
                createdProject={createdProject}
                apiError={apiError}
              />
              <p className="privacy-note flex items-start gap-2"><ShieldCheck size={16} /><span>Video files stay on your device. Creating a project saves its details in the server's database, where they remain after the server restarts.</span></p>
            </aside>
          </div>
          <footer className="page-footer flex items-center justify-between gap-3"><span>A little inspiration goes a long way.</span><span>Vlogit.ai · Made for your moments</span></footer>
        </main>
      </div>
    </div>
  )
}
