#!/usr/bin/env node
// Validates PROJECTS/ecosystem-registry.json against 33ID governance rules.
// No dependencies: runs anywhere Node >= 20 runs, including free CI.
// Fail-closed: strict JSON parsing in the CLI (duplicate keys rejected),
// closed objects (unknown fields rejected), repository URL must match the
// entry name, evidence must be unique https URLs without credentials, and
// any score requires evidence regardless of status.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "./strict-json.mjs";

export const STATUSES = ["not-assessed", "documented", "contracted", "implemented", "verified", "operational"];
export const GRADES = ["A+", "A", "B", "C", "D", "F", "Not graded"];
const TOP_FIELDS = ["$schema", "generatedAt", "source", "owner", "repositoryCount", "repositories"];
const ENTRY_FIELDS = ["name", "repository", "defaultBranch", "language", "description",
  "visibility", "archived", "fork", "openIssues", "updatedAt", "integrationStatus",
  "maturityLevel", "score", "grade", "evidence", "notes"];

export function gradeForScore(score) {
  if (score === null || score === undefined) return "Not graded";
  if (score >= 95) return "A+";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const unknown = (obj, allowed, path) => !isObject(obj) ? [] :
  Object.keys(obj).filter((k) => !allowed.includes(k))
    .map((k) => `unknown field: ${path}${k} (registry format is closed; extra claims fail closed)`);

export function validateEvidence(evidence, id) {
  const errors = [];
  if (!Array.isArray(evidence)) return [`${id}: evidence must be an array of https URLs`];
  if (new Set(evidence).size !== evidence.length)
    errors.push(`${id}: evidence must be unique`);
  for (const e of evidence) {
    let url = null;
    try { url = new URL(e); } catch { /* reported below */ }
    if (!url || url.protocol !== "https:" || url.username || url.password)
      errors.push(`${id}: evidence entry must be an https URL without credentials: ${e}`);
  }
  return errors;
}

export function validateRegistry(reg) {
  const errors = [];
  if (!isObject(reg)) return ["registry must be an object"];
  errors.push(...unknown(reg, TOP_FIELDS, ""));
  if (reg.owner !== "ARARAT33") errors.push(`owner must be ARARAT33 (got ${reg.owner})`);
  if (typeof reg.source !== "string" || !reg.source.trim())
    errors.push("source must be a non-empty string (provenance is required)");
  if (!Number.isFinite(Date.parse(reg.generatedAt ?? "")))
    errors.push("generatedAt must be an ISO date-time");
  if (!Array.isArray(reg.repositories)) return [...errors, "repositories must be an array"];
  if (reg.repositoryCount !== reg.repositories.length)
    errors.push(`repositoryCount ${reg.repositoryCount} != repositories.length ${reg.repositories.length}`);
  const seenNames = new Set();
  const seenUrls = new Set();
  for (const r of reg.repositories) {
    const id = r?.name ?? "<unnamed>";
    errors.push(...unknown(r, ENTRY_FIELDS, `${id}.`));
    if (!/^[A-Za-z0-9._-]+$/.test(r?.name ?? "")) errors.push(`${id}: invalid repository name`);
    else if (seenNames.has(r.name.toLowerCase())) errors.push(`duplicate repository: ${r.name}`);
    else seenNames.add(r.name.toLowerCase());
    if (r?.repository !== `https://github.com/ARARAT33/${r?.name}`)
      errors.push(`${id}: repository must be https://github.com/ARARAT33/${r?.name}`);
    else if (seenUrls.has(r.repository.toLowerCase()))
      errors.push(`duplicate repository URL: ${r.repository}`);
    else seenUrls.add(r.repository.toLowerCase());
    if (typeof r?.defaultBranch !== "string" || !r.defaultBranch.trim())
      errors.push(`${id}: defaultBranch must be a non-empty string`);
    for (const f of ["language", "description", "notes"])
      if (f in (r ?? {}) && r[f] !== null && typeof r[f] !== "string")
        errors.push(`${id}: ${f} must be a string or null`);
    if (!["public", "private"].includes(r?.visibility))
      errors.push(`${id}: visibility must be public or private`);
    for (const f of ["archived", "fork"])
      if (r?.[f] !== null && typeof r?.[f] !== "boolean")
        errors.push(`${id}: ${f} must be boolean or null (unknown)`);
    if (r?.openIssues !== null && (!Number.isInteger(r?.openIssues) || r.openIssues < 0))
      errors.push(`${id}: openIssues must be a non-negative integer or null (unknown)`);
    if (!Number.isFinite(Date.parse(r?.updatedAt ?? "")))
      errors.push(`${id}: updatedAt must be an ISO date-time`);
    if (!STATUSES.includes(r?.integrationStatus)) errors.push(`${id}: invalid integrationStatus ${r?.integrationStatus}`);
    if (!Number.isInteger(r?.maturityLevel) || r.maturityLevel < 0 || r.maturityLevel > 5)
      errors.push(`${id}: maturityLevel must be integer 0-5`);
    if (r?.score !== null && (!Number.isInteger(r?.score) || r.score < 0 || r.score > 100))
      errors.push(`${id}: score must be null or integer 0-100`);
    if (!GRADES.includes(r?.grade)) errors.push(`${id}: invalid grade ${r?.grade}`);
    else if (r.grade !== gradeForScore(r.score))
      errors.push(`${id}: grade ${r.grade} inconsistent with score ${r.score} (expected ${gradeForScore(r.score)})`);
    errors.push(...validateEvidence(r?.evidence, id));
    const hasEvidence = Array.isArray(r?.evidence) && r.evidence.length > 0;
    // Evidence rules: no credit of any kind without evidence.
    if (r?.score !== null && r?.score !== undefined && !hasEvidence)
      errors.push(`${id}: a score requires evidence`);
    if (["implemented", "verified", "operational"].includes(r?.integrationStatus) && !hasEvidence)
      errors.push(`${id}: status ${r.integrationStatus} requires at least one evidence link`);
    if (r?.integrationStatus === "not-assessed" && r?.score !== null)
      errors.push(`${id}: not-assessed projects must have score null, not ${r.score}`);
    if (r?.integrationStatus === "not-assessed" && r?.maturityLevel !== 0)
      errors.push(`${id}: not-assessed projects must have maturityLevel 0`);
    if ((r?.maturityLevel ?? 0) >= 3 && !hasEvidence)
      errors.push(`${id}: maturity L${r.maturityLevel} requires evidence`);
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ?? new URL("../PROJECTS/ecosystem-registry.json", import.meta.url);
  let reg = null;
  let errors;
  try {
    const parsed = parseStrictJson(readFileSync(path, "utf8"));
    reg = parsed.value;
    errors = parsed.errors.length ? parsed.errors : validateRegistry(reg);
  } catch (e) {
    errors = [`cannot read file: ${e.message}`];
  }
  if (errors.length) {
    console.error(`Registry check FAILED (${errors.length}):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`Registry check OK: ${reg.repositories.length} repositories, all evidence rules satisfied.`);
}
