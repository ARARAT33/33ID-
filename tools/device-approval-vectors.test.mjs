import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { runDeviceApprovalVectors } from "./device-approval-vectors.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/device-approval-vectors.json", import.meta.url), "utf8"));
const clone = (o) => JSON.parse(JSON.stringify(o));
const invalidCount = vectors.invalidRequests.length +
  vectors.invalidGrants.length + vectors.invalidPairs.length;

test("shipped vector set passes every check", () => {
  const { results, failures } = runDeviceApprovalVectors(vectors);
  assert.deepEqual(failures, []);
  // structure + validRequest + validGrant + pair binding + invalid cases
  assert.equal(results.length, 4 + invalidCount);
  assert.ok(vectors.invalidRequests.length >= 12);
  assert.ok(vectors.invalidGrants.length >= 6);
  assert.ok(vectors.invalidPairs.length >= 2);
  // approved: 0 semantics are part of the fixture, not decoration.
  assert.equal(vectors.validRequest.status, "pending-local");
  assert.equal(vectors.validGrant.status, "approved-local-only");
});

test("runner fails when the valid pair is tampered with", () => {
  const forged = clone(vectors);
  forged.validRequest.status = "approved";
  assert.ok(runDeviceApprovalVectors(forged).failures
    .some((f) => f.startsWith("validRequest")));

  const drifted = clone(vectors);
  drifted.validGrant.challenge = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  assert.ok(runDeviceApprovalVectors(drifted).failures
    .some((f) => f.startsWith("validGrant") || f.startsWith("valid pair")));
});

test("runner fails when an invalid case would actually be accepted", () => {
  for (const [group, record] of [
    ["invalidRequests", clone(vectors.validRequest)],
    ["invalidGrants", clone(vectors.validGrant)],
  ]) {
    const v = clone(vectors);
    v[group].push({ name: "sneaky valid record", expectError: "status", record });
    assert.ok(runDeviceApprovalVectors(v).failures
      .some((f) => f.includes("ACCEPTED")), group);
  }
  const pair = clone(vectors);
  pair.invalidPairs.push({ name: "sneaky valid pair", expectError: "challenge",
    grant: clone(vectors.validGrant) });
  assert.ok(runDeviceApprovalVectors(pair).failures
    .some((f) => f.includes("ACCEPTED")));
});

test("runner fails on wrong expectError, duplicate names, bad structure", () => {
  const wrong = clone(vectors);
  wrong.invalidGrants[0].expectError = "no such error";
  assert.ok(runDeviceApprovalVectors(wrong).failures
    .some((f) => f.includes("no error contains")));

  const dup = clone(vectors);
  dup.invalidPairs.push(clone(dup.invalidPairs[0]));
  assert.ok(runDeviceApprovalVectors(dup).failures
    .some((f) => f.includes("duplicate")));

  for (const mutate of [
    (v) => { v.contractVersion = 2; },
    (v) => { v.nowEpoch = "soon"; },
    (v) => { v.invalidRequests = []; },
    (v) => { v.invalidGrants = []; },
    (v) => { v.invalidPairs = []; },
    (v) => { v.approvedCount = 3; },
    (v) => { v.invalidRequests[0].expectError = ""; },
    (v) => { v.invalidPairs[0].grant = null; },
  ]) {
    const v = clone(vectors); mutate(v);
    assert.ok(runDeviceApprovalVectors(v).failures.length > 0);
  }
  assert.ok(runDeviceApprovalVectors(null).failures.length > 0);
  assert.ok(runDeviceApprovalVectors([]).failures.length > 0);
});

test("CLI: shipped vectors pass; tampered/missing file fails closed", () => {
  const script = new URL("./device-approval-vectors.mjs", import.meta.url).pathname;
  const ok = spawnSync(process.execPath, [script], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Device-approval vectors OK: \d+\/\d+ checks pass/);
  assert.match(ok.stdout, /approved: 0/);

  const dir = mkdtempSync(join(tmpdir(), "device-approval-vectors-"));
  const tampered = clone(vectors);
  tampered.validGrant.status = "approved";
  const file = join(dir, "vectors.json");
  writeFileSync(file, JSON.stringify(tampered));
  assert.equal(spawnSync(process.execPath, [script, file],
    { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [script, join(dir, "missing.json")],
    { encoding: "utf8" }).status, 1);
  writeFileSync(file, '{"contractVersion":1,"contractVersion":1}');
  assert.equal(spawnSync(process.execPath, [script, file],
    { encoding: "utf8" }).status, 1);
});
