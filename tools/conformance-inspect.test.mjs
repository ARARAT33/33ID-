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

test("honesty violation is invalid", () => {
  const m = manifest();
  m.infrastructure.paidServices = true;
  assert.equal(inspectRepo(repoDir(JSON.stringify(m)), gitHead("a".repeat(40))).status, "invalid");
});
