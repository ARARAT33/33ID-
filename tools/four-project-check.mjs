#!/usr/bin/env node
// Validates PROJECTS/four-project-registry.json: the exclusive four-project
// mission scope. No dependencies; runs anywhere Node >= 20 runs.
// Fail-closed: strict JSON parsing in the CLI (duplicate keys rejected),
// closed objects, score/grade/status consistency shared with the ecosystem
// registry checker, and a dependency map whose edges can only name the
// four projects, never themselves, and never at runtime.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gradeForScore, STATUSES, GRADES, validateEvidence } from "./registry-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const EXPECTED = ["33ID-", "AWENET", "AWEOS", "AWE_OS_Cellkernel"];
export const EXPECTED_IDS = {
  "33ID-": "33id", "AWENET": "awenet", "AWEOS": "aweos", "AWE_OS_Cellkernel": "cellkernel",
};
const TOP_FIELDS = ["schemaVersion", "generatedAt", "owner", "scope", "projects",
  "dependencyMap", "taskQueue"];
const PROJECT_FIELDS = ["id", "name", "repository", "role", "defaultBranch", "workBranch",
  "auditedCommit", "integrationStatus", "maturityLevel", "score", "grade", "evidence",
  "implementedCapabilities", "missingCapabilities", "runtimeDependencies", "alerts"];
const EDGE_FIELDS = ["from", "to", "kind", "runtime", "note"];
const EDGE_KINDS = ["standards-only", "planned-client", "none"];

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
  if (!Number.isFinite(Date.parse(reg.generatedAt ?? "")))
    errors.push("generatedAt must be an ISO date-time");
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
  if (awenet && !(awenet.alerts?.length > 0) && awenet.auditedCommit?.startsWith("d55081f"))
    errors.push("AWENET: gutted-main audited commit requires an alert until restoration merges");
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ?? new URL("../PROJECTS/four-project-registry.json", import.meta.url);
  let reg = null;
  let errors;
  try {
    const parsed = parseStrictJson(readFileSync(path, "utf8"));
    reg = parsed.value;
    errors = parsed.errors.length ? parsed.errors : validateFourProjectRegistry(reg);
  } catch (e) {
    errors = [`cannot read file: ${e.message}`];
  }
  if (errors.length) {
    console.error(`Four-project check FAILED (${errors.length}):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`Four-project check OK: ${reg.projects.length} projects, no runtime coupling.`);
}
