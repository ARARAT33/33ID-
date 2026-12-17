import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { runAccountContractVectors } from "./account-contract-vectors.mjs";
import {
  summarizeAccountAggregation, validateAccountAggregation,
} from "./account-aggregation-check.mjs";
import {
  validateEnrollmentBundle, validateEnrollmentInvite,
} from "./account-enrollment-exchange.mjs";

const vectors = JSON.parse(readFileSync(new URL(
  "../SCHEMAS/test-vectors/account-contract-vectors.json",
  import.meta.url), "utf8"));
const clone = (o) => JSON.parse(JSON.stringify(o));
const now = { nowEpoch: vectors.nowEpoch };

test("shipped vector set passes every check", () => {
  const { results, failures } = runAccountContractVectors(vectors);
  assert.deepEqual(failures, []);
  // structure + invite + bundle + manifest + approved + one per invalid case
  assert.equal(results.length, 5 + vectors.invalidCases.length);
  assert.ok(vectors.invalidCases.length >= 15);
});

test("valid flow: invite/bundle/countersign/consent, honest summaries", () => {
  assert.deepEqual(validateEnrollmentInvite(vectors.invite, now), []);
  assert.deepEqual(
    validateEnrollmentBundle(vectors.bundle, vectors.invite, now), []);
  assert.equal(vectors.invite.project, "AWEOS");
  assert.deepEqual(validateAccountAggregation(vectors.validManifest, now), []);
  const s = summarizeAccountAggregation(vectors.validManifest);
  assert.deepEqual(s.enrolledProjects, ["AWENET", "AWEOS", "33ID-"]);
  assert.deepEqual(s.missingProjects, ["AWE_OS_Cellkernel"]);
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  // Bundle + holder enrollments verbatim under the invite nonce.
  assert.equal(vectors.validManifest.nonce, vectors.invite.nonce);
  for (const e of [vectors.bundle.enrollment, ...vectors.holderEnrollments])
    assert.ok(vectors.validManifest.enrollments.some(
      (m) => JSON.stringify(m) === JSON.stringify(e)), e.project);
  const a = summarizeAccountAggregation(vectors.approvedManifest);
  assert.deepEqual(validateAccountAggregation(vectors.approvedManifest, now), []);
  assert.equal(a.approved, 3);
  assert.deepEqual(a.approvedProjects, ["AWENET", "AWEOS", "33ID-"]);
  assert.deepEqual(a.missingProjects, ["AWE_OS_Cellkernel"]);
  assert.match(a.holderApproval, /^holder-approved-local-only/);
  assert.equal(a.authenticated, false);
});

test("every invalid case is rejected for its stated reason", () => {
  const kinds = new Set(vectors.invalidCases.map((c) => c.kind));
  assert.deepEqual([...kinds].sort(), ["bundle", "invite", "manifest"]);
  for (const c of vectors.invalidCases) {
    const at = { nowEpoch: c.nowEpoch ?? vectors.nowEpoch };
    const errors = c.kind === "invite"
      ? validateEnrollmentInvite(c.record, at)
      : c.kind === "bundle"
        ? validateEnrollmentBundle(c.record, vectors.invite, at)
        : validateAccountAggregation(c.record, at);
    assert.ok(errors.some((e) => e.includes(c.expectError)),
      `${c.name}: ${errors.join("; ")}`);
  }
});

test("runner fails when a valid record is tampered with", () => {
  for (const mutate of [
    (v) => { v.invite.project = "AWENET"; },
    (v) => { v.bundle.enrollment.announcement.capabilities = ["aweos.admin"]; },
    (v) => { v.validManifest.enrollments.pop(); },
    (v) => { v.approvedManifest.holderConsent.approvedProjects.pop(); },
    (v) => { delete v.approvedManifest.holderConsent; },
  ]) {
    const v = clone(vectors); mutate(v);
    assert.ok(runAccountContractVectors(v).failures.length > 0);
  }
});

test("runner fails when an invalid case would actually be accepted", () => {
  const v = clone(vectors);
  v.invalidCases.push({ name: "sneaky valid manifest", kind: "manifest",
    expectError: "status", record: clone(vectors.validManifest) });
  const { failures } = runAccountContractVectors(v);
  assert.ok(failures.some((f) => f.includes("ACCEPTED")), failures.join("; "));
});

test("runner fails on wrong expectError, duplicate names, bad structure", () => {
  const wrong = clone(vectors);
  wrong.invalidCases[0].expectError = "no such error";
  assert.ok(runAccountContractVectors(wrong).failures
    .some((f) => f.includes("no error contains")));

  const dup = clone(vectors);
  dup.invalidCases.push(clone(dup.invalidCases[0]));
  assert.ok(runAccountContractVectors(dup).failures
    .some((f) => f.includes("duplicate")));

  for (const mutate of [
    (v) => { v.contractVersion = 2; },
    (v) => { v.nowEpoch = "soon"; },
    (v) => { v.invalidCases = []; },
    (v) => { v.holderEnrollments = []; },
    (v) => { v.approvedCount = 3; },
    (v) => { v.invalidCases[0].expectError = ""; },
    (v) => { v.invalidCases[0].kind = "session"; },
    (v) => { v.invalidCases[0].approved = true; },
    (v) => { v.invalidCases[0].nowEpoch = "later"; },
  ]) {
    const v = clone(vectors); mutate(v);
    assert.ok(runAccountContractVectors(v).failures.length > 0);
  }
  assert.ok(runAccountContractVectors(null).failures.length > 0);
  assert.ok(runAccountContractVectors([]).failures.length > 0);
});

test("CLI: shipped vectors pass; weakened copy fails closed", () => {
  const tool = new URL("./account-contract-vectors.mjs", import.meta.url)
    .pathname;
  const ok = spawnSync(process.execPath, [tool], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Account-contract vectors OK: 20\/20/);

  const dir = mkdtempSync(join(tmpdir(), "33id-acct-vectors-"));
  try {
    const weakened = clone(vectors);
    weakened.invalidCases = weakened.invalidCases.slice(1);
    weakened.validManifest.status = "approved";
    const path = join(dir, "vectors.json");
    writeFileSync(path, JSON.stringify(weakened));
    const bad = spawnSync(process.execPath, [tool, path], { encoding: "utf8" });
    assert.equal(bad.status, 1, bad.stdout + bad.stderr);
    assert.match(bad.stdout + bad.stderr, /FAIL valid manifest/);
    const missing = spawnSync(process.execPath,
      [tool, join(dir, "nope.json")], { encoding: "utf8" });
    assert.equal(missing.status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
