#!/usr/bin/env node
// Builds dashboard/index.html — a static, dependency-free registry
// dashboard rendered ONLY from the checked-in registry data
// (PROJECTS/four-project-registry.json + PROJECTS/ecosystem-registry.json
// + the 33ID manifest 33id.json for the one-account identity overview).
// Sibling project manifests (AWENET/AWEOS/AWE_OS_Cellkernel 33id.json)
// may be supplied at build time with repeatable --manifests <path> so
// each card's Release row renders that project's own declared release
// block; without one the row honestly says not recorded. The checked-in
// page is built without siblings, so it stays reproducible from this
// repository alone (the sibling repos are not vendored here).
// No mock data: null scores render as "Not graded", missing fields as
// "not recorded", and every value shown comes from those two files.
// The page makes no network requests and needs no backend, matching the
// 33ID rule that it is a governance/standards center, never a runtime
// dependency. Fail-closed: strict JSON parsing, and the build refuses to
// emit a page unless BOTH registries pass their full governance
// validators (four-project-check / registry-check) — the dashboard can
// never render a score without evidence, a runtime dependency on 33ID,
// an out-of-scope project, or a duplicate/invalid registry entry that
// the checkers would reject.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "./strict-json.mjs";
import { validateFourProjectRegistry } from "./four-project-check.mjs";
import { validateRegistry } from "./registry-check.mjs";
import {
  extractPeerAnnouncements, validatePeersPayload,
} from "./peer-identity-peers-check.mjs";
import { PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import { validateManifest } from "./manifest-check.mjs";
import { validateReleaseBlock } from "./release-check.mjs";
import {
  validateAccountAggregation, summarizeAccountAggregation, PROJECT_ORDER,
} from "./account-aggregation-check.mjs";

const esc = (v) => String(v)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// Only https GitHub URLs from the registry become links; anything else is
// shown as plain text so registry data can never inject a live href.
const repoLink = (url, label) =>
  typeof url === "string" && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url)
    ? `<a href="${esc(url)}">${esc(label)}</a>` : esc(label);

const list = (items) => Array.isArray(items) && items.length
  ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
  : "<p class=\"muted\">none recorded</p>";

// Evidence entries become links only when they parse as credential-free
// https URLs (the validators already enforce this; the renderer repeats
// the check so registry data can never inject a live non-https href).
// Anything else is shown as escaped plain text.
const evidenceList = (items) => Array.isArray(items) && items.length
  ? `<ul class="evidence">${items.map((i) => {
      let link = null;
      try {
        const u = new URL(String(i));
        if (u.protocol === "https:" && !u.username && !u.password) link = u.href;
      } catch { /* not a URL: plain text below */ }
      return `<li>${link ? `<a href="${esc(link)}">${esc(i)}</a>` : esc(i)}</li>`;
    }).join("")}</ul>`
  : "<p class=\"muted\">none recorded</p>";

// Freshness of a repository record, computed ONLY from recorded
// registry dates: whole days between the repository's updatedAt and
// the ecosystem registry's own generatedAt snapshot — never the wall
// clock, so a rebuild of the same registry renders the same labels
// and the page cannot silently age its claims. Buckets are a display
// aid over those two dates, not a quality score: fresh <=30d,
// aging 31-90d, stale 91-365d, dormant >365d. An updatedAt after the
// snapshot is an honest anomaly ("after-snapshot"), never clamped to
// fresh; unparseable dates are "unknown", never guessed. (Both dates
// are validator-required ISO date-times, so unknown is defensive.)
export const FRESHNESS_BUCKETS = [
  ["fresh", "fresh (\u226430d)"],
  ["aging", "aging (31\u201390d)"],
  ["stale", "stale (91\u2013365d)"],
  ["dormant", "dormant (>365d)"],
  ["after-snapshot", "updated after registry snapshot"],
  ["unknown", "freshness unknown"],
];
export function freshnessOf(updatedAt, generatedAt) {
  const updated = Date.parse(updatedAt ?? "");
  const snapshot = Date.parse(generatedAt ?? "");
  if (Number.isNaN(updated) || Number.isNaN(snapshot))
    return { bucket: "unknown", ageDays: null,
      label: "freshness unknown (dates not recorded)" };
  const ageDays = Math.floor((snapshot - updated) / 86400000);
  if (ageDays < 0)
    return { bucket: "after-snapshot", ageDays,
      label: "updated after registry snapshot" };
  const bucket = ageDays <= 30 ? "fresh"
    : ageDays <= 90 ? "aging"
    : ageDays <= 365 ? "stale" : "dormant";
  return { bucket, ageDays,
    label: `${bucket} \u00b7 ${ageDays}d before snapshot` };
}

// Language facet over the ecosystem registry's recorded `language`
// values ONLY. A missing/null/empty language is its own honest
// "not recorded" bucket — never merged into a real language and
// never guessed from the repository name. Keys are namespaced
// ("recorded:<language>" vs "not-recorded") so a repository whose
// recorded language literally reads "not-recorded" can never collide
// with the absence bucket. Counts are repositories per recorded
// value, not lines of code or language share. Recorded languages
// sort by count descending, then name, for a stable page; the
// absence bucket always sorts last so it is never read as a language.
export function languageFacet(repositories) {
  const counts = new Map();
  let notRecorded = 0;
  for (const r of repositories ?? []) {
    const language = typeof r?.language === "string" && r.language !== ""
      ? r.language : null;
    if (language == null) notRecorded++;
    else counts.set(language, (counts.get(language) ?? 0) + 1);
  }
  const facet = [...counts.entries()]
    .sort(([a, na], [b, nb]) => nb - na || a.localeCompare(b))
    .map(([language, count]) => ({
      key: `recorded:${language}`, label: language, count }));
  if (notRecorded)
    facet.push({ key: "not-recorded", label: "language not recorded",
      count: notRecorded });
  return facet;
}
export const languageKeyOf = (r) =>
  typeof r?.language === "string" && r.language !== ""
    ? `recorded:${r.language}` : "not-recorded";

// Evidence-presence facet over the ecosystem registry's recorded
// `evidence` arrays ONLY: a repository counts as "has-evidence" when
// its recorded evidence array holds at least one entry, and as
// "no-evidence" when the array is empty, missing, or not an array.
// Presence says nothing about the evidence's quality or sufficiency
// and never implies a score or grade (scores stay null until the
// evidence gates are met); absence means none is recorded in this
// registry, not that none exists anywhere. Counts are repositories,
// not evidence entries. Buckets with no repositories are omitted, so
// the filter never offers an empty facet.
export const evidenceKeyOf = (r) =>
  Array.isArray(r?.evidence) && r.evidence.length
    ? "has-evidence" : "no-evidence";
// Recorded evidence-entry count for one repository: the length of
// its recorded evidence array, or null when no array is recorded
// (defensive — the registry validator requires the array, so a
// rendered count is always the real recorded length, 0 included;
// 0 means an empty recorded array, never "unknown"). The count is
// a quantity of recorded links only: more entries is not better
// evidence, earns no score, and says nothing about quality.
export const evidenceCountOf = (r) =>
  Array.isArray(r?.evidence) ? r.evidence.length : null;
export function evidenceFacet(repositories) {
  let has = 0;
  let none = 0;
  for (const r of repositories ?? [])
    if (evidenceKeyOf(r) === "has-evidence") has++; else none++;
  const facet = [];
  if (has) facet.push({ key: "has-evidence",
    label: "evidence recorded", count: has });
  if (none) facet.push({ key: "no-evidence",
    label: "no evidence recorded", count: none });
  return facet;
}

// Default-branch facet over the ecosystem registry's recorded
// `defaultBranch` values ONLY (the maturity filter already exists;
// recorded maturity is L0 for every ecosystem entry, so a branch
// facet is the next real, non-degenerate dimension). The registry
// validator requires a non-empty string, so the "not recorded"
// bucket is defensive for direct callers — never merged into a real
// branch and never guessed (e.g. assumed "main"). Keys are
// namespaced ("recorded:<branch>" vs "not-recorded") so a branch
// literally named "not-recorded" cannot collide with absence.
// A branch name says nothing about quality or maturity and earns
// no score. Recorded branches sort by count descending, then name;
// the absence bucket always sorts last.
export function branchFacet(repositories) {
  const counts = new Map();
  let notRecorded = 0;
  for (const r of repositories ?? []) {
    const branch = typeof r?.defaultBranch === "string" &&
        r.defaultBranch.trim() !== "" ? r.defaultBranch : null;
    if (branch == null) notRecorded++;
    else counts.set(branch, (counts.get(branch) ?? 0) + 1);
  }
  const facet = [...counts.entries()]
    .sort(([a, na], [b, nb]) => nb - na || a.localeCompare(b))
    .map(([branch, count]) => ({
      key: `recorded:${branch}`, label: branch, count }));
  if (notRecorded)
    facet.push({ key: "not-recorded",
      label: "default branch not recorded", count: notRecorded });
  return facet;
}
export const branchKeyOf = (r) =>
  typeof r?.defaultBranch === "string" && r.defaultBranch.trim() !== ""
    ? `recorded:${r.defaultBranch}` : "not-recorded";

export function renderDashboard(four, eco, builtAt,
    { peersPayload = null, nowEpoch, manifest = null,
    siblingManifests = null,
    aggregationManifest = null, aggregationManifests = null } = {}) {
  const fourErrors = validateFourProjectRegistry(four);
  if (fourErrors.length)
    throw new Error(`four-project registry invalid, dashboard not built:\n- ${fourErrors.join("\n- ")}`);
  const ecoErrors = validateRegistry(eco);
  if (ecoErrors.length)
    throw new Error(`ecosystem registry invalid, dashboard not built:\n- ${ecoErrors.join("\n- ")}`);
  // Optional 33ID manifest (33id.json): when supplied it must pass the
  // manifest checker, so the account overview below can never render an
  // identity status the checker would reject. Absent = shown as unknown.
  if (manifest != null && "release" in manifest) {
    // Release honesty is checked with the same fail-closed validator
    // as tools/release-check.mjs (closed block, strict SemVer, channel
    // rules: dev carries no releasedAt, stable needs >=1.0.0 + date),
    // so the card below can never render a release claim the checker
    // would reject. validateManifest re-checks it as part of the whole.
    const releaseErrors = validateReleaseBlock(manifest.release);
    if (releaseErrors.length)
      throw new Error(`33ID manifest release block invalid, dashboard not built:\n- ${releaseErrors.join("\n- ")}`);
  }
  if (manifest != null) {
    const manifestErrors = validateManifest(manifest);
    if (manifestErrors.length)
      throw new Error(`33ID manifest invalid, dashboard not built:\n- ${manifestErrors.join("\n- ")}`);
  }
  // Optional sibling manifests (--manifests, repeatable): each must
  // pass the full manifest checker and, when it declares a release
  // block, the same fail-closed release validator as the 33ID
  // manifest above. A sibling must name one of the four in-scope
  // projects and may not duplicate another loaded manifest — a
  // release block is only ever attributed to the project its own
  // manifest names, never copied across projects or guessed.
  const manifestByProject = new Map();
  if (manifest != null) manifestByProject.set(manifest.project, manifest);
  for (const sibling of siblingManifests ?? []) {
    const label = sibling?.project ?? "(unnamed)";
    if (sibling != null && typeof sibling === "object" && "release" in sibling) {
      const releaseErrors = validateReleaseBlock(sibling.release);
      if (releaseErrors.length)
        throw new Error(`sibling manifest (${label}) release block invalid, dashboard not built:\n- ${releaseErrors.join("\n- ")}`);
    }
    const siblingErrors = validateManifest(sibling);
    if (siblingErrors.length)
      throw new Error(`sibling manifest (${label}) invalid, dashboard not built:\n- ${siblingErrors.join("\n- ")}`);
    if (!four.projects.some((p) => p.name === sibling.project))
      throw new Error(`sibling manifest (${label}) names a project outside the four-project scope, dashboard not built`);
    if (manifestByProject.has(sibling.project))
      throw new Error(`duplicate manifest for project ${sibling.project}, dashboard not built`);
    manifestByProject.set(sibling.project, sibling);
  }
  if (four.owner !== eco.owner)
    throw new Error(`registry owners disagree (${four.owner} vs ${eco.owner}), dashboard not built`);
  // Release state: the registries carry NO release fields; the only
  // release data this build loads is each loaded manifest's own
  // release block (33ID's 33id.json plus any sibling manifests
  // supplied via --manifests, all validated above). A block is
  // attributed only to the project its manifest names. A project
  // whose manifest was not supplied honestly says its release state
  // is not recorded in the loaded data — it declares it in its own
  // 33id.json, which this dashboard does not copy or guess; a
  // supplied manifest without a release block says so too (absence
  // never means stable). dev/testnet/experimental are labeled
  // unreleased/pre-release; a "released <date>" claim appears only
  // with a recorded releasedAt.
  const CHANNEL_HONESTY = {
    dev: "unreleased development build — no release claimed",
    testnet: "test network only — not a production release",
    experimental: "experimental — not a production release",
    alpha: "alpha prerelease channel",
    beta: "beta prerelease channel",
    stable: "stable channel",
  };
  const releaseLine = (p) => {
    const own = manifestByProject.get(p.name);
    if (own == null)
      return "not recorded in the data loaded by this dashboard " +
        "(declared in each project's own 33id.json; supply it at build " +
        "time with --manifests &lt;path-to-33id.json&gt;)";
    const r = own.release;
    if (r == null)
      return "no release block declared in 33id.json " +
        "(absence never means stable)";
    return `${esc(r.version)} — channel ${esc(r.channel)} ` +
      `(${esc(CHANNEL_HONESTY[r.channel] ?? "channel as declared")})` +
      (r.releasedAt ? `; released ${esc(r.releasedAt)}` : "") +
      (r.changelog ? `; changelog <code>${esc(r.changelog)}</code>` : "");
  };
  const cards = four.projects.map((p) => `
    <section class="card">
      <h2>${repoLink(p.repository, p.name ?? "unnamed")}</h2>
      <p>${esc(p.role ?? "role not recorded")}</p>
      <dl>
        <dt>Status</dt><dd>${esc(p.integrationStatus ?? "not recorded")}</dd>
        <dt>Maturity</dt><dd>L${esc(p.maturityLevel ?? "?")}</dd>
        <dt>Score</dt><dd>${p.score == null ? "Not graded (no evidence-based score yet)" : `${esc(p.score)}/100 — ${esc(p.grade ?? "")}`}</dd>
        <dt>Default branch</dt><dd>${esc(p.defaultBranch ?? "not recorded")}</dd>
        <dt>Work branch</dt><dd>${esc(p.workBranch ?? "not recorded")}</dd>
        <dt>Audited commit</dt><dd><code>${esc(String(p.auditedCommit ?? "not recorded").slice(0, 12))}</code></dd>
        <dt>Runtime dependencies</dt><dd>${Array.isArray(p.runtimeDependencies) && p.runtimeDependencies.length ? esc(p.runtimeDependencies.join(", ")) : "none"}</dd>
        <dt>Release</dt><dd>${releaseLine(p)}</dd>
      </dl>
      ${(p.alerts ?? []).map((a) => `<p class="alert">${esc(a)}</p>`).join("")}
      <h3>Implemented</h3>${list(p.implementedCapabilities)}
      <h3>Missing</h3>${list(p.missingCapabilities)}
      <h3>Push-excluded artifacts</h3>${Array.isArray(p.excludedArtifacts) && p.excludedArtifacts.length
        ? `<ul>${p.excludedArtifacts.map((a) =>
            `<li><code>${esc(a.path)}</code> (${esc(a.kind)}, ${esc(a.status)}) — ${esc(a.reason)}</li>`).join("")}</ul>`
        : "<p class=\"muted\">none recorded in registry</p>"}
      <h3>Evidence</h3>${evidenceList(p.evidence)}
    </section>`).join("");
  // Summary counts computed from the registry data itself — never typed
  // by hand, so they cannot drift from what the cards/table below show.
  const graded = four.projects.filter((p) => p.score != null).length;
  const alerts = four.projects.reduce(
    (n, p) => n + (Array.isArray(p.alerts) ? p.alerts.length : 0), 0);
  const notAssessed = eco.repositories.filter(
    (r) => (r.integrationStatus ?? "not-assessed") === "not-assessed").length;
  const excluded = four.projects.reduce(
    (n, p) => n + (Array.isArray(p.excludedArtifacts)
      ? p.excludedArtifacts.filter((a) => a.status === "excluded-from-push").length : 0), 0);
  const summary = `<p class="summary">${four.projects.length} four-project entries, ` +
    `${graded} graded, ${alerts} active alert${alerts === 1 ? "" : "s"}, ` +
    `${excluded} push-excluded artifact${excluded === 1 ? "" : "s"} tracked; ` +
    `${notAssessed} of ${eco.repositories.length} repositories not yet assessed.</p>`;
  const queue = Array.isArray(four.taskQueue) && four.taskQueue.length
    ? `<ol>${four.taskQueue.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`
    : "<p class=\"muted\">none recorded</p>";
  const edges = (four.dependencyMap ?? []).map((e) =>
    `<tr><td>${esc(e.from)}</td><td>${esc(e.to)}</td><td>${esc(e.kind)}</td>` +
    `<td>${e.runtime ? "RUNTIME" : "no"}</td><td>${esc(e.note ?? "")}</td></tr>`).join("");
  // Structured filter options come from the registry values actually
  // present — never a hand-typed list that could offer empty facets or
  // hide recorded ones. Sorted for a stable page across rebuilds.
  const statuses = [...new Set(eco.repositories.map(
    (r) => r.integrationStatus ?? "not-assessed"))].sort();
  const maturities = [...new Set(eco.repositories.map(
    (r) => r.maturityLevel ?? 0))].sort((a, b) => a - b);
  const statusOptions = statuses.map((s) =>
    `<option value="${esc(s)}">${esc(s)}</option>`).join("");
  const maturityOptions = maturities.map((m) =>
    `<option value="${esc(m)}">L${esc(m)}</option>`).join("");
  // Freshness facet: buckets actually present in this registry, in
  // bucket order, each with its computed count — no empty facets.
  const freshnessCounts = new Map();
  for (const r of eco.repositories) {
    const { bucket } = freshnessOf(r.updatedAt, eco.generatedAt);
    freshnessCounts.set(bucket, (freshnessCounts.get(bucket) ?? 0) + 1);
  }
  const freshnessOptions = FRESHNESS_BUCKETS
    .filter(([bucket]) => freshnessCounts.has(bucket))
    .map(([bucket, label]) =>
      `<option value="${esc(bucket)}">${esc(label)} — ${freshnessCounts.get(bucket)}</option>`)
    .join("");
  const freshnessSummary = FRESHNESS_BUCKETS
    .filter(([bucket]) => freshnessCounts.has(bucket))
    .map(([bucket, label]) => `${freshnessCounts.get(bucket)} ${label}`)
    .join(", ");
  // Language facet: only recorded values actually present, each with
  // its repository count; absence is a separate, clearly labeled
  // bucket (see languageFacet). No empty facets, no invented language.
  const languages = languageFacet(eco.repositories);
  const languageOptions = languages.map(({ key, label, count }) =>
    `<option value="${esc(key)}">${esc(label)} — ${count}</option>`).join("");
  const languageSummary = languages.length
    ? languages.map(({ label, count }) => `${count} ${label}`).join(", ")
    : "none recorded";
  // Evidence facet: presence/absence of recorded evidence entries,
  // each present bucket with its repository count (see evidenceFacet).
  const evidence = evidenceFacet(eco.repositories);
  const evidenceOptions = evidence.map(({ key, label, count }) =>
    `<option value="${esc(key)}">${esc(label)} — ${count}</option>`).join("");
  const evidenceSummary = evidence.length
    ? evidence.map(({ label, count }) => `${count} ${label}`).join(", ")
    : "none recorded";
  const evidenceEntries = eco.repositories.reduce(
    (n, r) => n + (evidenceCountOf(r) ?? 0), 0);
  // Default-branch facet: only recorded values actually present,
  // each with its repository count (see branchFacet).
  const branches = branchFacet(eco.repositories);
  const branchOptions = branches.map(({ key, label, count }) =>
    `<option value="${esc(key)}">${esc(label)} — ${count}</option>`).join("");
  const branchSummary = branches.length
    ? branches.map(({ label, count }) => `${count} ${label}`).join(", ")
    : "none recorded";
  // Detail panel per repository: every recorded registry field, exactly
  // as recorded. Absent/null fields say "not recorded"; a null score is
  // "not assessed", never 0 and never an invented grade.
  const recorded = (v) => v == null || v === "" ? "not recorded" : esc(v);
  const yesNo = (v) => v == null ? "not recorded" : v ? "yes" : "no";
  const detailRow = (r, i) => `<tr class="repo-detail" id="repo-detail-${i}" hidden>` +
    `<td colspan="12"><h3>${esc(r.name ?? "?")} — registry detail</h3><dl>` +
    `<dt>Repository</dt><dd>${repoLink(r.repository, r.repository ?? "not recorded")}</dd>` +
    `<dt>Description</dt><dd>${recorded(r.description)}</dd>` +
    `<dt>Status</dt><dd>${esc(r.integrationStatus ?? "not-assessed")}</dd>` +
    `<dt>Maturity</dt><dd>L${esc(r.maturityLevel ?? 0)}</dd>` +
    `<dt>Score</dt><dd>${r.score == null
      ? "not assessed — Not graded (no evidence-based score yet)"
      : `${esc(r.score)}/100 — ${esc(r.grade ?? "")}`}</dd>` +
    `<dt>Language</dt><dd>${recorded(r.language)}</dd>` +
    `<dt>Default branch</dt><dd>${recorded(r.defaultBranch)}</dd>` +
    `<dt>Visibility</dt><dd>${recorded(r.visibility)}</dd>` +
    `<dt>Archived</dt><dd>${yesNo(r.archived)}</dd>` +
    `<dt>Fork</dt><dd>${yesNo(r.fork)}</dd>` +
    `<dt>Open issues</dt><dd>${recorded(r.openIssues)}</dd>` +
    `<dt>Updated</dt><dd>${recorded(r.updatedAt)}</dd>` +
    `<dt>Freshness</dt><dd>${esc(freshnessOf(r.updatedAt, eco.generatedAt).label)}` +
    ` (registry snapshot ${esc(eco.generatedAt ?? "not recorded")})</dd>` +
    `<dt>Evidence entries</dt><dd>${evidenceCountOf(r) == null
      ? "not recorded" : `${evidenceCountOf(r)} recorded`}</dd>` +
    (r.notes == null ? "" : `<dt>Notes</dt><dd>${esc(r.notes)}</dd>`) +
    `</dl><h4>Evidence</h4>${evidenceList(r.evidence)}</td></tr>`;
  // Sort keys ride in data-* attributes holding the exact recorded
  // registry values (empty = not recorded, sorted last either way);
  // the client script below never parses rendered text for ordering.
  const rows = eco.repositories.map((r, i) => {
    const freshness = freshnessOf(r.updatedAt, eco.generatedAt);
    return `<tr class="repo-row" data-name="${esc(String(r.name ?? "").toLowerCase())}"` +
    ` data-status="${esc(r.integrationStatus ?? "not-assessed")}"` +
    ` data-maturity="${esc(r.maturityLevel ?? 0)}"` +
    ` data-freshness="${esc(freshness.bucket)}"` +
    ` data-age-days="${freshness.ageDays == null ? "" : esc(freshness.ageDays)}"` +
    ` data-language-key="${esc(languageKeyOf(r))}"` +
    ` data-evidence-key="${esc(evidenceKeyOf(r))}"` +
    ` data-branch-key="${esc(branchKeyOf(r))}"` +
    ` data-sort-repository="${esc(r.name ?? "")}"` +
    ` data-sort-language="${esc(r.language ?? "")}"` +
    ` data-sort-issues="${r.openIssues == null ? "" : esc(r.openIssues)}"` +
    ` data-sort-updated="${esc(r.updatedAt ?? "")}"` +
    ` data-sort-evidence="${evidenceCountOf(r) == null ? "" : esc(evidenceCountOf(r))}">` +
    `<td>${repoLink(r.repository, r.name ?? "?")}</td>` +
    `<td>${esc(r.description ?? "—")}</td>` +
    `<td>${esc(r.integrationStatus ?? "not-assessed")}</td>` +
    `<td>L${esc(r.maturityLevel ?? 0)}</td>` +
    `<td>${r.score == null ? "Not graded" : `${esc(r.score)} (${esc(r.grade ?? "")})`}</td>` +
    `<td>${evidenceCountOf(r) == null ? "—" : esc(evidenceCountOf(r))}</td>` +
    `<td>${esc(r.language ?? "—")}</td>` +
    `<td>${esc(r.defaultBranch ?? "—")}</td>` +
    `<td>${esc(r.visibility ?? "—")}${r.archived ? " · archived" : ""}${r.fork ? " · fork" : ""}</td>` +
    `<td>${esc(r.openIssues ?? "—")}</td>` +
    `<td>${esc(r.updatedAt ?? "—")} <span class="freshness freshness-${esc(freshness.bucket)}">${esc(freshness.label)}</span></td>` +
    `<td><button type="button" class="repo-detail-toggle" aria-expanded="false"` +
    ` aria-controls="repo-detail-${i}">Details</button></td></tr>` +
    detailRow(r, i);
  }).join("");

  // Optional captured peers listing (AWENET/AWEOS GET /api/identity/peers
  // output supplied at build time via --peers). Fail-closed: an invalid
  // listing refuses the whole build; without one the section says so
  // honestly instead of embedding invented peers. Announcements are
  // local-unapproved key-possession proofs; approved is always 0.
  let peersSection;
  let announcements = null; // null = no listing supplied (unknown, not zero)
  if (peersPayload == null) {
    peersSection = `<h2>Peer identity announcements</h2>
<p class="muted">No peers listing supplied at build time
(<code>node tools/build-dashboard.mjs --peers peers.json</code>); no live
peer data is embedded in this static page.</p>`;
  } else {
    const peerErrors = validatePeersPayload(peersPayload, { nowEpoch });
    if (peerErrors.length)
      throw new Error(`peers listing invalid, dashboard not built:\n- ${peerErrors.join("\n- ")}`);
    ({ announcements } = extractPeerAnnouncements(peersPayload));
    const peerRows = announcements.map((a) =>
      `<tr><td><code>${esc(a.identityId)}</code></td><td>${esc(a.project)}</td>` +
      `<td>${esc(a.subjectKind)}</td><td>${esc(a.status)}</td>` +
      `<td>${esc((a.capabilities ?? []).join(", "))}</td>` +
      `<td>${esc(a.expiresAt)}</td></tr>`).join("");
    peersSection = `<h2>Peer identity announcements (${announcements.length})</h2>
<p>Captured peers listing validated at build time; every announcement is
<strong>local-unapproved</strong> (key possession only) — approved: 0.
This is a build-time snapshot, not live connectivity.</p>
<div class="scroll"><table><caption class="muted">Validated peer announcements from the supplied listing</caption><tr><th scope="col">Identity</th><th scope="col">Project</th><th scope="col">Subject</th><th scope="col">Status</th><th scope="col">Capabilities</th><th scope="col">Expires</th></tr>${peerRows}</table></div>`;
  }
  // --- One account, all programs -------------------------------------
  // The single account view Ararat asked for, derived ONLY from real
  // checked-in data: the registry owner (both registries must agree,
  // enforced above), each program's declared link to 33ID in the
  // dependency map, the peer-identity contract's fixed project/subject
  // pairs (PROJECT_SUBJECTS), the 33ID manifest's identity status when
  // supplied, and the validated peers listing when supplied. There is
  // no central account record in the registries and no device-approval
  // record in this static build, so approval is honestly unknown /
  // not approved — never an invented signed-in account. 33ID links the
  // programs by standards/identity only; nothing depends on it at
  // runtime and an announcement is key possession, not authentication.
  const identity = manifest?.identity ?? null;
  const deviceApprovalGaps = Array.isArray(manifest?.capabilities)
    ? manifest.capabilities.filter((c) => /device approval/i.test(c)) : [];
  const byIdentity = new Map();
  for (const a of announcements ?? []) {
    if (!byIdentity.has(a.identityId)) byIdentity.set(a.identityId, []);
    byIdentity.get(a.identityId).push(a.project);
  }
  const linkedIdentities = [...byIdentity.entries()]
    .filter(([, programs]) => new Set(programs).size > 1)
    .sort(([a], [b]) => a.localeCompare(b));
  const accountRows = four.projects.map((p) => {
    const edge = (four.dependencyMap ?? [])
      .find((e) => e.from === p.id && e.to === "33id");
    const link = p.id === "33id"
      ? "identity/governance center itself"
      : edge ? `${edge.kind}${edge.runtime ? " (RUNTIME)" : " (no runtime dependency)"}`
        : "no link to 33ID recorded";
    const count = announcements == null
      ? "unknown — no peers listing supplied"
      : String(announcements.filter((a) => a.project === p.name).length);
    const approval = announcements != null &&
        announcements.some((a) => a.project === p.name)
      ? "not approved (local-unapproved announcements only)"
      : "unknown / not approved — no approval record supplied";
    return `<tr><td>${repoLink(p.repository, p.name ?? "unnamed")}</td>` +
      `<td>${esc(PROJECT_SUBJECTS[p.name] ?? "not in peer-identity contract")}</td>` +
      `<td>${esc(link)}</td><td>${esc(count)}</td><td>${esc(approval)}</td></tr>`;
  }).join("");
  const linkedList = announcements == null
    ? `<p class="muted">Linked identities unknown: no peers listing was
supplied at build time, so this page cannot show whether one identity
announces in several programs. Supply one with
<code>node tools/build-dashboard.mjs --peers peers.json</code>.</p>`
    : byIdentity.size === 0
      ? `<p class="muted">The supplied peers listing contains no
announcements, so no identity links any programs in this snapshot.</p>`
      : `<p>${byIdentity.size} distinct ${byIdentity.size === 1 ? "identity" : "identities"} ` +
        `in the supplied listing; ${linkedIdentities.length} announce in more than one program ` +
        `(same key, same identityId, several programs — key possession only, approved: 0).</p>` +
        (linkedIdentities.length
          ? `<ul>${linkedIdentities.map(([id, programs]) =>
              `<li><code>${esc(id)}</code> — ${esc([...new Set(programs)].sort().join(", "))}</li>`).join("")}</ul>`
          : `<p class="muted">No identity in this snapshot announces in more than one program yet.</p>`);
  // Optional one-account aggregation manifest (contract v1, produced
  // e.g. by AWENET from real keys, supplied via --aggregation).
  // Fail-closed: an invalid/forged/expired manifest refuses the whole
  // build; without one the section says so honestly. A valid manifest
  // proves key possession + mutual consent to link:
  // linked-local-only, never authentication. approved > 0 is shown
  // ONLY when the checker validated an embedded holderConsent
  // (holder-approved-local-only); a forged/expired/mismatched consent
  // refuses the whole build like any other invalid manifest.
  const aggregationList = aggregationManifests ??
    (aggregationManifest == null ? [] : [aggregationManifest]);
  let aggregationSection;
  if (!aggregationList.length) {
    aggregationSection = `<h3>Account aggregation manifest</h3>
<p class="muted">No account-aggregation manifest supplied at build time
(<code>node tools/build-dashboard.mjs --aggregation manifest.json</code>,
repeatable for several producers); which programs one account has
enrolled is unknown here, not zero.</p>`;
  } else {
    // Every supplied manifest is validated; any invalid/forged/expired
    // one refuses the whole build. Manifests are rendered per account
    // root and NEVER merged: two producers with different account
    // roots are two accounts until a root-signed manifest links their
    // enrollments, so the dashboard must not union their coverage.
    const sections = aggregationList.map((manifest, index) => {
      const aggErrors = validateAccountAggregation(manifest, { nowEpoch });
      if (aggErrors.length)
        throw new Error(`account-aggregation manifest invalid (supplied manifest ${index + 1}), dashboard not built:\n- ${aggErrors.join("\n- ")}`);
      const sum = summarizeAccountAggregation(manifest);
      const byProject = new Map(manifest.enrollments.map((e) => [e.project, e]));
      // Per-program state, three honest values only: not enrolled,
      // enrolled but not holder-approved (no checker-valid consent),
      // or holder-approved-local-only (consent validated above;
      // approvedProjects is exactly the enrolled list, so approval
      // is all-or-nothing and never partial or invented per row).
      const enrollRows = PROJECT_ORDER.map((project) => {
        const e = byProject.get(project);
        if (!e)
          return `<tr><td>${esc(project)}</td><td colspan="5" class="muted">` +
            `not enrolled — this account has no ${esc(project)} enrollment ` +
            `in the supplied manifest</td></tr>`;
        const approval = sum.approvedProjects.includes(project)
          ? "holder-approved-local-only"
          : "enrolled — not holder-approved (no holder consent)";
        return `<tr><td>${esc(e.project)}</td><td>${esc(e.subjectKind)}</td>` +
          `<td><code>${esc(e.identityId)}</code></td>` +
          `<td>${esc(e.announcement?.status ?? "not recorded")}</td>` +
          `<td>${esc(approval)}</td>` +
          `<td>${esc(e.announcement?.expiresAt ?? "not recorded")}</td></tr>`;
      }).join("");
      const holderText = sum.approved > 0
        ? `The account holder additionally signed a holder consent ` +
          `bound to this exact manifest, re-verified by the checker: ` +
          `<strong>holder-approved-local-only</strong> — approved: ` +
          `${esc(sum.approved)}, authenticated: ${esc(sum.authenticated)}. ` +
          `That is the holder approving their own enrollments for ` +
          `local use until ${esc(sum.holderConsentExpiresAt)}; it is ` +
          `not third-party or governance approval.`
        : `That proves key possession and consent to link only — ` +
          `approved: ${esc(sum.approved)}, authenticated: ` +
          `${esc(sum.authenticated)} (no holder consent embedded).`;
      return `<h3>Account aggregation manifest (validated)</h3>
<p>Account <code>${esc(sum.accountId)}</code> — status
<strong>${esc(sum.status)}</strong>: the account root signed the
enrollment list and each enrollment key consented to link. ${holderText}
Build-time snapshot, expires
${esc(manifest.expiresAt)}. Enrollments from more than one program in
one manifest arrive via the cross-program enrollment exchange (invite,
bundle consent, account-root countersign); every enrollment consent
was re-verified by the checker, and programs without an enrollment
remain not enrolled and not approved.</p>
<dl>
<dt>Enrolled programs</dt><dd>${esc(sum.enrolledProjects.join(", ") || "none")}</dd>
<dt>Not enrolled</dt><dd>${esc(sum.missingProjects.join(", ") || "none")}</dd>
<dt>Holder approval</dt><dd>${esc(sum.holderApproval)}${sum.approved > 0 ? ` — approved programs: ${esc(sum.approvedProjects.join(", "))}; consent expires ${esc(sum.holderConsentExpiresAt)}` : ` — ${sum.enrolledProjects.length} enrolled program(s) not holder-approved`}</dd>
<dt>Device approval</dt><dd>${esc(sum.deviceApproval)}</dd>
<dt>Enrollment coverage</dt><dd><meter min="0" max="${PROJECT_ORDER.length}" value="${sum.enrolledProjects.length}">${sum.enrolledProjects.length} of ${PROJECT_ORDER.length}</meter> ${sum.enrolledProjects.length} of ${PROJECT_ORDER.length} programs enrolled</dd>
<dt>Holder-approved coverage</dt><dd><meter min="0" max="${PROJECT_ORDER.length}" value="${sum.approved}">${sum.approved} of ${PROJECT_ORDER.length}</meter> ${sum.approved} of ${PROJECT_ORDER.length} programs holder-approved (local only)</dd>
</dl>
<div class="scroll"><table><caption class="muted">Validated enrollments from the supplied aggregation manifest</caption><tr><th scope="col">Program</th><th scope="col">Subject</th><th scope="col">Identity</th><th scope="col">Announcement status</th><th scope="col">Holder approval</th><th scope="col">Expires</th></tr>${enrollRows}</table></div>`;
    });
    const distinctRoots = new Set(aggregationList.map((m) => m.accountId));
    const summary = aggregationList.length > 1
      ? `<p>${aggregationList.length} aggregation manifests supplied, ` +
        `${distinctRoots.size} distinct account root(s). Manifests are ` +
        `shown per account and are not merged: coverage is never unioned ` +
        `across account roots.</p>`
      : "";
    aggregationSection = summary + sections.join("\n");
  }
  const accountSection = `<section class="card" id="one-account">
<h2>One account, all programs</h2>
<p>One registry owner links every program below through the 33ID
identity standard: the same Ed25519 key derives the same
<code>33id:ed25519:…</code> identity in each program. 33ID is the
standards/identity center only — it is not a runtime dependency, not a
sign-in service, and knowing an identity grants no permission. This
static page holds no account credentials and no approval record.</p>
<dl>
<dt>Registry owner (one account)</dt><dd>${esc(four.owner ?? "not recorded")}</dd>
<dt>Programs linked</dt><dd>${esc(four.projects.map((p) => p.name).join(", "))}</dd>
<dt>Identity standard</dt><dd>${identity
    ? `${esc(identity.standard)} — status: ${esc(identity.status)}`
    : "unknown — 33ID manifest (33id.json) not supplied at build time"}</dd>
${identity?.notes ? `<dt>Identity notes (33id.json)</dt><dd>${esc(identity.notes)}</dd>` : ""}
<dt>Device approval</dt><dd>unknown / not approved — no device-approval
record is embedded in this static build; contract states are
<code>local-unapproved</code>, <code>pending-local</code> and at most
<code>approved-local-only</code> (local operator grant, never remote
account approval)${deviceApprovalGaps.length
    ? `; recorded gap: ${esc(deviceApprovalGaps.join("; "))}` : ""}</dd>
<dt>Peer announcements</dt><dd>${announcements == null
    ? "unknown — no peers listing supplied at build time"
    : `${announcements.length} validated, all local-unapproved, approved: 0`}</dd>
</dl>
<div class="scroll"><table><caption class="muted">How each program links to the one account, from the registry dependency map and the peer-identity contract</caption><tr><th scope="col">Program</th><th scope="col">Identity subject</th><th scope="col">Link to 33ID</th><th scope="col">Announcements in supplied listing</th><th scope="col">Approval</th></tr>${accountRows}</table></div>
<h3>Identities linking programs</h3>
${linkedList}
${aggregationSection}
</section>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>33ID — AWE ecosystem registry</title>
<style>body{font-family:system-ui,sans-serif;margin:2rem auto;max-width:72rem;padding:0 1rem;line-height:1.45}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}a{color:#8ab4f8}}
.card{border:1px solid #8884;border-radius:.5rem;padding:1rem;margin:1rem 0}
.alert{border-left:4px solid #c0392b;padding:.5rem;background:#c0392b14}
.summary{font-weight:600}.evidence{word-break:break-all}
.muted{opacity:.65}.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #8884;padding:.3rem .5rem;text-align:left;vertical-align:top}
dt{font-weight:600}dd{margin:0 0 .3rem}
input[type=search]{padding:.4rem;width:min(24rem,100%)}
select,button{padding:.4rem}.filters{display:flex;flex-wrap:wrap;gap:.75rem;align-items:end}
.repo-sort{background:none;border:0;color:inherit;font:inherit;font-weight:600;cursor:pointer;padding:0;text-align:left}
.repo-sort:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.freshness{border:1px solid #8886;border-radius:1rem;padding:0 .45rem;white-space:nowrap;font-size:.85em}
.freshness-fresh{border-color:#2e7d32}.freshness-stale,.freshness-dormant{border-color:#c0392b}
.freshness-after-snapshot,.freshness-unknown{border-style:dashed}
.repo-detail td{background:#8881}.repo-detail dl{display:grid;grid-template-columns:max-content 1fr;gap:0 1rem}
.repo-detail h3,.repo-detail h4{margin:.25rem 0}</style></head><body>
<h1>33ID — AWE ecosystem registry</h1>
<p>Static dashboard generated ${esc(builtAt)} from
<code>PROJECTS/four-project-registry.json</code> (generated ${esc(four.generatedAt ?? "unknown")})
and <code>PROJECTS/ecosystem-registry.json</code> (generated ${esc(eco.generatedAt ?? "unknown")}).
Owner: ${esc(four.owner ?? "not recorded")}. Scores appear only when
evidence-based; “Not graded” means not yet assessed, not zero.
33ID is a standards/governance center — no project depends on it at runtime.</p>
${summary}
${accountSection}
${cards}
${peersSection}
<h2>Task queue</h2>
${queue}
<h2>Dependency map (four-project scope)</h2>
<div class="scroll"><table><caption class="muted">Declared relationships between the four in-scope projects</caption><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Kind</th><th scope="col">Runtime?</th><th scope="col">Note</th></tr>${edges}</table></div>
<h2>All registered repositories (${eco.repositories.length})</h2>
<p class="muted">Source: ${esc(eco.source ?? "not recorded")}</p>
<p>Freshness at the registry snapshot (${esc(eco.generatedAt ?? "not recorded")}),
from each repository's recorded updated date: ${esc(freshnessSummary)}.
Freshness describes the recorded dates only — it is not a quality score,
and it does not move with today's date until the registry is regenerated.</p>
<p>Recorded language values, by repository count: ${esc(languageSummary)}.
Counts are repositories per value exactly as recorded in the registry —
not lines of code or language share — and “language not recorded” means
the registry holds no language for that repository, never a guessed one.</p>
<p>Recorded evidence, by repository count: ${esc(evidenceSummary)}.
“Evidence recorded” means the registry holds at least one evidence entry
for that repository — it says nothing about the evidence's quality or
sufficiency and does not by itself earn a score; “no evidence recorded”
means none is recorded in this registry, not that none exists anywhere.
In total ${evidenceEntries} evidence ${evidenceEntries === 1 ? "entry is" : "entries are"}
recorded across ${eco.repositories.length} repositories. The
“Evidence entries” column counts each repository's recorded entries and
can sort by that count — ordering by quantity only, never by quality,
and a higher count earns no score. Open a repository's Details panel to
see its recorded evidence entries.</p>
<p>Recorded default-branch values, by repository count: ${esc(branchSummary)}.
Counts are repositories per value exactly as recorded in the registry;
a default-branch name is not a quality or maturity signal and earns
no score, and “default branch not recorded” would mean the registry
holds no branch for that repository, never an assumed “main”.</p>
<div class="filters">
<p><label>Search repositories <input type="search" id="repo-filter" placeholder="name, language, status…"></label></p>
<p><label>Status <select id="repo-status-filter"><option value="">All statuses</option>${statusOptions}</select></label></p>
<p><label>Language <select id="repo-language-filter"><option value="">All languages</option>${languageOptions}</select></label></p>
<p><label>Evidence <select id="repo-evidence-filter"><option value="">All evidence states</option>${evidenceOptions}</select></label></p>
<p><label>Maturity <select id="repo-maturity-filter"><option value="">All maturity levels</option>${maturityOptions}</select></label></p>
<p><label>Default branch <select id="repo-branch-filter"><option value="">All default branches</option>${branchOptions}</select></label></p>
<p><label>Freshness <select id="repo-freshness-filter"><option value="">All freshness</option>${freshnessOptions}</select></label></p>
<p><span id="repo-count" aria-live="polite"></span></p>
</div>
<noscript><p class="muted">Search/filter/sort needs JavaScript; all repositories and their detail panels are listed below in registry order.</p><style>.repo-detail{display:table-row}</style></noscript>
<p id="repo-empty" class="muted" hidden>No repositories match the current search/filter.</p>
<div class="scroll"><table id="repo-table"><caption class="muted">Every repository in the ecosystem registry, exactly as recorded. Repository, Status, Maturity, Evidence entries, Language, Open issues and Updated headers sort the table.</caption><thead><tr><th scope="col" data-sort-key="repository"><button type="button" class="repo-sort" data-sort="repository" aria-label="Sort by Repository">Repository <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col">Description</th><th scope="col" data-sort-key="status"><button type="button" class="repo-sort" data-sort="status" aria-label="Sort by Status">Status <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col" data-sort-key="maturity"><button type="button" class="repo-sort" data-sort="maturity" aria-label="Sort by Maturity">Maturity <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col">Score</th><th scope="col" data-sort-key="evidence"><button type="button" class="repo-sort" data-sort="evidence" aria-label="Sort by Evidence entries">Evidence entries <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col" data-sort-key="language"><button type="button" class="repo-sort" data-sort="language" aria-label="Sort by Language">Language <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col">Default branch</th><th scope="col">Visibility</th><th scope="col" data-sort-key="issues"><button type="button" class="repo-sort" data-sort="issues" aria-label="Sort by Open issues">Open issues <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col" data-sort-key="updated"><button type="button" class="repo-sort" data-sort="updated" aria-label="Sort by Updated">Updated <span class="sort-indicator" aria-hidden="true"></span></button></th><th scope="col">Detail</th></tr></thead><tbody>${rows}</tbody></table></div>
<script>
// Client-side search/filter/sort + detail toggles only: no network
// requests, no data leaves the page. Free text matches the row's
// rendered textContent (never innerHTML); status/language/evidence/
// maturity/default-branch/freshness filters and
// every sort key match the exact registry values carried in data-*
// attributes at build time.
(function () {
  var input = document.getElementById("repo-filter");
  var statusSel = document.getElementById("repo-status-filter");
  var languageSel = document.getElementById("repo-language-filter");
  var evidenceSel = document.getElementById("repo-evidence-filter");
  var maturitySel = document.getElementById("repo-maturity-filter");
  var branchSel = document.getElementById("repo-branch-filter");
  var freshnessSel = document.getElementById("repo-freshness-filter");
  var tbody = document.querySelector("#repo-table tbody");
  var rows = document.querySelectorAll("#repo-table tbody tr.repo-row");
  var count = document.getElementById("repo-count");
  var empty = document.getElementById("repo-empty");
  function detailFor(row) {
    var btn = row.querySelector(".repo-detail-toggle");
    return btn ? document.getElementById(btn.getAttribute("aria-controls")) : null;
  }
  function apply() {
    var q = input.value.trim().toLowerCase();
    var shown = 0;
    rows.forEach(function (row) {
      var match = (!q || row.textContent.toLowerCase().includes(q)) &&
        (!statusSel.value || row.dataset.status === statusSel.value) &&
        (!languageSel.value || row.dataset.languageKey === languageSel.value) &&
        (!evidenceSel.value || row.dataset.evidenceKey === evidenceSel.value) &&
        (!maturitySel.value || row.dataset.maturity === maturitySel.value) &&
        (!branchSel.value || row.dataset.branchKey === branchSel.value) &&
        (!freshnessSel.value || row.dataset.freshness === freshnessSel.value);
      row.hidden = !match;
      if (match) { shown++; } else {
        var detail = detailFor(row);
        if (detail) detail.hidden = true;
        var btn = row.querySelector(".repo-detail-toggle");
        if (btn) btn.setAttribute("aria-expanded", "false");
      }
    });
    count.textContent = shown + " of " + rows.length + " repositories shown";
    empty.hidden = shown !== 0;
  }
  document.querySelectorAll(".repo-detail-toggle").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var detail = document.getElementById(btn.getAttribute("aria-controls"));
      if (!detail) return;
      detail.hidden = !detail.hidden;
      btn.setAttribute("aria-expanded", String(!detail.hidden));
    });
  });
  input.addEventListener("input", apply);
  statusSel.addEventListener("change", apply);
  languageSel.addEventListener("change", apply);
  evidenceSel.addEventListener("change", apply);
  maturitySel.addEventListener("change", apply);
  branchSel.addEventListener("change", apply);
  freshnessSel.addEventListener("change", apply);
  // Column sorting composes with search/filters: it only reorders the
  // row + its detail row as one unit (hidden state and aria-expanded
  // are untouched), so a filtered-out repository stays filtered out
  // and an open detail panel stays attached under its repository.
  // Maturity/evidence-entries/open-issues compare numerically,
  // Updated as a date,
  // everything else with localeCompare; ties keep registry order
  // (explicit index tie-breaker, not engine sort stability alone).
  // Not-recorded values (empty data-*) sort last in both directions.
  var sortKey = null;
  var sortDir = 1;
  var registryOrder = new Map();
  rows.forEach(function (row, i) { registryOrder.set(row, i); });
  function sortValue(row, key) {
    if (key === "repository") return row.dataset.sortRepository || "";
    if (key === "status") return row.dataset.status || "";
    if (key === "maturity") return Number(row.dataset.maturity);
    if (key === "evidence")
      return row.dataset.sortEvidence === "" ? null : Number(row.dataset.sortEvidence);
    if (key === "language") return row.dataset.sortLanguage || "";
    if (key === "issues")
      return row.dataset.sortIssues === "" ? null : Number(row.dataset.sortIssues);
    if (key === "updated") {
      var t = Date.parse(row.dataset.sortUpdated || "");
      return isNaN(t) ? null : t;
    }
    return "";
  }
  function compareRows(a, b) {
    var va = sortValue(a, sortKey);
    var vb = sortValue(b, sortKey);
    var aMissing = va === null || va === "";
    var bMissing = vb === null || vb === "";
    if (aMissing || bMissing) {
      if (aMissing && bMissing) return registryOrder.get(a) - registryOrder.get(b);
      return aMissing ? 1 : -1;
    }
    var cmp = typeof va === "number" ? va - vb : va.localeCompare(vb);
    return cmp !== 0 ? cmp * sortDir
      : registryOrder.get(a) - registryOrder.get(b);
  }
  document.querySelectorAll(".repo-sort").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var key = btn.dataset.sort;
      if (sortKey === key) { sortDir = -sortDir; }
      else { sortKey = key; sortDir = 1; }
      document.querySelectorAll("#repo-table thead th[data-sort-key]")
        .forEach(function (th) {
          var active = th.dataset.sortKey === sortKey;
          if (active)
            th.setAttribute("aria-sort", sortDir === 1 ? "ascending" : "descending");
          else th.removeAttribute("aria-sort");
          var indicator = th.querySelector(".sort-indicator");
          if (indicator)
            indicator.textContent = active ? (sortDir === 1 ? "↑" : "↓") : "";
        });
      Array.from(rows).sort(compareRows).forEach(function (row) {
        tbody.appendChild(row);
        var detail = detailFor(row);
        if (detail) tbody.appendChild(detail);
      });
    });
  });
  apply();
})();
</script>
</body></html>
`;
}

function loadStrict(path) {
  const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
  if (errors.length) throw new Error(`${path}: ${errors.join("; ")}`);
  return value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  let peersPayload = null; const aggregationManifests = [];
  const siblingManifests = [];
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] === "--peers" && args[i + 1]) peersPayload = loadStrict(args[i + 1]);
    else if (args[i] === "--aggregation" && args[i + 1])
      aggregationManifests.push(loadStrict(args[i + 1]));
    else if (args[i] === "--manifests" && args[i + 1])
      siblingManifests.push(loadStrict(args[i + 1]));
    else {
      console.error("usage: build-dashboard.mjs [--peers peers.json] " +
        "[--aggregation manifest.json ...] [--manifests <sibling-33id.json> ...]");
      process.exit(2);
    }
  }
  const four = loadStrict(join(root, "PROJECTS/four-project-registry.json"));
  const eco = loadStrict(join(root, "PROJECTS/ecosystem-registry.json"));
  const manifest = loadStrict(join(root, "33id.json"));
  const html = renderDashboard(four, eco, new Date().toISOString(), {
    peersPayload, nowEpoch: Math.floor(Date.now() / 1000), manifest,
    siblingManifests, aggregationManifests,
  });
  mkdirSync(join(root, "dashboard"), { recursive: true });
  writeFileSync(join(root, "dashboard/index.html"), html);
  console.log(`dashboard/index.html written (${html.length} bytes, ` +
    `${four.projects.length} projects, ${eco.repositories.length} repositories)`);
}
