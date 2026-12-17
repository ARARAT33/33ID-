#!/usr/bin/env node
// Validates PROJECTS/four-project-registry.json: the exclusive four-project
// mission scope. No dependencies; runs anywhere Node >= 20 runs.
// Fail-closed: strict JSON parsing in the CLI (duplicate keys rejected),
// closed objects, score/grade/status consistency shared with the ecosystem
// registry checker, and a dependency map whose edges can only name the
// four projects, never themselves, and never at runtime.
// ARCHITECTURE.md declares root PROJECT_REGISTRY.json a copy of
// PROJECTS/four-project-registry.json; the CLI (no arguments, as CI and
// conformance-all run it) also verifies that copy is value-identical, so
// refreshed assessment evidence can never land in one file while the
// dashboard (built from PROJECTS/) silently shows the stale other.
// Usage: four-project-check.mjs [canonical.json [copy.json]]
//   no args      canonical = PROJECTS/four-project-registry.json,
//                copy = PROJECT_REGISTRY.json (drift-checked)
//   one arg      validate that file only
//   two args     validate the first, drift-check the second against it
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gradeForScore, STATUSES, GRADES, validateEvidence, isValidDateTimeString } from "./registry-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const EXPECTED = ["33ID-", "AWENET", "AWEOS", "AWE_OS_Cellkernel"];
export const EXPECTED_IDS = {
  "33ID-": "33id", "AWENET": "awenet", "AWEOS": "aweos", "AWE_OS_Cellkernel": "cellkernel",
};
const TOP_FIELDS = ["schemaVersion", "generatedAt", "owner", "scope", "projects",
  "dependencyMap", "taskQueue"];
const PROJECT_FIELDS = ["id", "name", "repository", "role", "defaultBranch", "workBranch",
  "auditedCommit", "integrationStatus", "maturityLevel", "score", "grade", "evidence",
  "implementedCapabilities", "missingCapabilities", "runtimeDependencies", "alerts",
  "excludedArtifacts"];
const EDGE_FIELDS = ["from", "to", "kind", "runtime", "note"];
const EDGE_KINDS = ["standards-only", "planned-client", "none"];
// Artifacts that exist in a project's local tree but cannot ride the
// text push route (binary files; .github/workflows/* needs a permission
// the push integration lacks). They must be tracked excluded-with-reason
// in the registry — never silently dropped from a push and forgotten.
// status "resolved" keeps the entry (with its reason updated to say how
// it landed) instead of deleting the record.
const ARTIFACT_FIELDS = ["path", "kind", "reason", "status"];
const ARTIFACT_KINDS = ["binary", "workflow"];
const ARTIFACT_STATUSES = ["excluded-from-push", "resolved"];
// Known excluded artifacts that must stay tracked until resolved:
// AWENET's restored tree carries these three binaries, which the text
// snapshot push cannot carry (BLOCKERS.md). Removing an entry without
// resolving it is exactly the silent drop this guard exists to prevent.
export const KNOWN_EXCLUDED_ARTIFACTS = {
  AWENET: ["bin/windows-x86_64/awe-node.exe", "icon.ico", "icon.png"],
};

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;
const unknown = (obj, allowed, path) => !isObject(obj) ? [] :
  Object.keys(obj).filter((k) => !allowed.includes(k))
    .map((k) => `unknown field: ${path}${k} (registry format is closed; extra claims fail closed)`);
const stringList = (v) => Array.isArray(v) && v.every(nonEmpty);

export function validateFourProjectRegistry(reg) {
  const errors = [];
  if (!isObject(reg)) return ["registry must be an object"];
  errors.push(...unknown(reg, TOP_FIELDS, ""));
  if (reg.owner !== "ARARAT33") errors.push(`owner must be ARARAT33 (got ${reg.owner})`);
  if (!nonEmpty(reg.schemaVersion)) errors.push("schemaVersion must be a non-empty string");
  if (!nonEmpty(reg.scope)) errors.push("scope must be a non-empty string");
  if (!isValidDateTimeString(reg.generatedAt))
    errors.push("generatedAt must be a real ISO date-time (YYYY-MM-DDTHH:MM:SSZ or with offset)");
  if (!stringList(reg.taskQueue)) errors.push("taskQueue must be an array of non-empty strings");
  if (!Array.isArray(reg.projects)) return [...errors, "projects must be an array"];
  const names = reg.projects.map((p) => p?.name);
  for (const name of EXPECTED)
    if (!names.includes(name)) errors.push(`missing project: ${name}`);
  for (const name of names)
    if (!EXPECTED.includes(name)) errors.push(`out-of-scope project in four-project registry: ${name}`);
  if (new Set(names).size !== names.length) errors.push("duplicate project names");
  for (const p of reg.projects) {
    const id = p?.name ?? "<unnamed>";
    errors.push(...unknown(p, PROJECT_FIELDS, `${id}.`));
    if (EXPECTED.includes(p?.name) && p?.id !== EXPECTED_IDS[p.name])
      errors.push(`${id}: id must be "${EXPECTED_IDS[p.name]}"`);
    if (p?.repository !== `https://github.com/ARARAT33/${p?.name}`)
      errors.push(`${id}: repository must be https://github.com/ARARAT33/${p?.name}`);
    for (const f of ["role", "defaultBranch", "workBranch"])
      if (!nonEmpty(p?.[f])) errors.push(`${id}: ${f} must be a non-empty string`);
    if (!/^[0-9a-f]{40}$/.test(p?.auditedCommit ?? "") || /^0{40}$/.test(p?.auditedCommit ?? ""))
      errors.push(`${id}: auditedCommit must be a full 40-hex SHA (not all zeros)`);
    // Governance rule: 33ID is never a runtime dependency.
    if (!Array.isArray(p?.runtimeDependencies) || p.runtimeDependencies.length !== 0)
      errors.push(`${id}: runtimeDependencies must be [] (no artificial/runtime coupling)`);
    if (!STATUSES.includes(p?.integrationStatus))
      errors.push(`${id}: invalid integrationStatus ${p?.integrationStatus}`);
    if (!Number.isInteger(p?.maturityLevel) || p.maturityLevel < 0 || p.maturityLevel > 5)
      errors.push(`${id}: maturityLevel must be integer 0-5`);
    if (p?.score !== null && (!Number.isInteger(p?.score) || p.score < 0 || p.score > 100))
      errors.push(`${id}: score must be null or integer 0-100`);
    if (!GRADES.includes(p?.grade)) errors.push(`${id}: invalid grade ${p?.grade}`);
    else if (p.grade !== gradeForScore(p.score))
      errors.push(`${id}: grade ${p.grade} inconsistent with score ${p.score} (expected ${gradeForScore(p.score)})`);
    errors.push(...validateEvidence(p?.evidence, id));
    const hasEvidence = Array.isArray(p?.evidence) && p.evidence.length > 0;
    if (p?.score !== null && p?.score !== undefined && !hasEvidence)
      errors.push(`${id}: a score requires evidence`);
    if (["implemented", "verified", "operational"].includes(p?.integrationStatus) && !hasEvidence)
      errors.push(`${id}: status ${p.integrationStatus} requires at least one evidence link`);
    if (p?.integrationStatus === "not-assessed" && (p?.score !== null || p?.maturityLevel !== 0))
      errors.push(`${id}: not-assessed projects must have score null and maturityLevel 0`);
    if (!stringList(p?.implementedCapabilities))
      errors.push(`${id}: implementedCapabilities must be an array of non-empty strings`);
    if (!stringList(p?.missingCapabilities))
      errors.push(`${id}: missingCapabilities must be listed honestly (array of non-empty strings)`);
    if ("alerts" in (p ?? {}) && !stringList(p.alerts))
      errors.push(`${id}: alerts must be an array of non-empty strings`);
    if ("excludedArtifacts" in (p ?? {})) {
      if (!Array.isArray(p.excludedArtifacts))
        errors.push(`${id}: excludedArtifacts must be an array`);
      const seenPaths = new Set();
      for (const a of Array.isArray(p.excludedArtifacts) ? p.excludedArtifacts : []) {
        const label = `${id}.excludedArtifacts[${a?.path ?? "?"}]`;
        errors.push(...unknown(a, ARTIFACT_FIELDS, `${label}.`));
        // Repo-relative path only: no absolute, no traversal, no
        // backslash or empty segments — the entry must name one file
        // inside the project tree unambiguously.
        if (!nonEmpty(a?.path) || a.path.startsWith("/") || a.path.endsWith("/") ||
            a.path.includes("\\") || a.path.split("/").some((s) => s === "" || s === "." || s === ".."))
          errors.push(`${label}: path must be a clean repo-relative file path`);
        else if (seenPaths.has(a.path))
          errors.push(`${id}: duplicate excludedArtifacts path ${a.path}`);
        else seenPaths.add(a.path);
        if (!ARTIFACT_KINDS.includes(a?.kind))
          errors.push(`${label}: kind must be one of ${ARTIFACT_KINDS.join(", ")}`);
        if (!nonEmpty(a?.reason))
          errors.push(`${label}: reason must be a non-empty string (excluded-with-reason, never silently dropped)`);
        if (!ARTIFACT_STATUSES.includes(a?.status))
          errors.push(`${label}: status must be one of ${ARTIFACT_STATUSES.join(", ")}`);
      }
    }
    for (const known of KNOWN_EXCLUDED_ARTIFACTS[p?.name] ?? []) {
      const tracked = Array.isArray(p?.excludedArtifacts) &&
        p.excludedArtifacts.some((a) => a?.path === known);
      if (!tracked)
        errors.push(`${id}: known excluded artifact ${known} must stay tracked in ` +
          "excludedArtifacts (excluded-with-reason or resolved), never silently dropped");
    }
  }
  if (!Array.isArray(reg.dependencyMap)) errors.push("dependencyMap must be an array");
  const ids = new Set(Object.values(EXPECTED_IDS));
  const seenEdges = new Set();
  for (const edge of Array.isArray(reg.dependencyMap) ? reg.dependencyMap : []) {
    const label = `dependency ${edge?.from}->${edge?.to}`;
    errors.push(...unknown(edge, EDGE_FIELDS, `${label}.`));
    if (!ids.has(edge?.from) || !ids.has(edge?.to))
      errors.push(`${label}: from/to must be four-project ids (${[...ids].join(", ")})`);
    if (edge?.from === edge?.to) errors.push(`${label}: self-dependency edges are forbidden`);
    if (!EDGE_KINDS.includes(edge?.kind))
      errors.push(`${label}: kind must be one of ${EDGE_KINDS.join(", ")}`);
    if (edge?.runtime !== false)
      errors.push(`${label}: runtime edges are forbidden in this registry`);
    if (!nonEmpty(edge?.note)) errors.push(`${label}: note must be a non-empty string`);
    const key = `${edge?.from}->${edge?.to}`;
    if (seenEdges.has(key)) errors.push(`duplicate ${label} edge`);
    seenEdges.add(key);
  }
  const awenet = reg.projects.find((p) => p?.name === "AWENET");
  // Remote main d55081f deleted the AWENET tree; the restoration merged
  // to main as fb3d061 (verified via git ls-remote 2026-12-17), so the
  // gutted-main alert is retired. The guard stays for the gutted commit
  // itself: a registry audited at d55081f must still carry the alert, so
  // rolling auditedCommit back cannot silently present it as healthy.
  if (awenet?.auditedCommit?.startsWith("d55081f") && !(awenet.alerts?.length > 0))
    errors.push("AWENET: gutted-main alert is required while auditedCommit is d55081f");
  return errors;
}

// Pure drift check between the canonical registry and its declared copy.
// Returns one error per differing leaf, naming the JSON path (e.g.
// projects[1].workBranch) so the stale side is obvious; empty = identical.
// Key order is irrelevant (values compared), array order is not.
export function diffRegistryCopy(canonical, copy, path = "") {
  const label = path || "<root>";
  const drift = (what) => [`registry copy drift at ${label}: ${what} ` +
    "(PROJECT_REGISTRY.json must be identical to " +
    "PROJECTS/four-project-registry.json; sync both files and rebuild " +
    "the dashboard with: node tools/build-dashboard.mjs)"];
  if (Array.isArray(canonical) || Array.isArray(copy)) {
    if (!Array.isArray(canonical) || !Array.isArray(copy))
      return drift("one side is an array, the other is not");
    const errors = canonical.length === copy.length ? []
      : drift(`array length ${copy.length} != canonical ${canonical.length}`);
    for (let i = 0; i < Math.min(canonical.length, copy.length); i++)
      errors.push(...diffRegistryCopy(canonical[i], copy[i], `${path}[${i}]`));
    return errors;
  }
  if (isObject(canonical) || isObject(copy)) {
    if (!isObject(canonical) || !isObject(copy))
      return drift("one side is an object, the other is not");
    const errors = [];
    for (const k of new Set([...Object.keys(canonical), ...Object.keys(copy)])) {
      const child = path ? `${path}.${k}` : k;
      if (!(k in copy)) errors.push(...diffRegistryCopy(canonical[k], undefined, child));
      else if (!(k in canonical)) errors.push(...diffRegistryCopy(undefined, copy[k], child));
      else errors.push(...diffRegistryCopy(canonical[k], copy[k], child));
    }
    return errors;
  }
  return Object.is(canonical, copy) ? []
    : drift(`${JSON.stringify(copy) ?? "missing"} != canonical ${JSON.stringify(canonical) ?? "missing"}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 2) {
    console.error("usage: four-project-check.mjs [canonical.json [copy.json]]");
    process.exit(2);
  }
  const path = args[0] ?? new URL("../PROJECTS/four-project-registry.json", import.meta.url);
  const copyPath = args[1] ?? (args.length === 0
    ? new URL("../PROJECT_REGISTRY.json", import.meta.url) : null);
  const load = (p) => {
    const parsed = parseStrictJson(readFileSync(p, "utf8"));
    if (parsed.errors.length) throw new Error(`${p}: ${parsed.errors.join("; ")}`);
    return parsed.value;
  };
  let reg = null;
  let errors;
  try {
    reg = load(path);
    errors = validateFourProjectRegistry(reg);
    if (copyPath) errors.push(...diffRegistryCopy(reg, load(copyPath)));
  } catch (e) {
    errors = [`cannot read file: ${e.message}`];
  }
  if (errors.length) {
    console.error(`Four-project check FAILED (${errors.length}):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`Four-project check OK: ${reg.projects.length} projects, no runtime coupling` +
    (copyPath ? ", PROJECT_REGISTRY.json copy identical." : "."));
}
