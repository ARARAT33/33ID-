import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderDashboard } from "./build-dashboard.mjs";
import {
  checkDashboardData, checkDashboardDataFiles,
} from "./dashboard-data-check.mjs";

const IDS = { "33ID-": "33id", AWENET: "awenet", AWEOS: "aweos", AWE_OS_Cellkernel: "cellkernel" };
const project = (name = "AWENET", over = {}) => ({
  id: IDS[name], name, repository: `https://github.com/ARARAT33/${name}`,
  role: "Decentralized networking", integrationStatus: "documented",
  maturityLevel: 1, score: null, grade: "Not graded", evidence: [],
  defaultBranch: "main", workBranch: "feat/x", auditedCommit: "a".repeat(40),
  runtimeDependencies: [], implementedCapabilities: ["node"], missingCapabilities: ["ui"],
  ...(name === "AWENET" ? { alerts: ["remote main gutted; restoration local"],
    excludedArtifacts: ["bin/windows-x86_64/awe-node.exe", "icon.ico", "icon.png"]
      .map((path) => ({ path, kind: "binary", status: "excluded-from-push",
        reason: "text snapshot push route cannot carry binary files" })) } : {}),
  ...over,
});
const four = (projects) => ({
  schemaVersion: "1", owner: "ARARAT33", scope: "four-project",
  generatedAt: "2026-12-16T18:00:00+04:00", projects, taskQueue: ["next"],
  dependencyMap: [{ from: "awenet", to: "33id", kind: "standards-only", runtime: false, note: "n" }],
});
const eco = { generatedAt: "2026-12-16T15:48:00+04:00", source: "search", owner: "ARARAT33",
  repositoryCount: 1,
  repositories: [{ name: "AWENET", repository: "https://github.com/ARARAT33/AWENET",
    defaultBranch: "main", language: "Rust", visibility: "public", archived: false,
    fork: false, openIssues: 0, integrationStatus: "not-assessed", maturityLevel: 0,
    score: null, grade: "Not graded", evidence: [],
    updatedAt: "2026-12-16T00:00:00Z" }] };
const fourProjects = () => [project(), project("AWEOS"),
  project("33ID-"), project("AWE_OS_Cellkernel")];

test("rendered dashboard passes: real fields, null scores not assessed", () => {
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "2026-12-17T01:30:00Z");
  assert.deepEqual(checkDashboardData(f, eco, html), []);
});

test("fabricated score on the page is rejected", () => {
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t")
    .replace("Not graded (no evidence-based score yet)", "95/100 — A");
  const errors = checkDashboardData(f, eco, html);
  assert.ok(errors.some((e) => /95\/100 that no registry records/.test(e)), errors.join("; "));
});

test("recorded score renders and passes; dropping it fails", () => {
  const ps = fourProjects();
  ps[0] = project("AWENET", { score: 82, grade: "B",
    evidence: ["https://github.com/ARARAT33/AWENET/pull/1"] });
  const f = four(ps);
  const html = renderDashboard(f, eco, "t");
  assert.deepEqual(checkDashboardData(f, eco, html), []);
  const dropped = html.replace("82/100 — B", "Not graded");
  assert.ok(checkDashboardData(f, eco, dropped)
    .some((e) => /recorded score 82\/100 not rendered/.test(e)));
});

test("stale page (registry moved on) and missing entries fail", () => {
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t");
  const moved = structuredClone(f);
  moved.projects[0].workBranch = "feat/new-branch";
  assert.ok(checkDashboardData(moved, eco, html)
    .some((e) => /workBranch "feat\/new-branch" not rendered/.test(e)));
  const ecoMoved = { ...eco, repositoryCount: 2, repositories: [...eco.repositories,
    { ...eco.repositories[0], name: "ZZZNEW",
      repository: "https://github.com/ARARAT33/ZZZNEW" }] };
  assert.ok(checkDashboardData(f, ecoMoved, html)
    .some((e) => /repository ZZZNEW missing/.test(e)));
  assert.match(checkDashboardData(f, eco, null)[0], /missing or empty/);
});

test("external resources and network calls are rejected", () => {
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t");
  for (const injected of [
    '<script src="https://cdn.example.com/x.js"></script>',
    '<link rel="stylesheet" href="https://cdn.example.com/x.css">',
    "<script>fetch('/api/projects')</script>",
    "<p>mock data</p>",
  ]) {
    const errors = checkDashboardData(f, eco, html + injected);
    assert.ok(errors.length > 0, `expected rejection for: ${injected}`);
  }
});

test("summary drift is rejected", () => {
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t")
    .replace("0 graded", "4 graded");
  assert.ok(checkDashboardData(f, eco, html)
    .some((e) => /summary does not match/.test(e)));
});

test("checked-in dashboard and registries pass the data check", () => {
  const root = new URL("..", import.meta.url);
  const errors = checkDashboardDataFiles({
    fourPath: new URL("PROJECTS/four-project-registry.json", root).pathname,
    ecoPath: new URL("PROJECTS/ecosystem-registry.json", root).pathname,
    dashboardPath: new URL("dashboard/index.html", root).pathname,
    manifestPath: new URL("33id.json", root).pathname,
  });
  assert.deepEqual(errors, []);
  // The root copy must be the same data the dashboard renders.
  const copy = JSON.parse(readFileSync(new URL("PROJECT_REGISTRY.json", root), "utf8"));
  const canonical = JSON.parse(readFileSync(
    new URL("PROJECTS/four-project-registry.json", root), "utf8"));
  assert.deepEqual(copy, canonical);
});

test("one-account overview is required and approval claims are rejected", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t", { manifest });
  assert.deepEqual(checkDashboardData(f, eco, html, { manifest }), []);
  // Dropping the account section fails.
  const dropped = html.replace('id="one-account"', 'id="gone"');
  assert.ok(checkDashboardData(f, eco, dropped, { manifest })
    .some((e) => /one-account overview/.test(e)));
  // Fabricated approval / sign-in claims fail.
  for (const claim of ["<p>account approved</p>", "<p>signed in as ARARAT33</p>",
      "<p>approved: 2</p>"]) {
    assert.ok(checkDashboardData(f, eco, html + claim, { manifest })
      .some((e) => /no approval record backs it/.test(e)), claim);
  }
  // A manifest identity status the page does not show fails.
  const moved = structuredClone(manifest);
  moved.identity.status = "implemented";
  assert.ok(checkDashboardData(f, eco, html, { manifest: moved })
    .some((e) => /identity status/.test(e)));
});

test("release block must render honestly; invented release date rejected", () => {
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t", { manifest });
  assert.deepEqual(checkDashboardData(f, eco, html, { manifest }), []);
  // Dropping the dev honesty label fails.
  const unlabeled = html.replaceAll("no release claimed", "released");
  assert.ok(checkDashboardData(f, eco, unlabeled, { manifest })
    .some((e) => /must be labeled/.test(e)));
  // A release date the dev manifest does not record fails.
  assert.ok(checkDashboardData(f, eco,
    html + "<p>; released 2026-12-01</p>", { manifest })
    .some((e) => /release date .* no loaded manifest records/.test(e)));
  // Dropping a "not recorded" release label (other projects) fails.
  const dropped = html.replace(
    "not recorded in the data loaded by this dashboard", "0.1.0 stable");
  assert.ok(checkDashboardData(f, eco, dropped, { manifest })
    .some((e) => /release not recorded/.test(e)));
});

test("sibling release blocks: rendered from supplied manifests only", () => {
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const sibling = (name, release) => ({ ...structuredClone(manifest),
    project: name, repository: `https://github.com/ARARAT33/${name}`,
    conformance: { ...manifest.conformance, evidence: [
      `https://github.com/ARARAT33/${name}/commit/${manifest.auditedCommit}`] },
    release });
  const siblings = [
    sibling("AWENET", { version: "0.1.0", channel: "testnet", changelog: "CHANGELOG.md" }),
    sibling("AWE_OS_Cellkernel", { version: "0.2.1", channel: "dev", changelog: "CHANGELOG.md" }),
  ];
  const f = four(fourProjects());
  const html = renderDashboard(f, eco, "t",
    { manifest, siblingManifests: siblings });
  // AWEOS manifest not supplied: its row stays not-recorded, and the
  // checker accepts exactly that (1 expected label, not 3).
  assert.deepEqual(checkDashboardData(f, eco, html,
    { manifest, siblingManifests: siblings }), []);
  // Checking the same page without declaring the siblings fails:
  // their release rows would be unbacked claims.
  assert.ok(checkDashboardData(f, eco, html, { manifest })
    .some((e) => /release not recorded/.test(e)));
  // Dropping a sibling's rendered release line fails.
  const dropped = html.replace("0.2.1 — channel dev", "1.0.0 — channel stable");
  assert.ok(checkDashboardData(f, eco, dropped,
      { manifest, siblingManifests: siblings })
    .some((e) => /AWE_OS_Cellkernel manifest release 0\.2\.1 \(dev\) not rendered/.test(e)));
  // An invented release date fails even with siblings loaded (none
  // of the loaded blocks records a date).
  assert.ok(checkDashboardData(f, eco,
      html + "<p>; released 2026-12-01</p>",
      { manifest, siblingManifests: siblings })
    .some((e) => /release date .* no loaded manifest records/.test(e)));
});
