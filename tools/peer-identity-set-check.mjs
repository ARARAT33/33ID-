#!/usr/bin/env node
// 33ID peer/device identity announcement SET checker (see
// IDENTITY/PEER-IDENTITY-CONTRACT.md and
// SCHEMAS/peer-identity-set.schema.json).
//
// tools/peer-identity-check.mjs validates ONE announcement. Consumers
// (an AWENET peer table, an AWEOS device list, a dashboard snapshot)
// hold a SET of them, and set-level attacks are invisible to the
// single-record check. This checker FAILS CLOSED on:
//   - any member announcement failing the single-record check (forged
//     "approved" status, bad signature, expiry, over-long TTL, ...),
//     reported with its index;
//   - two announcements for the same (identityId, project) pair — a
//     renewal must replace, never coexist, or a consumer cannot tell
//     which capabilities/expiry to trust;
//   - nonce reuse anywhere in the set, even across identities or
//     projects (replay scoping in the contract is per-announcement
//     freshness; a repeated nonce is never fresh);
//   - one identityId bound to two publicKeys, or one publicKey bound
//     to two identityIds (defense in depth behind the derivation
//     check: the binding must be a bijection within the set);
//   - an empty or oversized set, unknown top-level fields (e.g. a
//     claimed "approvedCount"), or a generatedAt that predates a
//     member's issuance or lies in the future.
// The same identityId in DIFFERENT projects with the same key is the
// intended interop case (one key, one identity everywhere) and passes.
// Approval accounting is fail-closed by construction: every member is
// local-unapproved, so summarizePeerSet() always reports approved: 0 —
// there is no input that makes this tool count an approval.
// Usage: node tools/peer-identity-set-check.mjs <set.json>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateAnnouncement, MIN_EPOCH, MAX_EPOCH } from "./peer-identity-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const MAX_ANNOUNCEMENTS = 1024;
const FIELDS = ["version", "kind", "generatedAt", "generatedAtEpoch",
  "announcements", "note"];
const isoOf = (epoch) => new Date(epoch * 1000).toISOString().replace(".000Z", "Z");

export function validatePeerIdentitySet(set, { nowEpoch } = {}) {
  if (!set || typeof set !== "object" || Array.isArray(set))
    return ["peer identity set must be an object"];
  const errors = Object.keys(set).filter((k) => !FIELDS.includes(k))
    .map((k) => `unknown field: ${k} (set v1 is closed; claimed approval counts fail closed)`);
  if (set.version !== 1) errors.push("version must be 1");
  if (set.kind !== "33id-peer-identity-set")
    errors.push("kind must be 33id-peer-identity-set");
  if ("note" in set && typeof set.note !== "string") errors.push("note must be a string");
  if (!Array.isArray(set.announcements)) {
    errors.push("announcements must be an array");
    return errors;
  }
  if (set.announcements.length === 0)
    errors.push("announcements must not be empty (an empty set proves nothing)");
  if (set.announcements.length > MAX_ANNOUNCEMENTS) {
    errors.push(`announcements has ${set.announcements.length} entries, maximum is ${MAX_ANNOUNCEMENTS}`);
    return errors; // do not spend signature checks on an oversized set
  }

  const byIdentityProject = new Map();
  const nonceOwner = new Map();
  const keyByIdentity = new Map();
  const identityByKey = new Map();
  let latestIssued = null;
  set.announcements.forEach((a, i) => {
    for (const e of validateAnnouncement(a, { nowEpoch }))
      errors.push(`announcements[${i}]: ${e}`);
    if (!a || typeof a !== "object" || Array.isArray(a)) return;
    if (Number.isInteger(a.issuedAtEpoch))
      latestIssued = Math.max(latestIssued ?? a.issuedAtEpoch, a.issuedAtEpoch);
    const pair = `${a.identityId} ${a.project}`;
    if (byIdentityProject.has(pair))
      errors.push(`announcements[${i}]: duplicate announcement for identityId ${a.identityId} in project ${a.project} (already at announcements[${byIdentityProject.get(pair)}]; a renewal must replace, not coexist)`);
    else byIdentityProject.set(pair, i);
    if (typeof a.nonce === "string") {
      if (nonceOwner.has(a.nonce))
        errors.push(`announcements[${i}]: nonce reused (first seen at announcements[${nonceOwner.get(a.nonce)}]); nonces are single-use replay scope`);
      else nonceOwner.set(a.nonce, i);
    }
    if (typeof a.identityId === "string" && typeof a.publicKey === "string") {
      const prevKey = keyByIdentity.get(a.identityId);
      if (prevKey !== undefined && prevKey !== a.publicKey)
        errors.push(`announcements[${i}]: identityId ${a.identityId} is bound to two different publicKeys in this set`);
      else keyByIdentity.set(a.identityId, a.publicKey);
      const prevId = identityByKey.get(a.publicKey);
      if (prevId !== undefined && prevId !== a.identityId)
        errors.push(`announcements[${i}]: publicKey is bound to two different identityIds in this set (${prevId} and ${a.identityId})`);
      else identityByKey.set(a.publicKey, a.identityId);
    }
  });

  const hasGen = "generatedAt" in set, hasGenEpoch = "generatedAtEpoch" in set;
  if (hasGen !== hasGenEpoch)
    errors.push("generatedAt and generatedAtEpoch must appear together");
  else if (hasGenEpoch) {
    if (!Number.isInteger(set.generatedAtEpoch))
      errors.push("generatedAtEpoch must be integer epoch seconds");
    else if (set.generatedAtEpoch < MIN_EPOCH || set.generatedAtEpoch > MAX_EPOCH)
      errors.push(`generatedAtEpoch out of range (${MIN_EPOCH}..${MAX_EPOCH})`);
    else {
      if (set.generatedAt !== isoOf(set.generatedAtEpoch))
        errors.push("generatedAt does not match generatedAtEpoch");
      if (latestIssued !== null && set.generatedAtEpoch < latestIssued)
        errors.push("generatedAtEpoch predates a member announcement's issuedAtEpoch (set cannot contain a not-yet-issued announcement)");
      if (nowEpoch !== undefined && set.generatedAtEpoch > nowEpoch)
        errors.push("generatedAtEpoch is in the future");
    }
  }
  return errors;
}

// Counts for display/reporting. Call only on a set that passed
// validatePeerIdentitySet. `approved` is structurally 0: announcements
// are local-unapproved by construction and no set-level field can
// upgrade them, so this summary can never over-claim approval.
export function summarizePeerSet(set) {
  const announcements = Array.isArray(set?.announcements) ? set.announcements : [];
  const byProject = {};
  for (const a of announcements)
    if (a && typeof a.project === "string")
      byProject[a.project] = (byProject[a.project] ?? 0) + 1;
  return {
    total: announcements.length,
    distinctIdentities: new Set(announcements.map((a) => a?.identityId)).size,
    byProject,
    localUnapproved: announcements.length,
    approved: 0,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path) {
    console.error("usage: peer-identity-set-check.mjs <set.json>");
    process.exit(2);
  }
  let set, errors;
  try {
    const { value, errors: parseErrors } = parseStrictJson(readFileSync(path, "utf8"));
    set = value;
    errors = parseErrors.length ? parseErrors
      : validatePeerIdentitySet(value, { nowEpoch: Math.floor(Date.now() / 1000) });
  } catch (e) {
    errors = [`cannot read file: ${e.message}`];
  }
  if (errors.length) {
    console.error(`Peer-identity set check FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  const s = summarizePeerSet(set);
  console.log(`Peer-identity set check OK: ${s.total} announcement(s), ` +
    `${s.distinctIdentities} distinct identit${s.distinctIdentities === 1 ? "y" : "ies"}, ` +
    `all local-unapproved, approved: 0 (key possession only; NOT approval ` +
    `or account authentication).`);
}
