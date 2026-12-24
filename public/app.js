const jobsList = document.getElementById("jobs");
const savedList = document.getElementById("saved");
const savedEmpty = document.getElementById("saved-empty");
const savedCount = document.getElementById("saved-count");
const search = document.getElementById("search");
const status = document.getElementById("status");

let currentJobs = [];
let saved = [];

function say(message) {
  status.textContent = message;
}

function jobText(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

async function request(url, options) {
  const res = await fetch(url, options);
  let body = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON. The status check below reports the error.
  }
  if (!res.ok) throw new Error(body?.error ?? `Request failed with status ${res.status}`);
  return body;
}

function makeItem(job, buttonLabel, onClick) {
  const li = document.createElement("li");
  const span = document.createElement("span");
  span.textContent = jobText(job);
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = buttonLabel;
  button.addEventListener("click", () => onClick(job, button));
  li.append(span, button);
  return { li, button };
}

function renderJobs() {
  jobsList.innerHTML = "";
  if (currentJobs.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No jobs match your search.";
    jobsList.append(li);
    return;
  }
  for (const job of currentJobs) {
    const isSaved = saved.some((item) => item.id === job.id);
    const { li, button } = makeItem(job, isSaved ? "Saved" : "Save", saveJob);
    button.disabled = isSaved;
    button.setAttribute(
      "aria-label",
      isSaved ? `${job.title} at ${job.company} is saved` : `Save ${job.title} at ${job.company}`
    );
    jobsList.append(li);
  }
}

function renderSaved() {
  savedList.innerHTML = "";
  savedCount.textContent = saved.length ? `(${saved.length})` : "";
  savedEmpty.hidden = saved.length > 0;
  for (const job of saved) {
    const { li, button } = makeItem(job, "Remove", removeJob);
    button.setAttribute("aria-label", `Remove ${job.title} at ${job.company} from saved jobs`);
    savedList.append(li);
  }
}

function render() {
  renderJobs();
  renderSaved();
}

async function show(query = "") {
  currentJobs = await request(`/api/jobs?q=${encodeURIComponent(query)}`);
  renderJobs();
}

async function saveJob(job, button) {
  button.disabled = true;
  try {
    saved = await request("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id }),
    });
    say(`Saved ${job.title}.`);
    render();
  } catch (err) {
    button.disabled = false;
    say(`Could not save this job: ${err.message}`);
  }
}

async function removeJob(job, button) {
  button.disabled = true;
  try {
    saved = await request(`/api/saved/${encodeURIComponent(job.id)}`, { method: "DELETE" });
    say(`Removed ${job.title} from saved jobs.`);
    render();
  } catch (err) {
    button.disabled = false;
    say(`Could not remove this job: ${err.message}`);
  }
}

search.addEventListener("input", () => {
  show(search.value).catch((err) => say(`Could not load jobs: ${err.message}`));
});

function init() {
  return Promise.all([request("/api/jobs?q="), request("/api/saved")]).then(([jobs, savedJobs]) => {
    currentJobs = jobs;
    saved = savedJobs;
    render();
  });
}

init().catch((err) => say(`Could not load the job board: ${err.message}`));
