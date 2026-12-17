# 33ID Device-Approval Contract v1

**Status:** Versioned contract (v1) describing the already-implemented AWEOS
local flow (`awe-device-identity` + `awe-device-approval`). A remote approver
flow is **not** implemented and is not claimed by this contract.

## States (fail-closed, exhaustive)

| State | Meaning |
|---|---|
| `local-unapproved` | Fresh device key exists; no party has approved this device. Default and fallback state. |
| `pending-local` | Signed approval request created locally; nothing was sent anywhere. |
| `approved-local-only` | Local operator grant, signed by the device's own key, expiring. **Not** remote authentication or account approval. |

Any other status value (e.g. `approved`) is invalid and must be rejected.
Expiry returns the device to `local-unapproved`. Missing/corrupt records,
loose private-key permissions (not `0600`), or unavailable crypto must fail
closed, never degrade to an approved state.

## Records

- Request: `SCHEMAS/device-approval-request.schema.json`
  (`kind: aweos-device-approval-request`, audience
  `https://33id.awe/local-device-approval`, TTL ≤ 1440 minutes).
- Grant: `SCHEMAS/device-approval-grant.schema.json`
  (`kind: aweos-device-approval-grant`, TTL ≤ 10080 minutes), bound to the
  request's `identityId`, `challenge`, `scope` and `publicKey`.
- `identityId` is `33id:ed25519:` + base64url(SHA-256(raw 32-byte public key)).
- `challenge` is canonical unpadded base64url, at least 40 chars
  (≥ 30 bytes): padding bits zero, no `=` padding, no other characters.
  A non-canonical alias decodes to the same challenge bytes but would not
  string-match the bound grant, and any other character (e.g. a newline)
  would break the newline-joined signed payload's field boundaries. The
  same canonical rule applies to `identityId`, `publicKey` and `signature`.
- Both records are closed objects: unknown fields (e.g. a claimed remote
  approver) are rejected.
- Epoch seconds (`issuedAtEpoch`/`grantedAtEpoch`/`expiresAtEpoch`) must
  lie in `0..253402300799` (1970–9999); out-of-range values are rejected
  with an error, never crash a checker.

## Canonical signed payloads (UTF-8, `\n`-joined, Ed25519)

Request: `33id-proof-v1`, identityId, challenge, audience, issuedAtEpoch,
expiresAtEpoch.
Grant: `33id-local-grant-v1`, identityId, challenge, scope, grantedAtEpoch,
expiresAtEpoch.

## Conformance

`tools/device-approval-check.mjs <request.json> [grant.json]` validates
structure, TTL/expiry, identity derivation and signatures with no
dependencies (Node ≥ 20). `SCHEMAS/test-vectors/device-approval-vectors.json`
holds a genuinely signed valid pair (throwaway key, private key discarded)
plus invalid cases every implementation must reject; they run in CI via
`tools/device-approval-check.test.mjs`, are executable via
`node tools/device-approval-vectors.mjs` (valid pair accepted at
`nowEpoch`, every invalid request/grant/pair rejected with its
`expectError`, weakened vector sets fail closed), and are always
self-checked by the conformance runner's `device-approval-vectors`
job — which never substitutes for checking real supplied records. Passing the checker proves only that
a local record is well-formed and unexpired — never that any remote party
approved the device.
