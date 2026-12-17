import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderDashboard } from "./build-dashboard.mjs";
import {
  normalizeDashboard, checkDashboardFreshness, checkDashboardFiles,
} from "./dashboard-freshness-check.mjs";

const IDS = { "33ID-": "33id", AWENET: "awenet", AWEOS: "aweos", AWE_OS_Cellkernel: "cellkernel" };
const project = (name) => ({
  id: IDS[name], name, repository: `https://github.com/ARARAT33/${name}`,
  role: "role", integrationStatus: "documented", maturityLevel: 1,
  score: null, grade: "Not graded", evidence: [], defaultBranch: "main",
  workBranch: "feat/x", auditedCommit: "a".repeat(40),
  runtimeDependencies: [], implementedCapabilities: ["x"], missingCapabilities: ["y"],
  ...(name === "AWENET" ? { alerts: ["remote main gutted; restoration local"],
    excludedArtifacts: ["bin/windows-x86_64/awe-node.exe", "icon.ico", "icon.png"]
      .map((path) => ({ path, kind: "binary", status: "excluded-from-push",
        reason: "text snapshot push route cannot carry binary files" })) } : {}),
});
const four = {
  schemaVersion: "1", owner: "ARARAT33", scope: "four-project",
  generatedAt: "2026-12-16T18:00:00+04:00", taskQueue: ["next"],
  projects: ["AWENET", "AWEOS", "33ID-", "AWE_OS_Cellkernel"].map(project),
  dependencyMap: [],
};
const eco = { generatedAt: "2026-12-16T15:48:00+04:00", source: "search", owner: "ARARAT33",
  repositoryCount: 1,
  repositories: [{ name: "AWENET", repository: "https://github.com/ARARAT33/AWENET",
    defaultBranch: "main", language: "Rust", visibility: "public", archived: false,
    fork: false, openIssues: 0, integrationStatus: "not-assessed", maturityLevel: 0,
    score: null, grade: "Not graded", evidence: [],
    updatedAt: "2026-12-16T00:00:00Z" }] };

test("fresh dashboard passes regardless of build timestamp", () => {
  const html = renderDashboard(four, eco, "2026-12-16T18:30:00.000Z");
  assert.deepEqual(checkDashboardFreshness(four, eco, html), []);
  const later = renderDashboard(four, eco, "2030-01-01T00:00:00.000Z");
  assert.deepEqual(checkDashboardFreshness(four, eco, later), []);
});

test("stale dashboard fails (registry changed, page not regenerated)", () => {
  const html = renderDashboard(four, eco, "2026-12-16T18:30:00.000Z");
  const changed = structuredClone(four);
  changed.projects[0].role = "changed role";
  const errors = checkDashboardFreshness(changed, eco, html);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /stale/);
  assert.match(errors[0], /build-dashboard\.mjs/);
});

test("missing dashboard file fails", () => {
  assert.match(checkDashboardFreshness(four, eco, null)[0], /missing/);
  const dir = mkdtempSync(join(tmpdir(), "dashboard-freshness-"));
  const fourPath = join(dir, "four.json");
  const ecoPath = join(dir, "eco.json");
  writeFileSync(fourPath, JSON.stringify(four));
  writeFileSync(ecoPath, JSON.stringify(eco));
  const errors = checkDashboardFiles({
    fourPath, ecoPath, dashboardPath: join(dir, "dashboard/index.html"),
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /missing/);
});

test("file-level check passes on a fresh page and fails closed on bad JSON", () => {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-freshness-"));
  const fourPath = join(dir, "four.json");
  const ecoPath = join(dir, "eco.json");
  const dashboardPath = join(dir, "index.html");
  writeFileSync(fourPath, JSON.stringify(four));
  writeFileSync(ecoPath, JSON.stringify(eco));
  writeFileSync(dashboardPath, renderDashboard(four, eco, "2026-12-16T18:30:00.000Z"));
  assert.deepEqual(checkDashboardFiles({ fourPath, ecoPath, dashboardPath }), []);
  // Duplicate key must fail closed, not silently keep the last value.
  writeFileSync(ecoPath, '{"repositories":[],"repositories":[]}');
  const errors = checkDashboardFiles({ fourPath, ecoPath, dashboardPath });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /duplicate key/);
});

test("normalizeDashboard only touches the volatile timestamp", () => {
  const a = renderDashboard(four, eco, "2026-12-16T18:30:00.000Z");
  const b = renderDashboard(four, eco, "2030-01-01T00:00:00.000Z");
  assert.equal(normalizeDashboard(a), normalizeDashboard(b));
  assert.match(normalizeDashboard(a), /generated <build-timestamp> from/);
  // Registry generatedAt values are data, not volatile: they stay.
  assert.match(normalizeDashboard(a), /2026-12-16T18:00:00\+04:00/);
});

test("manifest is part of the fresh render; missing manifest fails closed", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const html = renderDashboard(four, eco, "2026-12-16T18:30:00.000Z", { manifest });
  assert.deepEqual(checkDashboardFreshness(four, eco, html, { manifest }), []);
  // Same page checked without the manifest is stale (account section differs).
  assert.match(checkDashboardFreshness(four, eco, html)[0], /stale/);
  const dir = mkdtempSync(join(tmpdir(), "dashboard-freshness-"));
  const fourPath = join(dir, "four.json");
  const ecoPath = join(dir, "eco.json");
  const dashboardPath = join(dir, "index.html");
  writeFileSync(fourPath, JSON.stringify(four));
  writeFileSync(ecoPath, JSON.stringify(eco));
  writeFileSync(dashboardPath, html);
  const errors = checkDashboardFiles({
    fourPath, ecoPath, dashboardPath, manifestPath: join(dir, "33id.json"),
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /cannot read/);
});

test("sibling manifests are part of the fresh render when supplied", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const awenet = { ...structuredClone(manifest), project: "AWENET",
    repository: "https://github.com/ARARAT33/AWENET",
    conformance: { ...manifest.conformance, evidence: [
      `https://github.com/ARARAT33/AWENET/commit/${manifest.auditedCommit}`] },
    release: { version: "0.1.0", channel: "testnet", changelog: "CHANGELOG.md" } };
  const html = renderDashboard(four, eco, "2026-12-17T07:00:00.000Z",
    { manifest, siblingManifests: [awenet] });
  assert.deepEqual(checkDashboardFreshness(four, eco, html,
    { manifest, siblingManifests: [awenet] }), []);
  // The same page checked without the sibling manifest is stale: the
  // AWENET release row would not render from this repo's data alone.
  const errors = checkDashboardFreshness(four, eco, html, { manifest });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /stale/);
});

test("push-excluded artifacts render from registry data; dropping one fails freshness", () => {
  const html = renderDashboard(four, eco, "2026-12-17T12:40:00.000Z");
  assert.match(html, /Push-excluded artifacts/);
  assert.match(html, /bin\/windows-x86_64\/awe-node\.exe/);
  assert.match(html, /3 push-excluded artifacts tracked/);
  assert.deepEqual(checkDashboardFreshness(four, eco, html), []);
  // A changed exclusion reason without regenerating the page is drift.
  const changed = structuredClone(four);
  changed.projects[0].excludedArtifacts[0].reason = "changed reason";
  assert.match(checkDashboardFreshness(changed, eco, html)[0], /stale/);
  // Dropping the awe-node binary from tracking entirely fails closed:
  // the registry itself is invalid, so no fresh render exists.
  const dropped = structuredClone(four);
  dropped.projects[0].excludedArtifacts =
    dropped.projects[0].excludedArtifacts.filter(
      (a) => a.path !== "bin/windows-x86_64/awe-node.exe");
  const errors = checkDashboardFreshness(dropped, eco, html);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /never silently dropped/);
  // Projects without the field say so honestly instead of implying none exist.
  assert.match(html, /none recorded in registry/);
});
