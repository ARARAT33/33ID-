import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateManifest } from "./manifest-check.mjs";

const valid = () =>
  JSON.parse(readFileSync(new URL("../33id.json", import.meta.url), "utf8"));

test("33ID's own manifest is valid", () => {
  assert.deepEqual(validateManifest(valid()), []);
});

test("paid services and required backend are rejected", () => {
  const m = valid();
  m.infrastructure.paidServices = true;
  assert.ok(validateManifest(m).some((e) => e.includes("paidServices")));
  const m2 = valid();
  m2.infrastructure.backendRequired = true;
  assert.ok(validateManifest(m2).some((e) => e.includes("backendRequired")));
});

test("identity implemented without evidence is rejected", () => {
  const m = valid();
  m.identity.status = "implemented";
  m.conformance.evidence = [];
  assert.ok(validateManifest(m).some((e) => e.includes("identity.status")));
});

test("score/grade mismatch is rejected", () => {
  const m = valid();
  m.conformance.score = 95;
  m.conformance.grade = "F";
  assert.ok(validateManifest(m).some((e) => e.includes("inconsistent")));
});

test("repository/project mismatch is rejected", () => {
  const m = valid();
  m.repository = "https://github.com/ARARAT33/AWENET";
  assert.ok(validateManifest(m).some((e) => e.includes("project name")));
});

import { parseStrictJson, validateManifestText } from "./manifest-check.mjs";

test("duplicate keys are rejected at any depth (strict parse)", () => {
  const text = JSON.stringify(valid()).replace(
    '"schemaVersion":1', '"schemaVersion":1,"schemaVersion":1');
  assert.ok(validateManifestText(text).some((e) => e.includes('duplicate key "schemaVersion"')));
  const nested = '{"a":{"b":1,"b":2}}';
  assert.ok(parseStrictJson(nested).errors.some((e) => e.includes('duplicate key "b" at $.a')));
  // Same key in different objects is fine; escapes/unicode/numbers parse.
  const ok = parseStrictJson('{"a":{"b":1},"c":{"b":"x\\u0041\\n"},"d":-1.5e2,"e":[true,null]}');
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.value.c.b, "xA\n");
  assert.equal(ok.value.d, -150);
});

test("strict parser rejects trailing data and malformed JSON without throwing", () => {
  assert.ok(parseStrictJson("{} garbage").errors.some((e) => e.includes("trailing data")));
  assert.ok(parseStrictJson('{"a":}').errors.some((e) => e.includes("invalid JSON")));
  assert.ok(parseStrictJson('{"__proto__":{"polluted":true}}').value.__proto__.polluted);
  assert.equal({}.polluted, undefined);
});

test("unknown fields are rejected at top and nested levels", () => {
  const m = valid(); m.approvedBy = "someone";
  assert.ok(validateManifest(m).some((e) => e.includes("unknown field: approvedBy")));
  const m2 = valid(); m2.conformance.verifiedBy = "someone";
  assert.ok(validateManifest(m2).some((e) => e.includes("unknown field: conformance.verifiedBy")));
  const m3 = valid(); m3.$schema = "https://example.invalid/schema.json";
  assert.ok(validateManifest(m3).some((e) => e.includes("$schema must be")));
});

test("auditedAt must be a real, non-future calendar date; auditedCommit non-zero", () => {
  const m = valid(); m.auditedAt = "2026-02-30";
  assert.ok(validateManifest(m).some((e) => e.includes("not a real calendar date")));
  const m2 = valid(); m2.auditedAt = "2999-01-01";
  assert.ok(validateManifest(m2, { today: "2026-12-16" }).some((e) => e.includes("in the future")));
  const m3 = valid(); m3.auditedCommit = "0".repeat(40);
  assert.ok(validateManifest(m3).some((e) => e.includes("not all zeros")));
});

test("evidence must be unique https URLs without credentials", () => {
  for (const bad of ["http://github.com/ARARAT33/33ID-", "not a url",
                     "https://user:pass@github.com/ARARAT33/33ID-"]) {
    const m = valid(); m.conformance.evidence = [bad];
    assert.ok(validateManifest(m).some((e) => e.includes("https URL without credentials")), bad);
  }
  const m = valid();
  m.conformance.evidence = [m.conformance.evidence[0], m.conformance.evidence[0]];
  assert.ok(validateManifest(m).some((e) => e.includes("evidence must be unique")));
});

test("not-assessed cannot claim maturity; empty capabilities/role rejected; array rejected", () => {
  const m = valid();
  m.conformance.status = "not-assessed"; m.conformance.maturityLevel = 2;
  assert.ok(validateManifest(m).some((e) => e.includes("maturityLevel 0")));
  const m2 = valid(); m2.capabilities = [];
  assert.ok(validateManifest(m2).some((e) => e.includes("capabilities must be a non-empty")));
  const m3 = valid(); m3.role = "  ";
  assert.ok(validateManifest(m3).some((e) => e.includes("role must be")));
  assert.deepEqual(validateManifest([]), ["manifest must be an object"]);
});

test("evidence must pin auditedCommit, not only an older commit", () => {
  const m = valid();
  m.conformance.evidence =
    [`https://github.com/ARARAT33/33ID-/commit/${"b".repeat(40)}`];
  assert.ok(validateManifest(m)
    .some((e) => e.includes("pinned") && e.includes("auditedCommit")));
  // A blob pinned to auditedCommit satisfies the gate.
  const m2 = valid();
  m2.conformance.evidence =
    [`https://github.com/ARARAT33/33ID-/blob/${m2.auditedCommit}/README.md`];
  assert.deepEqual(validateManifest(m2), []);
  // PR-only evidence does not pin the audited commit.
  const m3 = valid();
  m3.conformance.evidence = ["https://github.com/ARARAT33/33ID-/pull/5"];
  assert.ok(validateManifest(m3).some((e) => e.includes("auditedCommit")));
  // Pinning the audited SHA under another repository is not own evidence.
  const m4 = valid();
  m4.conformance.evidence =
    [`https://github.com/ARARAT33/AWENET/commit/${m4.auditedCommit}`];
  assert.ok(validateManifest(m4).some((e) => e.includes("auditedCommit")));
});

test("release block is honesty-checked when present, optional when absent", () => {
  const m = valid(); // own manifest declares 0.1.0 / dev
  assert.deepEqual(validateManifest(m), []);
  const noRelease = valid(); delete noRelease.release;
  assert.deepEqual(validateManifest(noRelease), []);
  const fakeStable = valid();
  fakeStable.release = { version: "0.1.0", channel: "stable",
    changelog: "CHANGELOG.md", releasedAt: "2026-12-16" };
  assert.ok(validateManifest(fakeStable).some((e) => e.includes(">= 1.0.0")));
  const devDated = valid();
  devDated.release = { ...m.release, releasedAt: "2026-12-16" };
  assert.ok(validateManifest(devDated).some((e) => e.includes("dev must not carry")));
});
