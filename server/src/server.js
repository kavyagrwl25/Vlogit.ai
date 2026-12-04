import 'dotenv/config'

let pool
let server
let isShuttingDown = false

async function shutdown() {
  if (isShuttingDown) return
  isShuttingDown = true
  console.log('Stopping Vlogit.AI and closing PostgreSQL connections...')

  try {
    // Stop accepting requests and let pending HTTP work finish before closing pg.
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  } catch {
    console.error('The HTTP server could not close cleanly.')
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}

try {
  // Dynamic imports let us report missing configuration without a raw stack trace.
  const database = await import('./config/db.js')
  pool = database.pool
  await database.verifyDatabaseConnection()

  // dotenv has run before app.js reads CLIENT_URL during its initialization.
  const { default: app } = await import('./app.js')
  const port = process.env.PORT || 5000
  server = app.listen(port)
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  console.log(`Vlogit.AI server is running at http://localhost:${server.address().port}`)
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
} catch (error) {
  // Connection/configuration errors from db.js are already safe to display.
  const message = pool && server ? 'Check PORT; the HTTP server could not start.' : error.message
  console.error(`Unable to start Vlogit.AI. ${message}`)
  if (pool) await pool.end()
  process.exitCode = 1
}
