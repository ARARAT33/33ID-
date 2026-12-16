import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validateApprovalRequest, validateApprovalGrant, validateGrantAgainstRequest,
  identityIdFor,
} from "./device-approval-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/device-approval-vectors.json", import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };

test("valid request vector passes (real Ed25519 signature)", () => {
  assert.deepEqual(validateApprovalRequest(vectors.validRequest, now), []);
});
test("valid grant vector passes and binds to the request", () => {
  assert.deepEqual(validateApprovalGrant(vectors.validGrant, now), []);
  assert.deepEqual(validateGrantAgainstRequest(vectors.validGrant, vectors.validRequest), []);
});
test("identityId is the SHA-256 derivation of publicKey", () => {
  assert.equal(identityIdFor(vectors.validRequest.publicKey), vectors.validRequest.identityId);
});
for (const c of vectors.invalidRequests)
  test(`invalid request rejected: ${c.name}`, () => {
    const errors = validateApprovalRequest(c.record, now);
    assert.ok(errors.some((e) => e.includes(c.expectError)),
      `expected error containing "${c.expectError}", got: ${errors.join("; ")}`);
  });
for (const c of vectors.invalidGrants)
  test(`invalid grant rejected: ${c.name}`, () => {
    const errors = validateApprovalGrant(c.record, now);
    assert.ok(errors.some((e) => e.includes(c.expectError)),
      `expected error containing "${c.expectError}", got: ${errors.join("; ")}`);
  });
for (const c of vectors.invalidPairs)
  test(`invalid pair rejected: ${c.name}`, () => {
    const errors = validateGrantAgainstRequest(c.grant, vectors.validRequest);
    assert.ok(errors.some((e) => e.includes(c.expectError)),
      `expected error containing "${c.expectError}", got: ${errors.join("; ")}`);
  });
test("expiry is fail-closed at exactly expiresAtEpoch", () => {
  const errors = validateApprovalGrant(vectors.validGrant,
    { nowEpoch: vectors.validGrant.expiresAtEpoch });
  assert.ok(errors.some((e) => e.includes("expired")));
});
