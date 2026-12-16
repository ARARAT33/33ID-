import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validateAnnouncement, validateAnnouncementAgainstApproval,
} from "./peer-identity-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };

test("valid AWENET peer announcement passes (real Ed25519 signature)", () => {
  assert.deepEqual(validateAnnouncement(vectors.validAwenetPeer, now), []);
});
test("valid AWEOS device announcement passes (real Ed25519 signature)", () => {
  assert.deepEqual(validateAnnouncement(vectors.validAweosDevice, now), []);
});
test("same key announces the same identityId across projects (interop)", () => {
  assert.equal(vectors.validAwenetPeer.identityId, vectors.validAweosDevice.identityId);
  assert.equal(identityIdFor(vectors.validAwenetPeer.publicKey),
    vectors.validAwenetPeer.identityId);
});
for (const c of vectors.invalidAnnouncements)
  test(`invalid announcement rejected: ${c.name}`, () => {
    const errors = validateAnnouncement(c.record, now);
    assert.ok(errors.some((e) => e.includes(c.expectError)),
      `expected error containing "${c.expectError}", got: ${errors.join("; ")}`);
  });
test("expiry is fail-closed at exactly expiresAtEpoch", () => {
  const errors = validateAnnouncement(vectors.validAwenetPeer,
    { nowEpoch: vectors.validAwenetPeer.expiresAtEpoch });
  assert.ok(errors.some((e) => e.includes("expired")));
});
test("approval binding: matching key binds, mismatched key and non-device do not", () => {
  const record = {
    identityId: vectors.validAweosDevice.identityId,
    publicKey: vectors.validAweosDevice.publicKey,
    status: "approved-local-only",
  };
  assert.deepEqual(validateAnnouncementAgainstApproval(vectors.validAweosDevice, record), []);
  // A local grant never upgrades the announcement itself.
  assert.equal(vectors.validAweosDevice.status, "local-unapproved");
  const other = { ...record, publicKey: "A".repeat(43) };
  assert.ok(validateAnnouncementAgainstApproval(vectors.validAweosDevice, other)
    .some((e) => e.includes("publicKey does not match")));
  assert.ok(validateAnnouncementAgainstApproval(vectors.validAwenetPeer, record)
    .some((e) => e.includes("only an aweos-device")));
});
