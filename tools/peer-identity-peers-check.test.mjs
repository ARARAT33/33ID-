import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import {
  extractPeerAnnouncements, validatePeersPayload, validatePeersText,
  MAX_ANNOUNCEMENTS, MAX_INPUT_BYTES,
} from "./peer-identity-peers-check.mjs";
import { announcementPayload, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

// Fresh genuinely-signed announcement from a throwaway key (same
// construction as peer-identity-set-check.test.mjs).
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

test("valid shapes: bare array and {peers:[...]} of bare announcements", () => {
  const a = makeAnnouncement(), b = makeAnnouncement();
  assert.deepEqual(validatePeersPayload([a, b], now), []);
  assert.deepEqual(validatePeersPayload({ peers: [a, b] }, now), []);
  assert.deepEqual(validatePeersPayload({ peers: [a, b], count: 2 }, now), []);
  assert.deepEqual(validatePeersPayload({
    peers: [a], generatedAt: isoOf(vectors.nowEpoch),
    generatedAtEpoch: vectors.nowEpoch,
  }, now), []);
  // Checked-in vectors pass through the adapter unchanged.
  assert.deepEqual(validatePeersPayload(
    { peers: [vectors.validAwenetPeer, vectors.validAweosDevice] }, now), []);
  assert.equal(extractPeerAnnouncements([a]).shape, "bare-array");
  assert.equal(extractPeerAnnouncements({ peers: [a] }).shape, "peers-object");
});

test("valid shape: {announcement, ...metadata} wrappers, mixed with bare", () => {
  const a = makeAnnouncement(), b = makeAnnouncement();
  const payload = { peers: [
    { announcement: a, address: "/ip4/127.0.0.1/tcp/4001", lastSeenEpoch: vectors.nowEpoch,
      identityId: a.identityId, project: "AWENET" },
    b,
  ] };
  assert.deepEqual(validatePeersPayload(payload, now), []);
  const { announcements, errors } = extractPeerAnnouncements(payload);
  assert.deepEqual(errors, []);
  assert.deepEqual(announcements, [a, b]);
});

test("malformed shapes fail closed, never guessed at", () => {
  const a = makeAnnouncement();
  const bad = [
    null, 42, "peers", true,
    {}, { peers: "nope" }, { announcements: [a] }, // set shape is set-check's job
    { peers: [a], approvedCount: 1 }, // claimed approval count
    { peers: [a], count: 2 }, // count/length mismatch
    { peers: [a], generatedAtEpoch: vectors.nowEpoch }, // unpaired generatedAt
    [null], ["peer"], [[a]], [{}],
    [{ kind: "something-else" }],
    [{ announcement: "nope" }],
    [{ announcement: null }],
    [{ ...a, announcement: a }], // ambiguous bare + wrapper
  ];
  for (const payload of bad)
    assert.ok(validatePeersPayload(payload, now).length > 0,
      `should reject: ${JSON.stringify(payload)?.slice(0, 80)}`);
  assert.ok(validatePeersPayload({ peers: [a], approvedCount: 1 }, now)
    .some((e) => e.includes("unknown top-level field: approvedCount")));
  assert.ok(validatePeersPayload({ peers: [a], count: 2 }, now)
    .some((e) => e.includes("does not match peers length")));
});

test("wrapper metadata cannot claim trust or disagree with the announcement", () => {
  const a = makeAnnouncement();
  for (const meta of [{ approved: true }, { approvalStatus: "approved" },
                      { trusted: true }, { authenticated: true }]) {
    const errors = validatePeersPayload([{ announcement: a, ...meta }], now);
    assert.ok(errors.some((e) => e.includes("claims trust")), JSON.stringify(meta));
  }
  const other = makeAnnouncement();
  const mismatch = validatePeersPayload(
    [{ announcement: a, identityId: other.identityId }], now);
  assert.ok(mismatch.some((e) => e.includes("metadata identityId does not match")));
});

test("forged/invalid announcement inside fails the whole payload, re-indexed", () => {
  const good = makeAnnouncement();
  const approved = { ...makeAnnouncement(), status: "approved" };
  const errors = validatePeersPayload({ peers: [good, { announcement: approved }] }, now);
  assert.ok(errors.some((e) => e.startsWith("peers[1]:") && e.includes("status")),
    errors.join("; "));
  // Tampered signature (valid format, wrong bytes) also fails closed.
  const tampered = { ...makeAnnouncement() };
  tampered.signature = randomBytes(64).toString("base64url");
  assert.ok(validatePeersPayload([tampered], now)
    .some((e) => e.includes("signature verification failed")));
  // Expired member fails, as in the set check.
  assert.ok(validatePeersPayload([vectors.validAwenetPeer],
    { nowEpoch: vectors.validAwenetPeer.expiresAtEpoch })
    .some((e) => e.includes("peers[0]:") && e.includes("expired")));
});

test("duplicates and nonce reuse rejected, consistent with set-check", () => {
  const a = makeAnnouncement();
  // Exact duplicate entry (bare + wrapped copies of one announcement).
  const dup = validatePeersPayload([a, { announcement: a, lastSeenEpoch: 1 }], now);
  assert.ok(dup.some((e) => e.includes("duplicate announcement")), dup.join("; "));
  // Renewal coexisting with the original for same (identityId, project).
  const keyPair = generateKeyPairSync("ed25519");
  const renewal = validatePeersPayload([
    makeAnnouncement({ keyPair }),
    makeAnnouncement({ keyPair, issuedAtEpoch: vectors.nowEpoch - 30 }),
  ], now);
  assert.ok(renewal.some((e) => e.includes("duplicate announcement")));
  // Nonce reuse across identities.
  const nonce = randomBytes(32).toString("base64url");
  const replay = validatePeersPayload(
    [makeAnnouncement({ nonce }), makeAnnouncement({ nonce })], now);
  assert.ok(replay.some((e) => e.includes("nonce reused")));
  // Same identity in different projects remains the interop case.
  assert.deepEqual(validatePeersPayload(
    [vectors.validAwenetPeer, { announcement: vectors.validAweosDevice }], now), []);
});

test("bounds: empty and oversized lists, oversized input, duplicate keys", () => {
  assert.ok(validatePeersPayload([], now).some((e) => e.includes("must not be empty")));
  assert.ok(validatePeersPayload({ peers: [] }, now)
    .some((e) => e.includes("must not be empty")));
  const oversized = Array.from({ length: MAX_ANNOUNCEMENTS + 1 },
    () => vectors.validAwenetPeer);
  assert.ok(validatePeersPayload(oversized, now)
    .some((e) => e.includes("maximum is")));
  assert.ok(validatePeersText(" ".repeat(MAX_INPUT_BYTES + 1), now)
    .some((e) => e.includes("maximum is")));
  // Strict JSON: a duplicate "peers" key cannot smuggle a second list.
  const a = makeAnnouncement();
  const dupKey = `{"peers":${JSON.stringify([a])},"peers":[]}`;
  assert.ok(validatePeersText(dupKey, now).some((e) => e.includes("duplicate key")));
  assert.ok(validatePeersText("not json", now).length > 0);
  assert.deepEqual(validatePeersText(JSON.stringify({ peers: [a] }), now), []);
});

test("CLI: file and stdin exit 0 with approved: 0; forged entry exits 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "peers-check-"));
  const start = Math.floor(Date.now() / 1000) - 60;
  const a = makeAnnouncement({ issuedAtEpoch: start });
  const script = new URL("./peer-identity-peers-check.mjs", import.meta.url).pathname;
  const okFile = join(dir, "peers.json");
  writeFileSync(okFile, JSON.stringify({ peers: [{ announcement: a, address: "x" }] }));
  const ok = spawnSync(process.execPath, [script, okFile], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /approved: 0/);
  assert.match(ok.stdout, /peers-object/);
  const viaStdin = spawnSync(process.execPath, [script, "-"],
    { encoding: "utf8", input: JSON.stringify([a]) });
  assert.equal(viaStdin.status, 0, viaStdin.stdout + viaStdin.stderr);
  assert.match(viaStdin.stdout, /bare-array/);
  const forgedFile = join(dir, "forged.json");
  writeFileSync(forgedFile, JSON.stringify([{ ...a, status: "approved" }]));
  const forged = spawnSync(process.execPath, [script, forgedFile], { encoding: "utf8" });
  assert.equal(forged.status, 1, forged.stdout + forged.stderr);
  assert.match(forged.stderr, /peers\[0\]:/);
  assert.equal(spawnSync(process.execPath, [script, join(dir, "missing.json")],
    { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [script, okFile, "extra"],
    { encoding: "utf8" }).status, 2);
});
