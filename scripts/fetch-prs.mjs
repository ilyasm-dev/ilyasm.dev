// Writes data/prs.json: GitHub pull requests, GitLab merge requests, Gerrit changes, the pull requests of the Forgejo or
// Gitea hosts in scripts/forges.json (one entry per host: api, logins, repos) and the patch series sent to a mailing list
// (the "public-inbox" hosts there, one entry per series: repo, list, msgid, state, mergedAt). Merged means merged into the
// repo's default branch, or landed there by a bot (Copybara). A list archive shows no merge state, so the series entry
// carries it. A host that can't be read keeps its snapshot entries and says so as a workflow warning.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GITHUB_LOGINS = ["ilyas-mallah", "green-real"];
const GITLAB_LOGINS = ["ilyas-mallah"];
// The account numbers on each Gerrit host.
const GERRIT = {
  "chromium-review.googlesource.com": [5270509],
  "boringssl-review.googlesource.com": [5436937],
};
const EXCLUDED_OWNERS = new Set(["ilyas-mallah", "ilyasm-dev", "green-real"]);
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "..", "data", "prs.json");
const FORGES = JSON.parse(await readFile(resolve(HERE, "forges.json"), "utf8"));
const FORGEJO = FORGES.forgejo ?? {};
const PUBLIC_INBOX = FORGES["public-inbox"] ?? {};

const USER_AGENT = "ilyasm-dev-build";
const HEADERS = { Accept: "application/vnd.github+json", "User-Agent": USER_AGENT };
let token = process.env.GITHUB_TOKEN;

async function gh(url) {
  const withAuth = () => (token ? { ...HEADERS, Authorization: `Bearer ${token}` } : HEADERS);
  let res = await fetch(url, { headers: withAuth(), signal: AbortSignal.timeout(20000) });
  if (res.status === 401 && token) {
    token = undefined; // a bad token must not block public data
    res = await fetch(url, { headers: withAuth(), signal: AbortSignal.timeout(20000) });
  }
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

class HttpError extends Error {
  constructor(url, status) {
    super(`${url}: HTTP ${status}`);
    this.status = status;
  }
}

// No token, so the answer holds public work only. Gerrit puts a )]}' line in front of its JSON.
async function publicJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new HttpError(url, res.status);
  return JSON.parse((await res.text()).replace(/^\)\]\}'/, ""));
}

// A project that limits merge requests to its members answers 403 on its own list and leaves its merge requests out of
// the global author list with no error. GITLAB_TOKEN (read_api) lifts that, and without it each tracked MR falls back
// to the project's public commits.
let gitlabToken = process.env.GITLAB_TOKEN;
async function gl(path) {
  const url = `https://gitlab.com/api/v4/${path}`;
  const send = () =>
    fetch(url, {
      headers: gitlabToken ? { "User-Agent": USER_AGENT, "PRIVATE-TOKEN": gitlabToken } : { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(20000),
    });
  let res = await send();
  if (res.status === 401 && gitlabToken) {
    gitlabToken = undefined; // a bad token must not block public data
    res = await send();
  }
  if (!res.ok) throw new HttpError(url, res.status);
  return res.json();
}
const gerrit = (host, path) => publicJson(`https://${host}/${path}`);

async function fetchLogin(login) {
  const items = [];
  for (let page = 1; page <= 10; page++) {
    const q = encodeURIComponent(`is:pr author:${login}`);
    const body = await gh(`https://api.github.com/search/issues?q=${q}&per_page=100&page=${page}`);
    items.push(...body.items);
    if (body.items.length < 100) break;
  }
  return items.map((i) => ({ login, i }));
}

const defaultBranches = new Map();
async function defaultBranch(repo) {
  if (!defaultBranches.has(repo)) {
    defaultBranches.set(repo, (await gh(`https://api.github.com/repos/${repo}`)).default_branch);
  }
  return defaultBranches.get(repo);
}

// A PR merged into a feature branch is not accepted upstream, so it is dropped.
async function mergedIntoDefault(pr) {
  const base = (await gh(`https://api.github.com/repos/${pr.repo}/pulls/${pr.number}`)).base.ref;
  return base === (await defaultBranch(pr.repo));
}

// Copybara and similar bots land a change as their own commit and close the PR, so GitHub shows closed with no merged_at.
const LANDING_BOTS = new Set(["copybara-service[bot]"]);
const MAX_LANDING_CHECKS = 60;

// The closing date when a landing bot closed the PR with a commit that is on the default branch, else null.
async function landedByBot(pr) {
  const events = [];
  for (let page = 1; page <= 5; page++) {
    const body = await gh(`https://api.github.com/repos/${pr.repo}/issues/${pr.number}/events?per_page=100&page=${page}`);
    events.push(...body);
    if (body.length < 100) break;
  }
  const closed = events.filter((e) => e.event === "closed").at(-1);
  if (!closed?.commit_id || !LANDING_BOTS.has(closed.actor?.login)) return null;
  const branch = await defaultBranch(pr.repo);
  const cmp = await gh(`https://api.github.com/repos/${pr.repo}/compare/${branch}...${closed.commit_id}?per_page=1`);
  return cmp.status === "identical" || cmp.status === "behind" ? closed.created_at.slice(0, 10) : null;
}

function convert({ login, i }) {
  const repo = i.repository_url.replace("https://api.github.com/repos/", "");
  const merged = Boolean(i.pull_request?.merged_at);
  if (EXCLUDED_OWNERS.has(repo.split("/")[0])) return null;
  if (repo === "rce-incorporated/Fiu" && i.created_at < "2025") return null;
  return {
    repo,
    number: i.number,
    title: i.title,
    url: i.html_url,
    state: merged ? "merged" : "open",
    createdAt: i.created_at.slice(0, 10),
    mergedAt: merged ? i.pull_request.merged_at.slice(0, 10) : null,
    author: login,
    closedUnmerged: i.state === "closed" && !merged ? i.closed_at : null,
  };
}

// Closed PRs without merged_at stay dropped unless a landing bot closed them. Newest first, capped, and an API error
// throws, so GitHub's snapshot entries stay.
async function resolveClosed(closed) {
  closed.sort((a, b) => b.closedUnmerged.localeCompare(a.closedUnmerged));
  const landed = [];
  for (const pr of closed.slice(0, MAX_LANDING_CHECKS)) {
    const mergedAt = await landedByBot(pr);
    if (mergedAt) landed.push({ ...pr, state: "merged", mergedAt });
  }
  if (closed.length > MAX_LANDING_CHECKS) {
    console.warn(`fetch-prs: ${closed.length - MAX_LANDING_CHECKS} older closed pull requests not checked for a landing bot`);
  }
  return landed;
}

async function githubPrs() {
  const all = (await Promise.all(GITHUB_LOGINS.map(fetchLogin))).flat();
  if (all.length === 0) throw new Error("no pull requests returned");
  const converted = all.map(convert).filter(Boolean);
  const candidates = [...converted.filter((pr) => !pr.closedUnmerged), ...(await resolveClosed(converted.filter((pr) => pr.closedUnmerged)))];
  const prs = [];
  for (const { closedUnmerged, ...pr } of candidates) {
    if (pr.state !== "merged" || (await mergedIntoDefault(pr))) prs.push(pr);
  }
  return prs;
}

async function fetchMrs(login) {
  const items = [];
  for (let page = 1; page <= 10; page++) {
    const body = await gl(`merge_requests?author_username=${login}&scope=all&per_page=100&page=${page}`);
    items.push(...body);
    if (body.length < 100) break;
  }
  return items;
}

const gitlabBranches = new Map();
async function gitlabDefaultBranch(project) {
  if (!gitlabBranches.has(project)) gitlabBranches.set(project, (await gl(`projects/${project}`)).default_branch);
  return gitlabBranches.get(project);
}

// The same rules as for GitHub: other people's projects, closed without a merge dropped, merged into the default branch.
async function mrToPr(mr, login) {
  const repo = mr.references.full.split("!")[0];
  if (EXCLUDED_OWNERS.has(repo.split("/")[0]) || mr.state === "closed") return null;
  const merged = mr.state === "merged";
  if (merged && mr.target_branch !== (await gitlabDefaultBranch(mr.target_project_id))) return null;
  return {
    repo,
    number: mr.iid,
    title: mr.title.replace(/^Draft: /, ""),
    url: mr.web_url,
    state: merged ? "merged" : "open",
    createdAt: mr.created_at.slice(0, 10),
    mergedAt: merged ? mr.merged_at.slice(0, 10) : null,
    author: login,
  };
}

// For a merge request in a members-only project. GitLab writes "See merge request <repo>!<iid>" into the merge commit
// on the default branch, and commits stay public. The newest commits since the earliest createdAt are read once per repo.
const MAX_COMMIT_PAGES = 20;
const mergeCommits = new Map();
async function mergeCommitsOf(repo, since) {
  if (!mergeCommits.has(repo)) {
    const project = encodeURIComponent(repo);
    const branch = encodeURIComponent(await gitlabDefaultBranch(project));
    const commits = [];
    for (let page = 1; page <= MAX_COMMIT_PAGES; page++) {
      const body = await gl(`projects/${project}/repository/commits?ref_name=${branch}&since=${since}T00:00:00Z&per_page=100&page=${page}`);
      commits.push(...body);
      if (body.length < 100) break;
    }
    mergeCommits.set(repo, commits);
  }
  return mergeCommits.get(repo);
}

// One tracked entry of the snapshot, read straight from its MR when GitLab allows it, else from the merge commit. An
// MR with no merge commit stays as the snapshot has it, and the workflow says its state could not be read.
async function resolveTracked(entry, earliest) {
  const repo = entry.repo;
  try {
    const mr = await gl(`projects/${encodeURIComponent(repo)}/merge_requests/${entry.number}`);
    return await mrToPr(mr, entry.author);
  } catch (err) {
    if (!(err instanceof HttpError) || ![401, 403, 404].includes(err.status)) throw err;
  }
  const trailer = `merge request ${repo}!${entry.number}`;
  const hit = (await mergeCommitsOf(repo, earliest.get(repo))).find((c) => c.message.includes(trailer) && c.parent_ids.length > 1);
  // A stranger gets a 404 on the merge request, so the entry links the merged commit.
  if (hit) return { ...entry, url: `https://gitlab.com/${repo}/-/commit/${hit.parent_ids[1]}`, state: "merged", mergedAt: hit.committed_date.slice(0, 10) };
  if (entry.state === "merged") return entry;
  console.warn(`::warning::fetch-prs: ${repo}!${entry.number} can't be read (merge requests are members only) and has no merge commit, so it stays ${entry.state} from the snapshot. A closed MR would show here until the snapshot is edited.`);
  return entry;
}

// Listed merge requests plus every GitLab entry of the snapshot that the list left out. A project hidden from the list
// never shows a new MR, so one that is not in the snapshot needs GITLAB_TOKEN or an edit of data/prs.json.
async function gitlabPrs(snapshot) {
  const listed = (await Promise.all(GITLAB_LOGINS.map(async (login) => (await fetchMrs(login)).map((mr) => ({ login, mr }))))).flat();
  const prs = (await Promise.all(listed.map(({ login, mr }) => mrToPr(mr, login)))).filter(Boolean);
  const key = (pr) => `${pr.repo}!${pr.number}`;
  const seen = new Set(prs.map(key));
  const tracked = (snapshot ?? []).filter((pr) => new URL(pr.url).host === "gitlab.com" && !seen.has(key(pr)));
  if (listed.length === 0 && tracked.length === 0) throw new Error("no merge requests returned and none tracked");
  const earliest = new Map();
  for (const pr of tracked) {
    if (!earliest.has(pr.repo) || pr.createdAt < earliest.get(pr.repo)) earliest.set(pr.repo, pr.createdAt);
  }
  for (const entry of tracked) {
    const pr = await resolveTracked(entry, earliest);
    if (pr) prs.push(pr);
  }
  return prs;
}

// A page that has a next one marks its last change with _more_changes.
async function fetchChanges(host, account) {
  const items = [];
  for (let page = 1; page <= 10; page++) {
    const body = await gerrit(host, `changes/?q=owner:${account}&n=100&S=${items.length}`);
    items.push(...body);
    if (!body.at(-1)?._more_changes) break;
  }
  return items.map((change) => ({ account, change }));
}

// The same rules again, with abandoned as closed and the project's HEAD as its default branch. No project here is personal.
async function gerritChanges(host) {
  const all = (await Promise.all(GERRIT[host].map((account) => fetchChanges(host, account)))).flat();
  if (all.length === 0) throw new Error("no changes returned");
  const heads = new Map();
  const prs = [];
  for (const { account, change } of all) {
    const { project, status } = change;
    const merged = status === "MERGED";
    if (!merged && status !== "NEW") continue;
    if (merged) {
      if (!heads.has(project)) heads.set(project, await gerrit(host, `projects/${encodeURIComponent(project)}/HEAD`));
      if (`refs/heads/${change.branch}` !== heads.get(project)) continue;
    }
    prs.push({
      repo: project,
      number: change._number,
      title: change.subject,
      url: `https://${host}/c/${project}/+/${change._number}`,
      state: merged ? "merged" : "open",
      createdAt: change.created.slice(0, 10),
      mergedAt: merged ? change.submitted.slice(0, 10) : null,
      author: String(account),
    });
  }
  return prs;
}

// Forgejo and Gitea answer the same API. The pull list of a repo filters by poster, so the repos to look in are listed per
// host. The same rules again: closed without a merge dropped, merged into the default branch.
async function forgejoPrs(host) {
  const { api, logins, repos } = FORGEJO[host];
  const out = [];
  for (const repo of repos) {
    for (const login of logins) {
      for (let page = 1; page <= 10; page++) {
        const url = `${api}/repos/${repo}/pulls?state=all&poster=${encodeURIComponent(login)}&limit=50&page=${page}`;
        const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
        if (res.status === 400) break; // Forgejo answers 400 "user does not exist" for a poster it does not know
        if (!res.ok) throw new HttpError(url, res.status);
        const body = await res.json();
        for (const p of body) {
          if (p.state !== "open" && !p.merged) continue;
          if (p.merged && p.base.ref !== p.base.repo.default_branch) continue;
          out.push({
            repo,
            number: p.number,
            title: p.title,
            url: p.html_url,
            state: p.merged ? "merged" : "open",
            createdAt: p.created_at.slice(0, 10),
            mergedAt: p.merged ? p.merged_at.slice(0, 10) : null,
            author: login,
          });
        }
        if (body.length < 50) break;
      }
    }
  }
  return out;
}

const xmlText = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").trim().replace(/\s+/g, " ");

// The messages of a public-inbox thread feed: title, time and link of each entry. The cover letter is the entry whose link
// ends in the series' Message-ID, else the oldest one.
function inboxMessages(atom) {
  return [...atom.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, body]) => ({
    title: xmlText(body.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""),
    updated: body.match(/<updated>([^<]+)<\/updated>/)?.[1] ?? "",
    href: body.match(/<link\s+href="([^"]+)"/)?.[1] ?? "",
  }));
}

// "[PATCH v2 0/5] Fix offset checks" is shown as "Fix offset checks".
const seriesTitle = (subject) => subject.replace(/^(?:\s*(?:Re:|\[[^\]]*\]))+\s*/i, "");

// A patch series is one entry of the snapshot-like list in forges.json. Its thread feed gives the title and the date it was
// sent, the entry gives the state. A series whose feed can't be read keeps its snapshot entry, so an archive that is down or
// blocks the build never empties the list, and the entry gets the state of the file.
async function inboxPrs(host, snapshot) {
  const { base = `https://${host}`, series = [] } = PUBLIC_INBOX[host];
  const prs = [];
  for (const s of series) {
    if (!["open", "merged"].includes(s.state)) throw new Error(`${host} ${s.msgid}: state must be open or merged`);
    const url = `${base.replace(/\/$/, "")}/${s.list}/${encodeURIComponent(s.msgid).replace(/%40/g, "@")}/`;
    const kept = (snapshot ?? []).find((pr) => pr.url === url);
    const state = { state: s.state, mergedAt: s.state === "merged" ? s.mergedAt : null };
    const entry = (createdAt, title) => ({ repo: s.repo, number: 0, title, url, state: state.state, createdAt, mergedAt: state.mergedAt, author: "ilyas-mallah" });
    try {
      const res = await fetch(`${url}t.atom`, { headers: { Accept: "application/atom+xml", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new HttpError(`${url}t.atom`, res.status);
      const messages = inboxMessages(await res.text());
      if (messages.length === 0) throw new Error(`${url}t.atom: no messages`);
      const cover = messages.find((m) => m.href.replace(/\/$/, "").endsWith(`/${s.msgid}`)) ?? messages.reduce((a, b) => (b.updated < a.updated ? b : a));
      prs.push(entry(cover.updated.slice(0, 10), seriesTitle(cover.title)));
    } catch (err) {
      if (!kept) throw err;
      console.warn(`::warning::fetch-prs: ${url} can't be read (${err.message}). Keeping its snapshot entry.`);
      prs.push({ ...kept, ...state });
    }
  }
  return prs;
}

const SOURCES = {
  "github.com": githubPrs,
  "gitlab.com": gitlabPrs,
  ...Object.fromEntries(Object.keys(GERRIT).map((host) => [host, () => gerritChanges(host)])),
  ...Object.fromEntries(Object.keys(FORGEJO).map((host) => [host, () => forgejoPrs(host)])),
  ...Object.fromEntries(Object.keys(PUBLIC_INBOX).map((host) => [host, (snapshot) => inboxPrs(host, snapshot)])),
};

async function readSnapshot() {
  try {
    return JSON.parse(await readFile(OUT, "utf8"));
  } catch {
    return null;
  }
}

const snapshot = await readSnapshot();
const results = await Promise.all(
  Object.entries(SOURCES).map(async ([host, fetchHost]) => {
    try {
      return { fresh: true, prs: await fetchHost(snapshot) };
    } catch (err) {
      const kept = (snapshot ?? []).filter((pr) => new URL(pr.url).host === host);
      console.warn(`::warning::fetch-prs: ${host} failed (${err.message}). Keeping ${kept.length} from the committed snapshot.`);
      return { fresh: false, prs: kept };
    }
  }),
);

// With nothing fresh, or no snapshot to fill a failed host, the file stays as it is.
if (results.some((r) => r.fresh) && (snapshot || results.every((r) => r.fresh))) {
  const prs = results.flatMap((r) => r.prs);
  prs.sort((a, b) => (b.mergedAt ?? b.createdAt).localeCompare(a.mergedAt ?? a.createdAt) || b.number - a.number);
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(prs, null, 2) + "\n");
  console.log(`fetch-prs: wrote ${prs.length} pull requests, merge requests, changes and patch series`);
}
