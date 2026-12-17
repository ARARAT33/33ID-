#!/usr/bin/env node
// 33ID peer/device identity announcement contract v1 checker (see
// IDENTITY/PEER-IDENTITY-CONTRACT.md and
// SCHEMAS/peer-identity-announcement.schema.json).
//
// One identity derivation for every project: identityId is
// "33id:ed25519:" + base64url(SHA-256(raw public key)), exactly as in the
// device-approval contract, so an AWENET peer and an AWEOS device holding
// the same key announce the same identityId. An announcement is a
// self-signed, expiring statement of key possession ONLY: its status is
// always "local-unapproved". It is not approval, not account
// authentication, and a device-approval grant (approved-local-only) never
// upgrades it. This checker FAILS CLOSED on any other status, unknown
// fields, project/subjectKind mismatch, over-long TTL, expiry, identityId
// not derived from publicKey, or a bad Ed25519 signature.
// Usage: node tools/peer-identity-check.mjs <announcement.json>
import { readFileSync } from "node:fs";
import { createPublicKey, verify } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  identityIdFor, isCanonicalBase64url, MIN_EPOCH, MAX_EPOCH,
} from "./device-approval-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const MAX_TTL_SEC = 7 * 24 * 3600; // announcements are short-lived
// Epoch bounds (1970-01-01..9999-12-31) are shared with the
// device-approval checker: outside them Date#toISOString throws, so a
// hostile announcement must be rejected, never crash the checker
// (library callers such as the set checker do not catch throws).
export { MIN_EPOCH, MAX_EPOCH };
// `note` is NOT inside the signed payload, so free-text note would let a
// relay rewrite it into an approval claim ("approved by governance")
// that still passes. If present it must be exactly this disclaimer.
export const ANNOUNCEMENT_NOTE =
  "Self-signed identity announcement. local-unapproved: no party has " +
  "approved this peer/device; this is not authentication of any account.";
export const PROJECT_SUBJECTS = {
  "AWENET": "awenet-peer",
  "AWEOS": "aweos-device",
  "AWE_OS_Cellkernel": "cellkernel-node",
  "33ID-": "33id-governance",
};
const ID_RE = /^33id:ed25519:[A-Za-z0-9_-]{43}$/;
const KEY_RE = /^[A-Za-z0-9_-]{43}$/; // 32 raw bytes, base64url
const SIG_RE = /^[A-Za-z0-9_-]{86}$/; // 64 raw bytes, base64url
const CAPABILITY_RE = /^[a-z0-9][a-z0-9._/-]{0,63}$/;
const FIELDS = ["version", "kind", "algorithm", "identityId", "publicKey", "project",
  "subjectKind", "status", "capabilities", "nonce", "issuedAt", "expiresAt",
  "issuedAtEpoch", "expiresAtEpoch", "signature", "note"];
// DER SubjectPublicKeyInfo prefix for Ed25519 (same construction AWEOS uses).
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

export function announcementPayload(r) {
  return ["33id-peer-announcement-v1", r.identityId, r.project, r.subjectKind,
    r.status, r.nonce, (r.capabilities ?? []).join(","),
    r.issuedAtEpoch, r.expiresAtEpoch].join("\n");
}

export function validateAnnouncement(r, { nowEpoch } = {}) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["announcement must be an object"];
  const errors = Object.keys(r).filter((k) => !FIELDS.includes(k))
    .map((k) => `unknown field: ${k} (contract v1 is closed; extra claims fail closed)`);
  if (r.version !== 1) errors.push("version must be 1");
  if (r.kind !== "33id-peer-identity-announcement")
    errors.push("kind must be 33id-peer-identity-announcement");
  if (r.algorithm !== "Ed25519") errors.push("algorithm must be Ed25519");
  if (r.status !== "local-unapproved")
    errors.push(`status must be "local-unapproved" (got "${r.status}"); an announcement can never claim approval`);
  if (!ID_RE.test(r.identityId ?? "")) errors.push("identityId must be 33id:ed25519:<43-char base64url>");
  else if (!isCanonicalBase64url(r.identityId.slice("33id:ed25519:".length), 32))
    errors.push("identityId must be canonical base64url (padding bits zero)");
  if (!KEY_RE.test(r.publicKey ?? "")) errors.push("publicKey must be 43-char base64url (32 raw bytes)");
  else if (!isCanonicalBase64url(r.publicKey, 32))
    errors.push("publicKey must be canonical base64url (padding bits zero)");
  else if (ID_RE.test(r.identityId ?? "") && identityIdFor(r.publicKey) !== r.identityId)
    errors.push("identityId is not the SHA-256 derivation of publicKey");
  if (!(r.project in PROJECT_SUBJECTS))
    errors.push(`project must be one of ${Object.keys(PROJECT_SUBJECTS).join(", ")} (four-project mission scope)`);
  else if (r.subjectKind !== PROJECT_SUBJECTS[r.project])
    errors.push(`subjectKind must be "${PROJECT_SUBJECTS[r.project]}" for project ${r.project}`);
  if (!Array.isArray(r.capabilities) || r.capabilities.length > 32 ||
      r.capabilities.some((c) => !CAPABILITY_RE.test(c ?? "")))
    errors.push("capabilities must be an array of at most 32 capability strings (lowercase letters, digits, . _ / -)");
  else if (new Set(r.capabilities).size !== r.capabilities.length)
    errors.push("capabilities must be unique");
  if (!KEY_RE.test(r.nonce ?? "")) errors.push("nonce must be 43-char base64url (32 random bytes)");
  else if (!isCanonicalBase64url(r.nonce, 32))
    errors.push("nonce must be canonical base64url (padding bits zero; an alias would evade set-level nonce-reuse checks)");
  const start = r.issuedAtEpoch, end = r.expiresAtEpoch;
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    errors.push("issuedAtEpoch/expiresAtEpoch must be integer epoch seconds");
  } else if (start < MIN_EPOCH || start > MAX_EPOCH ||
             end < MIN_EPOCH || end > MAX_EPOCH) {
    errors.push(`issuedAtEpoch/expiresAtEpoch out of range (${MIN_EPOCH}..${MAX_EPOCH})`);
  } else {
    if (end <= start) errors.push("expiresAtEpoch must be after issuedAtEpoch");
    if (end - start > MAX_TTL_SEC) errors.push(`TTL ${end - start}s exceeds maximum ${MAX_TTL_SEC}s`);
    if (r.issuedAt !== isoOf(start)) errors.push("issuedAt does not match issuedAtEpoch");
    if (r.expiresAt !== isoOf(end)) errors.push("expiresAt does not match expiresAtEpoch");
    if (nowEpoch !== undefined && nowEpoch >= end)
      errors.push("announcement has expired; identity is local-unapproved and unannounced again");
    if (nowEpoch !== undefined && nowEpoch < start)
      errors.push("announcement is not yet valid (issuedAtEpoch in the future)");
  }
  if ("note" in r && r.note !== ANNOUNCEMENT_NOTE)
    errors.push("note must be the canonical local-unapproved disclaimer (note is unsigned; free text could claim approval)");
  if (!SIG_RE.test(r.signature ?? "")) errors.push("signature must be 86-char base64url (64 raw bytes)");
  else if (!isCanonicalBase64url(r.signature, 64))
    errors.push("signature must be canonical base64url (padding bits zero)");
  else if (KEY_RE.test(r.publicKey ?? "")) {
    let ok = false;
    try {
      const key = createPublicKey({
        key: Buffer.concat([SPKI_PREFIX, Buffer.from(r.publicKey, "base64url")]),
        format: "der", type: "spki",
      });
      ok = verify(null, Buffer.from(announcementPayload(r)), key,
        Buffer.from(r.signature, "base64url"));
    } catch { ok = false; }
    if (!ok) errors.push("signature verification failed for canonical announcement payload");
  }
  return errors;
}

// Interop binding: an announcement and a device-approval request/grant
// describe the same key only if identityId and publicKey match exactly.
// Binding never changes the announcement's local-unapproved status; a
// grant's approved-local-only state is a separate, local-only record.
export function validateAnnouncementAgainstApproval(announcement, approvalRecord) {
  const errors = [];
  for (const f of ["identityId", "publicKey"])
    if (announcement?.[f] !== approvalRecord?.[f])
      errors.push(`announcement ${f} does not match approval record ${f}`);
  if (announcement?.subjectKind !== "aweos-device")
    errors.push("only an aweos-device announcement can bind to a device-approval record");
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path) {
    console.error("usage: peer-identity-check.mjs <announcement.json>");
    process.exit(2);
  }
  let errors;
  try {
    const { value, errors: parseErrors } = parseStrictJson(readFileSync(path, "utf8"));
    errors = parseErrors.length ? parseErrors
      : validateAnnouncement(value, { nowEpoch: Math.floor(Date.now() / 1000) });
  } catch (e) {
    errors = [`cannot read file: ${e.message}`];
  }
  if (errors.length) {
    console.error(`Peer-identity check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Peer-identity check OK: self-signed local-unapproved announcement " +
    "(key possession only; NOT approval or account authentication).");
}
