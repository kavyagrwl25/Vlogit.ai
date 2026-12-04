import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import app from '../src/app.js'

let server
let baseUrl
const validDetails = {
  clipNames: ['beach.mp4', 'hotel.mp4', 'sunset.mp4'],
  referenceLink: 'https://youtu.be/dQw4w9WgXcQ',
  editingPrompt: 'Create a cinematic Goa travel vlog',
  duration: 90,
}

before(async () => {
  // Port 0 asks the OS for a free port, without disturbing a running dev server.
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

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
