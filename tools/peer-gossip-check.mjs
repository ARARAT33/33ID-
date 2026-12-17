#!/usr/bin/env node
// 33ID cross-project peer-gossip contract checker (see
// IDENTITY/PEER-IDENTITY-CONTRACT.md, "Peer-gossip export/sync shape";
// schema: SCHEMAS/peer-gossip-payload.schema.json).
//
// Producers exchange recorded peer-identity announcements for gossip
// export/sync (e.g. an AWENET node exporting its registry to a peer, or
// a peer syncing announcements it holds into another node) as ONE
// closed payload shape, and only that shape:
//
//   { "announcements": [ <bare signed announcement v1>, ... ] }
//
// This is deliberately narrower than the neighbouring formats:
//   - not a set document ({version, kind, announcements, ...} — that is
//     tools/peer-identity-set-check.mjs), and
//   - not a peers listing ({peers: [{announcement, ...metadata}]} —
//     that is tools/peer-identity-peers-check.mjs).
// Gossip carries no envelope, no count, no timestamps and no sibling
// metadata: there is nothing for a relay to annotate, summarise or
// upgrade. Every entry is the exact signed announcement object, so a
// receiver re-verifies key possession itself instead of trusting the
// sender. Announcements stay local-unapproved; a valid payload always
// reports approved: 0 and is never approval or account authentication.
//
// FAILS CLOSED on: any top-level field other than "announcements"
// (including version/kind/count/generatedAt/approvedCount), a missing
// or non-array "announcements", an empty (invalid — senders omit
// sending entirely; no heartbeat semantics) or oversized (>1024) list,
// non-object or {announcement: ...} wrapper entries, and — via the
// delegated set check, with member indexes — any member failing the
// single-announcement check (forged "approved" status, unknown member
// fields, bad signature, expiry, over-long TTL, ...), duplicate
// (identityId, project) pairs, nonce reuse, and identityId/publicKey
// binding conflicts. The same identity in different projects remains
// the intended interop case. No validation logic is duplicated here;
// this file only pins the gossip envelope and delegates the rest.
// Raw input is capped and strict-parsed (duplicate keys rejected) so a
// hostile or broken sender cannot smuggle a second payload.
// Usage: node tools/peer-gossip-check.mjs [gossip.json | -]
//        (no argument, or "-", reads stdin)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  validatePeerIdentitySet, summarizePeerSet, MAX_ANNOUNCEMENTS,
} from "./peer-identity-set-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export { MAX_ANNOUNCEMENTS };
export const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Validate a parsed gossip export/sync payload. Returns an array of
// error strings; empty means valid. nowEpoch is injectable for tests
// and defaults (in the delegated checks) to the current time.
export function validateGossipPayload(payload, { nowEpoch } = {}) {
  if (!isObject(payload))
    return ["gossip payload must be an object {\"announcements\": [...]}"];
  const errors = Object.keys(payload).filter((k) => k !== "announcements")
    .map((k) => `unknown top-level field: ${k} (gossip payload is closed; ` +
      `only "announcements" is allowed, claimed approval counts fail closed)`);
  if (!Array.isArray(payload.announcements)) {
    errors.push("\"announcements\" must be an array of bare signed announcements");
    return errors;
  }
  const { announcements } = payload;
  if (announcements.length > MAX_ANNOUNCEMENTS) {
    errors.push(`announcements has ${announcements.length} entries, maximum is ${MAX_ANNOUNCEMENTS}`);
    return errors; // do not spend signature checks on an oversized payload
  }
  announcements.forEach((entry, i) => {
    if (!isObject(entry))
      errors.push(`announcements[${i}]: entry must be a bare announcement object`);
    else if ("announcement" in entry)
      errors.push(`announcements[${i}]: wrapper entries are not gossip; ` +
        `send the bare signed announcement (metadata belongs to the peers listing)`);
  });
  if (errors.length) return errors;
  // Member fields, signatures, expiry, duplicates, nonce reuse and
  // identity/key binding are the set checker's rules, unchanged. Its
  // empty-list rule applies too, explicitly: {"announcements":[]} is
  // invalid and rejected here. Senders with nothing to share must
  // omit sending entirely — an empty batch has no heartbeat,
  // keepalive, liveness or successful-no-op-sync semantics.
  return validatePeerIdentitySet(
    { version: 1, kind: "33id-peer-identity-set", announcements }, { nowEpoch });
}

// Parse + validate raw gossip payload text. Bounded before parsing;
// strict JSON so duplicate keys cannot smuggle a second list.
export function validateGossipText(text, { nowEpoch } = {}) {
  if (typeof text !== "string") return ["input must be a string"];
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_INPUT_BYTES)
    return [`input is ${bytes} bytes, maximum is ${MAX_INPUT_BYTES}`];
  const { value, errors } = parseStrictJson(text);
  return errors.length ? errors : validateGossipPayload(value, { nowEpoch });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [path, ...extra] = process.argv.slice(2);
  if (extra.length) {
    console.error("usage: peer-gossip-check.mjs [gossip.json | -]");
    process.exit(2);
  }
  let text;
  try {
    text = (!path || path === "-") ? readFileSync(0, "utf8") : readFileSync(path, "utf8");
  } catch (e) {
    console.error(`Peer-gossip check FAILED (fail-closed):\n- cannot read input: ${e.message}`);
    process.exit(1);
  }
  const errors = validateGossipText(text, { nowEpoch: Math.floor(Date.now() / 1000) });
  if (errors.length) {
    console.error(`Peer-gossip check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  const { value } = parseStrictJson(text);
  const s = summarizePeerSet(value);
  console.log(`Peer-gossip check OK: ${s.total} announcement(s), ` +
    `${s.distinctIdentities} distinct identit${s.distinctIdentities === 1 ? "y" : "ies"}, ` +
    `all local-unapproved, approved: 0 (key possession only; NOT approval ` +
    `or account authentication).`);
}
