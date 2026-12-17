#!/usr/bin/env node
// Verifies dashboard/index.html is exactly what tools/build-dashboard.mjs
// renders from the checked-in registries (PROJECTS/four-project-registry.json
// + PROJECTS/ecosystem-registry.json), so the published dashboard can never
// silently drift from the registry data it claims to show. The only volatile
// part of the render — the "Static dashboard generated <timestamp>" line —
// is normalized on both sides before comparing; everything else must match
// byte for byte. Fail-closed: strict JSON parsing (duplicate keys rejected),
// missing/unreadable files and malformed registries are errors, never a pass.
// No dependencies (Node >= 20):
//   node tools/dashboard-freshness-check.mjs [root] [--manifests <sibling-33id.json> ...]
// Pass the same --manifests paths the page was built with, if any; the
// checked-in page is built without siblings (reproducible from this
// repository alone), so the plain invocation verifies it.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderDashboard } from "./build-dashboard.mjs";
import { parseStrictJson } from "./strict-json.mjs";

// Replace the build timestamp with a fixed placeholder. A page without the
// marker is left untouched, so it cannot accidentally match a fresh render.
export function normalizeDashboard(html) {
  return String(html).replace(
    /(Static dashboard generated )[^ \n<]+/, "$1<build-timestamp>");
}

// Pure comparison: returns an array of error strings (empty = fresh).
// dashboardHtml === null/undefined means the checked-in file is missing.
export function checkDashboardFreshness(four, eco, dashboardHtml,
    { manifest = null, siblingManifests = null } = {}) {
  if (dashboardHtml == null)
    return ["dashboard/index.html is missing — regenerate it with: node tools/build-dashboard.mjs"];
  let expected;
  try {
    // Fixed placeholder timestamp; normalization makes the value irrelevant.
    expected = renderDashboard(four, eco, "<build-timestamp>",
      { manifest, siblingManifests });
  } catch (e) {
    return [`cannot render dashboard from registries: ${e.message}`];
  }
  if (normalizeDashboard(dashboardHtml) !== normalizeDashboard(expected))
    return ["dashboard/index.html is stale — it does not match the registries; " +
      "regenerate it with: node tools/build-dashboard.mjs"];
  return [];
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

// File-level check used by the CLI (and tests): strict-parses both
// registries, reads the checked-in dashboard, compares. Never throws.
export function checkDashboardFiles({ fourPath, ecoPath, dashboardPath,
    manifestPath = null, siblingManifestPaths = [] }) {
  const errors = [];
  const four = loadStrict(fourPath, errors);
  const eco = loadStrict(ecoPath, errors);
  // Manifest is part of the render (one-account identity overview); when
  // a path is given it must load strictly — missing/malformed fails
  // closed rather than comparing against a manifest-less render. Same
  // for sibling manifests supplied at build time via --manifests.
  const manifest = manifestPath == null ? null : loadStrict(manifestPath, errors);
  const siblingManifests = siblingManifestPaths.map((p) => loadStrict(p, errors));
  if (errors.length) return errors;
  let dashboardHtml = null;
  try {
    dashboardHtml = readFileSync(dashboardPath, "utf8");
  } catch {
    dashboardHtml = null; // missing/unreadable -> reported as missing below
  }
  return checkDashboardFreshness(four, eco, dashboardHtml,
      { manifest, siblingManifests })
    .map((e) => e.replace("dashboard/index.html", dashboardPath));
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
      console.error("usage: dashboard-freshness-check.mjs [root] [--manifests <sibling-33id.json> ...]");
      process.exit(2);
    }
  }
  const errors = checkDashboardFiles({
    fourPath: join(root, "PROJECTS/four-project-registry.json"),
    ecoPath: join(root, "PROJECTS/ecosystem-registry.json"),
    dashboardPath: join(root, "dashboard/index.html"),
    manifestPath: join(root, "33id.json"),
    siblingManifestPaths,
  });
  if (errors.length) {
    console.error(`Dashboard freshness check FAILED:\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Dashboard freshness check OK: dashboard/index.html matches the registries.");
}
