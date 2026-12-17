import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  validateAccountAggregation, summarizeAccountAggregation,
  accountLinkPayload, accountAggregationPayload, ACCOUNT_NOTE,
} from "./account-aggregation-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";
import { announcementPayload, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/account-aggregation-vectors.json", import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };
const valid = vectors.validManifest;
const clone = (v) => JSON.parse(JSON.stringify(v));
const has = (errors, s) => errors.some((e) => e.includes(s));

test("valid fixture passes (real account + peer + device signatures)", () => {
  assert.deepEqual(validateAccountAggregation(valid, now), []);
});
test("summary is honest: enrolled vs missing, approved 0, not authenticated", () => {
  const s = summarizeAccountAggregation(valid);
  assert.deepEqual(s.enrolledProjects, ["AWENET", "AWEOS"]);
  assert.deepEqual(s.missingProjects, ["AWE_OS_Cellkernel", "33ID-"]);
  assert.equal(s.status, "linked-local-only");
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  assert.match(s.deviceApproval, /approved-local-only/);
});
test("expiry is fail-closed at exactly expiresAtEpoch", () => {
  const errors = validateAccountAggregation(valid, { nowEpoch: valid.expiresAtEpoch });
  assert.ok(has(errors, "manifest has expired"), errors.join("; "));
});
test("unknown project fails closed", () => {
  const m = clone(valid);
  m.enrollments[0].project = "AWEGAME";
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "unknown project"), errors.join("; "));
});
test("duplicate enrollment for one project fails closed", () => {
  const m = clone(valid);
  m.enrollments.push(clone(valid.enrollments[0]));
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "duplicate enrollment"), errors.join("; "));
});
test("out-of-order enrollments fail closed", () => {
  const m = clone(valid);
  m.enrollments.reverse();
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "canonical project order"), errors.join("; "));
});
test("unsigned manifest and unsigned enrollment consent fail closed", () => {
  const m = clone(valid); delete m.signature;
  assert.ok(has(validateAccountAggregation(m, now), "signature is missing"));
  const m2 = clone(valid); delete m2.enrollments[0].linkSignature;
  assert.ok(has(validateAccountAggregation(m2, now), "linkSignature is missing"));
});
test("forged approval/authentication status fails closed", () => {
  for (const status of ["approved", "authenticated", "approved-local-only"]) {
    const m = clone(valid); m.status = status;
    assert.ok(has(validateAccountAggregation(m, now), "status must be"),
      `${status} must be rejected`);
  }
});
test("tampering with an enrollment after signing breaks the account signature", () => {
  const m = clone(valid);
  m.enrollments[0].announcement.capabilities = ["awenet.peer", "awenet.admin"];
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "signature verification failed"), errors.join("; "));
});
test("claiming another account's enrollment breaks link consent", () => {
  // Same enrollments, different account root: enrollment keys never
  // consented to link under this accountId.
  const m = clone(valid);
  const { publicKey } = generateKeyPairSync("ed25519");
  m.accountPublicKey = publicKey.export({ format: "der", type: "spki" })
    .subarray(-32).toString("base64url");
  m.accountId = identityIdFor(m.accountPublicKey);
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "did not consent"), errors.join("; "));
});
test("summary-only enrollment (no embedded announcement) fails closed", () => {
  const m = clone(valid);
  delete m.enrollments[0].announcement;
  assert.ok(has(validateAccountAggregation(m, now), "announcement"));
});
test("announcement/enrollment identity mismatch fails closed", () => {
  const m = clone(valid);
  m.enrollments[0].identityId = m.enrollments[1].identityId;
  m.enrollments[0].publicKey = m.enrollments[1].publicKey;
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "does not match enrollment"), errors.join("; "));
});
test("deviceApproval on a non-AWEOS enrollment fails closed", () => {
  const m = clone(valid);
  m.enrollments[0].deviceApproval = clone(valid.enrollments[1].deviceApproval);
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "only valid on an AWEOS"), errors.join("; "));
});
test("unknown top-level claim (approvedCount) fails closed", () => {
  const m = clone(valid); m.approvedCount = 2;
  assert.ok(has(validateAccountAggregation(m, now), "unknown field: approvedCount"));
});
test("free-text note claiming approval fails closed", () => {
  const m = clone(valid); m.note = "Approved by governance.";
  assert.ok(has(validateAccountAggregation(m, now), "note must be the canonical"));
  assert.equal(valid.note, ACCOUNT_NOTE);
});
test("manifest outliving its announcement fails closed", () => {
  const m = clone(valid);
  m.expiresAtEpoch += 60;
  m.expiresAt = new Date(m.expiresAtEpoch * 1000).toISOString().replace(".000Z", "Z");
  const errors = validateAccountAggregation(m, now);
  assert.ok(has(errors, "outlives the announcement"), errors.join("; "));
});
test("non-object and empty enrollments fail closed, never crash", () => {
  assert.ok(validateAccountAggregation(null, now).length > 0);
  assert.ok(validateAccountAggregation([], now).length > 0);
  const m = clone(valid); m.enrollments = [];
  assert.ok(has(validateAccountAggregation(m, now), "enrollments must be"));
  const m2 = clone(valid); m2.issuedAtEpoch = 999999999999999;
  assert.doesNotThrow(() => validateAccountAggregation(m2, now));
  assert.ok(has(validateAccountAggregation(m2, now), "out of range"));
});

// Fresh-key round trip: all four projects under one account, including
// Cellkernel + 33ID- enrollments the fixture honestly lacks. Same key
// enrolled in two projects is the intended interop case and must pass.
test("four-project manifest with fresh keys passes; missingProjects empty", () => {
  const issued = vectors.nowEpoch - 60, expires = issued + 3600;
  const iso = (e) => new Date(e * 1000).toISOString().replace(".000Z", "Z");
  const mkKey = () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pub = publicKey.export({ format: "der", type: "spki" })
      .subarray(-32).toString("base64url");
    return { privateKey, publicKey: pub, identityId: identityIdFor(pub) };
  };
  const signB64 = (k, p) => sign(null, Buffer.from(p), k.privateKey).toString("base64url");
  const account = mkKey();
  const shared = mkKey(); // same key: AWENET peer + AWEOS device
  const keys = { AWENET: shared, AWEOS: shared, AWE_OS_Cellkernel: mkKey(), "33ID-": mkKey() };
  const manifest = {
    version: 1, kind: "33id-account-aggregation", algorithm: "Ed25519",
    accountId: account.identityId, accountPublicKey: account.publicKey,
    status: "linked-local-only",
    enrollments: Object.entries(keys).map(([project, k]) => {
      const a = {
        version: 1, kind: "33id-peer-identity-announcement", algorithm: "Ed25519",
        identityId: k.identityId, publicKey: k.publicKey, project,
        subjectKind: PROJECT_SUBJECTS[project], status: "local-unapproved",
        capabilities: [], nonce: randomBytes(32).toString("base64url"),
        issuedAt: iso(issued), expiresAt: iso(expires),
        issuedAtEpoch: issued, expiresAtEpoch: expires,
      };
      a.signature = signB64(k, announcementPayload(a));
      return { project, subjectKind: a.subjectKind, identityId: k.identityId,
        publicKey: k.publicKey, announcement: a };
    }),
    nonce: randomBytes(32).toString("base64url"),
    issuedAt: iso(issued), expiresAt: iso(expires),
    issuedAtEpoch: issued, expiresAtEpoch: expires,
  };
  for (const e of manifest.enrollments)
    e.linkSignature = signB64(keys[e.project], accountLinkPayload(manifest, e));
  manifest.signature = signB64(account, accountAggregationPayload(manifest));
  assert.deepEqual(validateAccountAggregation(manifest, now), []);
  const s = summarizeAccountAggregation(manifest);
  assert.deepEqual(s.missingProjects, []);
  assert.equal(s.deviceApproval, "unknown / not approved");
  assert.equal(s.approved, 0);
});

// AWEOS-producer fixture: emitted verbatim by the real AWEOS tool
// (awe-device-identity account-manifest) from a throwaway identity
// root; AWEOS is the second enrolled project, the rest honestly
// missing. Pins producer/checker interop beyond the synthetic
// fixture above.
const aweosVector = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/account-aggregation-aweos-vector.json", import.meta.url), "utf8"));
const aweosNow = { nowEpoch: aweosVector.nowEpoch };
const aweosManifest = aweosVector.validManifest;

test("AWEOS-produced manifest passes (second project enrolled)", () => {
  assert.deepEqual(validateAccountAggregation(aweosManifest, aweosNow), []);
});
test("AWEOS-produced summary is honest: others missing, approved 0", () => {
  const s = summarizeAccountAggregation(aweosManifest);
  assert.deepEqual(s.enrolledProjects, ["AWEOS"]);
  assert.deepEqual(s.missingProjects, ["AWENET", "AWE_OS_Cellkernel", "33ID-"]);
  assert.equal(s.status, "linked-local-only");
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  assert.equal(s.deviceApproval, "unknown / not approved");
  assert.equal(aweosManifest.enrollments[0].subjectKind, "aweos-device");
  assert.equal(aweosManifest.enrollments[0].announcement.status, "local-unapproved");
  assert.ok(!("deviceApproval" in aweosManifest.enrollments[0]));
});
test("AWEOS-produced manifest cannot be upgraded to approved", () => {
  const m = clone(aweosManifest);
  m.status = "approved";
  assert.ok(validateAccountAggregation(m, aweosNow).length > 0);
});
test("AWEOS-produced manifest expiry is fail-closed", () => {
  const errors = validateAccountAggregation(aweosManifest,
    { nowEpoch: aweosManifest.expiresAtEpoch });
  assert.ok(has(errors, "manifest has expired"), errors.join("; "));
});

// Four-program fixture: all four programs enrolled in ONE manifest
// (governance holder invite -> real Cellkernel producer bundle +
// AWENET/AWEOS/33ID- holder enrollments -> account-root countersign;
// see the vector description for exact provenance). Pins the 4/4
// capability now that every program has an enrollment producer.
const fourVector = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/account-aggregation-four-program-vector.json", import.meta.url), "utf8"));
const fourNow = { nowEpoch: fourVector.nowEpoch };
const fourManifest = fourVector.validManifest;

test("four-program manifest passes: all 4 enrolled, none missing", () => {
  assert.deepEqual(validateAccountAggregation(fourManifest, fourNow), []);
  const s = summarizeAccountAggregation(fourManifest);
  assert.deepEqual(s.enrolledProjects,
    ["AWENET", "AWEOS", "AWE_OS_Cellkernel", "33ID-"]);
  assert.deepEqual(s.missingProjects, []);
  assert.equal(s.status, "linked-local-only");
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  assert.equal(s.deviceApproval, "unknown / not approved");
  const cellkernel = fourManifest.enrollments
    .find((e) => e.project === "AWE_OS_Cellkernel");
  assert.equal(cellkernel.subjectKind, "cellkernel-node");
  assert.equal(cellkernel.announcement.status, "local-unapproved");
  assert.deepEqual(cellkernel.announcement.capabilities, ["cellkernel-node"]);
});
test("four-program manifest: dropping or forging an enrollment fails", () => {
  const dropped = clone(fourManifest);
  dropped.enrollments = dropped.enrollments
    .filter((e) => e.project !== "AWE_OS_Cellkernel");
  assert.ok(validateAccountAggregation(dropped, fourNow).length > 0);
  const forged = clone(fourManifest);
  forged.enrollments[2].linkSignature = forged.enrollments[0].linkSignature;
  const errors = validateAccountAggregation(forged, fourNow);
  assert.ok(has(errors, "linkSignature verification failed"), errors.join("; "));
  const upgraded = clone(fourManifest);
  upgraded.status = "approved";
  assert.ok(validateAccountAggregation(upgraded, fourNow).length > 0);
});
