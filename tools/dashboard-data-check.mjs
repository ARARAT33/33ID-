#!/usr/bin/env node
// Verifies the checked-in dashboard/index.html actually renders the real
// registry data — PROJECTS/four-project-registry.json (identical copy:
// root PROJECT_REGISTRY.json) and PROJECTS/ecosystem-registry.json —
// with honest not-assessed states and no fabricated values. This is a
// semantic check, complementary to dashboard-freshness-check.mjs (which
// demands a byte-exact re-render): here every claim on the page must be
// traceable to a registry field.
//   * each four-project entry's name, role, status, maturity, branches
//     and audited commit appear on the page;
//   * a null score renders as "Not graded" / "not assessed", and every
//     numeric "NN/100" score on the page must equal a score actually
//     recorded in one of the registries (no invented grades);
//   * every ecosystem repository is listed, with its recorded status;
//   * the summary counts equal counts computed from the registries;
//   * the page is local-first: no external scripts/styles/images, no
//     fetch/XHR, no CDN — the only outbound links are the https
//     repository/evidence URLs recorded in the registries.
// Fail-closed: strict JSON parsing; missing files are errors.
// No dependencies (Node >= 20):
//   node tools/dashboard-data-check.mjs [root] [--manifests <sibling-33id.json> ...]
// Pass the same --manifests paths the page was built with, if any.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "./strict-json.mjs";
import { PROJECT_SUBJECTS } from "./peer-identity-check.mjs";

// Same escaping the renderer applies, so expected strings match the page.
const esc = (v) => String(v)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const count = (haystack, needle) => haystack.split(needle).length - 1;

// Pure check: returns an array of error strings (empty = page is honest).
export function checkDashboardData(four, eco, html,
    { manifest = null, siblingManifests = null } = {}) {
  const errors = [];
  if (typeof html !== "string" || !html)
    return ["dashboard/index.html is missing or empty"];
  if (!Array.isArray(four?.projects))
    return ["four-project registry has no projects array"];
  if (!Array.isArray(eco?.repositories))
    return ["ecosystem registry has no repositories array"];

  // --- four-project cards render real fields ---
  for (const p of four.projects) {
    const label = p.name ?? p.id ?? "?";
    for (const [field, value] of [
      ["name", p.name], ["role", p.role],
      ["integrationStatus", p.integrationStatus],
      ["defaultBranch", p.defaultBranch], ["workBranch", p.workBranch],
    ]) {
      if (value != null && !html.includes(esc(value)))
        errors.push(`${label}: ${field} "${value}" not rendered on dashboard`);
    }
    if (p.maturityLevel != null && !html.includes(`<dd>L${esc(p.maturityLevel)}</dd>`))
      errors.push(`${label}: maturity L${p.maturityLevel} not rendered on dashboard`);
    if (p.auditedCommit && !html.includes(esc(String(p.auditedCommit).slice(0, 12))))
      errors.push(`${label}: audited commit not rendered on dashboard`);
    // Push-excluded artifacts must be visible with path+reason, never
    // silently dropped between registry and page.
    for (const a of Array.isArray(p.excludedArtifacts) ? p.excludedArtifacts : []) {
      for (const [field, value] of [["path", a.path], ["kind", a.kind],
          ["status", a.status], ["reason", a.reason]]) {
        if (value != null && !html.includes(esc(value)))
          errors.push(`${label}: excludedArtifacts ${field} "${value}" not rendered on dashboard`);
      }
    }
    if (p.score == null) {
      if (!html.includes("Not graded (no evidence-based score yet)"))
        errors.push(`${label}: null score must render as "Not graded", not a number`);
    } else if (!html.includes(`${esc(p.score)}/100`)) {
      errors.push(`${label}: recorded score ${p.score}/100 not rendered`);
    }
  }

  // --- no fabricated scores anywhere on the page ---
  const recordedScores = new Set(
    [...four.projects, ...eco.repositories]
      .map((e) => e.score).filter((s) => s != null).map(String));
  for (const m of html.matchAll(/(\d{1,3})\/100/g)) {
    if (!recordedScores.has(m[1]))
      errors.push(`dashboard shows score ${m[1]}/100 that no registry records`);
  }
  // Null scores must be visibly not-assessed, never silently dropped:
  // at least one "Not graded" per null-score entry across both registries
  // (four-project cards + ecosystem table rows each render one).
  const nullScores = [...four.projects, ...eco.repositories]
    .filter((e) => e.score == null).length;
  if (count(html, "Not graded") < nullScores)
    errors.push(`dashboard shows ${count(html, "Not graded")} "Not graded" ` +
      `labels for ${nullScores} null-score registry entries`);

  // --- every ecosystem repository listed with its recorded status ---
  for (const r of eco.repositories) {
    if (r.name != null && !html.includes(esc(r.name)))
      errors.push(`repository ${r.name} missing from dashboard`);
    const status = r.integrationStatus ?? "not-assessed";
    if (!html.includes(esc(status)))
      errors.push(`repository ${r.name}: status "${status}" not rendered`);
  }
  if (!html.includes(`All registered repositories (${eco.repositories.length})`))
    errors.push("dashboard repository count does not match ecosystem registry");

  // --- summary counts computed from the registries, not hand-typed ---
  const graded = four.projects.filter((p) => p.score != null).length;
  const alerts = four.projects.reduce(
    (n, p) => n + (Array.isArray(p.alerts) ? p.alerts.length : 0), 0);
  const notAssessed = eco.repositories.filter(
    (r) => (r.integrationStatus ?? "not-assessed") === "not-assessed").length;
  const excluded = four.projects.reduce(
    (n, p) => n + (Array.isArray(p.excludedArtifacts)
      ? p.excludedArtifacts.filter((a) => a.status === "excluded-from-push").length : 0), 0);
  const summary = `${four.projects.length} four-project entries, ${graded} graded, ` +
    `${alerts} active alert${alerts === 1 ? "" : "s"}, ` +
    `${excluded} push-excluded artifact${excluded === 1 ? "" : "s"} tracked; ` +
    `${notAssessed} of ${eco.repositories.length} repositories not yet assessed.`;
  if (!html.includes(summary))
    errors.push(`dashboard summary does not match registry counts: "${summary}"`);


  // --- one-account overview renders real linkage, honest approval ---
  if (!html.includes('id="one-account"') ||
      !html.includes("One account, all programs"))
    errors.push("dashboard is missing the one-account overview section");
  if (four.owner != null && !html.includes(esc(four.owner)))
    errors.push(`one-account overview does not show registry owner "${four.owner}"`);
  if (eco.owner != null && four.owner !== eco.owner)
    errors.push(`registry owners disagree (${four.owner} vs ${eco.owner})`);
  for (const p of four.projects) {
    const label = p.name ?? p.id ?? "?";
    const subject = PROJECT_SUBJECTS[p.name];
    if (subject && !html.includes(esc(subject)))
      errors.push(`${label}: identity subject "${subject}" not rendered in one-account overview`);
    const edge = (four.dependencyMap ?? [])
      .find((e) => e.from === p.id && e.to === "33id");
    const link = p.id === "33id" ? "identity/governance center itself"
      : edge ? edge.kind : "no link to 33ID recorded";
    if (!html.includes(esc(link)))
      errors.push(`${label}: link to 33ID "${link}" not rendered in one-account overview`);
  }
  // Approval must stay honest: unknown/not approved, never a signed-in
  // or approved account claim (announcements are key possession only).
  // A non-zero approved count is allowed ONLY alongside the
  // holder-approved-local-only marker the renderer emits after the
  // checker validated an embedded holderConsent; the checked-in page
  // embeds no aggregation manifest, so it must still show none.
  if (!html.includes("unknown / not approved"))
    errors.push("one-account overview must state device approval is unknown / not approved");
  for (const [pattern, what] of [
    [/\baccount approved\b|\bapproved account\b/i, "approved-account claim"],
    [/\bsigned in as\b|\bauthenticated as\b/i, "signed-in/authenticated claim"],
    ...(html.includes("holder-approved-local-only")
      ? [] : [[/\bapproved:\s*[1-9]/, "non-zero approved count"]]),
  ]) {
    if (pattern.test(html))
      errors.push(`dashboard contains ${what} — no approval record backs it`);
  }
  if (manifest != null) {
    const status = manifest.identity?.status;
    if (status && !html.includes(`status: ${esc(status)}`))
      errors.push(`one-account overview does not show manifest identity status "${status}"`);
    for (const gap of (manifest.capabilities ?? [])
        .filter((c) => /device approval/i.test(c))) {
      if (!html.includes(esc(gap)))
        errors.push(`one-account overview omits recorded device-approval gap "${gap}"`);
    }
  }

  // --- release blocks render only recorded data, honestly labeled ---
  // The registries carry no release fields; only a loaded manifest's
  // own release block may appear (33ID's plus any sibling manifests
  // supplied via --manifests), attributed to the project it names.
  // Projects whose manifest was not loaded must say "not recorded in
  // the data loaded by this dashboard" — never an invented
  // version/channel; a loaded manifest without a release block must
  // say so (absence never means stable).
  const loadedManifests = [manifest, ...(siblingManifests ?? [])]
    .filter((m) => m != null);
  const loadedProjects = new Set(loadedManifests.map((m) => m.project));
  const notRecorded = count(html,
    "not recorded in the data loaded by this dashboard");
  const expectedNotRecorded = four.projects.filter(
    (p) => !loadedProjects.has(p.name)).length;
  if (notRecorded < expectedNotRecorded)
    errors.push(`dashboard shows ${notRecorded} "release not recorded" ` +
      `labels for ${expectedNotRecorded} projects without loaded release data`);
  const noBlock = count(html, "no release block declared in 33id.json");
  const expectedNoBlock = loadedManifests.filter(
    (m) => m.release == null).length;
  if (noBlock < expectedNoBlock)
    errors.push(`dashboard shows ${noBlock} "no release block declared" ` +
      `labels for ${expectedNoBlock} loaded manifests without one`);
  for (const loaded of loadedManifests) {
    const release = loaded.release;
    if (release == null) continue;
    if (!html.includes(`${esc(release.version)} — channel ${esc(release.channel)}`))
      errors.push(`${loaded.project} manifest release ${release.version} (${release.channel}) not rendered on dashboard`);
    const honesty = { dev: "no release claimed",
      testnet: "not a production release",
      experimental: "not a production release" }[release.channel];
    if (honesty && !html.includes(honesty))
      errors.push(`channel ${release.channel} must be labeled "${honesty}" on dashboard`);
    if (release.changelog && !html.includes(esc(release.changelog)))
      errors.push(`${loaded.project} manifest changelog ${release.changelog} not rendered on dashboard`);
    if (release.releasedAt &&
        !html.includes(`; released ${esc(release.releasedAt)}`))
      errors.push(`${loaded.project} recorded release date ${release.releasedAt} not rendered on dashboard`);
  }
  // A "; released <date>" claim is backed only by a loaded manifest
  // recording exactly that date — any other date is invented.
  const recordedDates = new Set(loadedManifests
    .map((m) => m.release?.releasedAt).filter(Boolean));
  for (const m of html.matchAll(/; released (\d{4}-\d{2}-\d{2})/g)) {
    if (!recordedDates.has(m[1]))
      errors.push(`dashboard claims release date ${m[1]} that no loaded manifest records`);
  }

  // --- local-first: no external resources, no network calls ---
  for (const [pattern, what] of [
    [/<script[^>]+src=/i, "external script"],
    [/<link\b/i, "external stylesheet/link"],
    [/<img\b/i, "image (registry data has none; possible mock content)"],
    [/\bfetch\s*\(/, "fetch() network call"],
    [/XMLHttpRequest/, "XMLHttpRequest network call"],
    [/https?:\/\/(?!github\.com\/)/, "non-GitHub external URL"],
    [/\bmock data\b|\blorem ipsum\b/i, "mock/placeholder content"],
  ]) {
    if (pattern.test(html))
      errors.push(`dashboard contains ${what} — must render only registry data, locally`);
  }
  return errors;
}

function loadStrict(path, errors) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    errors.push(`${path}: cannot read (${e.code ?? e.message})`);
    return null;
  }
  const { value, errors: parseErrors } = parseStrictJson(text);
  if (parseErrors.length) {
    errors.push(`${path}: ${parseErrors.join("; ")}`);
    return null;
  }
  return value;
}

// File-level check used by the CLI (and tests). Never throws.
export function checkDashboardDataFiles({ fourPath, ecoPath, dashboardPath,
    manifestPath = null, siblingManifestPaths = [] }) {
  const errors = [];
  const four = loadStrict(fourPath, errors);
  const eco = loadStrict(ecoPath, errors);
  const manifest = manifestPath == null ? null : loadStrict(manifestPath, errors);
  // Sibling manifests supplied at build time (--manifests) must be
  // supplied here too, strictly parsed — a missing/malformed one
  // fails closed rather than checking against a sibling-less page.
  const siblingManifests = siblingManifestPaths.map((p) => loadStrict(p, errors));
  if (errors.length) return errors;
  let html = null;
  try {
    html = readFileSync(dashboardPath, "utf8");
  } catch {
    html = null;
  }
  return checkDashboardData(four, eco, html, { manifest, siblingManifests });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const siblingManifestPaths = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--manifests" && args[i + 1])
      siblingManifestPaths.push(args[++i]);
    else if (!args[i].startsWith("--")) root = args[i];
    else {
      console.error("usage: dashboard-data-check.mjs [root] [--manifests <sibling-33id.json> ...]");
      process.exit(2);
    }
  }
  const errors = checkDashboardDataFiles({
    fourPath: join(root, "PROJECTS/four-project-registry.json"),
    ecoPath: join(root, "PROJECTS/ecosystem-registry.json"),
    dashboardPath: join(root, "dashboard/index.html"),
    manifestPath: join(root, "33id.json"),
    siblingManifestPaths,
  });
  if (errors.length) {
    console.error(`Dashboard data check FAILED:\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Dashboard data check OK: dashboard renders registry data, " +
    "null scores not assessed, no fabricated scores or external resources.");
}
