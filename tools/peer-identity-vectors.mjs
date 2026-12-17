#!/usr/bin/env node
// 33ID peer-identity conformance vector runner.
//
// Executes SCHEMAS/test-vectors/peer-identity-vectors.json against the
// reference checker (tools/peer-identity-check.mjs) so the vector set is
// a runnable gate, not just data a test happens to read: every valid
// announcement must be accepted at the vectors' nowEpoch, the AWENET and
// AWEOS records must announce the same identityId for the same key
// (interop binding), and every invalid case must be rejected with an
// error containing its expectError substring. The vector file itself is
// also validated structurally (closed top level, unique case names,
// non-empty expectError), so a weakened/edited vector set fails loudly
// instead of silently passing. Other implementations (AWENET, AWEOS)
// must produce the same accept/reject outcome for every case; passing
// proves key possession only, never approval or account authentication.
// Usage: node tools/peer-identity-vectors.mjs [vectors.json]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateAnnouncement } from "./peer-identity-check.mjs";
import { identityIdFor } from "./device-approval-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

const TOP_FIELDS = ["description", "contractVersion", "nowEpoch",
  "validAwenetPeer", "validAweosDevice", "invalidAnnouncements"];

// Returns { results: [{name, ok, detail}], failures: [string] }.
// Never throws on hostile vector data: structural problems are failures.
export function runPeerIdentityVectors(vectors) {
  const results = [];
  const fail = (name, detail) => results.push({ name, ok: false, detail });
  const pass = (name) => results.push({ name, ok: true, detail: "" });

  if (!vectors || typeof vectors !== "object" || Array.isArray(vectors)) {
    fail("vector set structure", "vectors must be an object");
    return { results, failures: results.map((r) => `${r.name}: ${r.detail}`) };
  }
  for (const k of Object.keys(vectors))
    if (!TOP_FIELDS.includes(k))
      fail("vector set structure", `unknown top-level field: ${k}`);
  if (vectors.contractVersion !== 1)
    fail("vector set structure",
      `contractVersion must be 1 (got ${JSON.stringify(vectors.contractVersion)})`);
  if (!Number.isInteger(vectors.nowEpoch))
    fail("vector set structure", "nowEpoch must be integer epoch seconds");
  if (!Array.isArray(vectors.invalidAnnouncements) ||
      vectors.invalidAnnouncements.length === 0)
    fail("vector set structure", "invalidAnnouncements must be a non-empty array");
  if (results.some((r) => !r.ok))
    return { results, failures: results.filter((r) => !r.ok)
      .map((r) => `${r.name}: ${r.detail}`) };
  pass("vector set structure");

  const now = { nowEpoch: vectors.nowEpoch };
  for (const [name, record] of [["validAwenetPeer", vectors.validAwenetPeer],
                                ["validAweosDevice", vectors.validAweosDevice]]) {
    const errors = validateAnnouncement(record, now);
    if (errors.length) fail(name, `valid announcement rejected: ${errors.join("; ")}`);
    else pass(name);
  }
  const peer = vectors.validAwenetPeer, device = vectors.validAweosDevice;
  if (peer?.identityId !== device?.identityId || peer?.publicKey !== device?.publicKey)
    fail("cross-project identity binding",
      "validAwenetPeer/validAweosDevice must share publicKey and identityId");
  else if (identityIdFor(peer.publicKey) !== peer.identityId)
    fail("cross-project identity binding",
      "identityId is not the SHA-256 derivation of the shared publicKey");
  else pass("cross-project identity binding");

  const seen = new Set();
  for (const c of vectors.invalidAnnouncements) {
    const name = typeof c?.name === "string" && c.name ? c.name : "(unnamed case)";
    if (seen.has(name)) { fail(name, "duplicate invalid case name"); continue; }
    seen.add(name);
    if (typeof c?.expectError !== "string" || c.expectError.length === 0) {
      fail(name, "expectError must be a non-empty string"); continue;
    }
    if (!c.record || typeof c.record !== "object" || Array.isArray(c.record)) {
      fail(name, "record must be an announcement object"); continue;
    }
    const errors = validateAnnouncement(c.record, now);
    if (errors.length === 0)
      fail(name, "invalid announcement was ACCEPTED (fail-open)");
    else if (!errors.some((e) => e.includes(c.expectError)))
      fail(name, `rejected, but no error contains "${c.expectError}": ${errors.join("; ")}`);
    else pass(name);
  }
  return { results,
    failures: results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.detail}`) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ??
    fileURLToPath(new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json",
      import.meta.url));
  let vectors;
  try {
    const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
    if (errors.length) {
      console.error(`Peer-identity vectors FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
      process.exit(1);
    }
    vectors = value;
  } catch (e) {
    console.error(`Peer-identity vectors FAILED (fail-closed): cannot read ${path}: ${e.message}`);
    process.exit(1);
  }
  const { results, failures } = runPeerIdentityVectors(vectors);
  for (const r of results)
    console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? "" : ` — ${r.detail}`}`);
  if (failures.length) {
    console.error(`Peer-identity vectors FAILED: ${failures.length}/${results.length} checks failed.`);
    process.exit(1);
  }
  console.log(`Peer-identity vectors OK: ${results.length}/${results.length} checks pass ` +
    "(valid accepted, every invalid case rejected; key possession only, " +
    "NOT approval or account authentication).");
}
