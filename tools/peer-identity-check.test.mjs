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

// Non-canonical base64url: flipping a padding bit in the last character
// yields a different string decoding to the SAME bytes, so derivation and
// signature checks still pass. Such aliases must fail closed, or one key /
// nonce has several string identities and the set checker's string-keyed
// nonce-reuse and key-binding comparisons can be evaded.
const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const aliasOf = (s) => s.slice(0, -1) + B64URL[B64URL.indexOf(s.at(-1)) + 1];
test("non-canonical base64url aliases are rejected (publicKey/signature/nonce)", () => {
  for (const field of ["publicKey", "signature", "nonce"]) {
    const record = { ...vectors.validAwenetPeer, [field]: aliasOf(vectors.validAwenetPeer[field]) };
    assert.notEqual(record[field], vectors.validAwenetPeer[field]);
    assert.ok(Buffer.from(record[field], "base64url")
      .equals(Buffer.from(vectors.validAwenetPeer[field], "base64url")),
      `${field} alias must decode to identical bytes`);
    const errors = validateAnnouncement(record, now);
    assert.ok(errors.some((e) => e.includes(field) && e.includes("canonical")),
      `${field}: expected canonical error, got: ${errors.join("; ") || "(none — alias accepted)"}`);
  }
});
