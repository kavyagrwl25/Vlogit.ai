import { Router } from 'express'
import { createProject, getProjectById } from '../controllers/projectController.js'

const router = Router()

router.post('/', createProject)
router.get('/:projectId', getProjectById)

export default router
