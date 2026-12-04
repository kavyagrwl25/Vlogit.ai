import { readFile } from 'node:fs/promises'

let pool

try {
  const database = await import('../src/config/db.js')
  pool = database.pool
  await database.verifyDatabaseConnection()
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')

  try {
    await pool.query(schema)
  } catch (error) {
    throw new Error(database.databaseErrorMessage(error))
  }

  console.log('PostgreSQL schema initialized. Existing records were preserved.')
} catch (error) {
  console.error(`Database initialization failed. ${error.message}`)
  process.exitCode = 1
} finally {
  if (pool) await pool.end()
}
