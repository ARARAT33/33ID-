import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  initGovernanceState, loadGovernanceState,
  buildGovernanceAnnouncement, buildGovernanceAccountManifest,
  createGovernanceInvite, createGovernanceBundle,
  assembleGovernanceManifest,
} from "./governance-identity.mjs";
import { validateAnnouncement, announcementPayload, PROJECT_SUBJECTS }
  from "./peer-identity-check.mjs";
import {
  validateAccountAggregation, summarizeAccountAggregation,
} from "./account-aggregation-check.mjs";
import {
  validateEnrollmentInvite, validateEnrollmentBundle,
  createEnrollmentInvite, createEnrollmentBundle,
} from "./account-enrollment-exchange.mjs";
import { identityIdFor } from "./device-approval-check.mjs";

const NOW = 1_800_000_000;
const tmp = () => mkdtempSync(join(tmpdir(), "33id-governance-"));
const iso = (e) => new Date(e * 1000).toISOString().replace(".000Z", "Z");

const mkKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "der", type: "spki" })
    .subarray(-32).toString("base64url");
  return { publicKey: pub, identityId: identityIdFor(pub),
    sign: (p) => sign(null, Buffer.from(p), privateKey).toString("base64url") };
};
const mkAnnouncement = (key, project, issued, expires) => {
  const a = {
    version: 1, kind: "33id-peer-identity-announcement",
    algorithm: "Ed25519", identityId: key.identityId,
    publicKey: key.publicKey, project,
    subjectKind: PROJECT_SUBJECTS[project], status: "local-unapproved",
    capabilities: [], nonce: randomBytes(32).toString("base64url"),
    issuedAt: iso(issued), expiresAt: iso(expires),
    issuedAtEpoch: issued, expiresAtEpoch: expires,
  };
  a.signature = key.sign(announcementPayload(a));
  return a;
};

test("init creates 0600 keys + honest record; announce/manifest validate", () => {
  const dir = tmp();
  try {
    const state = initGovernanceState(dir, { nowEpoch: NOW });
    assert.equal(state.record.status, "local-unapproved");
    assert.equal(state.record.approval, "not-approved");
    assert.notEqual(state.record.identityId, state.record.accountId);
    if (process.platform !== "win32") {
      for (const f of ["governance.key.pem", "account-root.key.pem"])
        assert.equal(statSync(join(dir, f)).mode & 0o777, 0o600, f);
    }
    assert.ok(!JSON.stringify(state.record).includes("PRIVATE KEY"));
    const ann = buildGovernanceAnnouncement(state, { nowEpoch: NOW });
    assert.deepEqual(validateAnnouncement(ann, { nowEpoch: NOW }), []);
    assert.equal(ann.project, "33ID-");
    assert.equal(ann.subjectKind, "33id-governance");
    const manifest = buildGovernanceAccountManifest(state, { nowEpoch: NOW });
    assert.deepEqual(validateAccountAggregation(manifest, { nowEpoch: NOW }), []);
    const s = summarizeAccountAggregation(manifest);
    assert.deepEqual(s.enrolledProjects, ["33ID-"]);
    assert.deepEqual(s.missingProjects,
      ["AWENET", "AWEOS", "AWE_OS_Cellkernel"]);
    assert.equal(s.status, "linked-local-only");
    assert.equal(s.approved, 0);
    assert.equal(s.authenticated, false);
    // Reloading yields the same identities (no silent remint).
    const again = loadGovernanceState(dir);
    assert.equal(again.governance.identityId, state.governance.identityId);
    assert.equal(again.accountRoot.identityId, state.accountRoot.identityId);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("init twice, approval-claiming record, loosened key all fail closed", () => {
  const dir = tmp();
  try {
    initGovernanceState(dir, { nowEpoch: NOW });
    assert.throws(() => initGovernanceState(dir, { nowEpoch: NOW }),
      /refusing to overwrite or remint/);
    const recordPath = join(dir, "governance-identity.json");
    const record = JSON.parse(readFileSync(recordPath, "utf8"));
    writeFileSync(recordPath,
      JSON.stringify({ ...record, approval: "approved" }));
    assert.throws(() => loadGovernanceState(dir), /never approved/);
    writeFileSync(recordPath, JSON.stringify(record));
    if (process.platform !== "win32") {
      chmodSync(join(dir, "governance.key.pem"), 0o644);
      assert.throws(() => loadGovernanceState(dir), /expected 600/);
      chmodSync(join(dir, "governance.key.pem"), 0o600);
    }
    rmSync(join(dir, "account-root.key.pem"));
    assert.throws(() => loadGovernanceState(dir), /refusing to remint/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("holder invite + invited bundle + countersign: AWEOS and 33ID- in one manifest", () => {
  const dir = tmp();
  try {
    const state = initGovernanceState(dir, { nowEpoch: NOW });
    const { invite, holderEnrollment } = createGovernanceInvite(state,
      { project: "AWEOS", nowEpoch: NOW });
    assert.deepEqual(validateEnrollmentInvite(invite, { nowEpoch: NOW }), []);
    assert.equal(holderEnrollment.project, "33ID-");
    // The invited AWEOS device bundles with its covering announcement.
    const aweos = mkKey();
    const bundle = createEnrollmentBundle({
      invite,
      announcement: mkAnnouncement(aweos, "AWEOS", NOW - 60, NOW + 3600),
      sign: aweos.sign, nowEpoch: NOW + 1,
    });
    assert.deepEqual(
      validateEnrollmentBundle(bundle, invite, { nowEpoch: NOW + 1 }), []);
    const manifest = assembleGovernanceManifest(state, {
      invite, bundle, holderEnrollments: [holderEnrollment],
      nowEpoch: NOW + 2,
    });
    assert.deepEqual(
      validateAccountAggregation(manifest, { nowEpoch: NOW + 2 }), []);
    const s = summarizeAccountAggregation(manifest);
    assert.deepEqual(s.enrolledProjects, ["AWEOS", "33ID-"]);
    assert.deepEqual(s.missingProjects, ["AWENET", "AWE_OS_Cellkernel"]);
    assert.equal(s.approved, 0);
    assert.equal(s.authenticated, false);
    // Inviting itself or an out-of-scope project is refused.
    assert.throws(() => createGovernanceInvite(state,
      { project: "33ID-", nowEpoch: NOW }), /refusing to invite 33ID-/);
    assert.throws(() => createGovernanceInvite(state,
      { project: "AWESearch", nowEpoch: NOW }), /unknown project/);
    // Countersigning another root's invite is refused.
    const other = mkKey();
    const foreign = createEnrollmentInvite({
      accountId: other.identityId, accountPublicKey: other.publicKey,
      project: "AWEOS", nonce: randomBytes(32).toString("base64url"),
      issuedAtEpoch: NOW, expiresAtEpoch: NOW + 1800, sign: other.sign,
    });
    assert.throws(() => assembleGovernanceManifest(state, {
      invite: foreign, bundle, holderEnrollments: [holderEnrollment],
      nowEpoch: NOW + 2,
    }), /not issued by this local account root/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("invited side: governance bundles only for its own invite/announcement", () => {
  const dir = tmp();
  try {
    const state = initGovernanceState(dir, { nowEpoch: NOW });
    const ann = buildGovernanceAnnouncement(state,
      { nowEpoch: NOW - 60, ttlSec: 7200 });
    const root = mkKey();
    const invite = createEnrollmentInvite({
      accountId: root.identityId, accountPublicKey: root.publicKey,
      project: "33ID-", nonce: randomBytes(32).toString("base64url"),
      issuedAtEpoch: NOW, expiresAtEpoch: NOW + 1800, sign: root.sign,
    });
    const bundle = createGovernanceBundle(state,
      { invite, announcement: ann, nowEpoch: NOW + 1 });
    assert.deepEqual(
      validateEnrollmentBundle(bundle, invite, { nowEpoch: NOW + 1 }), []);
    assert.equal(bundle.enrollment.identityId, state.governance.identityId);
    // Wrong-project invite and another identity's announcement refuse.
    const wrong = createEnrollmentInvite({
      accountId: root.identityId, accountPublicKey: root.publicKey,
      project: "AWENET", nonce: randomBytes(32).toString("base64url"),
      issuedAtEpoch: NOW, expiresAtEpoch: NOW + 1800, sign: root.sign,
    });
    assert.throws(() => createGovernanceBundle(state,
      { invite: wrong, announcement: ann, nowEpoch: NOW + 1 }),
      /refusing to consent for another program/);
    const stranger = mkKey();
    assert.throws(() => createGovernanceBundle(state, {
      invite,
      announcement: mkAnnouncement(stranger, "33ID-", NOW - 60, NOW + 3600),
      nowEpoch: NOW + 1,
    }), /not this governance identity/);
    // Forged invite signature gets no consent.
    const forged = { ...invite, signature: stranger.sign("forged") };
    assert.throws(() => createGovernanceBundle(state,
      { invite: forged, announcement: ann, nowEpoch: NOW + 1 }),
      /refusing to consent/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("CLI: init/announce/invite round trip, state-dir required", () => {
  const dir = tmp();
  const tool = new URL("./governance-identity.mjs", import.meta.url).pathname;
  try {
    assert.throws(() => execFileSync(process.execPath,
      [tool, "announce"], { encoding: "utf8", stdio: "pipe" }));
    execFileSync(process.execPath,
      [tool, "init", "--state-dir", dir], { encoding: "utf8", stdio: "pipe" });
    const ann = JSON.parse(execFileSync(process.execPath,
      [tool, "announce", "--state-dir", dir], { encoding: "utf8" }));
    assert.equal(ann.project, "33ID-");
    assert.equal(ann.status, "local-unapproved");
    const wrapper = JSON.parse(execFileSync(process.execPath,
      [tool, "invite", "--state-dir", dir, "--project", "AWENET"],
      { encoding: "utf8" }));
    assert.equal(wrapper.invite.project, "AWENET");
    assert.equal(wrapper.holderEnrollment.project, "33ID-");
    assert.equal(wrapper.approval, "not-approved");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
