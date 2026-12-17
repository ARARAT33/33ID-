import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreAudit, parseAuditRecord, CATEGORIES } from "./maturity-score.mjs";

const SHA = "a".repeat(40);
const req = (status, evidence = ["https://example.invalid/evidence"]) =>
  ({ id: "r1", status, evidence });
const fullAudit = (status = "verified") => ({
  project: "Example", auditedCommit: SHA, auditedAt: "2026-12-16",
  requirements: Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, [req(status)]])),
  maturityEvidence: { L1: ["doc"], L2: ["contract"] },
});
const asOf = { asOf: "2026-12-16" };

test("weights sum to 100", () => {
  assert.equal(Object.values(CATEGORIES).reduce((a, b) => a + b, 0), 100);
});
test("all verified with evidence scores 100 / A+", () => {
  const r = scoreAudit(fullAudit(), asOf);
  assert.deepEqual(r.errors, []); assert.equal(r.score, 100); assert.equal(r.grade, "A+");
  assert.equal(r.maturityLevel, 2);
});
test("planned earns zero; partial earns at most half", () => {
  assert.equal(scoreAudit(fullAudit("planned"), asOf).score, 0);
  assert.equal(scoreAudit(fullAudit("partial"), asOf).score, 50);
  assert.equal(scoreAudit(fullAudit("implemented"), asOf).score, 75);
});
test("credit without evidence is an error and yields no score", () => {
  const audit = fullAudit(); audit.requirements.security = [req("verified", [])];
  const r = scoreAudit(audit, asOf);
  assert.ok(r.errors.some((e) => e.includes("requires evidence")));
  assert.equal(r.score, null); assert.equal(r.grade, "Not graded");
});
test("not-assessed requirement makes audit incomplete: score null, not partial credit", () => {
  const audit = fullAudit(); audit.requirements.reliability = [req("not-assessed", [])];
  const r = scoreAudit(audit, asOf);
  assert.equal(r.complete, false); assert.equal(r.score, null);
});
test("missing category makes audit incomplete", () => {
  const audit = fullAudit(); delete audit.requirements.uxI18n;
  assert.equal(scoreAudit(audit, asOf).score, null);
});
test("mandatory gates cap the grade", () => {
  const audit = fullAudit(); audit.gates = { criticalSecurityIssue: true };
  const r = scoreAudit(audit, asOf);
  assert.equal(r.score, 100); assert.equal(r.grade, "F");
  const audit2 = fullAudit(); audit2.gates = { noReproducibleTestEvidence: true };
  assert.equal(scoreAudit(audit2, asOf).grade, "C");
});
test("false claims invalidate the audit", () => {
  const audit = fullAudit(); audit.gates = { falseClaims: true };
  const r = scoreAudit(audit, asOf);
  assert.ok(r.errors.some((e) => e.includes("audit invalid"))); assert.equal(r.score, null);
});
test("score expires after 180 days", () => {
  const r = scoreAudit(fullAudit(), { asOf: "2027-07-01" });
  assert.equal(r.score, null);
  assert.ok(r.capsApplied.some((c) => c.includes("expired")));
});
test("claimed maturity above evidence is rejected; gaps stop the ladder", () => {
  const audit = fullAudit(); audit.claimedMaturityLevel = 4;
  assert.ok(scoreAudit(audit, asOf).errors.some((e) => e.includes("exceeds evidence-backed L2")));
  const audit2 = fullAudit();
  audit2.maturityEvidence = { L1: ["doc"], L3: ["code"] }; // L2 gap
  assert.equal(scoreAudit(audit2, asOf).maturityLevel, 1);
});
test("exception needs owner/rationale/mitigation/reviewDate and leaves denominator", () => {
  const audit = fullAudit();
  audit.requirements.security = [req("verified"),
    { id: "x", status: "exception", owner: "o", rationale: "r", mitigation: "m", reviewDate: "2027-01-01" }];
  assert.equal(scoreAudit(audit, asOf).score, 100);
  audit.requirements.security[1] = { id: "x", status: "exception" };
  assert.ok(scoreAudit(audit, asOf).errors.some((e) => e.includes("exception requires owner")));
});
test("score must bind to a full commit SHA", () => {
  const audit = fullAudit(); audit.auditedCommit = "abc123";
  assert.ok(scoreAudit(audit, asOf).errors.some((e) => e.includes("40-hex")));
});
test("audit record strict parse: duplicate keys rejected, valid record parses", () => {
  const dup = parseAuditRecord('{"project":"A","project":"B"}');
  assert.equal(dup.audit, null);
  assert.ok(dup.errors.some((e) => e.includes('duplicate key "project"')));
  const bad = parseAuditRecord("{nope");
  assert.equal(bad.audit, null);
  assert.ok(bad.errors.length > 0);
  const ok = parseAuditRecord(JSON.stringify(fullAudit()));
  assert.deepEqual(ok.errors, []);
  assert.equal(scoreAudit(ok.audit, asOf).score, 100);
});

test("nonexistent calendar dates cannot bypass score expiry", () => {
  for (const auditedAt of ["2026-99-99", "2026-02-31", "2026-13-01", "2026-00-10"]) {
    const audit = fullAudit(); audit.auditedAt = auditedAt;
    const r = scoreAudit(audit, asOf);
    assert.equal(r.score, null, auditedAt);
    assert.ok(r.errors.some((e) => e.includes("auditedAt")), auditedAt);
  }
  const r = scoreAudit(fullAudit(), { asOf: "not-a-date" });
  assert.equal(r.score, null);
  assert.ok(r.errors.some((e) => e.includes("as-of")));
});

test("blank or non-string evidence earns no credit and no maturity", () => {
  for (const evidence of [[""], ["   "], [null], [123], [{}], ["ok", ""]]) {
    const audit = fullAudit(); audit.requirements.security = [req("verified", evidence)];
    const r = scoreAudit(audit, asOf);
    assert.equal(r.score, null, JSON.stringify(evidence));
    assert.ok(r.errors.some((e) => e.includes("evidence")), JSON.stringify(evidence));
  }
  const audit = fullAudit();
  audit.maturityEvidence = { L1: [null], L2: [""], L3: [123], L4: [{}], L5: [false] };
  const r = scoreAudit(audit, asOf);
  assert.equal(r.maturityLevel, 0);
  assert.equal(r.score, null);
  assert.ok(r.errors.some((e) => e.includes("maturityEvidence")));
});

test("duplicate or missing requirement ids cannot inflate a category", () => {
  const audit = fullAudit();
  audit.requirements.security = [
    ...Array.from({ length: 99 }, () => req("verified")),
    { id: "r2", status: "not-implemented", evidence: [] },
  ];
  const r = scoreAudit(audit, asOf);
  assert.equal(r.score, null);
  assert.ok(r.errors.some((e) => e.includes("duplicate requirement id")));
  const audit2 = fullAudit();
  audit2.requirements.security = [{ status: "verified", evidence: ["x"] }];
  const r2 = scoreAudit(audit2, asOf);
  assert.equal(r2.score, null);
  assert.ok(r2.errors.some((e) => e.includes("requirement id")));
});

test("non-string dates are not coerced into valid dates", () => {
  // RegExp.exec coerces ["2026-12-16"] to "2026-12-16"; an audit record
  // whose auditedAt is an array is malformed and must not score.
  const audit = fullAudit(); audit.auditedAt = ["2026-12-16"];
  const r = scoreAudit(audit, asOf);
  assert.equal(r.score, null);
  assert.ok(r.errors.some((e) => e.includes("auditedAt")));
  const r2 = scoreAudit(fullAudit(), { asOf: ["2026-12-16"] });
  assert.equal(r2.score, null);
  assert.ok(r2.errors.some((e) => e.includes("as-of")));
});
