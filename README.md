# Vlogit.AI — Phase 2

Phase 2 connects the existing React review flow to a Node.js + Express API. Only project metadata is sent. Video files stay local. There is no upload, processing, permanent storage, authentication, or AI integration.

## Run in two terminals

Use Node.js 22.20+ or a compatible newer version. From the repository root, start the backend:

```powershell
cd server
npm install
npm run dev
```

The backend prints `Vlogit.AI server is running at http://localhost:5000`. `npm start` runs without nodemon. Nodemon restarts the server when backend code changes, clearing its temporary projects.

In a second terminal, start the frontend:

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173`. If Vite selects a different port, free port 5173 or update `CLIENT_URL` to match the frontend's exact origin and restart the backend. Use `localhost` consistently: `127.0.0.1` is a different CORS origin.

The local `.env` files have been created and are ignored by Git. For a fresh checkout, copy each `.env.example` to `.env` if it does not already exist. Preserve any existing values.

`server/.env`:

```dotenv
PORT=5000
CLIENT_URL=http://localhost:5173
```

`client/.env`:

```dotenv
VITE_API_URL=http://localhost:5000
```

Restart the relevant dev server after changing an environment variable. `VITE_` values are included in the frontend bundle, so they must never contain secrets.

## How data travels

1. `ProjectSetupForm` owns the actual `File` objects and validates the inputs.
2. Preview passes a metadata snapshot to `ProjectSetupPage`: `clipNames`, `referenceLink`, `editingPrompt`, and numeric `duration`.
3. `ProjectReview` calls the page's creation handler. The handler requires a current review, blocks duplicate submissions, sets loading, and clears previous errors.
4. `projectApi.js` uses Fetch to POST JSON to `/api/projects` at `VITE_API_URL`.
5. Express applies CORS and parses JSON. The project router calls the controller, which validates the data again.
6. The controller selects recognized fields, trims strings, generates a UUID and timestamp, sets `AWAITING_UPLOAD`, and stores the project in a module-scope `Map`.
7. Express returns HTTP 201 and the project as JSON. Fetch parses it, and React displays the project ID and Awaiting Upload status.

The form, preview button, and file drops are disabled during creation so the response always belongs to the reviewed details. After success, Create Project stays disabled. Editing clears that confirmation and requires another preview. A failed request leaves creation available for retry. Backend field messages are preserved in the displayed error.

The `Map` stores `projectId → project`. `set()` saves a project and `get()` retrieves it by ID. Module scope keeps the same Map across requests in one server process. It is temporary memory: restarting the process clears all entries, refreshing the browser does not, and separate server processes do not share projects.

## Files and responsibilities

New files:

| File | Purpose |
| --- | --- |
| `server/src/server.js` | Loads dotenv before app configuration and starts listening on the configured port. |
| `server/src/app.js` | Configures Express, CORS, JSON parsing, health check, routes, and JSON error responses. |
| `server/src/routes/projectRoutes.js` | Maps POST creation and GET retrieval routes to controller functions. |
| `server/src/controllers/projectController.js` | Validates metadata, generates IDs, and stores/retrieves projects in the Map. |
| `server/package.json` | Declares the requested backend dependencies and start/dev/test commands. |
| `server/package-lock.json` | Locks installed dependency versions for reproducible installs. |
| `server/.gitignore` | Excludes dependencies, local environment values, and npm cache files. |
| `server/.env`, `server/.env.example` | Local backend settings and a tracked configuration example. |
| `server/test/projects.test.js` | Tests the real HTTP API with Node's built-in test runner. |
| `client/src/api/projectApi.js` | Implements `createProject()` and `getProjectById()` with Fetch and error handling. |
| `client/.env`, `client/.env.example` | Local API URL and a tracked configuration example. |
| `README.md` | Explains setup, data flow, files, tests, and Postman usage. |

Modified files:

| File | Change |
| --- | --- |
| `client/src/pages/ProjectSetupPage.jsx` | Adds creation state, guarded async request handling, prop wiring, and accurate privacy text. |
| `client/src/components/ProjectReview.jsx` | Adds Create Project, loading/disabled behavior, retry errors, and success details. |
| `client/src/components/ProjectSetupForm.jsx` | Adds a disabled fieldset while creation is pending; preserves validation and local files. |
| `client/src/components/ClipPicker.jsx` | Ignores file drops during creation; keeps existing selection/removal behavior. |
| `client/src/index.css` | Styles the new confirmation and disabled button using the existing design. |
| `client/.gitignore` | Ignores local environment files while allowing `.env.example`. |
| `client/README.md` | Updates the frontend explanation for Phase 2. |

## Test the API with Postman

Start the backend first. Use `http://localhost:5000` as the base URL.

1. **Health:** select GET, enter `http://localhost:5000/api/health`, and click Send. Expect HTTP 200 with `success: true` and `Vlogit.AI server is running`.
2. **Create:** select POST and enter `http://localhost:5000/api/projects`. Under Body, choose raw and JSON (this sets `Content-Type: application/json`). Paste the body below and click Send. Expect HTTP 201, a generated UUID, `AWAITING_UPLOAD`, and an ISO timestamp.
3. **Retrieve:** copy `project.projectId` from the creation response. Send GET to `http://localhost:5000/api/projects/<copied-projectId>`. Expect HTTP 200 with the same complete project. Replace the ID with `unknown` to see HTTP 404 and `Project not found`.

```json
{
  "clipNames": ["beach.mp4", "hotel.mp4", "sunset.mp4"],
  "referenceLink": "https://youtu.be/dQw4w9WgXcQ",
  "editingPrompt": "Create a cinematic Goa travel vlog",
  "duration": 90
}
```

For validation checks, resend POST with one change at a time:

| Change | Expected result |
| --- | --- |
| `clipNames: []` | 400 with `errors.clipNames`. |
| Four clip names | 400 with `errors.clipNames`. |
| A `.mov` filename | 400 with `errors.clipNames`. |
| Duration `0`, `-1`, `1.5`, or string `"90"` | 400 with `errors.duration`. |
| Reference `https://example.com/video` | 400 with `errors.referenceLink`. |
| Empty strings for reference and prompt, or omit both | 201; optional fields are stored as empty strings. |
| Raw body `{"duration":` with JSON content type | 400 with a valid-JSON error. |
| GET `/api/missing` | 404 JSON route error. |

Restart the backend, then retrieve an earlier ID to confirm temporary storage returns 404. Do not use multipart/form-data or attach video files.

## Verification

```powershell
cd server
npm test
```

The 32 HTTP tests cover health, creation, unique IDs, retrieval, missing projects, invalid/non-object bodies, clip validation, duration validation, supported/invalid YouTube URLs, optional fields, trimming, ignored unknown fields, malformed JSON, unknown routes, and CORS preflight.

Verification completed for this implementation: all 32 backend tests and the production build passed. The actual frontend Fetch module also created and retrieved a project, preserved backend validation/404 messages, and produced a useful connection error with the backend stopped. Rendered-component checks passed for pre-review, ready, changed, loading, success, retry, and the disabled form. The backend dependency audit reported zero vulnerabilities.

The interactive browser check could not run: Computer Use stopped because it could not confidently determine Chrome's current URL. Actual double-click behavior, editing/review interactions, and browser CORS behavior remain manual checks; rendered states and HTTP CORS preflight were verified separately.

```powershell
cd client
npm run build
```

Manual UI checks: select 1–3 MP4 files, preview, create, and confirm the ID/status. Verify Create Project is absent before review, disabled after edits and success, and shows Creating Project during a pending request. Edit and review again to create another project. Stop the backend and try creation to see the connection error, then restart it and retry. Selected files should remain throughout.

## Future phases

Phase 3 remains unimplemented. Actual uploads, storage, video inspection/processing, AI editing, and background work are future work to scope separately. This phase ends at metadata creation with `AWAITING_UPLOAD`.
