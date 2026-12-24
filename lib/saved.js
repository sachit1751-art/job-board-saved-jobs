// Saved jobs: a list of job ids kept in a JSON file on the server.
// No database and no packages. The file path can be changed for tests.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findJob } from "./jobs.js";

export const DEFAULT_SAVED_PATH = fileURLToPath(new URL("../data/saved.json", import.meta.url));

/** Read the saved job ids. A missing file means no saved jobs yet. */
export async function readSavedIds(path = DEFAULT_SAVED_PATH) {
  let raw;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error("Saved jobs file must contain a list of job ids");
  return [...new Set(data.filter((id) => typeof id === "string"))];
}

/** Write the saved job ids. A temp file goes first, so a crash cannot leave half a file. */
export async function writeSavedIds(ids, path = DEFAULT_SAVED_PATH) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify([...new Set(ids)], null, 2)}\n`, "utf8");
  await rename(tmp, path);
}

/** Saved jobs as full job objects, in the order they were saved. */
export async function listSavedJobs(jobs, path = DEFAULT_SAVED_PATH) {
  const ids = await readSavedIds(path);
  const byId = new Map(jobs.map((job) => [job.id, job]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

/** Save a job. Saving it twice keeps one copy. An unknown job id returns an error. */
export async function addSavedJob(jobs, jobId, path = DEFAULT_SAVED_PATH) {
  const job = findJob(jobs, jobId);
  if (!job) return { ok: false, status: 404, error: `Unknown job id: ${jobId}` };
  const ids = await readSavedIds(path);
  const alreadySaved = ids.includes(jobId);
  if (!alreadySaved) await writeSavedIds([...ids, jobId], path);
  return { ok: true, alreadySaved, saved: await listSavedJobs(jobs, path) };
}

/** Remove a job from the saved list. A job that is not saved returns an error. */
export async function removeSavedJob(jobs, jobId, path = DEFAULT_SAVED_PATH) {
  const ids = await readSavedIds(path);
  if (!ids.includes(jobId)) return { ok: false, status: 404, error: `Job is not in the saved list: ${jobId}` };
  await writeSavedIds(
    ids.filter((id) => id !== jobId),
    path
  );
  return { ok: true, saved: await listSavedJobs(jobs, path) };
}
