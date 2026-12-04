import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import pg from 'pg'

// Resolve .env from this file so scripts also work outside the server directory.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true })

const isTest = process.env.NODE_ENV === 'test'
const variableName = isTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL'
const connectionString = process.env[variableName]

if (!connectionString?.trim()) {
  throw new Error(`Set ${variableName} in server/.env before connecting to PostgreSQL.`)
}

let databaseUrl
try {
  databaseUrl = new URL(connectionString)
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) || !databaseUrl.hostname || databaseUrl.pathname.length <= 1) {
    throw new Error()
  }
} catch {
  // Do not include the connection string: it can contain a password.
  throw new Error(`${variableName} must be a valid PostgreSQL connection URL with a database name.`)
}

// Test URLs cannot override the database or search path through query parameters.
// Never fall back to DATABASE_URL, PGDATABASE, or the development database.
if (isTest && (databaseUrl.pathname !== '/vlogit_test' || databaseUrl.search || databaseUrl.hash)) {
  throw new Error('TEST_DATABASE_URL must target exactly vlogit_test, without query parameters or a fragment.')
}

export const pool = new pg.Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
})

export function databaseErrorMessage(error) {
  switch (error.code) {
    case 'ECONNREFUSED':
      return 'Cannot reach PostgreSQL. Start its Windows service and check the host and port in server/.env.'
    case '28P01':
    case '28000':
      return 'PostgreSQL authentication failed. Check the username and password in server/.env.'
    case '3D000':
      return 'The PostgreSQL database does not exist. Create it using pgAdmin or psql first.'
    case 'ENOTFOUND':
      return 'The PostgreSQL host could not be found. Check the host in server/.env.'
    case '42501':
      return 'The PostgreSQL user lacks permission for this operation. Check database ownership and permissions.'
    default:
      return 'PostgreSQL operation failed. Check the service, connection settings, and database schema in the README.'
  }
}

// Idle connections can fail too. Log a useful message without raw database errors.
pool.on('error', (error) => {
  console.error(databaseErrorMessage(error))
})

export async function verifyDatabaseConnection() {
  let result
  try {
    result = await pool.query('SELECT current_database() AS database_name')
  } catch (error) {
    throw new Error(databaseErrorMessage(error))
  }

  if (isTest && result.rows[0].database_name !== 'vlogit_test') {
    throw new Error('Refusing to run tests: the connected database is not vlogit_test.')
  }
}
