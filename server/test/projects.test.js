import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'

// Set this before importing app/db: tests never use DATABASE_URL as a fallback.
process.env.NODE_ENV = 'test'
let pool
let verifyDatabaseConnection
let schemaReady = false
let server
let baseUrl
const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8')
const validDetails = {
  clipNames: ['beach.mp4', 'hotel.mp4', 'sunset.mp4'],
  referenceLink: 'https://youtu.be/dQw4w9WgXcQ',
  editingPrompt: 'Create a cinematic Goa travel vlog',
  duration: 90,
}

before(async () => {
  const database = await import('../src/config/db.js')
  pool = database.pool
  verifyDatabaseConnection = database.verifyDatabaseConnection
  await verifyDatabaseConnection()
  await pool.query(schema)
  schemaReady = true
  await cleanTestDatabase()

  const { default: app } = await import('../src/app.js')
  // Port 0 asks the OS for a free port, without disturbing a running dev server.
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  try {
    if (server) {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    }
  } finally {
    if (pool) {
      try {
        if (schemaReady) await cleanTestDatabase()
      } finally {
        await pool.end()
        assert.equal(pool.totalCount, 0, 'pool.end() must close every database connection')
        assert.equal(pool.waitingCount, 0)
      }
    }
  }
})

async function cleanTestDatabase() {
  const client = await pool.connect()
  try {
    // Check the actual connection immediately before any destructive statement.
    const result = await client.query('SELECT current_database() AS database_name')
    assert.equal(result.rows[0].database_name, 'vlogit_test', 'Refusing to clean a non-test database')
    await client.query('TRUNCATE TABLE clips, projects')
  } finally {
    client.release()
  }
}

async function postProject(body) {
  return await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('health check returns 200 and the expected JSON', async () => {
  const response = await fetch(`${baseUrl}/api/health`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { success: true, message: 'Vlogit.AI server is running' })
})

test('creation returns 201, generates unique IDs, and retrieval preserves the complete project', async () => {
  const response = await postProject(validDetails)
  assert.equal(response.status, 201)
  const data = await response.json()
  assert.equal(data.success, true)
  assert.equal(data.message, 'Project created successfully')
  assert.match(data.project.projectId, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  assert.equal(data.project.status, 'AWAITING_UPLOAD')
  assert.equal(new Date(data.project.createdAt).toISOString(), data.project.createdAt)
  for (const field of Object.keys(validDetails)) {
    assert.deepEqual(data.project[field], validDetails[field])
  }

  const secondProject = await (await postProject(validDetails)).json()
  assert.notEqual(secondProject.project.projectId, data.project.projectId)
  const retrieved = await fetch(`${baseUrl}/api/projects/${data.project.projectId}`)
  assert.equal(retrieved.status, 200)
  assert.deepEqual(await retrieved.json(), { success: true, project: data.project })
})

test('unknown project returns 404', async () => {
  const response = await fetch(`${baseUrl}/api/projects/not-a-project`)
  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { success: false, message: 'Project not found' })
})

const invalidCases = [
  ['empty clips', { clipNames: [] }, 'clipNames'],
  ['too many clips', { clipNames: ['a.mp4', 'b.mp4', 'c.mp4', 'd.mp4'] }, 'clipNames'],
  ['non-array clips', { clipNames: 'a.mp4' }, 'clipNames'],
  ['non-MP4 clip', { clipNames: ['beach.mov'] }, 'clipNames'],
  ['empty clip name', { clipNames: ['   '] }, 'clipNames'],
  ['non-string clip name', { clipNames: [42] }, 'clipNames'],
  ['zero duration', { duration: 0 }, 'duration'],
  ['negative duration', { duration: -1 }, 'duration'],
  ['fractional duration', { duration: 1.5 }, 'duration'],
  ['string duration', { duration: '90' }, 'duration'],
  ['missing duration', { duration: undefined }, 'duration'],
  ['invalid YouTube ID', { referenceLink: 'https://youtu.be/short' }, 'referenceLink'],
  ['lookalike YouTube hostname', { referenceLink: 'https://youtube.com.example.org/watch?v=dQw4w9WgXcQ' }, 'referenceLink'],
  ['unsupported protocol', { referenceLink: 'ftp://youtu.be/dQw4w9WgXcQ' }, 'referenceLink'],
  ['YouTube channel URL', { referenceLink: 'https://youtube.com/@creator' }, 'referenceLink'],
  ['non-string reference', { referenceLink: null }, 'referenceLink'],
  ['non-string prompt', { editingPrompt: [] }, 'editingPrompt'],
]

for (const [name, changes, field] of invalidCases) {
  test(`rejects ${name} with a field-specific 400 error`, async () => {
    const response = await postProject({ ...validDetails, ...changes })
    assert.equal(response.status, 400)
    const data = await response.json()
    assert.equal(data.success, false)
    assert.equal(data.message, 'Project validation failed')
    assert.equal(typeof data.errors[field], 'string')
  })
}

for (const body of [null, [], 'text', 12, true]) {
  test(`rejects a non-object body: ${JSON.stringify(body)}`, async () => {
    const response = await postProject(body)
    assert.equal(response.status, 400)
    assert.ok((await response.json()).errors.body)
  })
}

test('missing body returns a validation error', async () => {
  const response = await fetch(`${baseUrl}/api/projects`, { method: 'POST' })
  assert.equal(response.status, 400)
  assert.ok((await response.json()).errors.body)
})

test('empty and omitted optional fields are accepted', async () => {
  for (const optionalFields of [{ referenceLink: '', editingPrompt: '' }, {}]) {
    const response = await postProject({ clipNames: ['a.mp4'], duration: 1, ...optionalFields })
    assert.equal(response.status, 201)
    const { project } = await response.json()
    assert.equal(project.referenceLink, '')
    assert.equal(project.editingPrompt, '')
  }
})

test('trims metadata, accepts uppercase MP4, and ignores unrecognized fields', async () => {
  const response = await postProject({
    ...validDetails,
    clipNames: [' BEACH.MP4 '],
    referenceLink: `  ${validDetails.referenceLink}  `,
    editingPrompt: '  cinematic  ',
    projectId: 'client-controlled',
    status: 'DONE',
    createdAt: 'yesterday',
    files: ['never stored'],
  })
  assert.equal(response.status, 201)
  const { project } = await response.json()
  assert.deepEqual(project.clipNames, ['BEACH.MP4'])
  assert.equal(project.referenceLink, validDetails.referenceLink)
  assert.equal(project.editingPrompt, 'cinematic')
  assert.notEqual(project.projectId, 'client-controlled')
  assert.equal(project.status, 'AWAITING_UPLOAD')
  assert.equal('files' in project, false)
  assert.deepEqual(Object.keys(project).sort(), ['projectId', 'clipNames', 'referenceLink', 'editingPrompt', 'duration', 'status', 'createdAt'].sort())
})

test('supports the same YouTube URL forms as the frontend', async () => {
  const links = [
    'http://www.youtu.be/dQw4w9WgXcQ?t=10',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10',
    'https://m.youtube.com/shorts/dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/live/dQw4w9WgXcQ/',
    'https://youtube.com/embed/dQw4w9WgXcQ',
  ]
  for (const referenceLink of links) {
    const response = await postProject({ ...validDetails, referenceLink })
    assert.equal(response.status, 201, referenceLink)
  }
})

test('malformed JSON returns a JSON 400 response', async () => {
  const response = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"duration":',
  })
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { success: false, message: 'Request body must contain valid JSON.' })
})

test('unknown routes return JSON 404 responses', async () => {
  const response = await fetch(`${baseUrl}/api/missing`)
  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { success: false, message: 'Route not found' })
})

test('CORS preflight permits the configured frontend to send JSON', async () => {
  const origin = process.env.CLIENT_URL || 'http://localhost:5173'
  const response = await fetch(`${baseUrl}/api/projects`, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  })
  assert.equal(response.status, 204)
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  assert.match(response.headers.get('access-control-allow-headers'), /content-type/i)
})

test('PostgreSQL INTEGER maximum is accepted and overflow has a duration error', async () => {
  const maximum = await postProject({ ...validDetails, duration: 2147483647 })
  assert.equal(maximum.status, 201)
  assert.equal((await maximum.json()).project.duration, 2147483647)

  for (const duration of [2147483648, Number.MAX_SAFE_INTEGER, 1e100]) {
    const response = await postProject({ ...validDetails, duration })
    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), {
      success: false,
      message: 'Project validation failed',
      errors: { duration: 'Duration must be no greater than 2147483647 seconds (PostgreSQL INTEGER limit).' },
    })
  }
})

test('creation persists normalized project and clip rows with ordered, pending, nullable storage', async () => {
  const response = await postProject(validDetails)
  assert.equal(response.status, 201)
  const { project } = await response.json()
  const projectRows = await pool.query('SELECT * FROM projects WHERE project_id = $1', [project.projectId])
  assert.equal(projectRows.rows.length, 1)
  const row = projectRows.rows[0]
  assert.equal(row.reference_link, validDetails.referenceLink)
  assert.equal(row.editing_prompt, validDetails.editingPrompt)
  assert.equal(row.duration, validDetails.duration)
  assert.equal(row.status, 'AWAITING_UPLOAD')
  assert.equal(row.created_at.toISOString(), project.createdAt)
  assert.equal(row.updated_at.toISOString(), project.createdAt)
  assert.equal('clip_names' in row, false)

  const clips = await pool.query('SELECT * FROM clips WHERE project_id = $1 ORDER BY clip_order', [project.projectId])
  assert.deepEqual(clips.rows.map((clip) => clip.original_name), validDetails.clipNames)
  assert.deepEqual(clips.rows.map((clip) => clip.clip_order), [1, 2, 3])
  assert.equal(new Set(clips.rows.map((clip) => clip.clip_id)).size, 3)
  for (const clip of clips.rows) {
    assert.match(clip.clip_id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
    assert.notEqual(clip.clip_id, project.projectId)
    assert.equal(clip.project_id, project.projectId)
    assert.equal(clip.upload_status, 'PENDING')
    assert.ok(clip.created_at instanceof Date)
    for (const field of ['stored_name', 'storage_path', 'file_size', 'mime_type']) {
      assert.equal(clip[field], null, field)
    }
  }
  assert.equal(pool.totalCount, pool.idleCount, 'successful creation releases its client')
})

test('identical filenames remain separate clips in selection order', async () => {
  const clipNames = ['same.mp4', 'same.mp4', 'same.mp4']
  const response = await postProject({ ...validDetails, clipNames })
  assert.equal(response.status, 201)
  const { project } = await response.json()
  const clips = await pool.query('SELECT clip_id, clip_order FROM clips WHERE project_id = $1 ORDER BY clip_order', [project.projectId])
  assert.equal(new Set(clips.rows.map((clip) => clip.clip_id)).size, 3)
  assert.deepEqual(clips.rows.map((clip) => clip.clip_order), [1, 2, 3])
  const retrieved = await fetch(`${baseUrl}/api/projects/${project.projectId}`)
  assert.equal(retrieved.status, 200)
  assert.deepEqual((await retrieved.json()).project.clipNames, clipNames)
})

test('retrieval orders stored clips even when they were inserted out of order', async () => {
  const projectId = randomUUID()
  await pool.query('INSERT INTO projects (project_id, duration) VALUES ($1, $2)', [projectId, 90])
  for (const clipOrder of [3, 1, 2]) {
    await pool.query(
      'INSERT INTO clips (clip_id, project_id, original_name, clip_order) VALUES ($1, $2, $3, $4)',
      [randomUUID(), projectId, `clip${clipOrder}.mp4`, clipOrder],
    )
  }
  const response = await fetch(`${baseUrl}/api/projects/${projectId}`)
  assert.equal(response.status, 200)
  assert.deepEqual((await response.json()).project.clipNames, ['clip1.mp4', 'clip2.mp4', 'clip3.mp4'])
})

test('unknown valid UUIDs and malformed UUIDs return the same 404 response', async () => {
  for (const projectId of [randomUUID(), 'not-a-project', '00000000-0000-0000-0000-00000000000g', "'; DROP TABLE projects; --"]) {
    const response = await fetch(`${baseUrl}/api/projects/${encodeURIComponent(projectId)}`)
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { success: false, message: 'Project not found' })
  }
})

test('SQL injection-like text is stored literally without changing the schema', async () => {
  const details = {
    ...validDetails,
    clipNames: ["beach'); DROP TABLE projects; --.mp4"],
    editingPrompt: "Robert'); DROP TABLE clips; -- $1 'quoted'",
  }
  const response = await postProject(details)
  assert.equal(response.status, 201)
  const { project } = await response.json()
  const retrieved = await fetch(`${baseUrl}/api/projects/${project.projectId}`)
  assert.equal(retrieved.status, 200)
  assert.deepEqual(await retrieved.json(), { success: true, project })
  const stored = await pool.query(
    `SELECT p.editing_prompt, c.original_name
     FROM projects p JOIN clips c ON c.project_id = p.project_id
     WHERE p.project_id = $1`,
    [project.projectId],
  )
  assert.equal(stored.rows[0].editing_prompt, details.editingPrompt)
  assert.equal(stored.rows[0].original_name, details.clipNames[0])
})

test('a failed second clip rolls back the project and first clip and releases the client', async (context) => {
  const editingPrompt = `rollback-${randomUUID()}`
  const before = await pool.query('SELECT (SELECT count(*) FROM projects) AS projects, (SELECT count(*) FROM clips) AS clips')
  // PostgreSQL TEXT rejects NUL bytes. This fails a real clip INSERT after the
  // project and the first clip have already been inserted inside the transaction.
  const errorLog = context.mock.method(console, 'error', () => {})
  let response
  try {
    response = await postProject({ ...validDetails, editingPrompt, clipNames: ['first.mp4', 'broken\u0000.mp4'] })
  } finally {
    errorLog.mock.restore()
  }
  assert.equal(response.status, 500)
  assert.deepEqual(await response.json(), { success: false, message: 'An unexpected server error occurred.' })
  const after = await pool.query('SELECT (SELECT count(*) FROM projects) AS projects, (SELECT count(*) FROM clips) AS clips')
  assert.deepEqual(after.rows, before.rows)
  const partial = await pool.query('SELECT project_id FROM projects WHERE editing_prompt = $1', [editingPrompt])
  assert.equal(partial.rows.length, 0)
  assert.equal(pool.totalCount, pool.idleCount, 'rollback releases its client')
  assert.equal(pool.waitingCount, 0)
  const retry = await postProject(validDetails)
  assert.equal(retry.status, 201, 'the pool remains usable after rollback')
})

test('schema defaults and constraints protect project and clip relationships', async () => {
  const projectId = randomUUID()
  const result = await pool.query('INSERT INTO projects (project_id, duration) VALUES ($1, $2) RETURNING *', [projectId, 1])
  assert.equal(result.rows[0].reference_link, '')
  assert.equal(result.rows[0].editing_prompt, '')
  assert.equal(result.rows[0].status, 'AWAITING_UPLOAD')

  const insertClip = (parentId, order, fileSize = null) => pool.query(
    'INSERT INTO clips (clip_id, project_id, original_name, clip_order, file_size) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [randomUUID(), parentId, 'test.mp4', order, fileSize],
  )
  const clip = await insertClip(projectId, 1, 0)
  assert.equal(clip.rows[0].upload_status, 'PENDING')
  assert.equal(clip.rows[0].file_size, '0') // pg returns BIGINT as strings to avoid precision loss.
  await assert.rejects(insertClip(randomUUID(), 1), { code: '23503' }) // foreign key
  await assert.rejects(insertClip(projectId, 1), { code: '23505' }) // unique position
  await assert.rejects(insertClip(projectId, 0), { code: '23514' })
  await assert.rejects(insertClip(projectId, -1), { code: '23514' })
  await assert.rejects(insertClip(projectId, 2, -1), { code: '23514' })
  await assert.rejects(insertClip(null, 2), { code: '23502' })
  await assert.rejects(pool.query('INSERT INTO projects (project_id, duration) VALUES ($1, $2)', [randomUUID(), 0]), { code: '23514' })

  await pool.query('DELETE FROM projects WHERE project_id = $1', [projectId])
  const remaining = await pool.query('SELECT clip_id FROM clips WHERE project_id = $1', [projectId])
  assert.equal(remaining.rows.length, 0, 'deleting a project cascades to its clips')
})

test('running schema initialization repeatedly preserves saved projects and clips', async () => {
  const response = await postProject(validDetails)
  assert.equal(response.status, 201)
  const { project } = await response.json()
  await pool.query(schema)
  await pool.query(schema)
  const retrieved = await fetch(`${baseUrl}/api/projects/${project.projectId}`)
  assert.equal(retrieved.status, 200)
  assert.deepEqual(await retrieved.json(), { success: true, project })
})

async function startBackend() {
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, NODE_ENV: 'test', PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Backend startup timed out')), 15000)
      let output = ''
      child.stdout.on('data', (chunk) => {
        output += chunk.toString()
        const match = output.match(/server is running at (http:\/\/localhost:\d+)/)
        if (match) {
          clearTimeout(timer)
          resolve(match[1])
        }
      })
      child.once('error', () => {
        clearTimeout(timer)
        reject(new Error('Could not launch the backend process'))
      })
      child.once('exit', () => {
        clearTimeout(timer)
        reject(new Error('Backend exited before listening; check test database configuration'))
      })
      // Drain stderr without printing database errors into a test failure.
      child.stderr.resume()
    })
    return { child, url }
  } catch (error) {
    await stopBackend(child)
    throw error
  }
}

async function stopBackend(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const closed = once(child, 'exit')
  // Windows terminates this child; Unix delivers SIGTERM. Either way the next
  // process must retrieve committed data using entirely new pg connections.
  child.kill('SIGTERM')
  await closed
}

test('a project survives stopping and restarting the actual backend process', { timeout: 45000 }, async () => {
  let backend = await startBackend()
  try {
    const response = await fetch(`${backend.url}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validDetails),
    })
    assert.equal(response.status, 201)
    const { project } = await response.json()
    await stopBackend(backend.child)
    backend = await startBackend()
    const retrieved = await fetch(`${backend.url}/api/projects/${project.projectId}`)
    assert.equal(retrieved.status, 200)
    assert.deepEqual(await retrieved.json(), { success: true, project })
  } finally {
    await stopBackend(backend.child)
  }
})
