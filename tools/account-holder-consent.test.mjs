import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  validateAccountAggregation, summarizeAccountAggregation,
  accountLinkPayload, accountAggregationPayload, accountManifestDigest,
  holderConsentPayload, ACCOUNT_NOTE,
} from "./account-aggregation-check.mjs";
import {
  buildHolderConsent, attachHolderConsent, approveManifest,
} from "./account-holder-consent.mjs";
import { identityIdFor } from "./device-approval-check.mjs";
import { announcementPayload, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import {
  initGovernanceState, buildGovernanceAccountManifest,
  approveGovernanceManifest,
} from "./governance-identity.mjs";

const vector = JSON.parse(readFileSync(new URL(
  "../SCHEMAS/test-vectors/account-holder-consent-vector.json",
  import.meta.url), "utf8"));
const NOW = vector.nowEpoch;
const approved = vector.validManifest;
const clone = (v) => JSON.parse(JSON.stringify(v));
const has = (errors, s) => errors.some((e) => e.includes(s));
const iso = (e) => new Date(e * 1000).toISOString().replace(".000Z", "Z");

const mkKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" })
    .subarray(-32).toString("base64url");
  return { publicKey: pub, identityId: identityIdFor(pub),
    sign: (p) => sign(null, Buffer.from(p), privateKey).toString("base64url") };
};

// Fresh two-program manifest + its account root key.
function freshManifest() {
  const issued = NOW - 60, expires = issued + 3600;
  const account = mkKey();
  const keys = { AWENET: mkKey(), AWEOS: mkKey() };
  const manifest = {
    version: 1, kind: "33id-account-aggregation", algorithm: "Ed25519",
    accountId: account.identityId, accountPublicKey: account.publicKey,
    status: "linked-local-only",
    enrollments: Object.entries(keys).map(([project, k]) => {
      const a = {
        version: 1, kind: "33id-peer-identity-announcement",
        algorithm: "Ed25519", identityId: k.identityId,
        publicKey: k.publicKey, project,
        subjectKind: PROJECT_SUBJECTS[project],
        status: "local-unapproved", capabilities: [],
        nonce: randomBytes(32).toString("base64url"),
        issuedAt: iso(issued), expiresAt: iso(expires),
        issuedAtEpoch: issued, expiresAtEpoch: expires,
      };
      a.signature = k.sign(announcementPayload(a));
      return { project, subjectKind: a.subjectKind,
        identityId: k.identityId, publicKey: k.publicKey, announcement: a };
    }),
    nonce: randomBytes(32).toString("base64url"),
    issuedAt: iso(issued), expiresAt: iso(expires),
    issuedAtEpoch: issued, expiresAtEpoch: expires,
  };
  for (const e of manifest.enrollments)
    e.linkSignature = keys[e.project].sign(accountLinkPayload(manifest, e));
  manifest.signature = account.sign(accountAggregationPayload(manifest));
  manifest.note = ACCOUNT_NOTE;
  return { account, manifest };
}

test("fixture: holder consent makes approved 4, still not authenticated", () => {
  assert.deepEqual(validateAccountAggregation(approved, { nowEpoch: NOW }), []);
  const s = summarizeAccountAggregation(approved);
  assert.equal(s.approved, 4);
  assert.deepEqual(s.approvedProjects,
    ["AWENET", "AWEOS", "AWE_OS_Cellkernel", "33ID-"]);
  assert.match(s.holderApproval, /holder-approved-local-only/);
  assert.equal(s.status, "linked-local-only");
  assert.equal(s.authenticated, false);
  assert.equal(approved.holderConsent.manifestDigest,
    accountManifestDigest(approved));
  // Stripping the consent returns to honest approved 0.
  const plain = clone(approved);
  delete plain.holderConsent;
  plain.note = ACCOUNT_NOTE;
  assert.deepEqual(validateAccountAggregation(plain, { nowEpoch: NOW }), []);
  assert.equal(summarizeAccountAggregation(plain).approved, 0);
});

test("fresh round trip: approved counts enrolled projects only", () => {
  const { account, manifest } = freshManifest();
  assert.equal(summarizeAccountAggregation(manifest).approved, 0);
  const out = approveManifest(manifest,
    { sign: account.sign, nowEpoch: NOW, ttlSec: 600 });
  assert.deepEqual(validateAccountAggregation(out, { nowEpoch: NOW }), []);
  const s = summarizeAccountAggregation(out);
  assert.equal(s.approved, 2);
  assert.deepEqual(s.missingProjects, ["AWE_OS_Cellkernel", "33ID-"]);
  assert.equal(s.authenticated, false);
});

test("forged / non-root holder signature fails closed", () => {
  const { manifest } = freshManifest();
  const stranger = mkKey();
  assert.throws(() => approveManifest(manifest,
    { sign: stranger.sign, nowEpoch: NOW }), /holderConsent/);
  const m = clone(approved);
  m.holderConsent.signature = stranger.sign(holderConsentPayload(m.holderConsent));
  const errors = validateAccountAggregation(m, { nowEpoch: NOW });
  assert.ok(has(errors, "holderConsent signature verification failed"),
    errors.join("; "));
  const unsigned = clone(approved);
  delete unsigned.holderConsent.signature;
  assert.ok(has(validateAccountAggregation(unsigned, { nowEpoch: NOW }),
    "holderConsent signature is missing"));
});

test("expired / not-yet-valid consent fails closed while manifest lives", () => {
  const atExpiry = validateAccountAggregation(approved,
    { nowEpoch: approved.holderConsent.expiresAtEpoch });
  assert.ok(has(atExpiry, "holderConsent has expired"), atExpiry.join("; "));
  assert.ok(approved.holderConsent.expiresAtEpoch < approved.expiresAtEpoch);
  const { account, manifest } = freshManifest();
  const consent = buildHolderConsent(manifest, { nowEpoch: NOW + 300, ttlSec: 60 });
  consent.signature = account.sign(holderConsentPayload(consent));
  const future = attachHolderConsent(manifest, consent, { nowEpoch: NOW + 300 });
  const errors = validateAccountAggregation(future, { nowEpoch: NOW });
  assert.ok(has(errors, "holderConsent is not yet valid"), errors.join("; "));
});

test("transplanted consent / post-consent tampering fails closed", () => {
  const { account, manifest } = freshManifest();
  const out = approveManifest(manifest, { sign: account.sign, nowEpoch: NOW });
  // Same consent on a different manifest of the same account.
  const other = freshManifest();
  const transplanted = { ...other.manifest, holderConsent: out.holderConsent,
    note: out.note };
  // Point it at the same account fields so only binding can catch it.
  transplanted.accountId = manifest.accountId;
  transplanted.accountPublicKey = manifest.accountPublicKey;
  const errors = validateAccountAggregation(transplanted, { nowEpoch: NOW });
  assert.ok(has(errors, "manifestDigest mismatch") ||
    has(errors, "manifestNonce does not match"), errors.join("; "));
  // Tampering with an enrollment after consent breaks the digest.
  const tampered = clone(out);
  tampered.enrollments[0].announcement.capabilities = ["awenet.admin"];
  const errors2 = validateAccountAggregation(tampered, { nowEpoch: NOW });
  assert.ok(has(errors2, "manifestDigest mismatch"), errors2.join("; "));
  // Digest edited to a well-formed but wrong value.
  const wrongDigest = clone(out);
  wrongDigest.holderConsent.manifestDigest =
    randomBytes(32).toString("base64url");
  assert.ok(has(validateAccountAggregation(wrongDigest, { nowEpoch: NOW }),
    "manifestDigest mismatch"));
});

test("scope/status upgrade, partial approval, unknown field fail closed", () => {
  for (const [field, value, needle] of [
    ["scope", "approve-account-remotely", "holderConsent.scope must be"],
    ["status", "approved", "holderConsent.status must be"],
    ["status", "approved-local-only", "holderConsent.status must be"],
  ]) {
    const m = clone(approved);
    m.holderConsent[field] = value;
    assert.ok(has(validateAccountAggregation(m, { nowEpoch: NOW }), needle),
      `${field}=${value}`);
  }
  const partial = clone(approved);
  partial.holderConsent.approvedProjects = ["AWENET"];
  assert.ok(has(validateAccountAggregation(partial, { nowEpoch: NOW }),
    "approvedProjects must be exactly"));
  const extra = clone(approved);
  extra.holderConsent.approvedBy = "governance";
  assert.ok(has(validateAccountAggregation(extra, { nowEpoch: NOW }),
    "holderConsent: unknown field: approvedBy"));
  const freeNote = clone(approved);
  freeNote.holderConsent.note = "Approved by governance.";
  assert.ok(has(validateAccountAggregation(freeNote, { nowEpoch: NOW }),
    "holderConsent note must be the canonical"));
  const staleNote = clone(approved);
  staleNote.note = ACCOUNT_NOTE; // claims no party approved: now false
  assert.ok(has(validateAccountAggregation(staleNote, { nowEpoch: NOW }),
    "note must be the canonical disclaimer"));
});

test("consent window/nonce rules: outlive, predate, reuse fail closed", () => {
  const { account, manifest } = freshManifest();
  // Re-signed by the real root, so only the window rule can catch it.
  const outliving = buildHolderConsent(manifest, { nowEpoch: NOW, ttlSec: 60 });
  outliving.expiresAtEpoch = manifest.expiresAtEpoch + 60;
  outliving.expiresAt = iso(outliving.expiresAtEpoch);
  outliving.signature = account.sign(holderConsentPayload(outliving));
  const m1 = { ...manifest, holderConsent: outliving, note: approved.note };
  assert.ok(has(validateAccountAggregation(m1, { nowEpoch: NOW }),
    "holderConsent outlives the manifest"));
  const predating = buildHolderConsent(manifest, { nowEpoch: NOW, ttlSec: 60 });
  predating.issuedAtEpoch = manifest.issuedAtEpoch - 60;
  predating.issuedAt = iso(predating.issuedAtEpoch);
  predating.signature = account.sign(holderConsentPayload(predating));
  const m2 = { ...manifest, holderConsent: predating, note: approved.note };
  assert.ok(has(validateAccountAggregation(m2, { nowEpoch: NOW }),
    "holderConsent predates the manifest"));
  assert.throws(() => buildHolderConsent(manifest,
    { nowEpoch: NOW, nonce: manifest.nonce }), /nonce reuse/);
  const reused = buildHolderConsent(manifest, { nowEpoch: NOW, ttlSec: 60 });
  reused.nonce = manifest.enrollments[0].announcement.nonce;
  reused.signature = account.sign(holderConsentPayload(reused));
  const m3 = { ...manifest, holderConsent: reused, note: approved.note };
  assert.ok(has(validateAccountAggregation(m3, { nowEpoch: NOW }),
    "holderConsent nonce reuse"));
});

test("producer refuses invalid/already-approved/outliving approval", () => {
  const { account, manifest } = freshManifest();
  const forged = clone(manifest);
  forged.status = "approved";
  assert.throws(() => approveManifest(forged,
    { sign: account.sign, nowEpoch: NOW }), /refusing to approve/);
  assert.throws(() => approveManifest(manifest,
    { sign: account.sign, nowEpoch: manifest.expiresAtEpoch }),
    /refusing to approve/);
  const out = approveManifest(manifest, { sign: account.sign, nowEpoch: NOW });
  assert.throws(() => approveManifest(out,
    { sign: account.sign, nowEpoch: NOW }), /already carries a holderConsent/);
  assert.throws(() => approveManifest(manifest,
    { sign: account.sign, nowEpoch: NOW, ttlSec: 999999 }), /ttl-sec/);
  assert.throws(() => attachHolderConsent(out, out.holderConsent,
    { nowEpoch: NOW }), /already carries/);
});

test("governance producer: approve own manifest, refuse another account", () => {
  const dir = mkdtempSync(join(tmpdir(), "33id-holder-consent-"));
  try {
    const state = initGovernanceState(dir, { nowEpoch: NOW });
    const manifest = buildGovernanceAccountManifest(state, { nowEpoch: NOW });
    const out = approveGovernanceManifest(state,
      { manifest, nowEpoch: NOW, ttlSec: 600 });
    assert.deepEqual(validateAccountAggregation(out, { nowEpoch: NOW }), []);
    const s = summarizeAccountAggregation(out);
    assert.equal(s.approved, 1);
    assert.deepEqual(s.approvedProjects, ["33ID-"]);
    assert.equal(s.authenticated, false);
    const { manifest: foreign } = freshManifest();
    assert.throws(() => approveGovernanceManifest(state,
      { manifest: foreign, nowEpoch: NOW }),
      /refusing to approve another account/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("CLI: payload -> external sign -> attach -> check; forged attach fails", () => {
  const dir = mkdtempSync(join(tmpdir(), "33id-holder-consent-cli-"));
  const tool = new URL("./account-holder-consent.mjs", import.meta.url).pathname;
  try {
    const { account, manifest } = freshManifest();
    const manifestPath = join(dir, "manifest.json");
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const { payload, holderConsent } = JSON.parse(execFileSync(
      process.execPath,
      [tool, "payload", manifestPath, "--now-epoch", String(NOW),
        "--ttl-sec", "600"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
    holderConsent.signature = account.sign(payload);
    const consentPath = join(dir, "consent.json");
    writeFileSync(consentPath, JSON.stringify(holderConsent));
    const out = JSON.parse(execFileSync(process.execPath,
      [tool, "attach", manifestPath, consentPath,
        "--now-epoch", String(NOW)],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
    assert.equal(summarizeAccountAggregation(out).approved, 2);
    const summary = JSON.parse(execFileSync(process.execPath,
      [tool, "check", manifestPath, "--now-epoch", String(NOW)],
      { encoding: "utf8" }));
    assert.equal(summary.approved, 0);
    // A consent signed by a stranger is refused at attach, nothing emitted.
    holderConsent.signature = mkKey().sign(payload);
    writeFileSync(consentPath, JSON.stringify(holderConsent));
    assert.throws(() => execFileSync(process.execPath,
      [tool, "attach", manifestPath, consentPath,
        "--now-epoch", String(NOW)],
      { encoding: "utf8", stdio: "pipe" }), /holderConsent/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
