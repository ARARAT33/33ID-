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

test("evidence must be canonical: traversal/view-state forms are rejected", () => {
  const good = "https://github.com/ARARAT33/AWENET/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  assert.deepEqual(validateRegistry(base({ evidence: [good] })), []);
  for (const bad of [
    // Reads as AWENET evidence, resolves to AWEOS (dot-segment traversal).
    "https://github.com/ARARAT33/AWENET/../AWEOS/commit/abc",
    "https://github.com/ARARAT33/AWENET/%2e%2e/AWEOS/commit/abc",
    "https://github.com/ARARAT33/AWENET/%2E%2E%2FAWEOS/commit/abc",
    "https://github.com\\ARARAT33\\AWENET\\commit\\abc",
    "https://github.com:443/ARARAT33/AWENET/commit/abc",
    "https://github.com:8443/ARARAT33/AWENET/commit/abc",
    "https://GITHUB.COM/ARARAT33/AWENET/commit/abc",
    "https://github.com./ARARAT33/AWENET/commit/abc",
    // One artifact must not count as several evidence entries.
    `${good}#fragment`,
    `${good}?plain=1`,
    "https://github.com/ARARAT33/AWENET//commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "https://github.com/ARARAT33/AWENET/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/",
    "https://github.com/ARARAT33/AWENET%2Fcommit%2Fabc",
    42,
  ]) {
    assert.ok(validateRegistry(base({ evidence: [bad] }))
      .some((e) => e.includes("canonical") || e.includes("https URL without credentials")),
      String(bad));
  }
});

test("github commit/blob/tree evidence must pin a full 40-hex SHA", () => {
  // Truncated SHA (35 hex, the shape observed in a sibling manifest),
  // short SHA, branch ref (mutable), and upper-case SHA identify no
  // pinned commit and must fail, not pass as canonical owned evidence.
  for (const bad of [
    "https://github.com/ARARAT33/AWEOS/blob/d187caab05a82a977fa99d38111f7b83d30/docs/AI-DEVELOPMENT-LOG.md",
    "https://github.com/ARARAT33/AWENET/commit/abc",
    "https://github.com/ARARAT33/AWENET/blob/main/README.md",
    "https://github.com/ARARAT33/AWENET/tree/master",
    `https://github.com/ARARAT33/AWENET/commit/${"A".repeat(40)}`,
    `https://github.com/ARARAT33/AWENET/commit/${"0".repeat(40)}`,
  ]) {
    assert.ok(validateRegistry(base({ evidence: [bad] }))
      .some((e) => e.includes("pin a full 40-hex commit SHA")), bad);
  }
  // Full pins and non-commit artifacts still pass.
  for (const ok of [
    "https://github.com/ARARAT33/AWENET/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/README.md",
    "https://github.com/ARARAT33/AWENET/pull/5",
  ]) assert.deepEqual(validateRegistry(base({ evidence: [ok] })), [], ok);
});

test("github pull/issues evidence must be a bare positive number", () => {
  for (const bad of [
    "https://github.com/ARARAT33/AWENET/pull/abc",
    "https://github.com/ARARAT33/AWENET/pull/0",
    "https://github.com/ARARAT33/AWENET/pull/5/files",
    "https://github.com/ARARAT33/AWENET/issues/-1",
  ]) {
    assert.ok(validateRegistry(base({ evidence: [bad] }))
      .some((e) => e.includes("bare pull/<number>")), bad);
  }
  for (const ok of [
    "https://github.com/ARARAT33/AWENET/pull/165",
    "https://github.com/ARARAT33/AWENET/issues/18",
  ]) assert.deepEqual(validateRegistry(base({ evidence: [ok] })), [], ok);
});

test("notes must be non-empty and dated", () => {
  for (const bad of ["", "   ", "local HEAD abc1234, tests pass",
    "verified 2026-02-31 locally"]) {
    assert.ok(validateRegistry(base({ notes: bad }))
      .some((e) => e.includes("notes must be non-empty and dated")), bad);
  }
  assert.deepEqual(validateRegistry(base({
    notes: "Evidence refreshed 2026-12-17: local unpushed HEAD abc1234.",
  })), []);
});

test("checked-in ecosystem registry: four mission projects carry evidence, scores null", () => {
  const reg = JSON.parse(readFileSync(
    new URL("../PROJECTS/ecosystem-registry.json", import.meta.url), "utf8"));
  for (const name of ["33ID-", "AWENET", "AWEOS", "AWE_OS_Cellkernel"]) {
    const entry = reg.repositories.find((r) => r.name === name);
    assert.ok(entry.evidence.length >= 2, `${name} evidence populated`);
    assert.ok(entry.evidence.every((e) => e.startsWith(
      `https://github.com/ARARAT33/${name}/`)), `${name} evidence owned`);
    assert.match(entry.notes, /2026-12-17/, `${name} notes dated`);
    assert.equal(entry.score, null, `${name} score stays null`);
    assert.equal(entry.grade, "Not graded", `${name} grade`);
  }
});

test("generatedAt/updatedAt must be real ISO date-times, not Date.parse leniency", () => {
  // Date.parse rolls 2026-02-31 over to Mar 3 and 24:00 to the next day,
  // and accepts non-ISO strings ("Dec 16 2026", "0") and non-strings
  // (123 -> year 123, ["..."] coerced): a fake timestamp must not pass
  // a checker whose error message promises an ISO date-time.
  for (const bad of ["2026-02-31T00:00:00Z", "2026-02-29T00:00:00Z",
    "2026-12-16T24:00:00Z", "2026-12-16T23:60:00Z", "2026-12-16T23:59:60Z",
    "Dec 16 2026", "2026/12/16", "2026-12-16", "2026-12-16T00:00:00",
    "2026-12-16T00:00:00+99:99", "0", 123, ["2026-12-16T00:00:00Z"], null]) {
    const reg = base(); reg.generatedAt = bad;
    assert.ok(validateRegistry(reg).some((e) => e.includes("generatedAt")),
      `generatedAt=${JSON.stringify(bad)}`);
    assert.ok(validateRegistry(base({ updatedAt: bad }))
      .some((e) => e.includes("updatedAt")), `updatedAt=${JSON.stringify(bad)}`);
  }
  for (const ok of ["2026-12-16T00:00:00Z", "2024-02-29T23:59:59Z",
    "2026-12-16T15:48:00+04:00", "2026-12-16T00:00:00.123Z"]) {
    const reg = base({ updatedAt: ok }); reg.generatedAt = ok;
    assert.deepEqual(validateRegistry(reg), [], ok);
  }
});
