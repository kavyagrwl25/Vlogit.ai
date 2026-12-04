import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const serverDirectory = fileURLToPath(new URL('..', import.meta.url))
const importDatabase = `
  try {
    const { pool } = await import('./src/config/db.js')
    await pool.end()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
`

function runNode(argumentsList, environment = {}) {
  return spawnSync(process.execPath, argumentsList, {
    cwd: serverDirectory,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://postgres:development-secret@localhost:5432/vlogit',
      TEST_DATABASE_URL: '',
      ...environment,
    },
    encoding: 'utf8',
    timeout: 12000,
    windowsHide: true,
  })
}

test('missing TEST_DATABASE_URL is rejected without falling back to development', () => {
  const result = runNode(['--input-type=module', '-e', importDatabase])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Set TEST_DATABASE_URL/)
  assert.doesNotMatch(result.stderr, /development-secret/)
})

test('test configuration rejects other databases and query-string overrides', () => {
  for (const url of [
    'postgresql://postgres:test-secret@localhost:5432/vlogit',
    'postgresql://postgres:test-secret@localhost:5432/other',
    'postgresql://postgres:test-secret@localhost:5432/vlogit_test?database=vlogit',
    'postgresql://postgres:test-secret@localhost:5432/vlogit_test?options=-csearch_path=public',
    'postgresql://postgres:test-secret@localhost:5432/vlogit_test#fragment',
  ]) {
    const result = runNode(['--input-type=module', '-e', importDatabase], { TEST_DATABASE_URL: url })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /must target exactly vlogit_test/)
    assert.doesNotMatch(result.stderr, /test-secret|development-secret/)
  }
})

test('invalid connection URLs are rejected without exposing their contents', () => {
  for (const url of ['not-a-url-test-secret', 'https://postgres:test-secret@localhost/vlogit_test', 'postgresql://localhost/']) {
    const result = runNode(['--input-type=module', '-e', importDatabase], { TEST_DATABASE_URL: url })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /valid PostgreSQL connection URL/)
    assert.doesNotMatch(result.stderr, /test-secret|development-secret/)
  }
})

test('a pool can be created and closed without opening a database connection', () => {
  const result = runNode(['--input-type=module', '-e', importDatabase], {
    TEST_DATABASE_URL: 'postgresql://postgres:test-secret@localhost:5432/vlogit_test',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
})

test('server startup reports missing credentials before opening HTTP', () => {
  const result = runNode(['src/server.js'])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Unable to start Vlogit.AI.*Set TEST_DATABASE_URL/)
  assert.doesNotMatch(result.stdout, /server is running/)
  assert.doesNotMatch(result.stderr, /development-secret/)
})

test('server startup reports an unreachable database without credentials', () => {
  const result = runNode(['src/server.js'], {
    TEST_DATABASE_URL: 'postgresql://postgres:test-secret@127.0.0.1:1/vlogit_test',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Unable to start Vlogit.AI.*Cannot reach PostgreSQL/)
  assert.doesNotMatch(result.stdout, /server is running/)
  assert.doesNotMatch(result.stderr, /test-secret|development-secret/)
})

test('schema initialization reports missing credentials and exits', () => {
  const result = runNode(['database/init.js'])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /Database initialization failed.*Set TEST_DATABASE_URL/)
  assert.doesNotMatch(result.stderr, /development-secret/)
})
