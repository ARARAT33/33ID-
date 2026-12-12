# AWE Core Website Integration Standard

**Status:** Proposed  
**Applies to:** All AWE websites and browser applications that claim AWE Core compatibility.

## Required behavior

1. Every site must start in Browser Mode and remain usable without AWE Core.
2. Every site must display a clear Core availability state: unavailable, detected, connected, permission-required, or incompatible.
3. Detection must use only the official 33ID-approved bridge. Do not scan arbitrary ports or fingerprint the device.
4. Sites must negotiate protocol versions and capabilities before using Core features.
5. Sites must request the minimum capability set for the current action.
6. Sites must show why a permission is needed, what data/resource is involved, duration or limits, and how to revoke it.
7. Sites must handle Core disconnects, crashes, stale sessions and version mismatch without losing unsaved user work.
8. Sites must never assume AWENET is installed or enabled.
9. Sites must not silently download, execute, install or update native software.
10. Sites must provide accessible install instructions and signed official download links where an installer exists.

## Standard state machine

`BROWSER_ONLY → CORE_DISCOVERED → HANDSHAKE_PENDING → CORE_CONNECTED → PERMISSION_PENDING → CORE_ENABLED`

Failure or disconnect returns to `BROWSER_ONLY` or a clearly labelled restricted state. A detected process is not a trusted session.

## Suggested integration contract

A bridge implementation should expose a single versioned handshake and a capability manifest. The exact wire format is owned by the AWE Core implementation and must be published with JSON Schema, threat model and conformance tests before being marked Accepted by 33ID.

The initial conceptual manifest fields are:
- `protocolVersion`
- `coreVersion`
- `instanceId` (ephemeral, non-identifying)
- `capabilities[]`
- `platform`
- `sessionNonce`
- `expiresAt`

Do not include serial numbers, machine names, account secrets or stable hardware fingerprints.

## Install experience

The intended user journey is simple: download from the official AWE source, verify publisher/signature, install, open Core, return to the AWE site, and approve requested permissions. "Two-click" is a usability target, not a promise that every operating system or browser can install software in exactly two clicks.

## Required tests

- Core absent: site remains functional.
- Core present but incompatible: clear explanation and fallback.
- Forged or replayed handshake: rejected.
- Unapproved origin: rejected.
- Permission denied or revoked: operation stops safely.
- Core disconnect: browser experience remains available.
- No AWENET connector: all non-network features remain usable.
