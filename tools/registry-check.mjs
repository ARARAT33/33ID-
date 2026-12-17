#!/usr/bin/env node
// Validates PROJECTS/ecosystem-registry.json against 33ID governance rules.
// No dependencies: runs anywhere Node >= 20 runs, including free CI.
// Fail-closed: strict JSON parsing in the CLI (duplicate keys rejected),
// closed objects (unknown fields rejected), repository URL must match the
// entry name, evidence must be unique canonical https URLs without
// credentials (see validateEvidence), and any score requires evidence
// regardless of status.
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

// Shared date validation for every checker. Date.parse is NOT a
// validator: it rolls nonexistent dates over (2026-02-31 -> Mar 3,
// T24:00 -> next day) and accepts non-ISO strings ("Dec 16 2026", "0")
// and non-strings (123 -> year 123, ["..."] coerced by RegExp.exec).
// A timestamp a checker calls "ISO" must be a real calendar date/time
// in exactly that form, as a string.
export function isValidDateString(v) {
  if (typeof v !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y, mo - 1, d); // setUTCFullYear: no 1900-offset for y < 100
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
// YYYY-MM-DDTHH:MM:SS[.fraction](Z|±HH:MM) with a real date, 00-23/00-59/
// 00-59 time (no leap-second or 24:00 rollover), a mandatory timezone
// (a naive timestamp is ambiguous), and a plausible UTC offset.
export function isValidDateTimeString(v) {
  if (typeof v !== "string") return false;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(v);
  if (!m || !isValidDateString(m[1])) return false;
  const [hh, mm, ss] = m.slice(2, 5).map(Number);
  if (hh > 23 || mm > 59 || ss > 59) return false;
  if (m[5] !== "Z") {
    const [oh, om] = [Number(m[7]), Number(m[8])];
    if (oh > 14 || om > 59 || (oh === 14 && om !== 0)) return false;
  }
  return true;
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const unknown = (obj, allowed, path) => !isObject(obj) ? [] :
  Object.keys(obj).filter((k) => !allowed.includes(k))
    .map((k) => `unknown field: ${path}${k} (registry format is closed; extra claims fail closed)`);

// Evidence URLs must be in canonical form: exactly the serialization the
// URL parser produces. Anything the parser would rewrite is rejected, so
// the string a reviewer reads is the resource it identifies. In
// particular this closes dot-segment traversal
// (https://github.com/ARARAT33/AWENET/../AWEOS/commit/<sha> reads as
// AWENET evidence but resolves to AWEOS, defeating the cross-checker's
// ownership rule), %-encoded dot segments, backslashes, default ports,
// and upper-case scheme/host. Query strings and fragments are also
// rejected: evidence identifies an artifact (commit/PR/run), not a view
// of it, and allowing them would let one artifact masquerade as several
// distinct evidence entries. Encoded path separators (%2F/%5C) and empty
// path segments (//, trailing /) are rejected for the same reason: a
// server may decode or collapse them into a different resource.
//
// GitHub commit/blob/tree/raw/blame evidence must additionally be pinned
// to a full 40-hex commit SHA. A branch/tag ref is mutable (the file it
// shows can change after the audit), and a truncated/mistyped SHA --
// e.g. a 35-hex blob ref, observed in a sibling manifest 2026-12-16 --
// identifies no commit at all, yet passed canonical+ownership checks.
// Non-commit artifacts (pull/<n>, actions runs, ...) are unaffected.
const PINNED_KINDS = ["commit", "blob", "tree", "raw", "blame"];
export function evidencePinnedCommit(entry) {
  let url = null;
  try { url = typeof entry === "string" ? new URL(entry) : null; } catch { return null; }
  if (!url || url.hostname !== "github.com") return null;
  const seg = url.pathname.split("/").slice(1);
  if (seg.length < 4 || !PINNED_KINDS.includes(seg[2])) return null;
  return /^[0-9a-f]{40}$/.test(seg[3]) && !/^0{40}$/.test(seg[3]) ? seg[3] : null;
}
export function validateEvidence(evidence, id) {
  const errors = [];
  if (!Array.isArray(evidence)) return [`${id}: evidence must be an array of https URLs`];
  if (new Set(evidence).size !== evidence.length)
    errors.push(`${id}: evidence must be unique`);
  for (const e of evidence) {
    let url = null;
    try { url = typeof e === "string" ? new URL(e) : null; } catch { /* reported below */ }
    if (!url || url.protocol !== "https:" || url.username || url.password) {
      errors.push(`${id}: evidence entry must be an https URL without credentials: ${e}`);
      continue;
    }
    if (url.href !== e || url.port || url.hostname.endsWith(".") ||
        url.search || url.hash || /%(?:2f|5c)/i.test(url.pathname) ||
        url.pathname.split("/").slice(1).some((segment) => segment === ""))
      errors.push(`${id}: evidence entry must be a canonical https URL ` +
        `(no dot-segments, encoded separators, empty segments, port, ` +
        `query, or fragment): ${e}`);
    if (url.hostname === "github.com") {
      const seg = url.pathname.split("/").slice(1);
      if (PINNED_KINDS.includes(seg[2]) && evidencePinnedCommit(e) === null)
        errors.push(`${id}: evidence entry must pin a full 40-hex commit SHA ` +
          `(branch refs are mutable, truncated SHAs identify no commit): ${e}`);
      // pull/<n> and issues/<n> identify one artifact only as a bare
      // positive number: pull/abc, pull/0, pull/5/files (a view of the
      // PR, and a second entry for the same artifact) identify nothing
      // a reviewer can pin down.
      if (["pull", "issues"].includes(seg[2]) &&
          !(seg.length === 4 && /^[1-9]\d*$/.test(seg[3])))
        errors.push(`${id}: evidence entry must be a bare pull/<number> or ` +
          `issues/<number> URL (positive number, no sub-view): ${e}`);
    }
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
  if (!isValidDateTimeString(reg.generatedAt))
    errors.push("generatedAt must be a real ISO date-time (YYYY-MM-DDTHH:MM:SSZ or with offset)");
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
    // Notes carry the dated local-evidence record (unpushed commit,
    // recorded test counts) behind the evidence URLs, so an empty or
    // undated note is an unverifiable claim: it must be non-empty and
    // contain a real YYYY-MM-DD date.
    if (typeof r?.notes === "string" &&
        (!r.notes.trim() ||
         ![...r.notes.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)]
           .some((m) => isValidDateString(m[0]))))
      errors.push(`${id}: notes must be non-empty and dated (contain a real YYYY-MM-DD date)`);
    if (!["public", "private"].includes(r?.visibility))
      errors.push(`${id}: visibility must be public or private`);
    for (const f of ["archived", "fork"])
      if (r?.[f] !== null && typeof r?.[f] !== "boolean")
        errors.push(`${id}: ${f} must be boolean or null (unknown)`);
    if (r?.openIssues !== null && (!Number.isInteger(r?.openIssues) || r.openIssues < 0))
      errors.push(`${id}: openIssues must be a non-negative integer or null (unknown)`);
    if (!isValidDateTimeString(r?.updatedAt))
      errors.push(`${id}: updatedAt must be a real ISO date-time (YYYY-MM-DDTHH:MM:SSZ or with offset)`);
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
