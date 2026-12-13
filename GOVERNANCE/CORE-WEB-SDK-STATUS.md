# AWE Core Web SDK — Implementation Status

**Release target:** 0.1.0 experimental reference client  
**Current status:** SDK source and unit tests added; production Core runtime and trusted transport are not implemented by this package.

## Delivered in this phase

- Dependency-free browser-side SDK with explicit transport injection.
- Challenge-bound handshake request and response validation.
- Protocol major-version check.
- Capability allowlist.
- Explicit per-capability consent flow.
- Session/grant expiry handling and disconnect revocation.
- Example website that remains usable in Browser Mode.
- JSON Schemas for handshake and permission contracts.
- Node.js unit tests and CI workflow.

## Deliberately not claimed

- No installed native AWE Core daemon or desktop application.
- No browser extension or Native Messaging host.
- No production transport implementation.
- No 33ID account authentication or federation.
- No AWENET connector or resource-sharing implementation.
- No signed installer, updater, code-signing identity or release provenance.
- No cross-platform integration test against Windows, macOS, Linux, Android or iOS.

## Security boundary

The SDK must only receive a transport from a trusted official extension/native host. A production host must independently validate browser origin, challenge freshness, session binding, consent, grant expiry and each capability on every operation. Never ship an arbitrary localhost listener as a substitute. Browser Mode must remain fully usable if the trusted adapter is absent.

## Release gates for 0.2.0

1. Threat-model review and accepted ADR for the extension/native-messaging architecture.
2. Trusted transport implementation with exact origin allowlist.
3. Native host permission UI and auditable, revocable grants.
4. Integration tests for CSRF, origin spoofing, replay, malformed payloads and disconnect.
5. Reproducible build and signed release artifacts.
6. At least one real AWE website integration tested end-to-end.
