import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  validateEnrollmentInvite, validateEnrollmentBundle,
  createEnrollmentInvite, createEnrollmentBundle, consentEnrollment,
  assembleAccountManifest, assembleUnsignedManifest,
  enrollmentInvitePayload, INVITE_NOTE, BUNDLE_NOTE,
} from "./account-enrollment-exchange.mjs";
import {
  validateAccountAggregation, summarizeAccountAggregation,
  accountAggregationPayload,
} from "./account-aggregation-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";
import { announcementPayload, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";

// Real-producer fixture: AWENET core logic signed the invite + holder
// enrollment, the real AWEOS producer emitted the announcement and its
// device key signed the bundle consent (see the vectors description).
// Two programs enrolled in ONE manifest; Cellkernel/33ID- missing.
const vectors = JSON.parse(readFileSync(new URL(
  "../SCHEMAS/test-vectors/account-enrollment-exchange-vectors.json",
  import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };
const { invite, bundle, holderEnrollments, validManifest } = vectors;
const clone = (v) => JSON.parse(JSON.stringify(v));
const has = (errors, s) => errors.some((e) => e.includes(s));

test("fixture invite and bundle validate (real producer signatures)", () => {
  assert.deepEqual(validateEnrollmentInvite(invite, now), []);
  assert.deepEqual(validateEnrollmentBundle(bundle, invite, now), []);
  assert.equal(invite.note, INVITE_NOTE);
  assert.equal(bundle.note, BUNDLE_NOTE);
  assert.equal(invite.project, "AWEOS");
  assert.equal(bundle.enrollment.announcement.capabilities[0], "aweos-device");
  assert.equal(holderEnrollments[0].announcement.capabilities[0], "relay");
});

test("fixture manifest: AWENET + AWEOS in one manifest, honest summary", () => {
  assert.deepEqual(validateAccountAggregation(validManifest, now), []);
  const s = summarizeAccountAggregation(validManifest);
  assert.deepEqual(s.enrolledProjects, ["AWENET", "AWEOS"]);
  assert.deepEqual(s.missingProjects, ["AWE_OS_Cellkernel", "33ID-"]);
  assert.equal(s.status, "linked-local-only");
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  // The bundle enrollment and holder enrollment are verbatim in the
  // manifest; the manifest nonce/window are the invite's.
  assert.deepEqual(validManifest.enrollments[0], holderEnrollments[0]);
  assert.deepEqual(validManifest.enrollments[1], bundle.enrollment);
  assert.equal(validManifest.nonce, invite.nonce);
  assert.equal(validManifest.accountId, invite.accountId);
});

test("expired invite/bundle/manifest fail closed", () => {
  const atExpiry = { nowEpoch: invite.expiresAtEpoch };
  assert.ok(has(validateEnrollmentInvite(invite, atExpiry), "invite has expired"));
  assert.ok(has(validateEnrollmentBundle(bundle, invite, atExpiry), "expired"));
  assert.ok(has(validateAccountAggregation(validManifest, atExpiry),
    "manifest has expired"));
  const before = { nowEpoch: invite.issuedAtEpoch - 1 };
  assert.ok(has(validateEnrollmentInvite(invite, before), "not yet valid"));
});

test("tampered second enrollment is rejected at bundle and manifest level", () => {
  // Flip the AWEOS consent signature.
  const b = clone(bundle);
  b.enrollment.linkSignature =
    (b.enrollment.linkSignature[0] === "A" ? "B" : "A") +
    b.enrollment.linkSignature.slice(1);
  assert.ok(has(validateEnrollmentBundle(b, invite, now),
    "did not consent"));
  // Tamper with the AWEOS announcement capabilities after signing.
  const b2 = clone(bundle);
  b2.enrollment.announcement.capabilities = ["aweos-device", "aweos.admin"];
  assert.ok(validateEnrollmentBundle(b2, invite, now).length > 0);
  // Same tampering inside the assembled manifest breaks signatures.
  const m = clone(validManifest);
  m.enrollments[1].announcement.capabilities = ["aweos.admin"];
  assert.ok(validateAccountAggregation(m, now).length > 0);
  const m2 = clone(validManifest);
  m2.enrollments[1].linkSignature = b.enrollment.linkSignature;
  assert.ok(has(validateAccountAggregation(m2, now), "did not consent"));
});

test("missing second-enrollment pieces fail closed", () => {
  const noConsent = clone(bundle);
  delete noConsent.enrollment.linkSignature;
  assert.ok(has(validateEnrollmentBundle(noConsent, invite, now),
    "linkSignature is missing"));
  const noAnnouncement = clone(bundle);
  delete noAnnouncement.enrollment.announcement;
  assert.ok(has(validateEnrollmentBundle(noAnnouncement, invite, now),
    "summary-only"));
  const noEnrollment = clone(bundle);
  delete noEnrollment.enrollment;
  assert.ok(validateEnrollmentBundle(noEnrollment, invite, now).length > 0);
  const unsignedInvite = clone(invite);
  delete unsignedInvite.signature;
  assert.ok(has(validateEnrollmentInvite(unsignedInvite, now),
    "signature is missing"));
});

test("bundle answering a different invite/account/project is rejected", () => {
  for (const mutate of [
    (b) => { b.accountId = holderEnrollments[0].identityId; },
    (b) => { b.inviteNonce = holderEnrollments[0].announcement.nonce; },
    (b) => { b.project = "AWENET"; },
    (b) => { b.expiresAtEpoch += 60; },
  ]) {
    const b = clone(bundle); mutate(b);
    assert.ok(has(validateEnrollmentBundle(b, invite, now),
      "does not match the invite"));
  }
});

test("forged invite status/claims and unknown fields fail closed", () => {
  for (const status of ["approved", "authenticated"]) {
    const i = clone(invite); i.status = status;
    assert.ok(has(validateEnrollmentInvite(i, now), "status must be"));
    const b = clone(bundle); b.status = status;
    assert.ok(has(validateEnrollmentBundle(b, invite, now), "status must be"));
  }
  const i = clone(invite); i.approvedCount = 1;
  assert.ok(has(validateEnrollmentInvite(i, now), "unknown field: approvedCount"));
  const b = clone(bundle); b.enrollment.approved = true;
  assert.ok(has(validateEnrollmentBundle(b, invite, now), "unknown field: approved"));
  const i2 = clone(invite); i2.note = "Approved by governance.";
  assert.ok(has(validateEnrollmentInvite(i2, now), "canonical"));
});

// Fresh-key round trip through the reference implementation: holder
// invites, second program consents, holder countersigns. Also pins
// the refusal paths a producer adoption must preserve.
const mkKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" })
    .subarray(-32).toString("base64url");
  return { privateKey, publicKey: pub, identityId: identityIdFor(pub),
    sign: (p) => sign(null, Buffer.from(p), privateKey).toString("base64url") };
};
const iso = (e) => new Date(e * 1000).toISOString().replace(".000Z", "Z");
const mkAnnouncement = (key, project, issued, expires) => {
  const a = {
    version: 1, kind: "33id-peer-identity-announcement", algorithm: "Ed25519",
    identityId: key.identityId, publicKey: key.publicKey, project,
    subjectKind: PROJECT_SUBJECTS[project], status: "local-unapproved",
    capabilities: [], nonce: randomBytes(32).toString("base64url"),
    issuedAt: iso(issued), expiresAt: iso(expires),
    issuedAtEpoch: issued, expiresAtEpoch: expires,
  };
  a.signature = key.sign(announcementPayload(a));
  return a;
};

test("fresh-key exchange round trip assembles a checker-valid manifest", () => {
  const issued = vectors.nowEpoch, expires = issued + 1800;
  const root = mkKey(), awenet = mkKey(), aweos = mkKey();
  const inv = createEnrollmentInvite({
    accountId: root.identityId, accountPublicKey: root.publicKey,
    project: "AWEOS", nonce: randomBytes(32).toString("base64url"),
    issuedAtEpoch: issued, expiresAtEpoch: expires, sign: root.sign });
  assert.deepEqual(validateEnrollmentInvite(inv, { nowEpoch: issued }), []);
  const holder = [consentEnrollment({ invite: inv,
    announcement: mkAnnouncement(awenet, "AWENET", issued - 60, expires + 600),
    sign: awenet.sign })];
  const bun = createEnrollmentBundle({ invite: inv,
    announcement: mkAnnouncement(aweos, "AWEOS", issued - 30, expires + 600),
    sign: aweos.sign, nowEpoch: issued + 1 });
  const manifest = assembleAccountManifest({ invite: inv, bundle: bun,
    holderEnrollments: holder, signAccount: root.sign, nowEpoch: issued + 2 });
  assert.deepEqual(validateAccountAggregation(manifest, { nowEpoch: issued + 2 }), []);
  const s = summarizeAccountAggregation(manifest);
  assert.deepEqual(s.enrolledProjects, ["AWENET", "AWEOS"]);
  assert.deepEqual(s.missingProjects, ["AWE_OS_Cellkernel", "33ID-"]);
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  // Unsigned assembly is exactly what the root countersigns.
  const unsigned = assembleUnsignedManifest({ invite: inv, bundle: bun,
    holderEnrollments: holder, nowEpoch: issued + 2 });
  assert.equal(root.sign(accountAggregationPayload(unsigned)), manifest.signature);
});

test("exchange refusals: forged invite, wrong project, duplicate, bad countersign", () => {
  const issued = vectors.nowEpoch, expires = issued + 1800;
  const root = mkKey(), awenet = mkKey(), aweos = mkKey(), impostor = mkKey();
  const inv = createEnrollmentInvite({
    accountId: root.identityId, accountPublicKey: root.publicKey,
    project: "AWEOS", nonce: randomBytes(32).toString("base64url"),
    issuedAtEpoch: issued, expiresAtEpoch: expires, sign: root.sign });
  const aweosAnn = () => mkAnnouncement(aweos, "AWEOS", issued - 30, expires + 600);
  // Invite signed by a key that is not the account root: no consent.
  const forged = clone(inv);
  forged.signature = impostor.sign(enrollmentInvitePayload(forged));
  assert.ok(has(validateEnrollmentInvite(forged, { nowEpoch: issued }),
    "account root did not issue"));
  assert.throws(() => createEnrollmentBundle({ invite: forged,
    announcement: aweosAnn(), sign: aweos.sign, nowEpoch: issued }),
    /refusing to consent/);
  // Announcement for a different project than invited.
  assert.throws(() => createEnrollmentBundle({ invite: inv,
    announcement: mkAnnouncement(awenet, "AWENET", issued - 30, expires + 600),
    sign: awenet.sign, nowEpoch: issued }), /invited project/);
  // Announcement that does not cover the invite window.
  assert.throws(() => createEnrollmentBundle({ invite: inv,
    announcement: mkAnnouncement(aweos, "AWEOS", issued + 10, expires + 600),
    sign: aweos.sign, nowEpoch: issued + 20 }), /refusing to emit invalid bundle/);
  assert.throws(() => createEnrollmentBundle({ invite: inv,
    announcement: mkAnnouncement(aweos, "AWEOS", issued - 30, expires - 60),
    sign: aweos.sign, nowEpoch: issued }), /refusing to emit invalid bundle/);
  // Expired invite gets no consent.
  assert.throws(() => createEnrollmentBundle({ invite: inv,
    announcement: aweosAnn(), sign: aweos.sign, nowEpoch: expires }),
    /refusing to consent/);
  const bun = createEnrollmentBundle({ invite: inv, announcement: aweosAnn(),
    sign: aweos.sign, nowEpoch: issued });
  // Holder enrollment for the invited project duplicates the bundle.
  const dupHolder = [consentEnrollment({ invite: inv,
    announcement: aweosAnn(), sign: aweos.sign })];
  assert.throws(() => assembleAccountManifest({ invite: inv, bundle: bun,
    holderEnrollments: dupHolder, signAccount: root.sign, nowEpoch: issued }),
    /duplicate enrollment/);
  // Countersignature by a non-root key never emits a manifest.
  const holder = [consentEnrollment({ invite: inv,
    announcement: mkAnnouncement(awenet, "AWENET", issued - 60, expires + 600),
    sign: awenet.sign })];
  assert.throws(() => assembleAccountManifest({ invite: inv, bundle: bun,
    holderEnrollments: holder, signAccount: impostor.sign, nowEpoch: issued }),
    /fails the aggregation checker/);
  // Holder enrollment consented for a different window (stale copy
  // from a single-program manifest) fails the final checker.
  const staleInvite = { ...inv, nonce: randomBytes(32).toString("base64url") };
  const staleHolder = [consentEnrollment({ invite: staleInvite,
    announcement: mkAnnouncement(awenet, "AWENET", issued - 60, expires + 600),
    sign: awenet.sign })];
  assert.throws(() => assembleAccountManifest({ invite: inv, bundle: bun,
    holderEnrollments: staleHolder, signAccount: root.sign, nowEpoch: issued }),
    /fails the aggregation checker/);
});
