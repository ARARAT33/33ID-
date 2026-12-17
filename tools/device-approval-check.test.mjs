import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  validateApprovalRequest, validateApprovalGrant, validateGrantAgainstRequest,
  identityIdFor, isCanonicalBase64urlValue, AUDIENCE, MIN_EPOCH, MAX_EPOCH,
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
// Same crash the peer-identity fix (913ab7a) closed there: an epoch far
// outside the ISO range made isoOf() throw RangeError from
// Date#toISOString instead of failing closed, crashing library callers.
// Every epoch field of both records must reject out-of-range values with
// an error, and the exact bounds must not be reported out of range.
test("out-of-range epochs are rejected, never crash (request and grant)", () => {
  assert.equal(MIN_EPOCH, 0);
  assert.equal(MAX_EPOCH, 253402300799);
  const fields = [
    [validateApprovalRequest, vectors.validRequest, "issuedAtEpoch"],
    [validateApprovalRequest, vectors.validRequest, "expiresAtEpoch"],
    [validateApprovalGrant, vectors.validGrant, "grantedAtEpoch"],
    [validateApprovalGrant, vectors.validGrant, "expiresAtEpoch"],
  ];
  for (const [validate, base, field] of fields) {
    for (const value of [MIN_EPOCH - 1, MAX_EPOCH + 1,
                         999999999999999, -999999999999999]) {
      let errors;
      assert.doesNotThrow(() => { errors = validate({ ...base, [field]: value }, now); },
        `${field}=${value} must not throw`);
      assert.ok(errors.some((e) => e.includes("out of range")),
        `${field}=${value}: expected out-of-range error, got: ${errors.join("; ")}`);
    }
    for (const value of [MIN_EPOCH, MAX_EPOCH]) {
      const errors = validate({ ...base, [field]: value }, now);
      assert.ok(!errors.some((e) => e.includes("out of range")),
        `${field}=${value} is in range, got: ${errors.join("; ")}`);
    }
  }
});

test("expiry is fail-closed at exactly expiresAtEpoch", () => {
  const errors = validateApprovalGrant(vectors.validGrant,
    { nowEpoch: vectors.validGrant.expiresAtEpoch });
  assert.ok(errors.some((e) => e.includes("expired")));
});

// Same aliasing hole as the peer checker: a padding-bit flip in the last
// character of publicKey/signature decodes to identical bytes and passed
// derivation + signature verification, giving one key several string forms.
const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const aliasOf = (s) => s.slice(0, -1) + B64URL[B64URL.indexOf(s.at(-1)) + 1];
test("non-canonical base64url aliases are rejected (publicKey/signature)", () => {
  assert.equal(identityIdFor(aliasOf(vectors.validRequest.publicKey)), null);
  for (const field of ["publicKey", "signature"]) {
    const record = { ...vectors.validRequest, [field]: aliasOf(vectors.validRequest[field]) };
    assert.ok(Buffer.from(record[field], "base64url")
      .equals(Buffer.from(vectors.validRequest[field], "base64url")));
    const errors = validateApprovalRequest(record, now);
    assert.ok(errors.some((e) => e.includes(field) && e.includes("canonical")),
      `${field}: expected canonical error, got: ${errors.join("; ") || "(none — alias accepted)"}`);
  }
});

// Challenge canonicality: the challenge was the one base64url field the
// previous fix did not cover — any string of >= 40 chars was accepted,
// including padding-bit aliases of the same challenge bytes, lengths no
// byte string encodes to (41 chars), "=" padding, and strings containing
// newlines, which break the "\n"-joined signed payload's field
// boundaries. Each record below is genuinely signed over its exact
// challenge string, so only the canonicality rule can reject it.
test("challenge must be canonical base64url (request and grant)", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" })
    .subarray(-32).toString("base64url");
  const id = identityIdFor(pub);
  const t0 = vectors.nowEpoch;
  const iso = (e) => new Date(e * 1000).toISOString().replace(".000Z", "Z");
  const request = (challenge) => {
    const r = { version: 1, kind: "aweos-device-approval-request",
      algorithm: "Ed25519", identityId: id, challenge, audience: AUDIENCE,
      scope: "local", issuedAt: iso(t0), expiresAt: iso(t0 + 3600),
      issuedAtEpoch: t0, expiresAtEpoch: t0 + 3600, publicKey: pub,
      status: "pending-local" };
    r.signature = sign(null, Buffer.from(
      `33id-proof-v1\n${id}\n${challenge}\n${AUDIENCE}\n${t0}\n${t0 + 3600}`),
      privateKey).toString("base64url");
    return r;
  };
  const grant = (challenge) => {
    const r = { version: 1, kind: "aweos-device-approval-grant",
      algorithm: "Ed25519", identityId: id, challenge, scope: "local",
      grantedAt: iso(t0), expiresAt: iso(t0 + 3600), grantedAtEpoch: t0,
      expiresAtEpoch: t0 + 3600, publicKey: pub, status: "approved-local-only" };
    r.signature = sign(null, Buffer.from(
      `33id-local-grant-v1\n${id}\n${challenge}\nlocal\n${t0}\n${t0 + 3600}`),
      privateKey).toString("base64url");
    return r;
  };
  // Canonical challenges of every length class >= 40 stay accepted
  // (30/31/32/33 bytes -> 40/42/43/44 chars).
  for (const bytes of [30, 31, 32, 33]) {
    const challenge = randomBytes(bytes).toString("base64url");
    assert.deepEqual(validateApprovalRequest(request(challenge), now), [],
      `${bytes}-byte canonical challenge must pass`);
    assert.deepEqual(validateApprovalGrant(grant(challenge), now), [],
      `${bytes}-byte canonical challenge must pass (grant)`);
  }
  const canon43 = randomBytes(32).toString("base64url");
  const canon42 = randomBytes(31).toString("base64url");
  const rejected = {
    "alias of 43-char challenge (same bytes)": aliasOf(canon43),
    "alias of 42-char challenge (same bytes)": aliasOf(canon42),
    "41 chars (encodes no byte string)": "A".repeat(41),
    "padded": canon43 + "=",
    "newline breaks payload fields": "A".repeat(40) + "\n" + AUDIENCE,
    "spaces/punctuation": "A".repeat(40) + " == not base64url!!",
    "too short": randomBytes(29).toString("base64url"),
  };
  assert.ok(Buffer.from(rejected["alias of 43-char challenge (same bytes)"], "base64url")
    .equals(Buffer.from(canon43, "base64url")), "alias must decode to identical bytes");
  for (const [name, challenge] of Object.entries(rejected)) {
    for (const [label, errors] of [
      ["request", validateApprovalRequest(request(challenge), now)],
      ["grant", validateApprovalGrant(grant(challenge), now)],
    ]) {
      assert.ok(errors.some((e) => e.includes("challenge")),
        `${name} (${label}): expected challenge error, got: ${errors.join("; ") || "(none — accepted)"}`);
    }
  }
});

test("isCanonicalBase64urlValue round-trip rule", () => {
  for (const bytes of [1, 2, 3, 30, 31, 32, 33, 64])
    assert.equal(isCanonicalBase64urlValue(randomBytes(bytes).toString("base64url")), true);
  for (const bad of ["", "A", "AAAAA", "AB", "AAB", "AB==", "A B", "A\nB", 42, null])
    assert.equal(isCanonicalBase64urlValue(bad), false, JSON.stringify(bad));
});
