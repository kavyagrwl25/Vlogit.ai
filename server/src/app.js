import express from 'express'
import cors from 'cors'
import projectRoutes from './routes/projectRoutes.js'

const app = express()

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }))
// strict: false lets the controller give field-specific errors for non-object JSON.
app.use(express.json({ strict: false })) 

app.get('/api/health', (request, response) => {
  response.status(200).json({ success: true, message: 'Vlogit.AI server is running' })
})

app.use('/api/projects', projectRoutes)

app.use((request, response) => {
  response.status(404).json({ success: false, message: 'Route not found' })
})

// Error middleware has four arguments so Express can recognize it.
app.use((error, request, response, next) => {
  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ success: false, message: 'Request body must contain valid JSON.' })
  }
  if (error.type === 'entity.too.large') {
    return response.status(413).json({ success: false, message: 'Request body is too large. Send project metadata only.' })
  }

  console.error(error)
  response.status(500).json({ success: false, message: 'An unexpected server error occurred.' })
})

export default app
