# Vlogit.AI - Phase 3

Vlogit.AI prepares and reviews vlog projects using React, JavaScript, Vite, and Tailwind CSS. Its Node.js + Express 5 API now saves project metadata and associated clip records in PostgreSQL using `pg` and raw SQL. Committed projects survive backend restarts.

Only metadata is sent to the backend. Actual video `File` objects stay in React state on your device. Uploads, video inspection/processing, AI, authentication, cloud storage, background jobs, and timeline generation are outside this phase.

## Install PostgreSQL on Windows

Use Node.js 22.20+ or a compatible newer version. Check Node and npm in PowerShell:

```powershell
node --version
npm --version
```

1. Open the [official PostgreSQL Windows download page](https://www.postgresql.org/download/windows/) and follow its EDB installer link. Install a supported 64-bit version.
2. Select **PostgreSQL Server**, **pgAdmin 4**, and **Command Line Tools**. Stack Builder add-ons are not needed for this project.
3. Keep port **5432** unless it is already in use. Set and remember the password for the PostgreSQL `postgres` user; use it in the server connection URLs later.
4. Finish installation. Open Windows **Services**, find `postgresql-x64-<version>`, and confirm it is Running. Start it if necessary. PostgreSQL runs independently of Node.
5. Open **SQL Shell (psql)** from the Start menu. Accept `localhost`, database `postgres`, port `5432`, and user `postgres`, then enter your password. The password does not appear while typing.

In SQL Shell, check the connection and create the two databases:

```sql
SELECT version();
CREATE DATABASE vlogit;
CREATE DATABASE vlogit_test;
\l
\q
```

Run each `CREATE DATABASE` once, outside a transaction. If a database already exists, keep it; do not drop it.

Alternatively, in **pgAdmin**, expand Servers, connect to the local PostgreSQL server with the same password, then right-click **Databases > Create > Database**. Create `vlogit` with owner `postgres`, then repeat for `vlogit_test`. If no server is registered, right-click Servers > Register > Server; give it a name, then use host `localhost`, port `5432`, maintenance database `postgres`, and username `postgres` on the Connection tab.

If `psql` is on PATH, you can open it from PowerShell instead:

```powershell
psql -h localhost -p 5432 -U postgres -d postgres
```

If PowerShell cannot find `psql`, use SQL Shell or the full executable path. For example, for PostgreSQL 18 (replace `18` with your installed version):

```powershell
& 'C:\Program Files\PostgreSQL\18\bin\psql.exe' -h localhost -p 5432 -U postgres -d postgres
```

## Configure local environment files

From the repository root, copy examples only if the corresponding local file is missing:

```powershell
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (!(Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
```

Edit `server/.env`, preserving other settings and replacing both `YOUR_PASSWORD` placeholders with your PostgreSQL password:

```dotenv
PORT=5000
CLIENT_URL=http://localhost:5173
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/vlogit
TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/vlogit_test
```

Use your installation's port and username if different. Percent-encode special characters in URL passwords (for example, `@` becomes `%40`, `#` becomes `%23`, and `%` becomes `%25`). Do not enter passwords in source files, Postman bodies, or React settings. Local `.env` files are ignored by Git. The setup added only missing database placeholders to the existing local server file; you still need to supply real credentials.

`client/.env` contains only the API's public address:

```dotenv
VITE_API_URL=http://localhost:5000
```

`VITE_` values are included in the frontend bundle. Never put database credentials there. Restart the relevant dev server after changing an environment variable.

## Initialize and start

In the first PowerShell terminal, from the repository root:

```powershell
cd server
npm install
npm run db:init
npm run dev
```

`db:init` connects to the existing database from `DATABASE_URL` and runs `database/schema.sql`. It creates tables and constraints; it does not create the database itself. It is safe to rerun against the same schema and preserves existing records. `CREATE TABLE IF NOT EXISTS` is initialization, not a migration system: future table changes need explicit migrations. Leave `NODE_ENV` unset during normal development.

The server verifies a PostgreSQL connection **before** opening its HTTP port. Missing configuration, authentication problems, an unreachable server, or a missing database produce a useful error without printing the connection URL. Once ready, it prints `Vlogit.AI server is running at http://localhost:5000`. `npm start` runs without nodemon. Ctrl+C/SIGINT or SIGTERM stops HTTP requests, drains in-flight requests, then closes the pool. Forced process termination cannot run graceful shutdown handlers; committed database records still remain.

In a second terminal, from the repository root:

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173`. If Vite chooses another port, free port 5173 or update `CLIENT_URL` to match that exact frontend origin and restart the backend. Use `localhost` consistently; `127.0.0.1` is a different CORS origin.

If startup fails, confirm the Windows PostgreSQL service is running, both databases exist, the password/port are correct, and neither URL contains `YOUR_PASSWORD`. If requests return 500 after a successful startup, check that `npm run db:init` succeeded against the same database. The existing Express middleware keeps unexpected API errors generic.

## How React, Express, and PostgreSQL connect

1. `ProjectSetupForm` owns the actual selected files and validates the form. Reviewing passes a metadata snapshot (`clipNames`, `referenceLink`, `editingPrompt`, and numeric `duration`) to `ProjectSetupPage`.
2. Create Project calls `client/src/api/projectApi.js`, which sends JSON using Fetch to `POST /api/projects`. No multipart form or file bytes are sent.
3. Express applies the existing CORS and JSON parser, then the project router calls the controller. The controller preserves validation and trimming, ignores unrecognized fields, and checks PostgreSQL's INTEGER maximum of `2147483647` seconds.
4. The controller calls the repository. The repository generates a project UUID with Node's `crypto.randomUUID()`, borrows a client from the pool, and starts `BEGIN`.
5. On that same client, it inserts the project and one clip row per selected name. Each clip gets its own UUID, a `project_id`, an order starting at 1, and `PENDING` upload status. Storage fields stay NULL.
6. `COMMIT` makes the complete project permanent. If any insert fails, `ROLLBACK` undoes the project and every clip from that transaction. `finally` always releases the client; a connection that cannot roll back is discarded.
7. The repository converts snake_case database columns into the existing camelCase API response. Express returns 201, and React displays the project ID and Awaiting Upload status.
8. `GET /api/projects/:projectId` uses one SQL query with a LEFT JOIN and an ordered `array_agg` to rebuild `clipNames`. Unknown UUIDs and malformed IDs both return the existing 404 response.

The form/review flow, file selection, styling, disabled/loading states, duplicate-submit protection, and retry behavior remain the same. Browser state still clears on refresh; the UI does not automatically reopen stored projects. Save a project ID to retrieve it through the API later. Projects created in the old in-memory Map cannot be recovered after that old process exits.

## Database concepts and schema

- **Connection pooling:** `pg.Pool` reuses a small group of connections rather than opening a new connection for every request. Borrowed clients must be released. `pool.end()` closes the connections when a script, test suite, or server shuts down. See the [node-postgres pool documentation](https://node-postgres.com/apis/pool).
- **Repository:** `projectRepository.js` holds SQL and database-to-API mapping so the controller can focus on HTTP validation and responses.
- **Foreign key:** `clips.project_id` references `projects.project_id`. A clip cannot refer to a missing project. One project can have many clips; every clip has exactly one project. `ON DELETE CASCADE` deletes a project's clips when its project row is deleted. No delete endpoint is added in this phase.
- **Parameterized queries:** SQL uses `$1`, `$2`, etc., with separate value arrays. Filenames and prompts remain data, even if they look like SQL.
- **Transactions:** `BEGIN`, `COMMIT`, and `ROLLBACK` make project creation all-or-nothing. All transaction queries must use the same client, as explained in the [node-postgres transaction guide](https://node-postgres.com/features/transactions).

`projects` contains the UUID, optional reference/prompt (stored as empty strings), positive INTEGER duration, status, and creation/update timestamps. `updated_at` starts at the creation time; there is no update endpoint in this phase. Future update queries must set it appropriately.

`clips` contains its UUID, parent UUID, original name, selection order, upload status, creation time, and nullable `stored_name`, `storage_path`, `file_size`, and `mime_type`. The file size must be non-negative when present. There are no video binaries or duplicate `clip_names` arrays in `projects`.

`UNIQUE(project_id, clip_order)` prevents duplicate positions within a project; positive-order checks prevent zero/negative positions. Identical original filenames are allowed because UUIDs distinguish clips. The unique constraint already creates an index beginning with `project_id`, so no redundant foreign-key index is added.

## Files changed in Phase 3

New files:

| File | Responsibility |
| --- | --- |
| `server/src/config/db.js` | Loads server dotenv settings, validates connection configuration, exports the pool, verifies connectivity, guards the test database, and formats safe connection errors. |
| `server/src/repositories/projectRepository.js` | Parameterized SQL, UUIDs, transactional creation, ordered retrieval, and API mapping. |
| `server/database/schema.sql` | Repeatable initialization of normalized projects/clips tables and their constraints. |
| `server/database/init.js` | Runs schema initialization and always closes its pool. |
| `server/test/databaseConfig.test.js` | Tests configuration guards, secret-free failures, and pool cleanup without requiring PostgreSQL. |

Modified files:

| File | Change |
| --- | --- |
| `server/src/controllers/projectController.js` | Replaces the Map with async repository calls and adds a duration overflow error; keeps existing validation/messages. |
| `server/src/server.js` | Checks PostgreSQL before listening and closes HTTP/pool connections on graceful shutdown. |
| `server/package.json`, `server/package-lock.json` | Adds only `pg` as a direct dependency and adds `npm run db:init`. |
| `server/.env.example` | Documents development/test database URL placeholders. |
| `server/.env` (local, ignored) | Adds only missing database placeholders; preserves existing values. |
| `server/test/projects.test.js` | Preserves the original 32 HTTP tests and adds guarded database setup/cleanup plus 10 persistence integration tests. |
| `client/src/pages/ProjectSetupPage.jsx` | Corrects one privacy sentence to describe permanent metadata storage. |
| `client/README.md` | Describes persistence and the API duration limit. |
| `README.md` | Phase 3 setup, learning notes, API examples, and verification. |

`server/src/routes/projectRoutes.js`, the API client, form, picker, and review components retain their existing behavior. The pre-existing uncommitted whitespace change in `server/src/app.js` is preserved; Phase 3 did not otherwise change that file. No commits or pushes were made.

## Test project creation and retrieval in Postman

Start the backend first and use `http://localhost:5000` as the base URL.

1. Send **GET** `http://localhost:5000/api/health`. Expect 200 with `success: true` and `Vlogit.AI server is running`.
2. Send **POST** `http://localhost:5000/api/projects`. Under Body, choose **raw > JSON** (Content-Type `application/json`) and use this body:

```json
{
  "clipNames": ["beach.mp4", "hotel.mp4"],
  "referenceLink": "",
  "editingPrompt": "Create a cinematic travel vlog",
  "duration": 90
}
```

Expect HTTP 201 with the same Phase 2 response contract:

```json
{
  "success": true,
  "message": "Project created successfully",
  "project": {
    "projectId": "generated-uuid",
    "clipNames": ["beach.mp4", "hotel.mp4"],
    "referenceLink": "",
    "editingPrompt": "Create a cinematic travel vlog",
    "duration": 90,
    "status": "AWAITING_UPLOAD",
    "createdAt": "ISO timestamp"
  }
}
```

3. Copy `project.projectId` and send **GET** `http://localhost:5000/api/projects/<copied-projectId>`. Expect 200 with `{ "success": true, "project": { ... } }`, matching the created project exactly. Clip IDs and storage fields stay internal.
4. Send GET with `not-a-project` or an unknown valid UUID. Expect 404 with `{ "success": false, "message": "Project not found" }`.

Validation examples (change one field at a time):

| Change | Expected result |
| --- | --- |
| Empty clip list or four clips | 400 with `errors.clipNames`. |
| Non-MP4 filename | 400 with `errors.clipNames`. |
| Duration `0`, `-1`, `1.5`, or string `"90"` | 400 with the existing positive-whole-number message. |
| Duration `2147483648` | 400 with `errors.duration` explaining the INTEGER maximum. |
| Reference `https://example.com/video` | 400 with `errors.referenceLink`. |
| Omit the optional reference/prompt or send empty strings | 201; stored as empty strings. |
| Two clips named `same.mp4` | 201; separate clip rows with orders 1 and 2. |
| Malformed JSON | Existing JSON 400 response. |
| Unknown route | Existing JSON 404 route response. |

Do not attach files or use multipart/form-data in this phase.

## View records in pgAdmin

Expand **Servers > your server > Databases > vlogit > Schemas > public > Tables**. Refresh Tables after initializing the schema. Right-click `projects` or `clips` and choose **View/Edit Data > All Rows**. PostgreSQL stores timestamps with timezone; pgAdmin may display them in the session timezone while the API returns ISO timestamps.

Open the Query Tool on **vlogit** and run:

```sql
SELECT * FROM projects;

SELECT * FROM clips;

SELECT p.project_id, p.editing_prompt,
       c.original_name, c.clip_order
FROM projects p
JOIN clips c ON p.project_id = c.project_id
ORDER BY p.project_id, c.clip_order;
```

The same `project_id` links the project to its clips. A two-clip creation produces one project row and two clip rows, orders 1 and 2, with `PENDING` upload status and NULL storage values.

To verify persistence manually:

1. Create a project through Postman or the UI and save its ID.
2. Stop the backend with Ctrl+C. Keep PostgreSQL running.
3. Restart the backend with `npm start` in `server`.
4. GET the saved ID in Postman. Expect 200 and the same project.
5. Refresh pgAdmin; the same rows remain. Rerunning `npm run db:init` also preserves them.

## Run tests and the production build

Create/configure `vlogit_test` first. From the repository root:

```powershell
cd server
npm test
```

Tests force `NODE_ENV=test` **before** importing the app/database and use only `TEST_DATABASE_URL`; there is no development URL fallback. The URL must name exactly `vlogit_test` and must not contain query parameters or fragments. The actual connected database name is checked before setup and immediately before each cleanup. Tests initialize their own schema and **clear `projects` and `clips` in `vlogit_test` before and after the suite**. Treat that database as disposable and run only one integration suite against it at a time. They do not clear `vlogit` or another named database.

The original 32 HTTP assertions/behaviors remain: health, project creation and IDs, complete retrieval, malformed IDs, all existing validation/trimming, optional fields, supported YouTube forms, ignored client-controlled fields, malformed JSON, unknown routes, and CORS preflight.

Ten additional integration tests cover INTEGER limits, persisted normalized rows, unique clip IDs and parent relationships, selection order (including out-of-order inserts), identical filenames, nullable storage, default statuses, unknown UUIDs, literal SQL-like inputs, a real failed clip INSERT followed by transaction rollback, schema constraints/cascading deletion, repeat initialization, and stopping/restarting the actual backend process. A NUL byte in the second filename deliberately causes PostgreSQL to reject that INSERT; the test checks that the first clip and project were rolled back and the pool remains usable. Teardown asserts that all pool connections close.

Seven configuration tests run without PostgreSQL. To run only those:

```powershell
node --test test/databaseConfig.test.js
```

From another terminal at the repository root, build the frontend:

```powershell
cd client
npm run build
```

Verification on this machine:

- `pg` installation succeeded; npm reported zero server dependency vulnerabilities.
- `npm run build` passed.
- A separate HTTP smoke run passed 30 checks without opening a database connection: health, malformed project IDs, field/body validation (including duration overflow), malformed JSON, unknown routes, and CORS. All original HTTP test bodies/assertions were also checked against Git and remain unchanged.
- `npm test` was attempted: **7 configuration tests passed; 42 HTTP/database tests reported a setup-hook failure because PostgreSQL refused the connection**. Their database assertions did not execute.
- PostgreSQL was not found on PATH, in the standard installation directory, or in Windows services; port 5432 was unreachable. Database credentials were initially missing, and only placeholders were added.
- Real schema initialization, successful database writes, rollback, pool cleanup with live connections, pgAdmin/Postman checks, and restart persistence are **unverified here**. Run the steps above after installing/configuring PostgreSQL. The suite intentionally fails instead of silently substituting in-memory storage or skipping integration checks.
- Browser interaction checks were not run. The frontend change is limited to explanatory text; its production build passed.

## Phase 4

Actual uploads and populating the nullable clip storage fields remain for Phase 4. This phase ends with permanent metadata, `AWAITING_UPLOAD` projects, and `PENDING` clips. Multer, FFmpeg/FFprobe, Gemini/other AI, authentication, S3, Redis/BullMQ, Docker, and timeline generation have not been added.
