#!/usr/bin/env node
// Evidence-gated conformance scoring automation for
// GOVERNANCE/CONFORMANCE-AND-SCORING.md. It computes a score ONLY from an
// explicit audit record; it never invents credit:
//  - planned / not-implemented / not-assessed earn 0; partial at most half;
//  - any requirement earning credit needs >= 1 evidence reference;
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
import { gradeForScore } from "./registry-check.mjs";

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

export function scoreAudit(audit, { asOf } = {}) {
  const errors = [], capsApplied = [];
  const result = { score: null, grade: "Not graded", categoryScores: {},
    maturityLevel: 0, capsApplied, errors, complete: false };
  if (!audit || typeof audit !== "object") { errors.push("audit record must be an object"); return result; }
  if (!audit.project) errors.push("project is required");
  if (!/^[0-9a-f]{40}$/.test(audit.auditedCommit ?? ""))
    errors.push("auditedCommit must be a full 40-hex SHA (scores bind to a commit)");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(audit.auditedAt ?? "")) errors.push("auditedAt must be YYYY-MM-DD");
  const gates = audit.gates ?? {};
  if (gates.falseClaims) errors.push("false claims about deployed/verified functionality: audit invalid until corrected");

  // Maturity: highest consecutive level (L1..L5) with evidence.
  const maturityEvidence = audit.maturityEvidence ?? {};
  let maturity = 0;
  for (let level = 1; level <= 5; level++) {
    if (Array.isArray(maturityEvidence[`L${level}`]) && maturityEvidence[`L${level}`].length > 0)
      maturity = level;
    else break;
  }
  result.maturityLevel = maturity;
  if (audit.claimedMaturityLevel !== undefined &&
      (!Number.isInteger(audit.claimedMaturityLevel) || audit.claimedMaturityLevel > maturity))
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
    for (const req of reqs) {
      const id = `${category}/${req?.id ?? "<unnamed>"}`;
      if (req?.status === "exception") {
        for (const f of ["owner", "rationale", "mitigation", "reviewDate"])
          if (!req[f]) errors.push(`${id}: exception requires ${f}`);
        continue; // approved exceptions leave the denominator
      }
      if (!(req?.status in CREDIT)) { errors.push(`${id}: invalid status ${req?.status}`); continue; }
      applicable++;
      if (req.status === "not-assessed") incomplete = true;
      const c = CREDIT[req.status];
      if (c > 0 && !(Array.isArray(req.evidence) && req.evidence.length > 0))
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
  if (/^\d{4}-\d{2}-\d{2}$/.test(audit.auditedAt ?? "")) {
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const path = args.find((a) => !a.startsWith("--"));
  const asOf = args.includes("--as-of") ? args[args.indexOf("--as-of") + 1] : undefined;
  if (!path) { console.error("usage: maturity-score.mjs <audit-record.json> [--as-of YYYY-MM-DD]"); process.exit(2); }
  const audit = JSON.parse(readFileSync(path, "utf8"));
  const r = scoreAudit(audit, { asOf });
  console.log(JSON.stringify({ project: audit.project, ...r }, null, 2));
  process.exit(r.errors.length ? 1 : 0);
}
