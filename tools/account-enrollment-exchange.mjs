#!/usr/bin/env node
// 33ID cross-program enrollment exchange v1 (see
// IDENTITY/ACCOUNT-AGGREGATION-CONTRACT.md, "Cross-program enrollment
// exchange"). How a SECOND program's enrollment gets into one
// account-aggregation manifest when no single program holds both
// enrollment keys and the account root key never leaves its holder:
//
//   1. Invite   — the account holder signs an enrollment invite naming
//                 the account, the invited project, and the exact
//                 manifest nonce + validity window the finished
//                 manifest will carry.
//   2. Bundle   — the invited program verifies the invite, then returns
//                 an enrollment bundle: its full signed announcement
//                 plus a link consent (the contract v1
//                 accountLinkPayload) signed by ITS OWN enrollment key
//                 for that account/nonce/window. The bundle enrollment
//                 drops verbatim into the final manifest.
//   3. Assemble — the holder re-validates invite + bundle, adds its own
//                 already-consented enrollment(s) for the same
//                 nonce/window, countersigns the canonical enrollment
//                 list with the account root key, and emits the
//                 manifest only if the full aggregation checker passes.
//
// Two single-program manifests can NOT be merged directly: each link
// consent binds its own account, nonce, and window, so a copied
// enrollment fails consent verification under any other manifest. The
// exchange is the re-consent path. Status stays linked-local-only at
// every step: an invite is not approval, a bundle is not approval,
// and the assembled manifest still reports approved: 0,
// authenticated: false. Programs that never consented stay honestly
// missing. 33ID is the standards/checker center, never a runtime
// dependency, and this tool never sees a private key: signing happens
// in each program's own key store via signer callbacks (library) or
// externally produced signatures (CLI assemble --signature).
//
// Usage:
//   node tools/account-enrollment-exchange.mjs check-invite <invite.json>
//        [--now-epoch <seconds>]
//   node tools/account-enrollment-exchange.mjs check-bundle <invite.json>
//        <bundle.json> [--now-epoch <seconds>]
//   node tools/account-enrollment-exchange.mjs assemble-payload
//        <invite.json> <bundle.json> <holder-enrollments.json>
//        [--now-epoch <seconds>]   (prints the payload the account
//        root key must sign; holder-enrollments.json is a JSON array of
//        enrollment objects already consented for the invite window)
//   node tools/account-enrollment-exchange.mjs assemble <invite.json>
//        <bundle.json> <holder-enrollments.json>
//        --signature <base64url> [--now-epoch <seconds>]
//        (prints the finished manifest, checker-validated)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  identityIdFor, isCanonicalBase64url, MIN_EPOCH, MAX_EPOCH,
} from "./device-approval-check.mjs";
import { validateAnnouncement, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import {
  ACCOUNT_NOTE, ACCOUNT_STATUS, MAX_TTL_SEC, PROJECT_ORDER,
  accountAggregationPayload, accountLinkPayload,
  summarizeAccountAggregation, validateAccountAggregation, verifySignature,
} from "./account-aggregation-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const INVITE_KIND = "33id-account-enrollment-invite";
export const BUNDLE_KIND = "33id-account-enrollment-bundle";
// Notes are unsigned, so each must be exactly its canonical disclaimer
// (same rule as the manifest/announcement notes).
export const INVITE_NOTE =
  "Account enrollment invite. linked-local-only: this invite asks one " +
  "program identity to consent to link under this account; it is not " +
  "approval, not authentication, and enrolls nothing by itself.";
export const BUNDLE_NOTE =
  "Account enrollment bundle. linked-local-only: the enrollment key " +
  "consents to link under the named account for the invite window " +
  "only; no party has approved this account and this is not " +
  "authentication of any account.";
const ID_RE = /^33id:ed25519:[A-Za-z0-9_-]{43}$/;
const KEY_RE = /^[A-Za-z0-9_-]{43}$/; // 32 raw bytes, base64url
const SIG_RE = /^[A-Za-z0-9_-]{86}$/; // 64 raw bytes, base64url
const INVITE_FIELDS = ["version", "kind", "algorithm", "accountId",
  "accountPublicKey", "project", "subjectKind", "status", "nonce",
  "issuedAt", "expiresAt", "issuedAtEpoch", "expiresAtEpoch",
  "signature", "note"];
const BUNDLE_FIELDS = ["version", "kind", "algorithm", "accountId",
  "project", "subjectKind", "status", "inviteNonce", "issuedAtEpoch",
  "expiresAtEpoch", "enrollment", "note"];
const ENROLLMENT_FIELDS = ["project", "subjectKind", "identityId",
  "publicKey", "announcement", "linkSignature", "deviceApproval"];
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// Signed by the ACCOUNT ROOT key: this account invites this project to
// consent to link in the manifest identified by nonce + window.
export function enrollmentInvitePayload(invite) {
  return ["33id-enrollment-invite-v1", invite.accountId, invite.project,
    invite.subjectKind, invite.nonce, invite.issuedAtEpoch,
    invite.expiresAtEpoch].join("\n");
}

function checkWindow(errors, label, start, end, nowEpoch) {
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    errors.push(`${label} issuedAtEpoch/expiresAtEpoch must be integer epoch seconds`);
    return false;
  }
  if (start < MIN_EPOCH || start > MAX_EPOCH || end < MIN_EPOCH || end > MAX_EPOCH) {
    errors.push(`${label} issuedAtEpoch/expiresAtEpoch out of range (${MIN_EPOCH}..${MAX_EPOCH})`);
    return false;
  }
  if (end <= start) errors.push(`${label} expiresAtEpoch must be after issuedAtEpoch`);
  if (end - start > MAX_TTL_SEC)
    errors.push(`${label} TTL ${end - start}s exceeds maximum ${MAX_TTL_SEC}s`);
  if (nowEpoch !== undefined && nowEpoch >= end)
    errors.push(`${label} has expired; the enrollment window is closed`);
  if (nowEpoch !== undefined && nowEpoch < start)
    errors.push(`${label} is not yet valid (issuedAtEpoch in the future)`);
  return true;
}

function checkKeyAndId(errors, label, id, publicKey, keyLabel) {
  if (!ID_RE.test(id ?? "")) errors.push(`${label} must be 33id:ed25519:<43-char base64url>`);
  else if (!isCanonicalBase64url(id.slice("33id:ed25519:".length), 32))
    errors.push(`${label} must be canonical base64url (padding bits zero)`);
  if (!KEY_RE.test(publicKey ?? ""))
    errors.push(`${keyLabel} must be 43-char base64url (32 raw bytes)`);
  else if (!isCanonicalBase64url(publicKey, 32))
    errors.push(`${keyLabel} must be canonical base64url (padding bits zero)`);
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

export function validateEnrollmentInvite(invite, { nowEpoch } = {}) {
  if (!isObj(invite)) return ["enrollment invite must be an object"];
  const errors = Object.keys(invite).filter((k) => !INVITE_FIELDS.includes(k))
    .map((k) => `unknown field: ${k} (exchange v1 is closed; extra claims fail closed)`);
  for (const f of INVITE_FIELDS.filter((f) => f !== "note" && f !== "signature"))
    if (!(f in invite)) errors.push(`missing field: ${f} (unsigned/incomplete claims fail closed)`);
  if (invite.version !== 1) errors.push("version must be 1");
  if (invite.kind !== INVITE_KIND) errors.push(`kind must be ${INVITE_KIND}`);
  if (invite.algorithm !== "Ed25519") errors.push("algorithm must be Ed25519");
  if (invite.status !== ACCOUNT_STATUS)
    errors.push(`status must be "${ACCOUNT_STATUS}" (got "${invite.status}"); an invite can never claim approval or authentication`);
  checkKeyAndId(errors, "accountId", invite.accountId, invite.accountPublicKey, "accountPublicKey");
  if (!(invite.project in PROJECT_SUBJECTS)) {
    errors.push(`unknown project "${invite.project}" (must be one of ${PROJECT_ORDER.join(", ")}; four-project mission scope)`);
  } else if (invite.subjectKind !== PROJECT_SUBJECTS[invite.project]) {
    errors.push(`subjectKind must be "${PROJECT_SUBJECTS[invite.project]}" for project ${invite.project}`);
  }
  if (!KEY_RE.test(invite.nonce ?? "")) errors.push("nonce must be 43-char base64url (32 random bytes)");
  else if (!isCanonicalBase64url(invite.nonce, 32))
    errors.push("nonce must be canonical base64url (padding bits zero)");
  const windowOk = checkWindow(errors, "invite", invite.issuedAtEpoch,
    invite.expiresAtEpoch, nowEpoch);
  if (windowOk) {
    if (invite.issuedAt !== isoOf(invite.issuedAtEpoch))
      errors.push("issuedAt does not match issuedAtEpoch");
    if (invite.expiresAt !== isoOf(invite.expiresAtEpoch))
      errors.push("expiresAt does not match expiresAtEpoch");
  }
  if ("note" in invite && invite.note !== INVITE_NOTE)
    errors.push("note must be the canonical linked-local-only invite disclaimer (note is unsigned; free text could claim approval)");
  if (checkSignatureField(errors, "signature", invite.signature) &&
      KEY_RE.test(invite.accountPublicKey ?? "") && windowOk) {
    if (!verifySignature(enrollmentInvitePayload(invite), invite.signature,
        invite.accountPublicKey))
      errors.push("signature verification failed for canonical enrollment invite payload (account root did not issue this invite)");
  }
  return errors;
}

// One enrollment object consented for an invite's account/nonce/window:
// the invited program's bundle enrollment and the holder's own
// re-consented enrollments share exactly this shape, so both drop
// verbatim into the assembled manifest. `sign` is the enrollment key's
// signer in its own program: (payloadString) => base64url signature.
export function consentEnrollment({ invite, announcement, deviceApproval, sign }) {
  if (!isObj(announcement)) throw new Error("announcement must embed the full signed announcement object");
  const enrollment = {
    project: announcement.project,
    subjectKind: announcement.subjectKind,
    identityId: announcement.identityId,
    publicKey: announcement.publicKey,
    announcement,
  };
  if (deviceApproval !== undefined) enrollment.deviceApproval = deviceApproval;
  enrollment.linkSignature = sign(accountLinkPayload(
    { accountId: invite.accountId, nonce: invite.nonce,
      issuedAtEpoch: invite.issuedAtEpoch,
      expiresAtEpoch: invite.expiresAtEpoch }, enrollment));
  return enrollment;
}

// Holder side, step 1. `sign` is the account root signer in the
// holder's own key store. The invite nonce becomes the finished
// manifest's nonce and must be single-use: never issue two invites
// with the same nonce (for any project), or a bundle could be replayed
// into a manifest the enrollment key never saw.
export function createEnrollmentInvite({ accountId, accountPublicKey, project,
    nonce, issuedAtEpoch, expiresAtEpoch, sign }) {
  const invite = {
    version: 1, kind: INVITE_KIND, algorithm: "Ed25519",
    accountId, accountPublicKey, project,
    subjectKind: PROJECT_SUBJECTS[project], status: ACCOUNT_STATUS,
    nonce, issuedAt: isoOf(issuedAtEpoch), expiresAt: isoOf(expiresAtEpoch),
    issuedAtEpoch, expiresAtEpoch,
  };
  invite.signature = sign(enrollmentInvitePayload(invite));
  invite.note = INVITE_NOTE;
  const errors = validateEnrollmentInvite(invite, { nowEpoch: issuedAtEpoch });
  if (errors.length) throw new Error(`refusing to emit invalid invite:\n- ${errors.join("\n- ")}`);
  return invite;
}

// Invited-program side, step 2. Verifies the invite first (fail
// closed: an unsigned, forged, expired, or wrong-project invite gets
// no consent), then signs the link consent with the enrollment key.
// The announcement must cover the whole invite window — issued no
// later than the invite and expiring no earlier — because the
// finished manifest may neither link a future announcement nor
// outlive one; otherwise re-announce and ask for a fresh invite.
export function createEnrollmentBundle({ invite, announcement, deviceApproval,
    sign, nowEpoch }) {
  const inviteErrors = validateEnrollmentInvite(invite, { nowEpoch });
  if (inviteErrors.length)
    throw new Error(`refusing to consent to invalid invite:\n- ${inviteErrors.join("\n- ")}`);
  if (!isObj(announcement) || announcement.project !== invite.project)
    throw new Error(`announcement project must be the invited project ${invite.project}`);
  const bundle = {
    version: 1, kind: BUNDLE_KIND, algorithm: "Ed25519",
    accountId: invite.accountId, project: invite.project,
    subjectKind: invite.subjectKind, status: ACCOUNT_STATUS,
    inviteNonce: invite.nonce,
    issuedAtEpoch: invite.issuedAtEpoch,
    expiresAtEpoch: invite.expiresAtEpoch,
    enrollment: consentEnrollment({ invite, announcement, deviceApproval, sign }),
    note: BUNDLE_NOTE,
  };
  const errors = validateEnrollmentBundle(bundle, invite, { nowEpoch });
  if (errors.length) throw new Error(`refusing to emit invalid bundle:\n- ${errors.join("\n- ")}`);
  return bundle;
}

export function validateEnrollmentBundle(bundle, invite, { nowEpoch } = {}) {
  if (!isObj(bundle)) return ["enrollment bundle must be an object"];
  const errors = validateEnrollmentInvite(invite, { nowEpoch })
    .map((e) => `invite: ${e}`);
  errors.push(...Object.keys(bundle).filter((k) => !BUNDLE_FIELDS.includes(k))
    .map((k) => `unknown field: ${k} (exchange v1 is closed; extra claims fail closed)`));
  for (const f of BUNDLE_FIELDS.filter((f) => f !== "note"))
    if (!(f in bundle)) errors.push(`missing field: ${f} (unsigned/incomplete claims fail closed)`);
  if (bundle.version !== 1) errors.push("version must be 1");
  if (bundle.kind !== BUNDLE_KIND) errors.push(`kind must be ${BUNDLE_KIND}`);
  if (bundle.algorithm !== "Ed25519") errors.push("algorithm must be Ed25519");
  if (bundle.status !== ACCOUNT_STATUS)
    errors.push(`status must be "${ACCOUNT_STATUS}" (got "${bundle.status}"); a bundle can never claim approval or authentication`);
  // The bundle must answer THIS invite exactly: same account, project,
  // nonce, and window the enrollment key consented to. Anything else
  // is a replay or a claim the key never made.
  for (const [field, expected] of [["accountId", invite?.accountId],
      ["project", invite?.project], ["subjectKind", invite?.subjectKind],
      ["inviteNonce", invite?.nonce],
      ["issuedAtEpoch", invite?.issuedAtEpoch],
      ["expiresAtEpoch", invite?.expiresAtEpoch]])
    if (bundle[field] !== expected)
      errors.push(`bundle ${field} does not match the invite (consent was for a different account/project/window)`);
  checkWindow(errors, "bundle", bundle.issuedAtEpoch, bundle.expiresAtEpoch, nowEpoch);
  if ("note" in bundle && bundle.note !== BUNDLE_NOTE)
    errors.push("note must be the canonical linked-local-only bundle disclaimer (note is unsigned; free text could claim approval)");

  const e = bundle.enrollment;
  if (!isObj(e)) {
    errors.push("enrollment must embed the full enrollment object (summary-only bundles fail closed)");
    return errors;
  }
  for (const k of Object.keys(e).filter((k) => !ENROLLMENT_FIELDS.includes(k)))
    errors.push(`enrollment: unknown field: ${k} (exchange v1 is closed; extra claims fail closed)`);
  for (const f of ENROLLMENT_FIELDS.filter((f) => f !== "deviceApproval" && f !== "linkSignature"))
    if (!(f in e)) errors.push(`enrollment: missing field: ${f} (unsigned/incomplete claims fail closed)`);
  if (e.project !== bundle.project)
    errors.push("enrollment project does not match bundle project");
  if (e.subjectKind !== bundle.subjectKind)
    errors.push("enrollment subjectKind does not match bundle subjectKind");
  checkKeyAndId(errors, "enrollment identityId", e.identityId, e.publicKey, "publicKey");
  if ("deviceApproval" in e && e.project !== "AWEOS")
    errors.push("enrollment: deviceApproval is only valid on an AWEOS device enrollment");
  if (!isObj(e.announcement)) {
    errors.push("enrollment announcement must embed the full signed announcement object (summary-only enrollments fail closed)");
  } else {
    for (const err of validateAnnouncement(e.announcement, { nowEpoch }))
      errors.push(`enrollment.announcement: ${err}`);
    for (const f of ["project", "subjectKind", "identityId", "publicKey"])
      if (e.announcement[f] !== e[f])
        errors.push(`enrollment: announcement ${f} does not match enrollment ${f}`);
    if (e.announcement.nonce === bundle.inviteNonce)
      errors.push("enrollment: announcement nonce reuse (nonces are single-use across the manifest)");
    if (Number.isInteger(e.announcement.issuedAtEpoch) &&
        Number.isInteger(bundle.issuedAtEpoch) &&
        e.announcement.issuedAtEpoch > bundle.issuedAtEpoch)
      errors.push("enrollment: announcement issued after the invite window opens (cannot link a future announcement; re-announce and request a fresh invite)");
    if (Number.isInteger(e.announcement.expiresAtEpoch) &&
        Number.isInteger(bundle.expiresAtEpoch) &&
        bundle.expiresAtEpoch > e.announcement.expiresAtEpoch)
      errors.push("enrollment: invite window outlives the announcement (re-announce and request a fresh invite)");
  }
  // The consent side: the enrollment key itself agreed to link under
  // this account for this project/nonce/window.
  if (checkSignatureField(errors, "enrollment linkSignature", e.linkSignature) &&
      KEY_RE.test(e.publicKey ?? "") &&
      Number.isInteger(bundle.issuedAtEpoch) &&
      Number.isInteger(bundle.expiresAtEpoch)) {
    const consentManifest = { accountId: bundle.accountId,
      nonce: bundle.inviteNonce, issuedAtEpoch: bundle.issuedAtEpoch,
      expiresAtEpoch: bundle.expiresAtEpoch };
    if (!verifySignature(accountLinkPayload(consentManifest, e),
        e.linkSignature, e.publicKey))
      errors.push("enrollment linkSignature verification failed (enrollment key did not consent to link under this account)");
  }
  return errors;
}

// Holder side, step 3 (unsigned form): the exact manifest the account
// root must countersign. Holder enrollments must already be consented
// for the invite account/nonce/window (see consentEnrollment); the
// bundle enrollment is added verbatim. Enrollments are sorted into
// canonical project order; duplicates (including a holder enrollment
// for the invited project) fail closed.
export function assembleUnsignedManifest({ invite, bundle,
    holderEnrollments = [], nowEpoch }) {
  const errors = validateEnrollmentBundle(bundle, invite, { nowEpoch });
  if (errors.length)
    throw new Error(`refusing to assemble from invalid bundle:\n- ${errors.join("\n- ")}`);
  if (!Array.isArray(holderEnrollments))
    throw new Error("holderEnrollments must be an array of enrollment objects");
  const enrollments = [...holderEnrollments, bundle.enrollment];
  const projects = enrollments.map((e) => e?.project);
  if (new Set(projects).size !== projects.length)
    throw new Error(`duplicate enrollment project in assembly (${projects.join(", ")}); one enrollment per project`);
  enrollments.sort((a, b) =>
    PROJECT_ORDER.indexOf(a.project) - PROJECT_ORDER.indexOf(b.project));
  return {
    version: 1, kind: "33id-account-aggregation", algorithm: "Ed25519",
    accountId: invite.accountId, accountPublicKey: invite.accountPublicKey,
    status: ACCOUNT_STATUS, enrollments,
    nonce: invite.nonce, issuedAt: invite.issuedAt,
    expiresAt: invite.expiresAt, issuedAtEpoch: invite.issuedAtEpoch,
    expiresAtEpoch: invite.expiresAtEpoch,
  };
}

// Holder side, step 3 (countersign): signAccount is the account root
// signer in the holder's own key store, (payload) => base64url. The
// finished manifest is emitted only if the full aggregation checker
// passes it — every enrollment's consent, announcement, and the root
// signature re-verified — so a tampered/missing/expired second
// enrollment can never be countersigned into a valid manifest.
export function assembleAccountManifest({ invite, bundle, holderEnrollments,
    signAccount, nowEpoch }) {
  const manifest = assembleUnsignedManifest(
    { invite, bundle, holderEnrollments, nowEpoch });
  manifest.signature = signAccount(accountAggregationPayload(manifest));
  manifest.note = ACCOUNT_NOTE;
  const errors = validateAccountAggregation(manifest, { nowEpoch });
  if (errors.length)
    throw new Error(`refusing to emit assembled manifest that fails the aggregation checker:\n- ${errors.join("\n- ")}`);
  return manifest;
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
  let nowEpoch = Math.floor(Date.now() / 1000), signature;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--now-epoch" && /^\d+$/.test(args[i + 1] ?? "")) nowEpoch = Number(args[++i]);
    else if (args[i] === "--signature" && args[i + 1]) signature = args[++i];
    else if (!args[i].startsWith("--")) positional.push(args[i]);
    else { console.error("usage: account-enrollment-exchange.mjs <check-invite|check-bundle|assemble-payload|assemble> ... [--now-epoch N] [--signature B64URL]"); process.exit(2); }
  }
  try {
    if (command === "check-invite" && positional.length === 1) {
      const invite = loadStrict(positional[0]);
      const errors = validateEnrollmentInvite(invite, { nowEpoch });
      if (errors.length) throw new Error(`Enrollment-invite check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
      console.log(`Enrollment-invite check OK: account ${invite.accountId} invites ` +
        `${invite.project} to consent to link, linked-local-only ` +
        "(not approval, not authentication, enrolls nothing by itself).");
    } else if (command === "check-bundle" && positional.length === 2) {
      const invite = loadStrict(positional[0]);
      const bundle = loadStrict(positional[1]);
      const errors = validateEnrollmentBundle(bundle, invite, { nowEpoch });
      if (errors.length) throw new Error(`Enrollment-bundle check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
      console.log(`Enrollment-bundle check OK: ${bundle.project} identity ` +
        `${bundle.enrollment.identityId} consented to link under account ` +
        `${bundle.accountId}, linked-local-only (approved: 0, not authentication).`);
    } else if ((command === "assemble-payload" || command === "assemble") &&
        positional.length === 3) {
      const invite = loadStrict(positional[0]);
      const bundle = loadStrict(positional[1]);
      const holderEnrollments = loadStrict(positional[2]);
      if (command === "assemble-payload") {
        const manifest = assembleUnsignedManifest(
          { invite, bundle, holderEnrollments, nowEpoch });
        // The exact bytes the account root key must sign in the
        // holder's own key store; this tool never holds that key.
        process.stdout.write(accountAggregationPayload(manifest));
      } else {
        if (!signature) { console.error("assemble requires --signature <base64url> (produced by the account root key over assemble-payload output)"); process.exit(2); }
        const manifest = assembleAccountManifest({ invite, bundle,
          holderEnrollments, signAccount: () => signature, nowEpoch });
        console.log(JSON.stringify(manifest, null, 2));
        console.error("Assembled manifest OK: " +
          JSON.stringify(summarizeAccountAggregation(manifest)));
      }
    } else {
      console.error("usage: account-enrollment-exchange.mjs <check-invite|check-bundle|assemble-payload|assemble> ... [--now-epoch N] [--signature B64URL]");
      process.exit(2);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
