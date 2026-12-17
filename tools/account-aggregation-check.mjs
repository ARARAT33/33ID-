#!/usr/bin/env node
// 33ID one-account aggregation contract v1 checker (see
// IDENTITY/ACCOUNT-AGGREGATION-CONTRACT.md and
// SCHEMAS/account-aggregation.schema.json).
//
// One account, all programs: a manifest links ONE account root identity
// to per-project enrollments (AWENET peer, AWEOS device, Cellkernel node,
// 33ID governance), each enrollment embedding its full signed
// peer-identity announcement (local-unapproved) and, for AWEOS only,
// optionally its device-approval request/grant records. Linking is
// two-sided so nobody can claim someone else's identity: the account
// root key signs the enrollment list AND each enrollment key signs a
// link consent naming the account. Status is always "linked-local-only":
// aggregation proves key possession + mutual consent to link, never
// approval and never account authentication; a device-approval grant
// (approved-local-only) never upgrades it. The ONE approval path is an
// optional embedded holderConsent: the account holder (root key) signs
// an explicit approve-enrollments-local-only statement bound by SHA-256
// digest to this exact manifest (see IDENTITY/ACCOUNT-AGGREGATION-
// CONTRACT.md, "Holder consent / approval v1"). Only a checker-valid
// holderConsent makes approved > 0, and then only as
// holder-approved-local-only: the holder approving their own
// enrollments locally, never third-party/governance approval and never
// authentication. FAILS CLOSED on unknown
// projects/fields, duplicate enrollments, unsigned or forged claims,
// expired/not-yet-valid records, and manifests outliving any embedded
// record. 33ID stays a standards/checker center, never a runtime
// dependency: producers expose the manifest, consumers re-verify it here.
// Usage: node tools/account-aggregation-check.mjs <manifest.json>
//        [--now-epoch <seconds>]   (default: current time)
import { readFileSync } from "node:fs";
import { createHash, createPublicKey, verify } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  identityIdFor, isCanonicalBase64url, MIN_EPOCH, MAX_EPOCH,
  validateApprovalRequest, validateApprovalGrant,
  validateGrantAgainstRequest,
} from "./device-approval-check.mjs";
import { validateAnnouncement, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const MAX_TTL_SEC = 7 * 24 * 3600; // same cap as announcements
export const ACCOUNT_STATUS = "linked-local-only";
// Canonical enrollment order (also the signed-payload order): strictly
// increasing, so one enrollment per project and no reordering games.
export const PROJECT_ORDER = ["AWENET", "AWEOS", "AWE_OS_Cellkernel", "33ID-"];
// `note` is NOT inside the signed payload, so if present it must be
// exactly this disclaimer (same rule as the announcement note).
export const ACCOUNT_NOTE =
  "One-account aggregation manifest. linked-local-only: linking proves " +
  "key possession and consent to link only; no party has approved this " +
  "account and this is not authentication of any account.";
// Holder consent / approval v1 (optional embedded record). Scope and
// status are fixed strings: the holder approves exactly the enrolled
// projects of exactly this manifest, locally only.
export const HOLDER_CONSENT_KIND = "33id-account-holder-consent";
export const HOLDER_CONSENT_SCOPE = "approve-enrollments-local-only";
export const HOLDER_CONSENT_STATUS = "holder-approved-local-only";
export const HOLDER_CONSENT_NOTE =
  "Account holder consent. holder-approved-local-only: the account " +
  "root key approved exactly the enrollments of the bound manifest " +
  "for local use; this is not third-party or governance approval and " +
  "is not authentication of any account.";
// Manifest-level note when a holderConsent is embedded (the plain
// ACCOUNT_NOTE would be false then: the holder HAS approved, locally).
export const ACCOUNT_NOTE_HOLDER_APPROVED =
  "One-account aggregation manifest with account holder consent. " +
  "linked-local-only, holder-approved-local-only: the account root " +
  "key approved exactly these enrollments for local use; no third " +
  "party has approved this account and this is not authentication " +
  "of any account.";
const ID_RE = /^33id:ed25519:[A-Za-z0-9_-]{43}$/;
const KEY_RE = /^[A-Za-z0-9_-]{43}$/; // 32 raw bytes, base64url
const SIG_RE = /^[A-Za-z0-9_-]{86}$/; // 64 raw bytes, base64url
const FIELDS = ["version", "kind", "algorithm", "accountId",
  "accountPublicKey", "status", "enrollments", "nonce", "issuedAt",
  "expiresAt", "issuedAtEpoch", "expiresAtEpoch", "signature", "note",
  "holderConsent"];
const HOLDER_CONSENT_FIELDS = ["version", "kind", "algorithm",
  "accountId", "accountPublicKey", "scope", "status", "manifestNonce",
  "manifestDigest", "approvedProjects", "nonce", "issuedAt",
  "expiresAt", "issuedAtEpoch", "expiresAtEpoch", "signature", "note"];
const ENROLLMENT_FIELDS = ["project", "subjectKind", "identityId",
  "publicKey", "announcement", "linkSignature", "deviceApproval"];
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// Exported for the enrollment-exchange tool, which must verify invite
// and bundle-consent signatures with exactly the same rules.
export function verifySignature(payload, signatureB64url, publicKeyB64url) {
  try {
    const key = createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKeyB64url, "base64url")]),
      format: "der", type: "spki",
    });
    return verify(null, Buffer.from(payload), key,
      Buffer.from(signatureB64url, "base64url"));
  } catch { return false; }
}

function checkKeyAndId(errors, label, id, publicKey) {
  if (!ID_RE.test(id ?? "")) errors.push(`${label} must be 33id:ed25519:<43-char base64url>`);
  else if (!isCanonicalBase64url(id.slice("33id:ed25519:".length), 32))
    errors.push(`${label} must be canonical base64url (padding bits zero)`);
  if (!KEY_RE.test(publicKey ?? ""))
    errors.push(`${label === "accountId" ? "accountPublicKey" : "publicKey"} must be 43-char base64url (32 raw bytes)`);
  else if (!isCanonicalBase64url(publicKey, 32))
    errors.push(`${label === "accountId" ? "accountPublicKey" : "publicKey"} must be canonical base64url (padding bits zero)`);
  else if (ID_RE.test(id ?? "") && identityIdFor(publicKey) !== id)
    errors.push(`${label} is not the SHA-256 derivation of its public key`);
}

function checkSignatureField(errors, label, signature) {
  if (signature === undefined) { errors.push(`${label} is missing (unsigned claims fail closed)`); return false; }
  if (!SIG_RE.test(signature ?? "")) { errors.push(`${label} must be 86-char base64url (64 raw bytes)`); return false; }
  if (!isCanonicalBase64url(signature, 64)) {
    errors.push(`${label} must be canonical base64url (padding bits zero)`); return false;
  }
  return true;
}

// Consent signed by the ENROLLMENT key: this identity agrees to be
// linked under this account, for this project, in this manifest window.
export function accountLinkPayload(manifest, enrollment) {
  return ["33id-account-link-v1", manifest.accountId, enrollment.project,
    enrollment.identityId, manifest.nonce,
    manifest.issuedAtEpoch, manifest.expiresAtEpoch].join("\n");
}

// Signed by the ACCOUNT ROOT key over the exact enrollment list,
// including each announcement's nonce/capabilities/expiry and any
// device-approval binding, so a relay cannot swap in a different
// announcement or grant after signing.
export function accountAggregationPayload(m) {
  const lines = ["33id-account-aggregation-v1", m.accountId, m.status,
    m.nonce, m.issuedAtEpoch, m.expiresAtEpoch];
  for (const e of m.enrollments ?? []) {
    const a = e.announcement ?? {};
    const d = e.deviceApproval ?? {};
    lines.push([e.project, e.subjectKind, e.identityId, e.publicKey,
      a.nonce, (a.capabilities ?? []).join(","), a.expiresAtEpoch,
      d.request ? `${d.request.challenge}:${d.request.scope}:${d.request.expiresAtEpoch}` : "-",
      d.grant ? `${d.grant.challenge}:${d.grant.scope}:${d.grant.expiresAtEpoch}` : "-",
      e.linkSignature].join("|"));
  }
  return lines.join("\n");
}

// SHA-256 (base64url) binding a holderConsent to THIS exact manifest:
// the canonical aggregation payload (account, status, nonce, window,
// every enrollment line incl. link signatures) plus the account root
// signature over it. The consent record itself and the unsigned note
// are excluded (including them would be circular). Transplanting a
// consent onto another manifest, or swapping any enrollment after
// consent, changes the digest and fails closed.
export function accountManifestDigest(m) {
  return createHash("sha256")
    .update(["33id-account-aggregation-manifest-v1",
      accountAggregationPayload(m), m.signature].join("\n"))
    .digest("base64url");
}

// Signed by the ACCOUNT ROOT (holder) key: an explicit approval
// statement, distinct from the manifest signature, naming the bound
// manifest digest/nonce, the exact approved project list, its own
// single-use nonce, and its own validity window (never outliving the
// manifest). Revocation is by expiry or by not presenting the consent;
// there is no remote approval service to revoke at.
export function holderConsentPayload(c) {
  return ["33id-account-holder-consent-v1", c.accountId, c.scope,
    c.status, c.manifestNonce, c.manifestDigest,
    (c.approvedProjects ?? []).join(","), c.nonce,
    c.issuedAtEpoch, c.expiresAtEpoch].join("\n");
}

// Validate the optional embedded holderConsent against its manifest.
// Returns error strings (empty = valid). Every defect fails closed:
// forged/non-root signature, expired/not-yet-valid, consent outliving
// or predating the manifest, digest/nonce/account mismatch (consent
// for a different manifest), approvedProjects not exactly the enrolled
// projects, nonce reuse, unknown fields, free-text note.
export function validateHolderConsent(m, { nowEpoch } = {}) {
  const c = m?.holderConsent;
  if (!isObj(c)) return ["holderConsent must be an object"];
  const errors = Object.keys(c).filter((k) => !HOLDER_CONSENT_FIELDS.includes(k))
    .map((k) => `holderConsent: unknown field: ${k} (contract v1 is closed; extra claims fail closed)`);
  for (const f of HOLDER_CONSENT_FIELDS.filter((f) => f !== "note" && f !== "signature"))
    if (!(f in c)) errors.push(`holderConsent: missing field: ${f} (unsigned/incomplete approval fails closed)`);
  if (c.version !== 1) errors.push("holderConsent.version must be 1");
  if (c.kind !== HOLDER_CONSENT_KIND)
    errors.push(`holderConsent.kind must be ${HOLDER_CONSENT_KIND}`);
  if (c.algorithm !== "Ed25519") errors.push("holderConsent.algorithm must be Ed25519");
  if (c.scope !== HOLDER_CONSENT_SCOPE)
    errors.push(`holderConsent.scope must be "${HOLDER_CONSENT_SCOPE}" (got "${c.scope}"); holder consent approves enrollments locally only`);
  if (c.status !== HOLDER_CONSENT_STATUS)
    errors.push(`holderConsent.status must be "${HOLDER_CONSENT_STATUS}" (got "${c.status}"); holder consent can never claim remote or third-party approval`);
  checkKeyAndId(errors, "holderConsent accountId", c.accountId, c.accountPublicKey);
  if (c.accountId !== m.accountId || c.accountPublicKey !== m.accountPublicKey)
    errors.push("holderConsent account does not match the manifest account (only the account holder/root key can approve this manifest)");
  if (c.manifestNonce !== m.nonce)
    errors.push("holderConsent manifestNonce does not match the manifest nonce (consent was issued for a different manifest)");
  if (!KEY_RE.test(c.manifestDigest ?? ""))
    errors.push("holderConsent.manifestDigest must be 43-char base64url (SHA-256)");
  else if (!isCanonicalBase64url(c.manifestDigest, 32))
    errors.push("holderConsent.manifestDigest must be canonical base64url (padding bits zero)");
  else if (Array.isArray(m.enrollments) && c.manifestDigest !== accountManifestDigest(m))
    errors.push("holderConsent manifestDigest mismatch (consent does not bind this exact manifest; transplanted or post-consent tampering fails closed)");
  const enrolled = Array.isArray(m.enrollments)
    ? m.enrollments.map((e) => e?.project) : [];
  if (!Array.isArray(c.approvedProjects) ||
      JSON.stringify(c.approvedProjects) !== JSON.stringify(enrolled))
    errors.push("holderConsent.approvedProjects must be exactly the enrolled projects in canonical order (all-or-nothing; partial or extra approval fails closed)");
  if (!KEY_RE.test(c.nonce ?? ""))
    errors.push("holderConsent.nonce must be 43-char base64url (32 random bytes)");
  else if (!isCanonicalBase64url(c.nonce, 32))
    errors.push("holderConsent.nonce must be canonical base64url (padding bits zero)");
  else {
    const used = new Set([m.nonce,
      ...(m.enrollments ?? []).map((e) => e?.announcement?.nonce)]);
    if (used.has(c.nonce))
      errors.push("holderConsent nonce reuse (nonces are single-use across the manifest)");
  }
  const start = c.issuedAtEpoch, end = c.expiresAtEpoch;
  let windowOk = false;
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    errors.push("holderConsent issuedAtEpoch/expiresAtEpoch must be integer epoch seconds");
  } else if (start < MIN_EPOCH || start > MAX_EPOCH || end < MIN_EPOCH || end > MAX_EPOCH) {
    errors.push(`holderConsent issuedAtEpoch/expiresAtEpoch out of range (${MIN_EPOCH}..${MAX_EPOCH})`);
  } else {
    windowOk = true;
    if (end <= start) errors.push("holderConsent expiresAtEpoch must be after issuedAtEpoch");
    if (end - start > MAX_TTL_SEC)
      errors.push(`holderConsent TTL ${end - start}s exceeds maximum ${MAX_TTL_SEC}s`);
    if (c.issuedAt !== isoOf(start)) errors.push("holderConsent issuedAt does not match issuedAtEpoch");
    if (c.expiresAt !== isoOf(end)) errors.push("holderConsent expiresAt does not match expiresAtEpoch");
    if (Number.isInteger(m.issuedAtEpoch) && start < m.issuedAtEpoch)
      errors.push("holderConsent predates the manifest (cannot approve a manifest before it exists)");
    if (Number.isInteger(m.expiresAtEpoch) && end > m.expiresAtEpoch)
      errors.push("holderConsent outlives the manifest (approval cannot outlive what it approves)");
    if (nowEpoch !== undefined && nowEpoch >= end)
      errors.push("holderConsent has expired; the account is linked-local-only and not approved again");
    if (nowEpoch !== undefined && nowEpoch < start)
      errors.push("holderConsent is not yet valid (issuedAtEpoch in the future)");
  }
  if ("note" in c && c.note !== HOLDER_CONSENT_NOTE)
    errors.push("holderConsent note must be the canonical holder-approved-local-only disclaimer (note is unsigned; free text could claim remote approval)");
  if (checkSignatureField(errors, "holderConsent signature", c.signature) &&
      KEY_RE.test(c.accountPublicKey ?? "") && windowOk) {
    if (!verifySignature(holderConsentPayload(c), c.signature, c.accountPublicKey))
      errors.push("holderConsent signature verification failed (account holder/root key did not approve this manifest)");
  }
  return errors;
}

export function validateAccountAggregation(m, { nowEpoch } = {}) {
  if (!isObj(m)) return ["account aggregation manifest must be an object"];
  const errors = Object.keys(m).filter((k) => !FIELDS.includes(k))
    .map((k) => `unknown field: ${k} (contract v1 is closed; extra claims fail closed)`);
  for (const f of FIELDS.filter((f) => f !== "note" && f !== "signature" && f !== "holderConsent"))
    if (!(f in m)) errors.push(`missing field: ${f} (unsigned/incomplete claims fail closed)`);
  if (m.version !== 1) errors.push("version must be 1");
  if (m.kind !== "33id-account-aggregation")
    errors.push("kind must be 33id-account-aggregation");
  if (m.algorithm !== "Ed25519") errors.push("algorithm must be Ed25519");
  if (m.status !== ACCOUNT_STATUS)
    errors.push(`status must be "${ACCOUNT_STATUS}" (got "${m.status}"); aggregation can never claim approval or authentication`);
  checkKeyAndId(errors, "accountId", m.accountId, m.accountPublicKey);
  if (!KEY_RE.test(m.nonce ?? "")) errors.push("nonce must be 43-char base64url (32 random bytes)");
  else if (!isCanonicalBase64url(m.nonce, 32))
    errors.push("nonce must be canonical base64url (padding bits zero)");

  const start = m.issuedAtEpoch, end = m.expiresAtEpoch;
  let windowOk = false;
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    errors.push("issuedAtEpoch/expiresAtEpoch must be integer epoch seconds");
  } else if (start < MIN_EPOCH || start > MAX_EPOCH || end < MIN_EPOCH || end > MAX_EPOCH) {
    errors.push(`issuedAtEpoch/expiresAtEpoch out of range (${MIN_EPOCH}..${MAX_EPOCH})`);
  } else {
    windowOk = true;
    if (end <= start) errors.push("expiresAtEpoch must be after issuedAtEpoch");
    if (end - start > MAX_TTL_SEC) errors.push(`TTL ${end - start}s exceeds maximum ${MAX_TTL_SEC}s`);
    if (m.issuedAt !== isoOf(start)) errors.push("issuedAt does not match issuedAtEpoch");
    if (m.expiresAt !== isoOf(end)) errors.push("expiresAt does not match expiresAtEpoch");
    if (nowEpoch !== undefined && nowEpoch >= end)
      errors.push("account aggregation manifest has expired; identities are unlinked again");
    if (nowEpoch !== undefined && nowEpoch < start)
      errors.push("account aggregation manifest is not yet valid (issuedAtEpoch in the future)");
  }
  const expectedNote = "holderConsent" in m
    ? ACCOUNT_NOTE_HOLDER_APPROVED : ACCOUNT_NOTE;
  if ("note" in m && m.note !== expectedNote)
    errors.push("note must be the canonical disclaimer for this manifest " +
      "(linked-local-only, or holder-approved-local-only with a " +
      "holderConsent; note is unsigned, free text could claim approval)");

  if (!Array.isArray(m.enrollments) || m.enrollments.length < 1 ||
      m.enrollments.length > PROJECT_ORDER.length) {
    errors.push(`enrollments must be an array of 1..${PROJECT_ORDER.length} project enrollments`);
  } else {
    const seenProjects = new Set(), seenNonces = new Set([m.nonce]);
    let lastOrder = -1;
    m.enrollments.forEach((e, i) => {
      const at = `enrollments[${i}]`;
      if (!isObj(e)) { errors.push(`${at} must be an object`); return; }
      for (const k of Object.keys(e).filter((k) => !ENROLLMENT_FIELDS.includes(k)))
        errors.push(`${at}: unknown field: ${k} (contract v1 is closed; extra claims fail closed)`);
      for (const f of ENROLLMENT_FIELDS.filter((f) => f !== "deviceApproval" && f !== "linkSignature"))
        if (!(f in e)) errors.push(`${at}: missing field: ${f} (unsigned/incomplete claims fail closed)`);
      if (!(e.project in PROJECT_SUBJECTS)) {
        errors.push(`${at}: unknown project "${e.project}" (must be one of ${PROJECT_ORDER.join(", ")}; four-project mission scope)`);
      } else {
        if (seenProjects.has(e.project))
          errors.push(`${at}: duplicate enrollment for project ${e.project} (one enrollment per project)`);
        seenProjects.add(e.project);
        const order = PROJECT_ORDER.indexOf(e.project);
        if (order <= lastOrder)
          errors.push(`${at}: enrollments must be in canonical project order (${PROJECT_ORDER.join(", ")})`);
        lastOrder = Math.max(lastOrder, order);
        if (e.subjectKind !== PROJECT_SUBJECTS[e.project])
          errors.push(`${at}: subjectKind must be "${PROJECT_SUBJECTS[e.project]}" for project ${e.project}`);
      }
      checkKeyAndId(errors, `${at} identityId`, e.identityId, e.publicKey);

      // Embedded announcement: full re-verification, exact binding.
      if (!isObj(e.announcement)) {
        errors.push(`${at}: announcement must embed the full signed announcement object (summary-only enrollments fail closed)`);
      } else {
        for (const err of validateAnnouncement(e.announcement, { nowEpoch }))
          errors.push(`${at}.announcement: ${err}`);
        for (const f of ["project", "subjectKind", "identityId", "publicKey"])
          if (e.announcement[f] !== e[f])
            errors.push(`${at}: announcement ${f} does not match enrollment ${f}`);
        if (seenNonces.has(e.announcement.nonce))
          errors.push(`${at}: announcement nonce reuse (nonces are single-use across the manifest)`);
        seenNonces.add(e.announcement.nonce);
        if (windowOk && Number.isInteger(e.announcement.issuedAtEpoch) &&
            e.announcement.issuedAtEpoch > start)
          errors.push(`${at}: announcement issued after the manifest (cannot link a future announcement)`);
        if (windowOk && Number.isInteger(e.announcement.expiresAtEpoch) &&
            end > e.announcement.expiresAtEpoch)
          errors.push(`${at}: manifest outlives the announcement (expiresAtEpoch after announcement expiry)`);
      }

      // Optional device-approval records: AWEOS device enrollments only,
      // fully re-verified and bound to this enrollment's key. A grant
      // stays approved-local-only and never upgrades the account.
      if ("deviceApproval" in e) {
        const d = e.deviceApproval;
        if (e.project !== "AWEOS")
          errors.push(`${at}: deviceApproval is only valid on an AWEOS device enrollment`);
        if (!isObj(d) || !isObj(d.request)) {
          errors.push(`${at}: deviceApproval.request must embed the full signed request object`);
        } else {
          for (const k of Object.keys(d).filter((k) => !["request", "grant"].includes(k)))
            errors.push(`${at}.deviceApproval: unknown field: ${k} (contract v1 is closed)`);
          for (const err of validateApprovalRequest(d.request, { nowEpoch }))
            errors.push(`${at}.deviceApproval.request: ${err}`);
          for (const f of ["identityId", "publicKey"])
            if (d.request[f] !== e[f])
              errors.push(`${at}: deviceApproval request ${f} does not match enrollment ${f}`);
          if (windowOk && Number.isInteger(d.request.expiresAtEpoch) &&
              end > d.request.expiresAtEpoch)
            errors.push(`${at}: manifest outlives the device-approval request`);
          if ("grant" in d) {
            if (!isObj(d.grant)) errors.push(`${at}: deviceApproval.grant must embed the full signed grant object`);
            else {
              for (const err of validateApprovalGrant(d.grant, { nowEpoch }))
                errors.push(`${at}.deviceApproval.grant: ${err}`);
              for (const err of validateGrantAgainstRequest(d.grant, d.request))
                errors.push(`${at}.deviceApproval pair: ${err}`);
              if (windowOk && Number.isInteger(d.grant.expiresAtEpoch) &&
                  end > d.grant.expiresAtEpoch)
                errors.push(`${at}: manifest outlives the device-approval grant`);
            }
          }
        }
      }

      // Enrollment consent signature (the anti-claiming side).
      if (checkSignatureField(errors, `${at} linkSignature`, e.linkSignature) &&
          KEY_RE.test(e.publicKey ?? "") && windowOk) {
        if (!verifySignature(accountLinkPayload(m, e), e.linkSignature, e.publicKey))
          errors.push(`${at}: linkSignature verification failed (enrollment key did not consent to link under this account)`);
      }
    });
  }

  // Optional holder consent: the only path to approved > 0.
  if ("holderConsent" in m)
    errors.push(...validateHolderConsent(m, { nowEpoch }));

  // Account root signature over the whole list (the claiming side).
  if (checkSignatureField(errors, "signature", m.signature) &&
      KEY_RE.test(m.accountPublicKey ?? "") && Array.isArray(m.enrollments) && windowOk) {
    if (!verifySignature(accountAggregationPayload(m), m.signature, m.accountPublicKey))
      errors.push("signature verification failed for canonical account aggregation payload");
  }
  return errors;
}

// Honest accounting for a VALID manifest (call only when validation
// returned no errors): enrolled vs missing projects are reported as-is.
// approved counts enrollments ONLY when a checker-valid holderConsent
// is embedded (holder-approved-local-only); without one it is 0.
// authenticated is always false: holder consent is the holder
// approving their own enrollments locally, not authentication and not
// third-party/governance approval.
export function summarizeAccountAggregation(m) {
  const enrolledProjects = (m.enrollments ?? []).map((e) => e.project);
  const consent = isObj(m.holderConsent) ? m.holderConsent : null;
  return {
    accountId: m.accountId,
    status: ACCOUNT_STATUS,
    enrolledProjects,
    missingProjects: PROJECT_ORDER.filter((p) => !enrolledProjects.includes(p)),
    deviceApproval: (m.enrollments ?? []).some((e) => e.deviceApproval?.grant)
      ? "approved-local-only (AWEOS device grant; local record only)"
      : "unknown / not approved",
    holderApproval: consent
      ? `${HOLDER_CONSENT_STATUS} (account holder/root consent; local only, not third-party approval)`
      : "not-approved (no holder consent)",
    approvedProjects: consent ? [...consent.approvedProjects] : [],
    holderConsentExpiresAt: consent ? consent.expiresAt : null,
    approved: consent ? consent.approvedProjects.length : 0,
    authenticated: false,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let path, nowEpoch = Math.floor(Date.now() / 1000);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--now-epoch" && /^\d+$/.test(args[i + 1] ?? "")) nowEpoch = Number(args[++i]);
    else if (!path && !args[i].startsWith("--")) path = args[i];
    else { console.error(`usage: account-aggregation-check.mjs <manifest.json> [--now-epoch <seconds>]`); process.exit(2); }
  }
  if (!path) {
    console.error("usage: account-aggregation-check.mjs <manifest.json> [--now-epoch <seconds>]");
    process.exit(2);
  }
  let manifest, errors;
  try {
    const { value, errors: parseErrors } = parseStrictJson(readFileSync(path, "utf8"));
    manifest = value;
    errors = parseErrors.length ? parseErrors
      : validateAccountAggregation(value, { nowEpoch });
  } catch (e) {
    errors = [`cannot read file: ${e.message}`];
  }
  if (errors.length) {
    console.error(`Account-aggregation check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  const summary = summarizeAccountAggregation(manifest);
  console.log("Account-aggregation check OK: one account linked to " +
    `${manifest.enrollments.length} project enrollment(s), linked-local-only, ` +
    (summary.approved > 0
      ? `holder-approved-local-only (approved: ${summary.approved}; holder ` +
        "consent verified; NOT third-party approval or account authentication)."
      : "approved: 0 (key possession + consent to link; NOT approval or " +
        "account authentication)."));
  console.log(JSON.stringify(summary));
}
