# Job board

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page, and the saved jobs routes are below.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: reading and writing the saved jobs file, and the save, list and remove logic.
- `jobs.json`: the jobs.
- `data/saved.json`: the saved job ids. The server creates this file on the first save. It is in `.gitignore`.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner. `test/jobs.test.js` is the starter test file. `test/saved.test.js` tests the new feature.

## What I built

I added saved jobs to the starter job board.

Page (`public/index.html`, `public/app.js`):

- Every job in the list has a **Save** button. After a save, the button reads **Saved** and is disabled.
- A **Saved jobs** list sits on the same page, below the job list. It shows each saved job and a **Remove** button.
- When no jobs are saved, the list shows the text "No saved jobs yet. Use Save on a job to keep it here."
- The saved list reloads from the server when the page reloads, so saved jobs stay saved.
- A status line with `role="status"` tells screen-reader users when a job is saved or removed, or when a request fails. Buttons have labels that name the job, for example "Save Frontend Developer Intern at Kite Learning".

API (`server.js`, `lib/saved.js`):

| Method | Path | What it does |
| --- | --- | --- |
| `GET` | `/api/saved` | Returns the saved jobs as a JSON list of job objects, in save order. |
| `POST` | `/api/saved` | Body: `{ "jobId": "j1" }`. Saves the job. New save: `201`. Job already saved: `200`, still one copy. Unknown job id: `404` with `{ "error": "Unknown job id: j1" }`. Missing or bad body: `400` with a clear error. |
| `DELETE` | `/api/saved/:jobId` | Removes the job from the saved list and returns the list that is left. A job that is not saved: `404` with `{ "error": "Job is not in the saved list: j1" }`. |

`POST` and `DELETE` both return the full saved list after the change. The page uses this reply to redraw, so it does not need a second request. No request can crash the server: bad input gets a 4xx status and a JSON error message.

Persistence: the server keeps the saved job ids in `data/saved.json`. The first save creates the folder and the file. Each write goes to a temp file first, then the file is renamed, so a crash during a write cannot leave half a JSON file.

Tests (`test/saved.test.js`): 15 tests for the file store and the HTTP API. They cover:

- a missing file counts as an empty list
- saving a job, and saving the same job twice keeps one copy
- save order is kept
- an unknown job id gets a clear 404 error, and the server stays up
- a body that is not JSON, a missing `jobId` and a `jobId` that is not a string get a 400 error
- removing a saved job, and removing a job that is not saved gets a clear 404 error
- a corrupt saved file gives a clear error
- saved jobs are still there from a new server instance that uses the same file
- the starter page and the starter search route still work

The tests use a temp file and a temp folder, so they never touch `data/saved.json`. The three starter tests in `test/jobs.test.js` are unchanged and still pass.

## One decision and why

**I store only job ids, in save order, not copies of the job details.** `jobs.json` stays the one source of truth. If a job's place or stipend changes later, the saved list shows the new text, not old text. `GET /api/saved` looks up each id in `jobs.json` and returns full job objects, so the page does not need a second lookup. If a saved id is no longer in `jobs.json`, the lookup skips it.

The other small choice: `POST /api/saved` returns `201` for a new save and `200` when the job is already saved. Both are successful replies, and the body is the same saved list. The status code tells a caller if the job was new.

## What I would do next

1. Serialise writes to the saved file. With two writes at the same time, the last write can replace the first. A small promise queue in `lib/saved.js` stops that.
2. Add a browser test for the page (for example with Playwright) to check the Save and Remove flow on a real page, not only the API.
3. Give each user their own saved list. Today the file is one shared list for the server. A session cookie or a login would split the lists.
4. Limit the number of saved jobs, or return a clear error when the list is full.
5. If the saved file is corrupt, keep a copy of it and tell the user, instead of returning a 500 error on every request.

## How I used an AI tool

The starter app (jobs data, server, page and the first tests) comes from insiderOne.

An AI coding assistant, Freebuff, wrote the saved-jobs feature from my brief: `lib/saved.js`, the saved jobs routes in `server.js`, the changes to `public/index.html` and `public/app.js`, `test/saved.test.js`, and this README section. I set the scope and the rules (Node only, no packages, tests with `node:test`, keep it simple), reviewed the code, ran `npm test` and `npm start`, and tried the page in a browser before I handed it in.
