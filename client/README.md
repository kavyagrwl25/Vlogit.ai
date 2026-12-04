# Vlogit.ai

A React + JavaScript + Vite + Tailwind CSS app for preparing, reviewing, and creating a vlog project. Phase 3 sends metadata to an Express server backed by PostgreSQL. Video files remain on your device; uploads, AI calls, and video rendering belong to future phases.

## Run locally

Use Node.js 22.20+ (or a compatible newer version).

```sh
npm install
npm run dev
```

Run the backend in another terminal with `cd server` (from the repository root), `npm install`, then `npm run dev`. See [the root README](../README.md) for environment configuration, API examples, and Postman instructions.

Open the local URL printed by Vite. To create a production build, run `npm run build`. To serve that build locally, run `npm run preview`.

## Read the code

Start with `src/pages/ProjectSetupPage.jsx` to see how the form and review work together. `src/App.jsx` simply renders that page.

- `src/pages/ProjectSetupPage.jsx` owns the last reviewed project, whether the form has changed, the creation loading state, the created project, and API errors.
- `src/components/ProjectSetupForm.jsx` owns the selected files, reference link, editing prompt, duration, and validation errors.
- `src/components/ClipPicker.jsx` receives `clips`, `onChange`, and `error` from the form. It adds or removes clips and owns only its drag highlight state.
- `src/components/ProjectReview.jsx` displays the reviewed project, Create Project button, errors, and creation confirmation passed to it as props.
- `src/api/projectApi.js` sends JSON requests using Fetch and preserves backend validation messages.
- `src/index.css` imports Tailwind and styles the existing layout; `src/main.jsx` mounts the app.

## Clicking Review project

1. The form's submit handler, `handleReviewProject`, prevents a page reload and validates 1–3 MP4 clips, an optional YouTube video link, and a positive whole-number duration. The editing prompt is optional.
2. If anything needs fixing, the form displays errors beside the fields and focuses the first invalid field.
3. If everything is valid, the form calls `onReview(projectDetails)` with the clip names, trimmed reference link and prompt, and numeric duration.
4. The page's `handleReview` callback saves those details in `reviewedProject` and clears the pending-changes flag. React passes the updated props to `ProjectReview`, which displays the summary beside the form (below it on small screens).

You can add or remove clips and edit any input. The form calls `onDetailsChange` to mark the previous summary **Changes to review** until you review again. The form stays mounted and keeps its own file state, so reviewing at 93 seconds, changing the duration to 60, and reviewing again preserves the selected clips and updates the summary to 60 seconds. There is no product-imposed maximum duration.

`npm run build` checks the production build. There is currently no lint script configured.

After review, **Create Project** sends clip names, the reference link, prompt, and duration to the backend configured in `VITE_API_URL`. The form is disabled while the request is pending, including file drops. Success shows the generated project ID and Awaiting Upload status. Another creation is disabled until you edit and review the details again; failed requests can be retried.

Browser state clears on refresh. Created metadata persists in PostgreSQL across backend restarts; the UI does not automatically reopen saved projects. The API accepts durations up to PostgreSQL's INTEGER limit of 2147483647 seconds and returns a field-specific error above it. Files are selected locally and never uploaded. File validation checks the MP4 filename extension; it does not decode or inspect video contents. YouTube validation checks the URL format; it does not fetch the video or check availability.
