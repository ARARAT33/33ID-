#!/usr/bin/env node
// Evidence-gated conformance scoring automation for
// GOVERNANCE/CONFORMANCE-AND-SCORING.md. It computes a score ONLY from an
// explicit audit record; it never invents credit:
//  - planned / not-implemented / not-assessed earn 0; partial at most half;
//  - any requirement earning credit needs >= 1 non-blank evidence string,
//    requirement ids are unique per category (no dilution by repetition),
//    maturity evidence is likewise non-blank strings, gate names/values
//    are validated (a typo must not skip a cap), and auditedAt/as-of must
//    be real calendar dates (a NaN age must not skip expiry);
//  - an incomplete audit (any not-assessed requirement, or a category with
//    no applicable requirements) yields score null / "Not graded", not a
//    flattering partial number;
//  - mandatory gates cap the grade (critical security / unauthorized
//    sharing -> F; no Browser Mode for a Core claimant -> D; no versioning
//    or permission model, or no reproducible test evidence -> C);
//  - false claims invalidate the audit; scores expire 180 days after
//    auditedAt; claimed maturity above evidence-backed maturity is an error.
// Usage: node tools/maturity-score.mjs <audit-record.json> [--as-of YYYY-MM-DD]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gradeForScore, isValidDateString } from "./registry-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export { isValidDateString };

export const CATEGORIES = {
  interoperability: 20, security: 20, reliability: 15, localFirst: 15,
  uxI18n: 10, docsGovernance: 10, testingReleases: 10,
};
export const CREDIT = {
  "not-assessed": 0, "not-implemented": 0, planned: 0,
  partial: 0.5, implemented: 0.75, verified: 1,
};
const GRADE_ORDER = ["F", "D", "C", "B", "A", "A+"];
const capGrade = (grade, cap) =>
  GRADE_ORDER.indexOf(grade) > GRADE_ORDER.indexOf(cap) ? cap : grade;
const KNOWN_GATES = new Set(["falseClaims", "criticalSecurityIssue",
  "unauthorizedSharing", "claimsAweCore", "noUsableBrowserMode",
  "noProtocolVersioning", "noPermissionModel", "noReproducibleTestEvidence"]);
// auditedAt/as-of/reviewDate use the shared isValidDateString from
// registry-check.mjs: a real calendar date, not just YYYY-MM-DD shape
// ("2026-99-99" must not parse to NaN and skip the expiry checks, and
// a non-string like ["2026-12-16"] must not be coerced into a date).
// Evidence is a non-empty list of non-blank strings; [""], [null] or [123]
// are not evidence and must earn neither credit nor maturity.
const isEvidenceList = (v) => Array.isArray(v) && v.length > 0 &&
  v.every((e) => typeof e === "string" && e.trim().length > 0);
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function scoreAudit(audit, { asOf } = {}) {
  const errors = [], capsApplied = [];
  const result = { score: null, grade: "Not graded", categoryScores: {},
    maturityLevel: 0, capsApplied, errors, complete: false };
  if (!isPlainObject(audit)) { errors.push("audit record must be an object"); return result; }
  if (typeof audit.project !== "string" || !audit.project.trim()) errors.push("project is required");
  if (!/^[0-9a-f]{40}$/.test(audit.auditedCommit ?? ""))
    errors.push("auditedCommit must be a full 40-hex SHA (scores bind to a commit)");
  if (!isValidDateString(audit.auditedAt))
    errors.push("auditedAt must be a real calendar date in YYYY-MM-DD form");
  if (asOf !== undefined && !isValidDateString(asOf))
    errors.push("as-of must be a real calendar date in YYYY-MM-DD form");
  const gates = audit.gates ?? {};
  if (!isPlainObject(gates)) errors.push("gates must be an object");
  else for (const [gate, value] of Object.entries(gates)) {
    if (!KNOWN_GATES.has(gate)) errors.push(`unknown gate: ${gate} (typo would silently skip a grade cap)`);
    else if (typeof value !== "boolean") errors.push(`gate ${gate} must be a boolean`);
  }
  if (isPlainObject(gates) && gates.falseClaims) errors.push("false claims about deployed/verified functionality: audit invalid until corrected");

  // Maturity: highest consecutive level (L1..L5) with evidence.
  const maturityEvidence = audit.maturityEvidence ?? {};
  if (!isPlainObject(maturityEvidence)) errors.push("maturityEvidence must be an object");
  else for (const key of Object.keys(maturityEvidence))
    if (!/^L[1-5]$/.test(key)) errors.push(`unknown maturityEvidence level: ${key}`);
  let maturity = 0;
  for (let level = 1; level <= 5; level++) {
    const ev = isPlainObject(maturityEvidence) ? maturityEvidence[`L${level}`] : undefined;
    if (ev === undefined) break;
    if (!isEvidenceList(ev)) {
      errors.push(`maturityEvidence L${level} must be a non-empty list of non-blank evidence strings`);
      break;
    }
    maturity = level;
  }
  result.maturityLevel = maturity;
  if (audit.claimedMaturityLevel !== undefined &&
      (!Number.isInteger(audit.claimedMaturityLevel) ||
       audit.claimedMaturityLevel < 0 || audit.claimedMaturityLevel > 5 ||
       audit.claimedMaturityLevel > maturity))
    errors.push(`claimed maturity L${audit.claimedMaturityLevel} exceeds evidence-backed L${maturity}`);

  const requirements = audit.requirements ?? {};
  let incomplete = false, total = 0;
  for (const [category, weight] of Object.entries(CATEGORIES)) {
    const reqs = requirements[category];
    if (!Array.isArray(reqs) || reqs.length === 0) {
      incomplete = true;
      result.categoryScores[category] = null;
      continue;
    }
    let credit = 0, applicable = 0;
    const seenIds = new Set();
    for (const req of reqs) {
      const id = `${category}/${req?.id ?? "<unnamed>"}`;
      // One entry per requirement: repeating a verified id must not dilute
      // a failing requirement out of the category average.
      if (typeof req?.id !== "string" || !req.id.trim())
        errors.push(`${id}: requirement id is required (non-blank string)`);
      else if (seenIds.has(req.id))
        errors.push(`${id}: duplicate requirement id in category ${category}`);
      else seenIds.add(req.id);
      if (req?.status === "exception") {
        for (const f of ["owner", "rationale", "mitigation"])
          if (typeof req[f] !== "string" || !req[f].trim())
            errors.push(`${id}: exception requires ${f}`);
        if (!isValidDateString(req.reviewDate))
          errors.push(`${id}: exception requires reviewDate as a real YYYY-MM-DD date`);
        continue; // approved exceptions leave the denominator
      }
      if (!(req?.status in CREDIT)) { errors.push(`${id}: invalid status ${req?.status}`); continue; }
      applicable++;
      if (req.status === "not-assessed") incomplete = true;
      const c = CREDIT[req.status];
      if (req.evidence !== undefined &&
          !(Array.isArray(req.evidence) && req.evidence.length === 0) &&
          !isEvidenceList(req.evidence))
        errors.push(`${id}: evidence must be a list of non-blank strings`);
      else if (c > 0 && !isEvidenceList(req.evidence))
        errors.push(`${id}: status ${req.status} earns credit and requires evidence`);
      credit += c;
    }
    if (applicable === 0) { incomplete = true; result.categoryScores[category] = null; continue; }
    const categoryScore = Math.round((credit / applicable) * weight * 100) / 100;
    result.categoryScores[category] = categoryScore;
    total += categoryScore;
  }
  for (const category of Object.keys(requirements))
    if (!(category in CATEGORIES)) errors.push(`unknown category: ${category}`);

  // Score expiry: 180 days after auditedAt.
  const asOfDate = asOf ?? new Date().toISOString().slice(0, 10);
  if (isValidDateString(audit.auditedAt) && isValidDateString(asOfDate)) {
    const ageDays = (Date.parse(asOfDate) - Date.parse(audit.auditedAt)) / 86400000;
    if (ageDays > 180) { incomplete = true; capsApplied.push("score expired (>180 days since auditedAt)"); }
    if (ageDays < 0) errors.push("auditedAt is in the future relative to as-of date");
  }

  result.complete = !incomplete;
  if (errors.length || incomplete) return result; // score stays null: no credit without evidence
  result.score = Math.round(total);
  let grade = gradeForScore(result.score);
  const applyCap = (condition, cap, label) => {
    if (condition) { grade = capGrade(grade, cap); capsApplied.push(label); }
  };
  applyCap(gates.criticalSecurityIssue, "F", "unresolved critical security issue: capped at F (not conformant)");
  applyCap(gates.unauthorizedSharing, "F", "unauthorized resource sharing / undisclosed transfer: capped at F (not conformant)");
  applyCap(gates.claimsAweCore && gates.noUsableBrowserMode, "D", "claims AWE Core without usable Browser Mode: capped at D");
  applyCap(gates.noProtocolVersioning || gates.noPermissionModel, "C", "no protocol versioning or no documented permission model: capped at C");
  applyCap(gates.noReproducibleTestEvidence, "C", "no reproducible test evidence: capped at C");
  result.grade = grade;
  return result;
}

// Strict parse of an audit record: duplicate keys are an error, not
// silently last-wins (a smuggled second requirements/gates block must not
// be scored). Returns { audit, errors }; audit is null when errors exist.
export function parseAuditRecord(text) {
  const { value, errors } = parseStrictJson(text);
  return { audit: errors.length ? null : value, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const path = args.find((a) => !a.startsWith("--"));
  const asOf = args.includes("--as-of") ? args[args.indexOf("--as-of") + 1] : undefined;
  if (!path) { console.error("usage: maturity-score.mjs <audit-record.json> [--as-of YYYY-MM-DD]"); process.exit(2); }
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    console.error(`cannot read audit record: ${e.message}`);
    process.exit(1);
  }
  const { audit, errors: parseErrors } = parseAuditRecord(text);
  if (parseErrors.length) {
    for (const e of parseErrors) console.error(`audit record parse error: ${e}`);
    process.exit(1); // fail closed: no score from an unparseable record
  }
  const r = scoreAudit(audit, { asOf });
  console.log(JSON.stringify({ project: audit.project, ...r }, null, 2));
  process.exit(r.errors.length ? 1 : 0);
}
