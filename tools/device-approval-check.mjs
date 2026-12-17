#!/usr/bin/env node
// 33ID device-approval contract v1 checker (see
// IDENTITY/DEVICE-APPROVAL-CONTRACT.md and SCHEMAS/device-approval-*.schema.json).
// Matches AWEOS awe-device-approval semantics: a fresh device is
// local-unapproved; a request is "pending-local"; a grant is at most
// "approved-local-only" (signed by the device's own key, recording a local
// operator decision). This checker FAILS CLOSED on any claim of remote
// approval/authentication, expired records, over-long TTLs, identityId not
// derived from publicKey, or a bad Ed25519 signature. Passing this checker
// is NOT authentication and NOT remote approval.
// Usage: node tools/device-approval-check.mjs <request.json> [grant.json]
import { readFileSync } from "node:fs";
import { createHash, createPublicKey, verify } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "./strict-json.mjs";

export const AUDIENCE = "https://33id.awe/local-device-approval";
export const REQUEST_MAX_TTL_SEC = 1440 * 60; // AWEOS request ttl cap
export const GRANT_MAX_TTL_SEC = 10080 * 60; // AWEOS grant ttl cap
// Epoch seconds must stay inside the ISO date-time range the schemas can
// express (1970-01-01..9999-12-31). Outside it, Date#toISOString throws —
// a hostile request/grant must be rejected with an error, never crash the
// checker (library callers do not catch throws). Same bounds as the
// peer-identity checker, which re-exports these constants.
export const MIN_EPOCH = 0;
export const MAX_EPOCH = 253402300799; // 9999-12-31T23:59:59Z
const ID_RE = /^33id:ed25519:[A-Za-z0-9_-]{43}$/;
const KEY_RE = /^[A-Za-z0-9_-]{43}$/;
const SIG_RE = /^[A-Za-z0-9_-]{86}$/;
const SCOPE_RE = /^[A-Za-z0-9._:/-]{1,64}$/;
// DER SubjectPublicKeyInfo prefix for Ed25519 (same construction AWEOS uses).
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

// Canonical base64url only: 32 bytes encode to 43 chars and 64 bytes to
// 86, so the last character carries padding bits. A padding-bit flip
// gives a different string decoding to the SAME bytes — derivation and
// signature checks still pass, but one key/nonce then has several string
// identities, evading string-keyed comparisons (set nonce-reuse and
// key-binding checks, grant/request binding). Re-encoding must round-trip.
export function isCanonicalBase64url(value, byteLength) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return false;
  const raw = Buffer.from(value, "base64url");
  return raw.length === byteLength && raw.toString("base64url") === value;
}

// Variable-length variant for the challenge, whose byte length is not
// fixed by the contract. The same round-trip rule applies, and it also
// rejects lengths no byte string encodes to (length % 4 === 1, e.g. 41
// chars), "=" padding, and any non-base64url character. That last part
// matters beyond aliasing: the signed payloads are "\n"-joined, so a
// challenge containing a newline (previously accepted whenever it was
// >= 40 chars, whatever it contained) breaks the payload's field
// boundaries, and an alias challenge would not string-match the grant
// bound to the same challenge bytes.
export function isCanonicalBase64urlValue(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return false;
  return Buffer.from(value, "base64url").toString("base64url") === value;
}

export const CHALLENGE_MIN_LENGTH = 40; // >= 30 bytes of entropy

export function identityIdFor(publicKeyB64url) {
  if (!isCanonicalBase64url(publicKeyB64url, 32)) return null;
  const raw = Buffer.from(publicKeyB64url, "base64url");
  return "33id:ed25519:" + createHash("sha256").update(raw).digest("base64url");
}

function verifySignature(payload, signatureB64url, publicKeyB64url) {
  try {
    const raw = Buffer.from(publicKeyB64url, "base64url");
    const key = createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki",
    });
    return verify(null, Buffer.from(payload), key, Buffer.from(signatureB64url, "base64url"));
  } catch { return false; }
}

const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

function common(r, kind, status, startKey, maxTtl, nowEpoch) {
  const errors = [];
  if (!r || typeof r !== "object") return ["record must be an object"];
  if (r.version !== 1) errors.push("version must be 1");
  if (r.kind !== kind) errors.push(`kind must be ${kind}`);
  if (r.algorithm !== "Ed25519") errors.push("algorithm must be Ed25519");
  if (r.status !== status)
    errors.push(`status must be "${status}" (got "${r.status}"); no other approval state exists in contract v1`);
  if (!ID_RE.test(r.identityId ?? "")) errors.push("identityId must be 33id:ed25519:<43-char base64url>");
  else if (!isCanonicalBase64url(r.identityId.slice("33id:ed25519:".length), 32))
    errors.push("identityId must be canonical base64url (padding bits zero)");
  if (!KEY_RE.test(r.publicKey ?? "")) errors.push("publicKey must be 43-char base64url (32 raw bytes)");
  else if (!isCanonicalBase64url(r.publicKey, 32))
    errors.push("publicKey must be canonical base64url (padding bits zero)");
  else if (ID_RE.test(r.identityId ?? "") && identityIdFor(r.publicKey) !== r.identityId)
    errors.push("identityId is not the SHA-256 derivation of publicKey");
  if (!SCOPE_RE.test(r.scope ?? "")) errors.push("scope invalid (1-64 chars: letters, digits, . _ : / -)");
  if (typeof r.challenge !== "string" || r.challenge.length < CHALLENGE_MIN_LENGTH)
    errors.push(`challenge must be at least ${CHALLENGE_MIN_LENGTH} chars of base64url entropy`);
  else if (!isCanonicalBase64urlValue(r.challenge))
    errors.push("challenge must be canonical base64url (unpadded, padding bits zero, no other characters)");
  const start = r[`${startKey}Epoch`], end = r.expiresAtEpoch;
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    errors.push(`${startKey}Epoch/expiresAtEpoch must be integer epoch seconds`);
  } else if (start < MIN_EPOCH || start > MAX_EPOCH ||
             end < MIN_EPOCH || end > MAX_EPOCH) {
    errors.push(`${startKey}Epoch/expiresAtEpoch out of range (${MIN_EPOCH}..${MAX_EPOCH})`);
  } else {
    if (end <= start) errors.push("expiresAtEpoch must be after start epoch");
    if (end - start > maxTtl) errors.push(`TTL ${end - start}s exceeds maximum ${maxTtl}s`);
    if (r[startKey] !== isoOf(start)) errors.push(`${startKey} does not match ${startKey}Epoch`);
    if (r.expiresAt !== isoOf(end)) errors.push("expiresAt does not match expiresAtEpoch");
    if (nowEpoch !== undefined && nowEpoch >= end)
      errors.push("record has expired; device is local-unapproved again");
    if (nowEpoch !== undefined && nowEpoch < start)
      errors.push("record is not yet valid (start epoch in the future)");
  }
  if (!SIG_RE.test(r.signature ?? "")) errors.push("signature must be 86-char base64url (64 raw bytes)");
  else if (!isCanonicalBase64url(r.signature, 64))
    errors.push("signature must be canonical base64url (padding bits zero)");
  return errors;
}

function unknownFields(r, allowed) {
  return Object.keys(r ?? {}).filter((k) => !allowed.includes(k))
    .map((k) => `unknown field: ${k} (contract v1 is closed; extra claims fail closed)`);
}

export function validateApprovalRequest(r, { nowEpoch } = {}) {
  const errors = [
    ...unknownFields(r, ["version","kind","algorithm","identityId","challenge","audience",
      "scope","issuedAt","expiresAt","issuedAtEpoch","expiresAtEpoch","publicKey","signature","status","note"]),
    ...common(r, "aweos-device-approval-request", "pending-local", "issuedAt", REQUEST_MAX_TTL_SEC, nowEpoch),
  ];
  if (r?.audience !== AUDIENCE) errors.push(`audience must be ${AUDIENCE}`);
  if (!errors.some((e) => e.startsWith("signature")) && r && SIG_RE.test(r.signature ?? "")) {
    const payload = `33id-proof-v1\n${r.identityId}\n${r.challenge}\n${AUDIENCE}\n${r.issuedAtEpoch}\n${r.expiresAtEpoch}`;
    if (!verifySignature(payload, r.signature, r.publicKey ?? ""))
      errors.push("signature verification failed for canonical request payload");
  }
  return errors;
}

export function validateApprovalGrant(r, { nowEpoch } = {}) {
  const errors = [
    ...unknownFields(r, ["version","kind","algorithm","identityId","challenge","scope",
      "grantedAt","expiresAt","grantedAtEpoch","expiresAtEpoch","publicKey","signature","status","note"]),
    ...common(r, "aweos-device-approval-grant", "approved-local-only", "grantedAt", GRANT_MAX_TTL_SEC, nowEpoch),
  ];
  if (r && SIG_RE.test(r.signature ?? "")) {
    const payload = `33id-local-grant-v1\n${r.identityId}\n${r.challenge}\n${r.scope}\n${r.grantedAtEpoch}\n${r.expiresAtEpoch}`;
    if (!verifySignature(payload, r.signature, r.publicKey ?? ""))
      errors.push("signature verification failed for canonical grant payload");
  }
  return errors;
}

// A grant is only meaningful bound to the exact request it answers.
export function validateGrantAgainstRequest(grant, request) {
  const errors = [];
  for (const f of ["identityId", "challenge", "scope", "publicKey"])
    if (grant?.[f] !== request?.[f]) errors.push(`grant ${f} does not match request ${f}`);
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [reqPath, grantPath] = process.argv.slice(2);
  if (!reqPath) {
    console.error("usage: device-approval-check.mjs <request.json> [grant.json]");
    process.exit(2);
  }
  const nowEpoch = Math.floor(Date.now() / 1000);
  // Strict parsing: duplicate keys in a request/grant must fail
  // closed, never silently last-win on identity/challenge fields.
  const readStrict = (path, label) => {
    try {
      const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
      if (errors.length) throw new Error(errors.join("; "));
      return value;
    } catch (e) {
      console.error(`Device-approval check FAILED (fail-closed): ${label} parse error: ${e.message}`);
      process.exit(1);
    }
  };
  const request = readStrict(reqPath, "request");
  let errors = validateApprovalRequest(request, { nowEpoch }).map((e) => `request: ${e}`);
  if (grantPath) {
    const grant = readStrict(grantPath, "grant");
    errors = errors.concat(
      validateApprovalGrant(grant, { nowEpoch }).map((e) => `grant: ${e}`),
      validateGrantAgainstRequest(grant, request).map((e) => `pair: ${e}`),
    );
  }
  if (errors.length) {
    console.error(`Device-approval check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Device-approval check OK: pending-local request" +
    (grantPath ? " + approved-local-only grant" : "") +
    " (local records only; NOT remote authentication or approval).");
}
