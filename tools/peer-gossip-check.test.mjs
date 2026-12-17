import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import {
  validateGossipPayload, validateGossipText,
  MAX_ANNOUNCEMENTS, MAX_INPUT_BYTES,
} from "./peer-gossip-check.mjs";
import { announcementPayload, PROJECT_SUBJECTS } from "./peer-identity-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
const now = { nowEpoch: vectors.nowEpoch };
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

// Fresh genuinely-signed announcement from a throwaway key (same
// construction as peer-identity-peers-check.test.mjs).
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

test("valid: closed {announcements:[...]} of bare signed announcements", () => {
  const a = makeAnnouncement(), b = makeAnnouncement({ project: "AWEOS" });
  assert.deepEqual(validateGossipPayload({ announcements: [a] }, now), []);
  assert.deepEqual(validateGossipPayload({ announcements: [a, b] }, now), []);
  // Checked-in cross-project vectors (same identity, two projects).
  assert.deepEqual(validateGossipPayload(
    { announcements: [vectors.validAwenetPeer, vectors.validAweosDevice] }, now), []);
  assert.deepEqual(
    validateGossipText(JSON.stringify({ announcements: [a, b] }), now), []);
});

test("empty batch is invalid: rejected, no heartbeat semantics", () => {
  // Contract decision (IDENTITY/PEER-IDENTITY-CONTRACT.md): a sender
  // with nothing to share omits sending entirely. {"announcements":[]}
  // is not a heartbeat/keepalive/liveness signal or a successful
  // no-op sync, so every entry point must reject it fail-closed.
  for (const errors of [
    validateGossipPayload({ announcements: [] }, now),
    validateGossipText('{"announcements":[]}', now),
    validateGossipText('{ "announcements" : [ ] }', now),
  ]) {
    assert.ok(errors.length > 0);
    assert.ok(errors.some((e) => e.includes("must not be empty")),
      errors.join("; "));
  }
  // CLI agrees: empty file exits 1, never a successful sync.
  const dir = mkdtempSync(join(tmpdir(), "gossip-empty-"));
  const emptyFile = join(dir, "empty.json");
  writeFileSync(emptyFile, '{"announcements":[]}');
  const script = new URL("./peer-gossip-check.mjs", import.meta.url).pathname;
  const r = spawnSync(process.execPath, [script, emptyFile], { encoding: "utf8" });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /must not be empty/);
});

test("cross-project fixture: checked-in payload is accepted as-is", () => {
  // SCHEMAS/test-vectors/peer-gossip-payload.json is the conformance
  // example other projects test against: exactly the closed shape,
  // holding the signed AWENET + AWEOS vector announcements (same key,
  // same identityId). Evaluated at the vectors' nowEpoch — outside
  // that window it is future-issued/expired and must reject.
  const text = readFileSync(new URL(
    "../SCHEMAS/test-vectors/peer-gossip-payload.json", import.meta.url), "utf8");
  const fixture = JSON.parse(text);
  assert.deepEqual(Object.keys(fixture), ["announcements"]);
  assert.deepEqual(fixture.announcements,
    [vectors.validAwenetPeer, vectors.validAweosDevice]);
  assert.deepEqual(fixture.announcements.map((a) => a.project),
    ["AWENET", "AWEOS"]);
  assert.equal(fixture.announcements[0].identityId,
    fixture.announcements[1].identityId);
  assert.ok(fixture.announcements.every((a) => a.status === "local-unapproved"));
  assert.deepEqual(validateGossipPayload(fixture, now), []);
  assert.deepEqual(validateGossipText(text, now), []);
});

test("closed envelope: any other top-level field fails closed", () => {
  const a = makeAnnouncement();
  for (const extra of [
    { version: 1 }, { kind: "33id-peer-identity-set" }, // set document, not gossip
    { count: 1 }, { generatedAtEpoch: vectors.nowEpoch },
    { approvedCount: 1 }, { approved: true }, { note: "hi" },
  ]) {
    const errors = validateGossipPayload({ announcements: [a], ...extra }, now);
    assert.ok(errors.some((e) => e.includes("unknown top-level field")),
      JSON.stringify(extra));
  }
  // The full set-document and peers-listing shapes are not gossip.
  assert.ok(validateGossipPayload(
    { version: 1, kind: "33id-peer-identity-set", announcements: [a] }, now).length > 0);
  assert.ok(validateGossipPayload({ peers: [a] }, now).length > 0);
});

test("malformed payloads and entries fail closed, never guessed at", () => {
  const a = makeAnnouncement();
  const bad = [
    null, 42, "gossip", true, [a], // bare array is not the gossip shape
    {}, { announcements: "nope" }, { announcements: null },
    { announcements: [] }, // empty proves nothing
    { announcements: [null] }, { announcements: ["peer"] },
    { announcements: [[a]] }, { announcements: [{}] },
    { announcements: [{ announcement: a, address: "/ip4/127.0.0.1/tcp/4001" }] },
    { announcements: [{ ...a, kind: "something-else" }] },
    { announcements: [{ ...a, extraField: 1 }] }, // closed member fields
    { announcements: [{ ...a, project: "OTHER" }] }, // out-of-scope project
  ];
  for (const payload of bad)
    assert.ok(validateGossipPayload(payload, now).length > 0,
      `should reject: ${JSON.stringify(payload)?.slice(0, 80)}`);
  assert.ok(validateGossipPayload({ announcements: [] }, now)
    .some((e) => e.includes("must not be empty")));
  assert.ok(validateGossipPayload(
    { announcements: [{ announcement: a }] }, now)
    .some((e) => e.includes("wrapper entries are not gossip")));
});

test("forged/invalid member fails the whole payload, with its index", () => {
  const good = makeAnnouncement();
  const approved = { ...makeAnnouncement(), status: "approved" };
  const errors = validateGossipPayload({ announcements: [good, approved] }, now);
  assert.ok(errors.some((e) => e.startsWith("announcements[1]:") && e.includes("status")),
    errors.join("; "));
  const tampered = { ...makeAnnouncement() };
  tampered.signature = randomBytes(64).toString("base64url");
  assert.ok(validateGossipPayload({ announcements: [tampered] }, now)
    .some((e) => e.includes("signature verification failed")));
  assert.ok(validateGossipPayload({ announcements: [vectors.validAwenetPeer] },
    { nowEpoch: vectors.validAwenetPeer.expiresAtEpoch })
    .some((e) => e.includes("announcements[0]:") && e.includes("expired")));
});

test("duplicates and nonce reuse rejected, consistent with set-check", () => {
  const a = makeAnnouncement();
  assert.ok(validateGossipPayload({ announcements: [a, a] }, now)
    .some((e) => e.includes("duplicate announcement")));
  // Renewal coexisting with the original for same (identityId, project).
  const keyPair = generateKeyPairSync("ed25519");
  assert.ok(validateGossipPayload({ announcements: [
    makeAnnouncement({ keyPair }),
    makeAnnouncement({ keyPair, issuedAtEpoch: vectors.nowEpoch - 30 }),
  ] }, now).some((e) => e.includes("duplicate announcement")));
  // Nonce reuse across identities is replay.
  const nonce = randomBytes(32).toString("base64url");
  assert.ok(validateGossipPayload({ announcements: [
    makeAnnouncement({ nonce }), makeAnnouncement({ nonce }),
  ] }, now).some((e) => e.includes("nonce reused")));
});

test("bounds: oversized list/input, duplicate keys, non-JSON", () => {
  const oversized = Array.from({ length: MAX_ANNOUNCEMENTS + 1 },
    () => vectors.validAwenetPeer);
  assert.ok(validateGossipPayload({ announcements: oversized }, now)
    .some((e) => e.includes("maximum is")));
  assert.ok(validateGossipText(" ".repeat(MAX_INPUT_BYTES + 1), now)
    .some((e) => e.includes("maximum is")));
  const a = makeAnnouncement();
  const dupKey = `{"announcements":${JSON.stringify([a])},"announcements":[]}`;
  assert.ok(validateGossipText(dupKey, now).some((e) => e.includes("duplicate key")));
  assert.ok(validateGossipText("not json", now).length > 0);
  assert.ok(validateGossipText(42, now).length > 0);
});

test("schema file pins the same closed shape", () => {
  const schema = JSON.parse(readFileSync(
    new URL("../SCHEMAS/peer-gossip-payload.schema.json", import.meta.url), "utf8"));
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ["announcements"]);
  assert.deepEqual(Object.keys(schema.properties), ["announcements"]);
  assert.equal(schema.properties.announcements.minItems, 1);
  assert.equal(schema.properties.announcements.maxItems, MAX_ANNOUNCEMENTS);
  assert.equal(schema.properties.announcements.items.$ref,
    "peer-identity-announcement.schema.json");
});

test("CLI: file and stdin exit 0 with approved: 0; forged/extra exits 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "gossip-check-"));
  const start = Math.floor(Date.now() / 1000) - 60;
  const a = makeAnnouncement({ issuedAtEpoch: start });
  const script = new URL("./peer-gossip-check.mjs", import.meta.url).pathname;
  const okFile = join(dir, "gossip.json");
  writeFileSync(okFile, JSON.stringify({ announcements: [a] }));
  const ok = spawnSync(process.execPath, [script, okFile], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Peer-gossip check OK: 1 announcement/);
  assert.match(ok.stdout, /approved: 0/);
  const viaStdin = spawnSync(process.execPath, [script, "-"],
    { encoding: "utf8", input: JSON.stringify({ announcements: [a] }) });
  assert.equal(viaStdin.status, 0, viaStdin.stdout + viaStdin.stderr);
  const forgedFile = join(dir, "forged.json");
  writeFileSync(forgedFile,
    JSON.stringify({ announcements: [{ ...a, status: "approved" }] }));
  const forged = spawnSync(process.execPath, [script, forgedFile], { encoding: "utf8" });
  assert.equal(forged.status, 1, forged.stdout + forged.stderr);
  assert.match(forged.stderr, /announcements\[0\]:/);
  const extraFile = join(dir, "extra.json");
  writeFileSync(extraFile, JSON.stringify({ announcements: [a], approvedCount: 1 }));
  assert.equal(spawnSync(process.execPath, [script, extraFile],
    { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [script, join(dir, "missing.json")],
    { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [script, okFile, "extra"],
    { encoding: "utf8" }).status, 2);
});
