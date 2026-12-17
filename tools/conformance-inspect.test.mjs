import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectRepo } from "./conformance-inspect.mjs";

const manifest = (over = {}) => ({
  schemaVersion: 1,
  project: "AWENET",
  repository: "https://github.com/ARARAT33/AWENET",
  role: "network",
  deployment: "local",
  identity: { standard: "33ID", status: "not-implemented" },
  capabilities: ["missing: 33ID identity"],
  infrastructure: { paidServices: false, backendRequired: false, hosting: "static" },
  conformance: { status: "documented", maturityLevel: 1, score: null, grade: "Not graded", evidence: [] },
  auditedCommit: "a".repeat(40),
  auditedAt: "2026-12-16",
  ...over,
});

function repoDir(content) {
  const dir = mkdtempSync(join(tmpdir(), "conformance-"));
  if (content !== null) writeFileSync(join(dir, "33id.json"), content);
  return dir;
}
const gitHead = (sha) => (dir, args) => (args[0] === "rev-parse" ? sha : "");

test("missing manifest is reported", () => {
  assert.equal(inspectRepo(repoDir(null), gitHead("a".repeat(40))).status, "missing");
});

test("invalid JSON is reported", () => {
  assert.equal(inspectRepo(repoDir("{nope"), gitHead("a".repeat(40))).status, "invalid");
});

test("duplicate keys are invalid, not last-wins (strict parse)", () => {
  // Second "identity" block would claim implemented; plain JSON.parse would
  // keep it and hide the first. Strict parsing must reject the manifest.
  const text = JSON.stringify(manifest()).replace(
    '"identity":{"standard":"33ID","status":"not-implemented"}',
    '"identity":{"standard":"33ID","status":"not-implemented"},' +
      '"identity":{"standard":"33ID","status":"implemented"}',
  );
  const r = inspectRepo(repoDir(text), gitHead("a".repeat(40)));
  assert.equal(r.status, "invalid");
  assert.ok(r.errors.some((e) => e.includes('duplicate key "identity"')));
});

test("valid manifest at audited HEAD is ok", () => {
  const r = inspectRepo(repoDir(JSON.stringify(manifest())), gitHead("a".repeat(40)));
  assert.equal(r.status, "ok");
  assert.equal(r.identityStatus, "not-implemented");
});

test("manifest behind HEAD is outdated, not invalid", () => {
  const r = inspectRepo(repoDir(JSON.stringify(manifest())), gitHead("b".repeat(40)));
  assert.equal(r.status, "outdated");
  assert.ok(r.warnings[0].includes("behind HEAD"));
});

test("auditedCommit on a different line is outdated with that warning", () => {
  // Commit object present, but merge-base --is-ancestor fails (null).
  const git = (dir, args) =>
    args[0] === "rev-parse" ? "b".repeat(40) : args[0] === "cat-file" ? "" : null;
  const r = inspectRepo(repoDir(JSON.stringify(manifest())), git);
  assert.equal(r.status, "outdated");
  assert.ok(r.warnings[0].includes("not an ancestor"));
});

test("auditedCommit absent from checkout (shallow clone) is unverified, not 'different line'", () => {
  const git = (dir, args) => (args[0] === "rev-parse" ? "b".repeat(40) : null);
  const r = inspectRepo(repoDir(JSON.stringify(manifest())), git);
  assert.equal(r.status, "outdated");
  assert.ok(r.warnings[0].includes("not present in this checkout"));
  assert.ok(!r.warnings[0].includes("different line"));
});

test("undeterminable HEAD is unverified, never silent ok", () => {
  for (const git of [() => null, () => ""]) {
    const r = inspectRepo(repoDir(JSON.stringify(manifest())), git);
    assert.equal(r.status, "outdated");
    assert.ok(r.warnings[0].includes("could not determine HEAD"));
  }
});

test("honesty violation is invalid", () => {
  const m = manifest();
  m.infrastructure.paidServices = true;
  assert.equal(inspectRepo(repoDir(JSON.stringify(m)), gitHead("a".repeat(40))).status, "invalid");
});
