#!/usr/bin/env node
// 33ID account holder-consent producer (see
// IDENTITY/ACCOUNT-AGGREGATION-CONTRACT.md, "Holder consent /
// approval v1").
//
// The account holder (root key) approves exactly the enrollments of
// exactly one aggregation manifest by signing a holderConsent record
// bound to that manifest by SHA-256 digest. This tool never sees a
// private key: callers pass a signer callback (each program signs
// inside its own key store, like the enrollment exchange), or use
// the CLI to print the exact payload bytes for an external signer
// and attach the resulting consent.
//
// Approval here is holder-approved-local-only: the holder approving
// their own enrollments for local use. It is not third-party or
// governance approval, not remote approval, and not authentication.
// Without a checker-valid holderConsent, approved stays 0.
//
// CLI:
//   account-holder-consent.mjs payload <manifest.json>
//       [--now-epoch N] [--ttl-sec N]
//     -> {"payload": "...", "holderConsent": {unsigned record}}
//        Sign `payload` with the account root key, put the base64url
//        signature into holderConsent.signature, then attach.
//   account-holder-consent.mjs attach <manifest.json> <consent.json>
//       [--now-epoch N]
//     -> the manifest with holderConsent embedded, emitted ONLY if
//        the full aggregation checker passes it.
//   account-holder-consent.mjs check <manifest.json> [--now-epoch N]
//     -> honest summary (approved > 0 only with valid holder consent)
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  ACCOUNT_NOTE_HOLDER_APPROVED, HOLDER_CONSENT_KIND,
  HOLDER_CONSENT_NOTE, HOLDER_CONSENT_SCOPE, HOLDER_CONSENT_STATUS,
  MAX_TTL_SEC, accountManifestDigest, holderConsentPayload,
  summarizeAccountAggregation, validateAccountAggregation,
} from "./account-aggregation-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

// Build the unsigned holderConsent for a manifest that must already
// be checker-valid WITHOUT consent (approving an invalid, expired,
// or already-approved manifest is refused; re-approval means issuing
// a fresh manifest or stripping the old consent explicitly, never
// silently stacking approvals). Consent expiry is capped at the
// manifest expiry: approval never outlives what it approves.
export function buildHolderConsent(manifest, { nowEpoch, ttlSec, nonce } = {}) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest))
    throw new Error("manifest must be an object");
  if ("holderConsent" in manifest)
    throw new Error("manifest already carries a holderConsent; refusing " +
      "to stack or silently replace an approval (fail-closed)");
  const errors = validateAccountAggregation(manifest, { nowEpoch });
  if (errors.length)
    throw new Error("refusing to approve a manifest that fails the " +
      `aggregation checker:\n- ${errors.join("\n- ")}`);
  const remaining = manifest.expiresAtEpoch - nowEpoch;
  const ttl = ttlSec ?? remaining;
  if (!Number.isInteger(ttl) || ttl <= 0 || ttl > MAX_TTL_SEC)
    throw new Error(`ttl-sec must be 1..=${MAX_TTL_SEC}`);
  if (ttl > remaining)
    throw new Error(`ttl-sec ${ttl} outlives the manifest ` +
      `(${remaining}s remain); holder approval cannot outlive the manifest`);
  const used = new Set([manifest.nonce,
    ...manifest.enrollments.map((e) => e.announcement?.nonce)]);
  let consentNonce = nonce ?? randomBytes(32).toString("base64url");
  while (nonce === undefined && used.has(consentNonce))
    consentNonce = randomBytes(32).toString("base64url");
  if (used.has(consentNonce))
    throw new Error("holderConsent nonce reuse (nonces are single-use " +
      "across the manifest)");
  return {
    version: 1, kind: HOLDER_CONSENT_KIND, algorithm: "Ed25519",
    accountId: manifest.accountId,
    accountPublicKey: manifest.accountPublicKey,
    scope: HOLDER_CONSENT_SCOPE, status: HOLDER_CONSENT_STATUS,
    manifestNonce: manifest.nonce,
    manifestDigest: accountManifestDigest(manifest),
    approvedProjects: manifest.enrollments.map((e) => e.project),
    nonce: consentNonce,
    issuedAt: isoOf(nowEpoch), expiresAt: isoOf(nowEpoch + ttl),
    issuedAtEpoch: nowEpoch, expiresAtEpoch: nowEpoch + ttl,
    note: HOLDER_CONSENT_NOTE,
  };
}

// Attach a signed holderConsent and emit only a checker-valid
// manifest. The manifest note is swapped to the holder-approved
// canonical disclaimer (the plain note would falsely say no party
// approved; the note is unsigned and outside both signed payloads).
export function attachHolderConsent(manifest, consent, { nowEpoch } = {}) {
  if ("holderConsent" in (manifest ?? {}))
    throw new Error("manifest already carries a holderConsent; refusing " +
      "to stack or silently replace an approval (fail-closed)");
  const approved = { ...manifest, holderConsent: consent,
    note: ACCOUNT_NOTE_HOLDER_APPROVED };
  const errors = validateAccountAggregation(approved, { nowEpoch });
  if (errors.length)
    throw new Error("refusing to emit a manifest whose holderConsent " +
      `fails the aggregation checker:\n- ${errors.join("\n- ")}`);
  return approved;
}

// One-call producer path for a holder who holds the root key in
// their own store: sign(payload) -> base64url Ed25519 signature.
export function approveManifest(manifest, { sign, nowEpoch, ttlSec, nonce } = {}) {
  if (typeof sign !== "function")
    throw new Error("approveManifest requires a sign(payload) callback " +
      "(the account root key never leaves its holder)");
  const consent = buildHolderConsent(manifest, { nowEpoch, ttlSec, nonce });
  consent.signature = sign(holderConsentPayload(consent));
  return attachHolderConsent(manifest, consent, { nowEpoch });
}

function loadStrict(path) {
  const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
  if (errors.length) throw new Error(`${path}: ${errors.join("; ")}`);
  return value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const command = args[0];
  const positional = [];
  const opts = {};
  for (let i = 1; i < args.length; i++) {
    if (args[i].startsWith("--") && args[i + 1] !== undefined)
      opts[args[i].slice(2)] = args[++i];
    else if (!args[i].startsWith("--")) positional.push(args[i]);
    else { console.error("usage: account-holder-consent.mjs " +
      "<payload|attach|check> <manifest.json> [consent.json] " +
      "[--now-epoch N] [--ttl-sec N]"); process.exit(2); }
  }
  const nowEpoch = opts["now-epoch"] !== undefined
    ? Number(opts["now-epoch"]) : Math.floor(Date.now() / 1000);
  const ttlSec = opts["ttl-sec"] !== undefined
    ? Number(opts["ttl-sec"]) : undefined;
  try {
    if (!positional[0]) throw new Error("manifest.json path is required");
    const manifest = loadStrict(positional[0]);
    if (command === "payload") {
      const holderConsent = buildHolderConsent(manifest, { nowEpoch, ttlSec });
      console.log(JSON.stringify({
        payload: holderConsentPayload(holderConsent), holderConsent,
      }, null, 2));
      console.error("Sign `payload` with the account ROOT key only, set " +
        "holderConsent.signature to the base64url signature, then run " +
        "`attach`. holder-approved-local-only: not third-party approval, " +
        "not authentication.");
    } else if (command === "attach") {
      if (!positional[1]) throw new Error("consent.json path is required");
      const approved = attachHolderConsent(
        manifest, loadStrict(positional[1]), { nowEpoch });
      console.error("Approved manifest summary: " +
        JSON.stringify(summarizeAccountAggregation(approved)));
      console.log(JSON.stringify(approved, null, 2));
    } else if (command === "check") {
      const errors = validateAccountAggregation(manifest, { nowEpoch });
      if (errors.length) {
        console.error("Holder-consent check FAILED (fail-closed):\n- " +
          errors.join("\n- "));
        process.exit(1);
      }
      console.log(JSON.stringify(summarizeAccountAggregation(manifest)));
    } else {
      console.error(`unknown command: ${command} (payload|attach|check)`);
      process.exit(2);
    }
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
