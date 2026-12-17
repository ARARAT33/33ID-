#!/usr/bin/env node
// 33ID governance enrollment producer (local operator tool).
//
// 33ID- is the governance/standards/identity center, never a runtime
// dependency and never an approval authority. This tool gives the
// local operator the same real Ed25519 producer slice the other
// programs have, for the contract's `33ID-`/`33id-governance`
// enrollment pair: a locally persisted governance identity key plus
// a separate account-root key, both 0600 in an operator-chosen state
// directory (never inside this repository by default, never
// silently reminted when corrupt or half-present).
//
//   init             create governance + account-root keys (once)
//   show             print the verified public record
//   announce         signed peer-identity announcement (33ID-,
//                    local-unapproved: key possession only)
//   account-manifest one-account manifest enrolling 33ID- under the
//                    local account root; AWENET/AWEOS/Cellkernel
//                    honestly missing, linked-local-only, approved 0
//   invite           account-holder side of the enrollment exchange:
//                    root-signed invite for another project plus this
//                    governance holder enrollment for the same window
//   bundle           invited side: verify an invite for 33ID- and a
//                    covering governance announcement, then sign the
//                    link consent with the governance key
//   assemble         holder countersign: re-validate invite + bundle
//                    + holder enrollments, sign with the account
//                    root, emit only a checker-valid manifest
//   approve          holder consent: sign a holderConsent over an
//                    existing checker-valid manifest of THIS account
//                    root (holder-approved-local-only; the only path
//                    to approved > 0, never third-party approval)
//
// Enrolling the governance identity proves key possession and
// consent to link only. It grants no governance authority, is not
// approval of any account, and is not authentication. Every emitted
// record is re-validated with the contract checkers before printing;
// any defect fails closed with nothing emitted.
//
// Usage:
//   node tools/governance-identity.mjs init --state-dir DIR
//   node tools/governance-identity.mjs <show|announce|account-manifest>
//        --state-dir DIR [--ttl-sec N] [--now-epoch N]
//   node tools/governance-identity.mjs invite --state-dir DIR
//        --project PROJECT [--ttl-sec N] [--now-epoch N]
//   node tools/governance-identity.mjs bundle --state-dir DIR
//        --invite invite.json --announcement announcement.json
//        [--now-epoch N]
//   node tools/governance-identity.mjs assemble --state-dir DIR
//        --invite invite.json --bundle bundle.json
//        --holder-enrollments holder.json [--now-epoch N]
//   node tools/governance-identity.mjs approve --state-dir DIR
//        --manifest manifest.json [--ttl-sec N] [--now-epoch N]
import {
  chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes,
  sign,
} from "node:crypto";
import { identityIdFor } from "./device-approval-check.mjs";
import {
  ANNOUNCEMENT_NOTE, PROJECT_SUBJECTS, announcementPayload,
  validateAnnouncement,
} from "./peer-identity-check.mjs";
import {
  ACCOUNT_NOTE, MAX_TTL_SEC, accountAggregationPayload,
  accountLinkPayload, summarizeAccountAggregation,
  validateAccountAggregation,
} from "./account-aggregation-check.mjs";
import {
  consentEnrollment, createEnrollmentBundle, createEnrollmentInvite,
  assembleAccountManifest,
} from "./account-enrollment-exchange.mjs";
import { approveManifest } from "./account-holder-consent.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const GOVERNANCE_PROJECT = "33ID-";
export const GOVERNANCE_SUBJECT = "33id-governance";
const RECORD_KIND = "33id-governance-identity";
const RECORD_FIELDS = ["version", "kind", "algorithm", "identityId",
  "publicKey", "accountId", "accountPublicKey", "status", "approval",
  "createdAt", "note"];
const RECORD_NOTE =
  "Local governance-operator identity and account root. Key possession " +
  "and consent to link only; enrollment grants no governance authority, " +
  "no party has approved this account, and this is not authentication " +
  "of any account.";
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");
const nonce = () => randomBytes(32).toString("base64url");

function keyMaterial(privateKey) {
  const publicKey = createPublicKey(privateKey)
    .export({ format: "der", type: "spki" }).subarray(-32).toString("base64url");
  return {
    privateKey,
    publicKey,
    identityId: identityIdFor(publicKey),
    sign: (payload) => sign(null, Buffer.from(payload), privateKey)
      .toString("base64url"),
  };
}

function paths(stateDir) {
  return {
    dir: stateDir,
    governanceKey: join(stateDir, "governance.key.pem"),
    accountKey: join(stateDir, "account-root.key.pem"),
    record: join(stateDir, "governance-identity.json"),
  };
}

function assertNotSymlink(path, label) {
  if (existsSync(path) && lstatSync(path).isSymbolicLink())
    throw new Error(`${label} is a symlink (${path}); refusing to trust it (fail-closed)`);
}

export function initGovernanceState(stateDir, { nowEpoch } = {}) {
  const p = paths(stateDir);
  assertNotSymlink(p.dir, "governance state directory");
  for (const [path, label] of [[p.governanceKey, "governance key"],
      [p.accountKey, "account root key"], [p.record, "governance record"]]) {
    assertNotSymlink(path, label);
    if (existsSync(path))
      throw new Error(`governance identity already exists in ${stateDir} ` +
        `(${label} present); refusing to overwrite or remint`);
  }
  mkdirSync(p.dir, { recursive: true, mode: 0o700 });
  assertNotSymlink(p.dir, "governance state directory");
  chmodSync(p.dir, 0o700);
  const governance = keyMaterial(generateKeyPairSync("ed25519").privateKey);
  const accountRoot = keyMaterial(generateKeyPairSync("ed25519").privateKey);
  const record = {
    version: 1, kind: RECORD_KIND, algorithm: "Ed25519",
    identityId: governance.identityId, publicKey: governance.publicKey,
    accountId: accountRoot.identityId,
    accountPublicKey: accountRoot.publicKey,
    status: "local-unapproved", approval: "not-approved",
    createdAt: isoOf(nowEpoch ?? Math.floor(Date.now() / 1000)),
    note: RECORD_NOTE,
  };
  const pem = (k) => k.privateKey.export({ format: "pem", type: "pkcs8" });
  const created = [];
  try {
    // Exclusive-create so a concurrent init can never be overwritten.
    writeFileSync(p.governanceKey, pem(governance), { flag: "wx", mode: 0o600 });
    created.push(p.governanceKey);
    writeFileSync(p.accountKey, pem(accountRoot), { flag: "wx", mode: 0o600 });
    created.push(p.accountKey);
    writeFileSync(p.record, JSON.stringify(record, null, 2) + "\n",
      { flag: "wx", mode: 0o644 });
    created.push(p.record);
  } catch (e) {
    for (const path of created) rmSync(path, { force: true });
    throw new Error(`governance identity creation failed, nothing kept: ${e.message}`);
  }
  return loadGovernanceState(stateDir);
}

function loadKey(path, label) {
  assertNotSymlink(path, label);
  if (!existsSync(path))
    throw new Error(`${label} missing at ${path}; refusing to remint a ` +
      "replacement identity (fail-closed; run init in a fresh state dir)");
  if (process.platform !== "win32") {
    const mode = lstatSync(path).mode & 0o777;
    if (mode !== 0o600)
      throw new Error(`${label} permissions are ${mode.toString(8)}, ` +
        "expected 600; refusing to trust this identity");
  }
  let privateKey;
  try {
    privateKey = createPrivateKey(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`${label} at ${path} is not a readable key; refusing to replace it`);
  }
  if (privateKey.asymmetricKeyType !== "ed25519")
    throw new Error(`${label} at ${path} is not an Ed25519 key; refusing to trust this identity`);
  return keyMaterial(privateKey);
}

export function loadGovernanceState(stateDir) {
  const p = paths(stateDir);
  assertNotSymlink(p.dir, "governance state directory");
  assertNotSymlink(p.record, "governance record");
  if (!existsSync(p.record))
    throw new Error(`governance record missing at ${p.record}; refusing ` +
      "to remint a replacement identity (fail-closed)");
  const { value: record, errors } =
    parseStrictJson(readFileSync(p.record, "utf8"));
  if (errors.length)
    throw new Error(`governance record is corrupt: ${errors.join("; ")}`);
  const unknown = Object.keys(record ?? {})
    .filter((k) => !RECORD_FIELDS.includes(k));
  if (unknown.length)
    throw new Error(`governance record has unknown fields: ${unknown.join(", ")} (fail-closed)`);
  if (record.version !== 1 || record.kind !== RECORD_KIND ||
      record.algorithm !== "Ed25519" ||
      record.status !== "local-unapproved" ||
      record.approval !== "not-approved" || record.note !== RECORD_NOTE)
    throw new Error("governance record claims an unsupported version/kind/" +
      "status/approval; a local governance identity is never approved");
  const governance = loadKey(p.governanceKey, "governance key");
  const accountRoot = loadKey(p.accountKey, "account root key");
  if (record.identityId !== governance.identityId ||
      record.publicKey !== governance.publicKey ||
      record.accountId !== accountRoot.identityId ||
      record.accountPublicKey !== accountRoot.publicKey)
    throw new Error("governance record does not match the keys on disk; " +
      "refusing to trust this identity");
  return { record, governance, accountRoot };
}

export function buildGovernanceAnnouncement(state, { nowEpoch, ttlSec = 3600 }) {
  if (!Number.isInteger(ttlSec) || ttlSec <= 0 || ttlSec > MAX_TTL_SEC)
    throw new Error(`ttl-sec must be 1..=${MAX_TTL_SEC}`);
  const announcement = {
    version: 1, kind: "33id-peer-identity-announcement",
    algorithm: "Ed25519",
    identityId: state.governance.identityId,
    publicKey: state.governance.publicKey,
    project: GOVERNANCE_PROJECT, subjectKind: GOVERNANCE_SUBJECT,
    status: "local-unapproved", capabilities: ["33id-governance"],
    nonce: nonce(), issuedAt: isoOf(nowEpoch),
    expiresAt: isoOf(nowEpoch + ttlSec),
    issuedAtEpoch: nowEpoch, expiresAtEpoch: nowEpoch + ttlSec,
  };
  announcement.signature =
    state.governance.sign(announcementPayload(announcement));
  announcement.note = ANNOUNCEMENT_NOTE;
  const errors = validateAnnouncement(announcement, { nowEpoch });
  if (errors.length)
    throw new Error(`refusing to emit invalid announcement:\n- ${errors.join("\n- ")}`);
  return announcement;
}

export function buildGovernanceAccountManifest(state, { nowEpoch, ttlSec = 3600 }) {
  const announcement = buildGovernanceAnnouncement(state, { nowEpoch, ttlSec });
  const enrollment = {
    project: GOVERNANCE_PROJECT, subjectKind: GOVERNANCE_SUBJECT,
    identityId: state.governance.identityId,
    publicKey: state.governance.publicKey, announcement,
  };
  const manifest = {
    version: 1, kind: "33id-account-aggregation", algorithm: "Ed25519",
    accountId: state.accountRoot.identityId,
    accountPublicKey: state.accountRoot.publicKey,
    status: "linked-local-only", enrollments: [enrollment],
    nonce: nonce(), issuedAt: isoOf(nowEpoch),
    expiresAt: isoOf(nowEpoch + ttlSec),
    issuedAtEpoch: nowEpoch, expiresAtEpoch: nowEpoch + ttlSec,
  };
  while (manifest.nonce === announcement.nonce) manifest.nonce = nonce();
  enrollment.linkSignature =
    state.governance.sign(accountLinkPayload(manifest, enrollment));
  manifest.signature =
    state.accountRoot.sign(accountAggregationPayload(manifest));
  manifest.note = ACCOUNT_NOTE;
  const errors = validateAccountAggregation(manifest, { nowEpoch });
  if (errors.length)
    throw new Error(`refusing to emit manifest that fails the aggregation checker:\n- ${errors.join("\n- ")}`);
  return manifest;
}

// Holder side: root-signed invite for another project, plus this
// governance identity's holder enrollment consented for the same
// nonce/window (its announcement is issued now and covers the
// invite window by construction).
export function createGovernanceInvite(state, { project, nowEpoch, ttlSec = 1800 }) {
  if (!(project in PROJECT_SUBJECTS))
    throw new Error(`unknown project "${project}" (must be one of ` +
      `${Object.keys(PROJECT_SUBJECTS).join(", ")}; four-project mission scope)`);
  if (project === GOVERNANCE_PROJECT)
    throw new Error("refusing to invite 33ID- from 33ID- (the holder " +
      "enrollment already enrolls the governance identity)");
  if (!Number.isInteger(ttlSec) || ttlSec <= 0 || ttlSec > MAX_TTL_SEC)
    throw new Error(`ttl-sec must be 1..=${MAX_TTL_SEC}`);
  const invite = createEnrollmentInvite({
    accountId: state.accountRoot.identityId,
    accountPublicKey: state.accountRoot.publicKey,
    project, nonce: nonce(),
    issuedAtEpoch: nowEpoch, expiresAtEpoch: nowEpoch + ttlSec,
    sign: state.accountRoot.sign,
  });
  const announcement = buildGovernanceAnnouncement(state, {
    nowEpoch, ttlSec: Math.min(ttlSec + 1800, MAX_TTL_SEC),
  });
  const holderEnrollment = consentEnrollment({
    invite, announcement, sign: state.governance.sign,
  });
  return {
    invite, holderEnrollment, status: "linked-local-only",
    approval: "not-approved",
    note: "Extract the bare invite object for the invited program; keep " +
      "holderEnrollment for countersigning. linked-local-only: not " +
      "approval, not authentication.",
  };
}

// Invited side: only this governance identity may consent, and only
// to a valid invite naming 33ID- with a covering announcement.
export function createGovernanceBundle(state, { invite, announcement, nowEpoch }) {
  if (invite?.project !== GOVERNANCE_PROJECT)
    throw new Error(`invite is for project ${invite?.project}, not ` +
      `${GOVERNANCE_PROJECT}; refusing to consent for another program`);
  if (announcement?.identityId !== state.governance.identityId ||
      announcement?.publicKey !== state.governance.publicKey)
    throw new Error("announcement is not this governance identity; " +
      "refusing to consent for another identity");
  return createEnrollmentBundle({
    invite, announcement, sign: state.governance.sign, nowEpoch,
  });
}

// Holder countersign: the invite must name this local account root;
// the exchange assembler re-validates everything and emits only a
// checker-valid manifest.
export function assembleGovernanceManifest(state,
    { invite, bundle, holderEnrollments, nowEpoch }) {
  if (invite?.accountId !== state.accountRoot.identityId ||
      invite?.accountPublicKey !== state.accountRoot.publicKey)
    throw new Error("invite was not issued by this local account root; " +
      "refusing to countersign another account's enrollment");
  return assembleAccountManifest({
    invite, bundle, holderEnrollments,
    signAccount: state.accountRoot.sign, nowEpoch,
  });
}

// Holder consent: only a manifest of THIS local account root can be
// approved here, and only while it is checker-valid and unexpired.
// The result is holder-approved-local-only (approved = enrolled
// count); it grants no governance authority and is not
// authentication. Approving another account's manifest, an invalid
// manifest, or stacking a second consent all fail closed.
export function approveGovernanceManifest(state,
    { manifest, nowEpoch, ttlSec }) {
  if (manifest?.accountId !== state.accountRoot.identityId ||
      manifest?.accountPublicKey !== state.accountRoot.publicKey)
    throw new Error("manifest was not issued by this local account " +
      "root; refusing to approve another account's enrollments");
  return approveManifest(manifest,
    { sign: state.accountRoot.sign, nowEpoch, ttlSec });
}

function loadStrict(path) {
  const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
  if (errors.length) throw new Error(`${path}: ${errors.join("; ")}`);
  return value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const command = args[0];
  const opts = {};
  for (let i = 1; i < args.length; i += 2) {
    if (!args[i].startsWith("--") || args[i + 1] === undefined) {
      console.error("usage: governance-identity.mjs <init|show|announce|" +
        "account-manifest|invite|bundle|assemble> --state-dir DIR " +
        "[--project P] [--invite F] [--announcement F] [--bundle F] " +
        "[--holder-enrollments F] [--ttl-sec N] [--now-epoch N]");
      process.exit(2);
    }
    opts[args[i].slice(2)] = args[i + 1];
  }
  if (!opts["state-dir"]) {
    console.error("--state-dir DIR is required (keys are never stored in the repository by default)");
    process.exit(2);
  }
  const nowEpoch = opts["now-epoch"] !== undefined
    ? Number(opts["now-epoch"]) : Math.floor(Date.now() / 1000);
  const ttlSec = opts["ttl-sec"] !== undefined
    ? Number(opts["ttl-sec"]) : undefined;
  try {
    if (command === "init") {
      const state = initGovernanceState(opts["state-dir"], { nowEpoch });
      console.log(JSON.stringify(state.record, null, 2));
      console.error("Governance identity created (local-unapproved, " +
        "not-approved; keys 0600, never share them). Enrollment proves " +
        "key possession only and grants no governance authority.");
    } else {
      const state = loadGovernanceState(opts["state-dir"]);
      let out;
      if (command === "show") out = state.record;
      else if (command === "announce")
        out = buildGovernanceAnnouncement(state, { nowEpoch, ttlSec });
      else if (command === "account-manifest") {
        out = buildGovernanceAccountManifest(state, { nowEpoch, ttlSec });
        console.error("Manifest summary: " +
          JSON.stringify(summarizeAccountAggregation(out)));
      } else if (command === "invite") {
        if (!opts.project) throw new Error("invite requires --project PROJECT");
        out = createGovernanceInvite(state,
          { project: opts.project, nowEpoch, ttlSec });
      } else if (command === "bundle") {
        if (!opts.invite || !opts.announcement)
          throw new Error("bundle requires --invite FILE and --announcement FILE");
        out = createGovernanceBundle(state, {
          invite: loadStrict(opts.invite),
          announcement: loadStrict(opts.announcement), nowEpoch,
        });
      } else if (command === "assemble") {
        if (!opts.invite || !opts.bundle || !opts["holder-enrollments"])
          throw new Error("assemble requires --invite, --bundle and --holder-enrollments files");
        out = assembleGovernanceManifest(state, {
          invite: loadStrict(opts.invite),
          bundle: loadStrict(opts.bundle),
          holderEnrollments: loadStrict(opts["holder-enrollments"]),
          nowEpoch,
        });
        console.error("Assembled manifest summary: " +
          JSON.stringify(summarizeAccountAggregation(out)));
      } else if (command === "approve") {
        if (!opts.manifest) throw new Error("approve requires --manifest FILE");
        out = approveGovernanceManifest(state, {
          manifest: loadStrict(opts.manifest), nowEpoch, ttlSec,
        });
        console.error("Holder-approved manifest summary: " +
          JSON.stringify(summarizeAccountAggregation(out)) +
          " (holder-approved-local-only; not third-party approval, " +
          "not authentication)");
      } else {
        console.error(`unknown command: ${command}`);
        process.exit(2);
      }
      console.log(JSON.stringify(out, null, 2));
    }
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
