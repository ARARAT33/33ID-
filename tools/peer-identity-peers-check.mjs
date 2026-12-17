#!/usr/bin/env node
// 33ID adapter: run the peer-identity SET check over the live output of
// an AWENET node's GET /api/identity/peers endpoint (verified peer
// announcements from its registry).
//
// The wire shape is pinned in IDENTITY/PEER-IDENTITY-CONTRACT.md
// ("Peers listing wire shape", verified live against AWENET and
// AWEOS producers 2026-12-16); this adapter stays defensive and
// FAILS CLOSED on anything outside it: it accepts only the
// plausible shapes below, extracts the announcements, and delegates ALL
// validation to tools/peer-identity-set-check.mjs (which delegates each
// record to peer-identity-check.mjs). No validation logic is duplicated
// here; this file only decides what counts as an announcement-bearing
// payload. Anything unrecognized is rejected, never guessed at, so a
// shape change on the AWENET side surfaces as an explicit failure here
// instead of a silently empty or partial check.
//
// Accepted payload shapes (exactly these):
//   1. a bare array of entries:            [ <entry>, ... ]
//   2. an object wrapping that array:      { "peers": [ <entry>, ... ] }
//      with optional sibling fields "count" (must equal the array
//      length), "generatedAt" and "generatedAtEpoch" (passed through to
//      the set checker, which requires them as a consistent pair).
//      Any other top-level field (e.g. a claimed "approvedCount") fails
//      closed, matching the set format's closed-field rule.
// Each entry is exactly one of:
//   a. a bare announcement object (kind
//      "33id-peer-identity-announcement"), or
//   b. a wrapper { "announcement": <announcement>, ...metadata } where
//      metadata is endpoint bookkeeping (address, lastSeen, ...).
//      Metadata may not claim trust: keys mentioning approval / trust /
//      authentication are rejected (an announcement is
//      local-unapproved by construction and no sibling field may
//      upgrade it), and identityId/publicKey/project metadata, when
//      present, must match the announcement exactly.
// Bounds, consistent with the set checker: at most MAX_ANNOUNCEMENTS
// entries (checked before any signature work), an empty list is
// rejected (an empty set proves nothing), and the raw input is capped
// at MAX_INPUT_BYTES. Duplicate (identityId, project) pairs, nonce
// reuse, key/identity binding conflicts, forged "approved" status, bad
// signatures and expiry are all caught by the delegated set check.
// Usage: node tools/peer-identity-peers-check.mjs [peers.json | -]
//        (no argument, or "-", reads stdin — e.g. curl .../api/identity/peers | node tools/peer-identity-peers-check.mjs)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  validatePeerIdentitySet, summarizePeerSet, MAX_ANNOUNCEMENTS,
} from "./peer-identity-set-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export { MAX_ANNOUNCEMENTS };
export const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const TOP_LEVEL_FIELDS = ["peers", "count", "generatedAt", "generatedAtEpoch"];
// Metadata keys that would let an endpoint (or a relay rewriting its
// output) claim more than key possession. The announcement itself is
// closed-format and local-unapproved; siblings get no say.
const TRUST_CLAIM_KEY = /approv|trusted|authenticat/i;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Extract announcements from a peers-endpoint payload. Returns
// { announcements, errors, shape, generatedAt, generatedAtEpoch } where
// shape is "bare-array" | "peers-object" | null. On any error the
// announcements list is still returned for inspection but must not be
// trusted; validatePeersPayload() is the fail-closed entry point.
export function extractPeerAnnouncements(payload) {
  const errors = [];
  let entries, shape = null, generatedAt, generatedAtEpoch;
  if (Array.isArray(payload)) {
    entries = payload;
    shape = "bare-array";
  } else if (isObject(payload)) {
    for (const k of Object.keys(payload))
      if (!TOP_LEVEL_FIELDS.includes(k))
        errors.push(`unknown top-level field: ${k} (peers payload is closed; claimed approval counts fail closed)`);
    if (!Array.isArray(payload.peers)) {
      errors.push("peers payload must be a bare array or an object with a \"peers\" array");
      return { announcements: [], errors, shape, generatedAt, generatedAtEpoch };
    }
    entries = payload.peers;
    shape = "peers-object";
    if ("count" in payload && payload.count !== entries.length)
      errors.push(`count ${JSON.stringify(payload.count)} does not match peers length ${entries.length}`);
    generatedAt = payload.generatedAt;
    generatedAtEpoch = payload.generatedAtEpoch;
  } else {
    errors.push("peers payload must be a bare array or an object with a \"peers\" array");
    return { announcements: [], errors, shape, generatedAt, generatedAtEpoch };
  }

  if (entries.length > MAX_ANNOUNCEMENTS) {
    errors.push(`peers has ${entries.length} entries, maximum is ${MAX_ANNOUNCEMENTS}`);
    return { announcements: [], errors, shape, generatedAt, generatedAtEpoch };
  }

  const announcements = [];
  entries.forEach((entry, i) => {
    if (!isObject(entry)) {
      errors.push(`peers[${i}]: entry must be an announcement object or a {announcement, ...metadata} wrapper`);
      return;
    }
    const hasAnnouncement = "announcement" in entry;
    const looksBare = entry.kind === "33id-peer-identity-announcement";
    if (hasAnnouncement && looksBare) {
      errors.push(`peers[${i}]: ambiguous entry (both a bare announcement and an "announcement" wrapper); refusing to guess`);
      return;
    }
    if (!hasAnnouncement) {
      if (!looksBare) {
        errors.push(`peers[${i}]: entry is neither a bare announcement (kind "33id-peer-identity-announcement") nor a {announcement, ...metadata} wrapper`);
        return;
      }
      announcements.push(entry);
      return;
    }
    if (!isObject(entry.announcement)) {
      errors.push(`peers[${i}]: "announcement" must be an announcement object`);
      return;
    }
    for (const [k, v] of Object.entries(entry)) {
      if (k === "announcement") continue;
      if (TRUST_CLAIM_KEY.test(k))
        errors.push(`peers[${i}]: metadata field "${k}" claims trust; announcements are local-unapproved and metadata cannot upgrade them`);
      else if (["identityId", "publicKey", "project"].includes(k) && v !== entry.announcement[k])
        errors.push(`peers[${i}]: metadata ${k} does not match the announcement's ${k}`);
    }
    announcements.push(entry.announcement);
  });
  return { announcements, errors, shape, generatedAt, generatedAtEpoch };
}

// Full fail-closed validation of a peers-endpoint payload: extraction
// plus the existing set check over the extracted announcements.
// Set-check errors are re-indexed from announcements[i] to peers[i] so
// they point at the endpoint output the operator actually captured.
export function validatePeersPayload(payload, { nowEpoch } = {}) {
  const { announcements, errors, generatedAt, generatedAtEpoch } =
    extractPeerAnnouncements(payload);
  if (errors.length) return errors;
  const set = { version: 1, kind: "33id-peer-identity-set", announcements };
  if (generatedAt !== undefined) set.generatedAt = generatedAt;
  if (generatedAtEpoch !== undefined) set.generatedAtEpoch = generatedAtEpoch;
  return validatePeerIdentitySet(set, { nowEpoch }).map((e) =>
    e.replace(/^announcements\[(\d+)\]/, "peers[$1]")
     .replace(/^announcements /, "peers "));
}

// Parse + validate raw endpoint output text. Bounded before parsing so
// a hostile or broken endpoint cannot make the checker chew unbounded
// input; strict JSON so duplicate keys cannot smuggle a second block.
export function validatePeersText(text, { nowEpoch } = {}) {
  if (typeof text !== "string") return ["input must be a string"];
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_INPUT_BYTES)
    return [`input is ${bytes} bytes, maximum is ${MAX_INPUT_BYTES}`];
  const { value, errors } = parseStrictJson(text);
  return errors.length ? errors : validatePeersPayload(value, { nowEpoch });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [path, ...extra] = process.argv.slice(2);
  if (extra.length) {
    console.error("usage: peer-identity-peers-check.mjs [peers.json | -]");
    process.exit(2);
  }
  let text, errors;
  try {
    text = (!path || path === "-") ? readFileSync(0, "utf8") : readFileSync(path, "utf8");
  } catch (e) {
    console.error(`Peer-identity peers check FAILED (fail-closed):\n- cannot read input: ${e.message}`);
    process.exit(1);
  }
  errors = validatePeersText(text, { nowEpoch: Math.floor(Date.now() / 1000) });
  if (errors.length) {
    console.error(`Peer-identity peers check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  const { value } = parseStrictJson(text);
  const { announcements, shape } = extractPeerAnnouncements(value);
  const s = summarizePeerSet({ announcements });
  console.log(`Peer-identity peers check OK: ${s.total} announcement(s) ` +
    `(${shape}), ${s.distinctIdentities} distinct identit${s.distinctIdentities === 1 ? "y" : "ies"}, ` +
    `all local-unapproved, approved: 0 (key possession only; NOT approval ` +
    `or account authentication).`);
}
