import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateRegistry, gradeForScore } from "./registry-check.mjs";

const base = (over = {}) => ({
  owner: "ARARAT33", source: "test fixture", generatedAt: "2026-12-16T00:00:00Z",
  repositoryCount: 1,
  repositories: [{
    name: "AWENET", repository: "https://github.com/ARARAT33/AWENET",
    defaultBranch: "main", language: "Rust", description: null,
    visibility: "public", archived: false, fork: false, openIssues: 0,
    updatedAt: "2026-12-16T00:00:00Z",
    integrationStatus: "not-assessed", maturityLevel: 0, score: null,
    grade: "Not graded", evidence: [], ...over,
  }],
});

test("shipped registry is valid", () => {
  const reg = JSON.parse(readFileSync(new URL("../PROJECTS/ecosystem-registry.json", import.meta.url), "utf8"));
  assert.deepEqual(validateRegistry(reg), []);
  assert.ok(reg.repositories.some((r) => r.name === "33ID-"));
  assert.ok(reg.repositories.some((r) => r.name === "AWEOS"));
});

test("grade bands match CONFORMANCE-AND-SCORING.md", () => {
  assert.equal(gradeForScore(95), "A+"); assert.equal(gradeForScore(90), "A");
  assert.equal(gradeForScore(80), "B"); assert.equal(gradeForScore(70), "C");
  assert.equal(gradeForScore(60), "D"); assert.equal(gradeForScore(59), "F");
  assert.equal(gradeForScore(null), "Not graded");
});

test("rejects duplicates, bad URLs and count mismatch", () => {
  const reg = base(); reg.repositories.push({ ...reg.repositories[0] });
  assert.ok(validateRegistry(reg).length >= 2);
  assert.ok(validateRegistry(base({ repository: "http://example.com/x" })).length >= 1);
});

test("no implementation credit without evidence", () => {
  assert.ok(validateRegistry(base({ integrationStatus: "implemented", score: 80, grade: "B" })).length >= 1);
  assert.deepEqual(validateRegistry(base({
    integrationStatus: "implemented", maturityLevel: 3, score: 80, grade: "B",
    evidence: ["https://github.com/ARARAT33/AWENET/actions"],
  })), []);
});

test("not-assessed cannot carry a score; grade must match score", () => {
  assert.ok(validateRegistry(base({ score: 50, grade: "F" })).length >= 1);
  assert.ok(validateRegistry(base({ integrationStatus: "documented", score: 95, grade: "F" })).length >= 1);
});

test("closed format: unknown fields, wrong owner, URL/name mismatch rejected", () => {
  const reg = base(); reg.approved = true;
  assert.ok(validateRegistry(reg).some((e) => e.includes("unknown field: approved")));
  assert.ok(validateRegistry(base({ verifiedBy: "x" })).some((e) => e.includes("unknown field: AWENET.verifiedBy")));
  const reg2 = base(); reg2.owner = "someone-else";
  assert.ok(validateRegistry(reg2).some((e) => e.includes("owner must be ARARAT33")));
  assert.ok(validateRegistry(base({ repository: "https://github.com/ARARAT33/AWEOS" }))
    .some((e) => e.includes("repository must be https://github.com/ARARAT33/AWENET")));
});

test("score requires evidence at any status; evidence quality enforced", () => {
  assert.ok(validateRegistry(base({ integrationStatus: "documented", score: 80, grade: "B" }))
    .some((e) => e.includes("a score requires evidence")));
  assert.ok(validateRegistry(base({ evidence: ["http://example.com/x"] }))
    .some((e) => e.includes("https URL without credentials")));
  const dup = "https://github.com/ARARAT33/AWENET";
  assert.ok(validateRegistry(base({ evidence: [dup, dup] }))
    .some((e) => e.includes("evidence must be unique")));
  assert.ok(validateRegistry(base({ maturityLevel: 1 }))
    .some((e) => e.includes("maturityLevel 0")));
});

test("metadata types are checked (null means unknown, not anything)", () => {
  assert.ok(validateRegistry(base({ openIssues: -1 })).some((e) => e.includes("openIssues")));
  assert.ok(validateRegistry(base({ archived: "no" })).some((e) => e.includes("archived")));
  assert.ok(validateRegistry(base({ visibility: "internal" })).some((e) => e.includes("visibility")));
  assert.deepEqual(validateRegistry(base({ archived: null, fork: null, openIssues: null })), []);
});
