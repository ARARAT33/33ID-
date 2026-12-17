#!/usr/bin/env node
// Cross-project conformance inspector: actually inspects the four project
// checkouts and reports missing/invalid/outdated 33id.json manifests.
// Usage: node tools/conformance-inspect.mjs <repo-dir> [<repo-dir>...]
// Exit 1 if any manifest is missing or invalid; outdated is a warning.
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateManifest } from "./manifest-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export function inspectRepo(dir, git = defaultGit) {
  const name = basename(dir.replace(/\/$/, ""));
  const manifestPath = join(dir, "33id.json");
  if (!existsSync(manifestPath))
    return { name, dir, status: "missing", errors: ["33id.json not found"], warnings: [] };
  let text;
  try {
    text = readFileSync(manifestPath, "utf8");
  } catch (e) {
    return { name, dir, status: "invalid", errors: [`33id.json read error: ${e.message}`], warnings: [] };
  }
  // Strict parse, same as manifest-check's CLI: duplicate keys are invalid,
  // not silently last-wins (a second unchecked block must not slip past).
  const { value: manifest, errors: parseErrors } = parseStrictJson(text);
  if (parseErrors.length)
    return {
      name, dir, status: "invalid",
      errors: parseErrors.map((e) => `33id.json parse error: ${e}`), warnings: [],
    };
  const errors = validateManifest(manifest);
  const warnings = [];
  const head = git(dir, ["rev-parse", "HEAD"]);
  if (!head) {
    // Fail honest, not silent-ok: without HEAD the auditedCommit freshness
    // is unverified (not a git checkout, git missing, empty repo).
    warnings.push("could not determine HEAD; auditedCommit freshness is unverified");
  } else if (manifest.auditedCommit && head !== manifest.auditedCommit) {
    // Distinguish "audited a different line" from "commit object absent"
    // (e.g. shallow CI checkout): merge-base fails for both, but only the
    // first says anything about the manifest's line of history.
    const present = git(dir, ["cat-file", "-e", `${manifest.auditedCommit}^{commit}`]) !== null;
    if (!present) {
      warnings.push(
        `auditedCommit ${manifest.auditedCommit.slice(0, 7)} is not present in this checkout ` +
          `(shallow clone?); ancestry vs HEAD ${head.slice(0, 7)} is unverified`,
      );
    } else {
      const ancestor = git(dir, ["merge-base", "--is-ancestor", manifest.auditedCommit, "HEAD"]) !== null;
      warnings.push(
        ancestor
          ? `auditedCommit ${manifest.auditedCommit.slice(0, 7)} is behind HEAD ${head.slice(0, 7)} (manifest may be outdated)`
          : `auditedCommit ${manifest.auditedCommit.slice(0, 7)} is not an ancestor of HEAD ${head.slice(0, 7)} (manifest audited a different line)`,
      );
    }
  }
  return {
    name: manifest.project ?? name,
    dir,
    status: errors.length ? "invalid" : warnings.length ? "outdated" : "ok",
    identityStatus: manifest.identity?.status,
    conformanceStatus: manifest.conformance?.status,
    maturityLevel: manifest.conformance?.maturityLevel,
    score: manifest.conformance?.score,
    errors,
    warnings,
  };
}

function defaultGit(dir, args) {
  try {
    return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "";
  } catch {
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2);
  if (!dirs.length) {
    console.error("usage: conformance-inspect.mjs <repo-dir> [...]");
    process.exit(2);
  }
  let failed = 0;
  for (const dir of dirs) {
    const r = inspectRepo(dir);
    if (r.status === "missing" || r.status === "invalid") failed++;
    console.log(
      `${r.status.toUpperCase()} ${r.name} identity=${r.identityStatus ?? "-"} conformance=${r.conformanceStatus ?? "-"} maturity=${r.maturityLevel ?? "-"} score=${r.score ?? "null"}`,
    );
    for (const e of r.errors) console.log(`  error: ${e}`);
    for (const w of r.warnings) console.log(`  warning: ${w}`);
  }
  process.exit(failed ? 1 : 0);
}
