import { randomUUID } from 'node:crypto'
import { pool } from '../config/db.js'

// Keep database names internal and preserve the Phase 2 API contract.
function mapProject(row, clipNames = row.clip_names) {
  return {
    projectId: row.project_id,
    clipNames,
    referenceLink: row.reference_link,
    editingPrompt: row.editing_prompt,
    duration: row.duration,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  }
}

export async function createProject(details) {
  const projectId = randomUUID()
  const client = await pool.connect()
  let discardClient = false

  try {
    // All statements use this client: a transaction belongs to one connection.
    await client.query('BEGIN')
    const result = await client.query(
      `INSERT INTO projects (project_id, reference_link, editing_prompt, duration)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [projectId, details.referenceLink, details.editingPrompt, details.duration],
    )

    const clipNames = []
    for (const [index, originalName] of details.clipNames.entries()) {
      const clipResult = await client.query(
        `INSERT INTO clips (clip_id, project_id, original_name, clip_order, upload_status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING original_name`,
        [randomUUID(), projectId, originalName, index + 1, 'PENDING'],
      )
      clipNames.push(clipResult.rows[0].original_name)
    }

    const project = mapProject(result.rows[0], clipNames)
    await client.query('COMMIT')
    return project
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // A broken connection must be removed instead of reused by the next request.
      discardClient = true
    }
    throw error
  } finally {
    client.release(discardClient)
  }
}

export async function getProjectById(projectId) {
  // PostgreSQL rejects invalid UUIDs; keep the existing API's 404 behavior.
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(projectId)) {
    return null
  }

  // A single query reads the project and its clips from a consistent snapshot.
  const result = await pool.query(
    `SELECT p.*,
            COALESCE(
              array_agg(c.original_name ORDER BY c.clip_order)
                FILTER (WHERE c.clip_id IS NOT NULL),
              ARRAY[]::TEXT[]
            ) AS clip_names
     FROM projects p
     LEFT JOIN clips c ON c.project_id = p.project_id
     WHERE p.project_id = $1
     GROUP BY p.project_id`,
    [projectId],
  )

  return result.rows.length ? mapProject(result.rows[0]) : null
}
