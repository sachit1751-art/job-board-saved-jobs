import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";
import { loadJobs } from "../lib/jobs.js";
import { addSavedJob, listSavedJobs, readSavedIds, removeSavedJob, writeSavedIds } from "../lib/saved.js";

async function makeTempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), "saved-jobs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// --- lib/saved.js: the file store ---

test("readSavedIds returns an empty list when the file does not exist", async (t) => {
  const dir = await makeTempDir(t);
  assert.deepEqual(await readSavedIds(join(dir, "saved.json")), []);
});

test("writeSavedIds creates the folder and readSavedIds reads the ids back", async (t) => {
  const dir = await makeTempDir(t);
  const path = join(dir, "nested", "saved.json");
  await writeSavedIds(["j2", "j1", "j2"], path);
  assert.deepEqual(await readSavedIds(path), ["j2", "j1"]);
});

test("addSavedJob saves a job once, even when called twice", async (t) => {
  const dir = await makeTempDir(t);
  const path = join(dir, "saved.json");
  const jobs = await loadJobs();

  const first = await addSavedJob(jobs, "j1", path);
  assert.equal(first.ok, true);
  assert.equal(first.alreadySaved, false);
  assert.deepEqual(first.saved.map((job) => job.id), ["j1"]);

  const second = await addSavedJob(jobs, "j1", path);
  assert.equal(second.ok, true);
  assert.equal(second.alreadySaved, true);
  assert.deepEqual(second.saved.map((job) => job.id), ["j1"]);
  assert.deepEqual(JSON.parse(await readFile(path, "utf8")), ["j1"]);
});

test("addSavedJob keeps saved jobs in the order they were saved", async (t) => {
  const dir = await makeTempDir(t);
  const path = join(dir, "saved.json");
  const jobs = await loadJobs();
  await addSavedJob(jobs, "j3", path);
  await addSavedJob(jobs, "j1", path);
  const saved = await listSavedJobs(jobs, path);
  assert.deepEqual(saved.map((job) => job.id), ["j3", "j1"]);
  assert.equal(saved[0].title, "Content Writer Intern");
});

test("addSavedJob returns a clear error for an unknown job id", async (t) => {
  const dir = await makeTempDir(t);
  const path = join(dir, "saved.json");
  const jobs = await loadJobs();
  const result = await addSavedJob(jobs, "nope", path);
  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
  assert.match(result.error, /Unknown job id: nope/);
});

test("removeSavedJob removes a job and reports a job that is not saved", async (t) => {
  const dir = await makeTempDir(t);
  const path = join(dir, "saved.json");
  const jobs = await loadJobs();
  await addSavedJob(jobs, "j1", path);
  await addSavedJob(jobs, "j2", path);

  const removed = await removeSavedJob(jobs, "j1", path);
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.saved.map((job) => job.id), ["j2"]);

  const again = await removeSavedJob(jobs, "j1", path);
  assert.equal(again.ok, false);
  assert.equal(again.status, 404);
  assert.match(again.error, /not in the saved list: j1/);
  assert.deepEqual(JSON.parse(await readFile(path, "utf8")), ["j2"]);
});

test("a saved jobs file that is not a list gets a clear error", async (t) => {
  const dir = await makeTempDir(t);
  const path = join(dir, "saved.json");
  await writeFile(path, '{"saved":["j1"]}', "utf8");
  await assert.rejects(readSavedIds(path), /list of job ids/);
});

// --- The HTTP API ---

let server;
let baseUrl;
let dir;
let savedPath;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "saved-jobs-api-"));
  savedPath = join(dir, "saved.json");
  server = createApp({ savedPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

async function resetSaved() {
  await rm(savedPath, { force: true });
}

async function api(path, options) {
  const res = await fetch(baseUrl + path, options);
  let body = null;
  try {
    body = await res.json();
  } catch {
    // Some responses (the page) are not JSON.
  }
  return { status: res.status, body };
}

function saveJob(jobId) {
  return api("/api/saved", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId }),
  });
}

test("GET /api/saved starts with an empty list", async () => {
  await resetSaved();
  const res = await api("/api/saved");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test("POST /api/saved saves a job and returns the saved jobs", async () => {
  await resetSaved();
  const res = await saveJob("j2");
  assert.equal(res.status, 201);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].id, "j2");
  assert.equal(res.body[0].title, "Frontend Developer Intern");
  assert.equal(res.body[0].company, "Kite Learning");

  const list = await api("/api/saved");
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.map((job) => job.id), ["j2"]);
});

test("saving the same job twice keeps one copy", async () => {
  await resetSaved();
  const first = await saveJob("j1");
  const second = await saveJob("j1");
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.deepEqual(second.body.map((job) => job.id), ["j1"]);

  const list = await api("/api/saved");
  assert.deepEqual(list.body.map((job) => job.id), ["j1"]);
  assert.deepEqual(JSON.parse(await readFile(savedPath, "utf8")), ["j1"]);
});

test("POST /api/saved with an unknown job id returns a clear 404 error", async () => {
  await resetSaved();
  const res = await saveJob("j999");
  assert.equal(res.status, 404);
  assert.match(res.body.error, /Unknown job id: j999/);

  // The server is still up after the bad request.
  const list = await api("/api/saved");
  assert.equal(list.status, 200);
  assert.deepEqual(list.body, []);
});

test("POST /api/saved rejects a body that is not JSON or has no jobId", async () => {
  await resetSaved();
  const notJson = await api("/api/saved", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "not json",
  });
  assert.equal(notJson.status, 400);
  assert.match(notJson.body.error, /valid JSON/);

  const emptyBody = await api("/api/saved", { method: "POST" });
  assert.equal(emptyBody.status, 400);
  assert.match(emptyBody.body.error, /valid JSON/);

  const noJobId = await saveJob("   ");
  assert.equal(noJobId.status, 400);
  assert.match(noJobId.body.error, /jobId/);

  const wrongType = await api("/api/saved", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: 42 }),
  });
  assert.equal(wrongType.status, 400);
  assert.deepEqual((await api("/api/saved")).body, []);
});

test("DELETE /api/saved/:jobId removes the job from the saved list", async () => {
  await resetSaved();
  await saveJob("j1");
  await saveJob("j4");

  const res = await api("/api/saved/j1", { method: "DELETE" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((job) => job.id), ["j4"]);
  assert.deepEqual((await api("/api/saved")).body.map((job) => job.id), ["j4"]);

  const again = await api("/api/saved/j1", { method: "DELETE" });
  assert.equal(again.status, 404);
  assert.match(again.body.error, /not in the saved list: j1/);

  const unknown = await api("/api/saved/j999", { method: "DELETE" });
  assert.equal(unknown.status, 404);
  assert.match(unknown.body.error, /not in the saved list: j999/);
});

test("saved jobs survive a server restart because they are in the JSON file", async () => {
  await resetSaved();
  await saveJob("j5");

  const secondServer = createApp({ savedPath });
  await new Promise((resolve) => secondServer.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${secondServer.address().port}/api/saved`;
    const res = await fetch(url);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.map((job) => job.id), ["j5"]);
    assert.equal(body[0].title, "UI/UX Design Intern");
  } finally {
    await new Promise((resolve) => secondServer.close(resolve));
  }
});

test("the starter routes still work with the new routes in place", async () => {
  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<h1>Jobs<\/h1>/);
  assert.match(html, /Saved jobs/);

  const search = await api("/api/jobs?q=remote");
  assert.equal(search.status, 200);
  assert.deepEqual(search.body.map((job) => job.id), ["j1", "j3", "j6", "j8"]);

  const missing = await api("/api/nope");
  assert.equal(missing.status, 404);
});
