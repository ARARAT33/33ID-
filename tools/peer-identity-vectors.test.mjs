import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { runPeerIdentityVectors } from "./peer-identity-vectors.mjs";
import { validateAnnouncement } from "./peer-identity-check.mjs";
import { validatePeerIdentitySet } from "./peer-identity-set-check.mjs";

const vectors = JSON.parse(readFileSync(
  new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
const clone = (o) => JSON.parse(JSON.stringify(o));

test("shipped vector set passes every check", () => {
  const { results, failures } = runPeerIdentityVectors(vectors);
  assert.deepEqual(failures, []);
  // structure + 2 valid + binding + one result per invalid case
  assert.equal(results.length, 4 + vectors.invalidAnnouncements.length);
  assert.ok(vectors.invalidAnnouncements.length >= 31);
});

test("runner fails when a valid announcement is tampered with", () => {
  const v = clone(vectors);
  v.validAwenetPeer.capabilities = ["awenet.admin"];
  const { failures } = runPeerIdentityVectors(v);
  assert.ok(failures.some((f) => f.startsWith("validAwenetPeer")),
    failures.join("; "));
});

test("runner fails when an invalid case would actually be accepted", () => {
  const v = clone(vectors);
  v.invalidAnnouncements.push({
    name: "sneaky valid record", expectError: "status",
    record: clone(vectors.validAwenetPeer),
  });
  const { failures } = runPeerIdentityVectors(v);
  assert.ok(failures.some((f) => f.includes("ACCEPTED")), failures.join("; "));
});

test("runner fails on wrong expectError, duplicate names, bad structure", () => {
  const wrong = clone(vectors);
  wrong.invalidAnnouncements[0].expectError = "no such error";
  assert.ok(runPeerIdentityVectors(wrong).failures
    .some((f) => f.includes("no error contains")));

  const dup = clone(vectors);
  dup.invalidAnnouncements.push(clone(dup.invalidAnnouncements[0]));
  assert.ok(runPeerIdentityVectors(dup).failures
    .some((f) => f.includes("duplicate")));

  for (const mutate of [
    (v) => { v.contractVersion = 2; },
    (v) => { v.nowEpoch = "soon"; },
    (v) => { v.invalidAnnouncements = []; },
    (v) => { v.approvedCount = 3; },
    (v) => { v.invalidAnnouncements[0].expectError = ""; },
  ]) {
    const v = clone(vectors); mutate(v);
    assert.ok(runPeerIdentityVectors(v).failures.length > 0);
  }
  assert.ok(runPeerIdentityVectors(null).failures.length > 0);
  assert.ok(runPeerIdentityVectors([1, 2]).failures.length > 0);
});

test("runner fails when cross-project binding is broken", () => {
  const v = clone(vectors);
  v.validAweosDevice = clone(vectors.validAwenetPeer); // wrong project for device slot
  v.validAweosDevice.identityId =
    "33id:ed25519:" + "A".repeat(43);
  assert.ok(runPeerIdentityVectors(v).failures
    .some((f) => f.includes("binding") || f.startsWith("validAweosDevice")));
});

test("hostile epochs are rejected with errors, never throw", () => {
  const now = { nowEpoch: vectors.nowEpoch };
  for (const epoch of [999999999999999, -1, Number.MAX_SAFE_INTEGER]) {
    const record = { ...vectors.validAwenetPeer,
      issuedAtEpoch: epoch, expiresAtEpoch: epoch };
    let errors;
    assert.doesNotThrow(() => { errors = validateAnnouncement(record, now); });
    assert.ok(errors.some((e) => e.includes("out of range")),
      `${epoch}: ${errors.join("; ")}`);
  }
  const set = { version: 1, kind: "33id-peer-identity-set",
    generatedAt: "33658-09-27T01:46:39Z", generatedAtEpoch: 999999999999,
    announcements: [vectors.validAwenetPeer] };
  let errors;
  assert.doesNotThrow(() => {
    errors = validatePeerIdentitySet(set, now);
  });
  assert.ok(errors.some((e) => e.includes("generatedAtEpoch out of range")),
    errors.join("; "));
});

test("unsigned note cannot claim approval; canonical note and no note pass", () => {
  const now = { nowEpoch: vectors.nowEpoch };
  const forged = { ...vectors.validAwenetPeer, note: "APPROVED by 33ID governance" };
  assert.ok(validateAnnouncement(forged, now)
    .some((e) => e.includes("note must be the canonical")));
  const { note, ...noNote } = vectors.validAwenetPeer;
  assert.deepEqual(validateAnnouncement(noNote, now), []);
  assert.deepEqual(validateAnnouncement(vectors.validAwenetPeer, now), []);
});

test("CLI: shipped vectors exit 0; tampered copy exits 1", () => {
  const tool = new URL("./peer-identity-vectors.mjs", import.meta.url).pathname;
  const ok = spawnSync(process.execPath, [tool], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /vectors OK: \d+\/\d+ checks pass/);

  const dir = mkdtempSync(join(tmpdir(), "33id-vectors-"));
  const bad = clone(vectors);
  bad.invalidAnnouncements = bad.invalidAnnouncements
    .filter((c) => c.name !== "forged approved status");
  bad.validAwenetPeer.status = "approved";
  const path = join(dir, "vectors.json");
  writeFileSync(path, JSON.stringify(bad));
  const fail = spawnSync(process.execPath, [tool, path], { encoding: "utf8" });
  assert.equal(fail.status, 1);
  assert.match(fail.stdout + fail.stderr, /FAIL validAwenetPeer/);

  const missing = spawnSync(process.execPath, [tool, join(dir, "nope.json")],
    { encoding: "utf8" });
  assert.equal(missing.status, 1);
});
