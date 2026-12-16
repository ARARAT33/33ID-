# 33ID Peer/Device Identity Announcement Contract v1

**Status:** Versioned contract (v1). No project implements emitting or
consuming announcements yet — AWENET has its own node identity and AWEOS has
a local device identity, but neither announces under this contract today.
This document plus the checker/vectors define the interop target; nothing
here claims a live integration.

## Purpose

One identity derivation for every project, so the same Ed25519 key is the
same identity everywhere: `identityId` is `33id:ed25519:` +
base64url(SHA-256(raw 32-byte public key)) — identical to the
device-approval contract (`IDENTITY/DEVICE-APPROVAL-CONTRACT.md`). An AWENET
peer and an AWEOS device holding the same key announce the same
`identityId`; different keys never collide into one identity.

## Semantics (fail-closed)

- An announcement is a **self-signed, expiring statement of key possession
  only**. Its `status` is always `local-unapproved` — the default state of
  the device-approval contract. Any other status (e.g. `approved`) is
  invalid and must be rejected.
- It is **not** approval and **not** account authentication. A
  device-approval grant (`approved-local-only`, itself local-only) never
  upgrades an announcement; binding only proves both records name the same
  key.
- `project`/`subjectKind` pairs are fixed: `AWENET`/`awenet-peer`,
  `AWEOS`/`aweos-device`, `AWE_OS_Cellkernel`/`cellkernel-node`,
  `33ID-`/`33id-governance`. Out-of-scope projects are rejected.
- TTL ≤ 7 days; expiry (or a future `issuedAt`) returns the identity to
  unannounced `local-unapproved`. `nonce` is 32 fresh random bytes per
  announcement (replay scoping for consumers that track seen nonces).
- Closed object: unknown fields (e.g. a claimed remote approver) are
  rejected. `capabilities` are at most 32 unique lowercase capability
  strings and are inside the signed payload, so they cannot be widened
  after signing.

## Record and canonical signed payload

Schema: `SCHEMAS/peer-identity-announcement.schema.json`
(`kind: 33id-peer-identity-announcement`).

Payload (UTF-8, `\n`-joined, Ed25519): `33id-peer-announcement-v1`,
identityId, project, subjectKind, status, nonce, capabilities joined with
`,`, issuedAtEpoch, expiresAtEpoch.

## Conformance

`tools/peer-identity-check.mjs <announcement.json>` validates structure,
project/subject pairing, TTL/expiry, identity derivation and signature with
no dependencies (Node ≥ 20), parsing strictly (duplicate keys rejected).
`SCHEMAS/test-vectors/peer-identity-vectors.json` holds genuinely signed
AWENET-peer and AWEOS-device announcements from one throwaway key (private
key discarded) plus invalid cases every implementation must reject; they
run in CI via `tools/peer-identity-check.test.mjs`. Passing the checker
proves only that a record is well-formed, unexpired and signed by the key
it names — never that any party approved the peer or device.
