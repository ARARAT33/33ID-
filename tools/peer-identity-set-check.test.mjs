import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import {
  validatePeerIdentitySet, summarizePeerSet, MAX_ANNOUNCEMENTS,
} from "./peer-identity-set-check.mjs";
import { announcementPayload, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

// Fresh genuinely-signed announcement from a throwaway key.
function makeAnnouncement({ project = "AWENET", issuedAtEpoch, nonce, keyPair } = {}) {
  const { publicKey, privateKey } = keyPair ?? generateKeyPairSync("ed25519");
  const rawPub = publicKey.export({ format: "jwk" }).x;
  const start = issuedAtEpoch ?? vectors.nowEpoch - 60;
  const a = {
    version: 1, kind: "33id-peer-identity-announcement", algorithm: "Ed25519",
    identityId: identityIdFor(rawPub), publicKey: rawPub,
    project, subjectKind: PROJECT_SUBJECTS[project],
    status: "local-unapproved", capabilities: ["awenet.peer"],
    nonce: nonce ?? randomBytes(32).toString("base64url"),
    issuedAt: isoOf(start), expiresAt: isoOf(start + 3600),
    issuedAtEpoch: start, expiresAtEpoch: start + 3600,
  };
  a.signature = sign(null, Buffer.from(announcementPayload(a)), privateKey)
    .toString("base64url");
  return a;
}
const setOf = (announcements, extra = {}) => ({
  version: 1, kind: "33id-peer-identity-set", announcements, ...extra,
});

test("valid set: same identity across projects is the interop case", () => {
  const set = setOf([vectors.validAwenetPeer, vectors.validAweosDevice], {
    generatedAt: isoOf(vectors.nowEpoch), generatedAtEpoch: vectors.nowEpoch,
  });
  assert.deepEqual(validatePeerIdentitySet(set, now), []);
  const s = summarizePeerSet(set);
  assert.equal(s.total, 2);
  assert.equal(s.distinctIdentities, 1);
  assert.deepEqual(s.byProject, { AWENET: 1, AWEOS: 1 });
  // Fail-closed accounting: a valid set still approves nobody.
  assert.equal(s.localUnapproved, 2);
  assert.equal(s.approved, 0);
});

test("valid set: distinct identities in one project pass", () => {
  const set = setOf([makeAnnouncement(), makeAnnouncement()]);
  assert.deepEqual(validatePeerIdentitySet(set, now), []);
  assert.equal(summarizePeerSet(set).distinctIdentities, 2);
});

test("duplicate (identityId, project) rejected: renewal must replace", () => {
  const keyPair = generateKeyPairSync("ed25519");
  const set = setOf([
    makeAnnouncement({ keyPair }),
    makeAnnouncement({ keyPair, issuedAtEpoch: vectors.nowEpoch - 30 }),
  ]);
  const errors = validatePeerIdentitySet(set, now);
  assert.ok(errors.some((e) => e.includes("duplicate announcement")), errors.join("; "));
});

test("nonce reuse across different identities rejected (replay)", () => {
  const nonce = randomBytes(32).toString("base64url");
  const set = setOf([makeAnnouncement({ nonce }), makeAnnouncement({ nonce })]);
  const errors = validatePeerIdentitySet(set, now);
  assert.ok(errors.some((e) => e.includes("nonce reused")), errors.join("; "));
});

test("identityId bound to two publicKeys / publicKey to two identityIds rejected", () => {
  const a = makeAnnouncement();
  const b = makeAnnouncement({ project: "AWEOS" });
  // Same identityId, different key (also fails derivation, but the
  // set-level bijection error must be reported in its own right).
  const forgedId = setOf([a, { ...b, identityId: a.identityId }]);
  assert.ok(validatePeerIdentitySet(forgedId, now)
    .some((e) => e.includes("bound to two different publicKeys")));
  const forgedKey = setOf([a, { ...b, publicKey: a.publicKey }]);
  assert.ok(validatePeerIdentitySet(forgedKey, now)
    .some((e) => e.includes("bound to two different identityIds")));
});

test("member claiming approval fails the whole set, with its index", () => {
  const approved = { ...vectors.validAwenetPeer, status: "approved" };
  const errors = validatePeerIdentitySet(setOf([vectors.validAweosDevice, approved]), now);
  assert.ok(errors.some((e) => e.startsWith("announcements[1]:") && e.includes("status")),
    errors.join("; "));
});

test("expired member fails the whole set", () => {
  const errors = validatePeerIdentitySet(
    setOf([vectors.validAwenetPeer]),
    { nowEpoch: vectors.validAwenetPeer.expiresAtEpoch });
  assert.ok(errors.some((e) => e.includes("announcements[0]:") && e.includes("expired")),
    errors.join("; "));
});

test("closed set format: claimed approvedCount, empty and oversized sets rejected", () => {
  const claimed = setOf([vectors.validAwenetPeer], { approvedCount: 1 });
  assert.ok(validatePeerIdentitySet(claimed, now)
    .some((e) => e.includes("unknown field: approvedCount")));
  assert.ok(validatePeerIdentitySet(setOf([]), now)
    .some((e) => e.includes("must not be empty")));
  const oversized = setOf(Array.from({ length: MAX_ANNOUNCEMENTS + 1 },
    () => vectors.validAwenetPeer));
  assert.ok(validatePeerIdentitySet(oversized, now)
    .some((e) => e.includes("maximum is")));
  assert.ok(validatePeerIdentitySet({ version: 1, kind: "other", announcements: [] }, now)
    .some((e) => e.includes("kind must be")));
  assert.ok(validatePeerIdentitySet(null, now).length > 0);
  assert.ok(validatePeerIdentitySet([vectors.validAwenetPeer], now).length > 0);
});

test("generatedAt must be consistent, not predate members, not be future", () => {
  const member = vectors.validAwenetPeer;
  const early = setOf([member], {
    generatedAt: isoOf(member.issuedAtEpoch - 1),
    generatedAtEpoch: member.issuedAtEpoch - 1,
  });
  assert.ok(validatePeerIdentitySet(early, now).some((e) => e.includes("predates")));
  const future = setOf([member], {
    generatedAt: isoOf(vectors.nowEpoch + 60),
    generatedAtEpoch: vectors.nowEpoch + 60,
  });
  assert.ok(validatePeerIdentitySet(future, now).some((e) => e.includes("future")));
  const unpaired = setOf([member], { generatedAtEpoch: vectors.nowEpoch });
  assert.ok(validatePeerIdentitySet(unpaired, now)
    .some((e) => e.includes("must appear together")));
  const mismatched = setOf([member], {
    generatedAt: isoOf(vectors.nowEpoch + 1), generatedAtEpoch: vectors.nowEpoch,
  });
  assert.ok(validatePeerIdentitySet(mismatched, now)
    .some((e) => e.includes("does not match generatedAtEpoch")));
});

test("CLI: fresh valid set exits 0 and reports approved: 0; duplicate exits 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "peer-set-"));
  const start = Math.floor(Date.now() / 1000) - 60;
  const a = makeAnnouncement({ issuedAtEpoch: start });
  const cli = (file) => spawnSync(process.execPath,
    [new URL("./peer-identity-set-check.mjs", import.meta.url).pathname, file],
    { encoding: "utf8" });
  const okFile = join(dir, "ok.json");
  writeFileSync(okFile, JSON.stringify(setOf([a])));
  const ok = cli(okFile);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /approved: 0/);
  const dupFile = join(dir, "dup.json");
  writeFileSync(dupFile, JSON.stringify(setOf([a, a])));
  const dup = cli(dupFile);
  assert.equal(dup.status, 1, dup.stdout + dup.stderr);
  assert.match(dup.stderr, /duplicate announcement/);
  assert.equal(cli(join(dir, "missing.json")).status, 1);
});
