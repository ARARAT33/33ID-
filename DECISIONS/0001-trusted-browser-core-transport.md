# ADR-0001: Trusted Browser-to-Core Transport

- **Status:** Proposed
- **Date:** 2026-12-13
- **Decision owners:** AWE / 33ID maintainers
- **Affected projects:** AWE Core, AWE websites, browser integrations, AWEOS, AWE_OS_Cellkernel

## Context

AWE websites need to discover whether the user's device has AWE Core and request narrowly scoped local capabilities. Ordinary web pages cannot enumerate installed applications. A local HTTP listener can introduce cross-site request forgery, DNS rebinding, origin spoofing and local privilege escalation if implemented carelessly.

## Options considered

1. **Arbitrary localhost port scanning:** rejected. It fingerprints devices, is unreliable and creates security risks.
2. **Unauthenticated localhost HTTP API:** rejected. A local service exposed to arbitrary origins is not an acceptable trust boundary.
3. **Browser extension plus Native Messaging host:** preferred direction. The extension can mediate a browser-to-native channel and the native host can validate the exact origin and enforce consent.
4. **Browser-only mode:** required fallback. Sites remain useful without a native integration.

## Decision

The website SDK is transport-agnostic and accepts only an explicitly supplied trusted adapter. The production adapter should use a reviewed browser extension and Native Messaging host where platform support permits. A loopback transport may be considered only through a separate security-reviewed ADR and must include exact origin validation, anti-CSRF protection, unpredictable short-lived challenges, session binding, strict CORS, host-header/DNS-rebinding defenses, rate limits and a minimal allowlisted API.

The native host—not the webpage—must display permission prompts and independently enforce each capability, grant expiry, revocation and origin restrictions on every operation. Challenge equality in the browser SDK is not proof of host authenticity by itself.

## Consequences

- No automatic localhost port scanning.
- No hidden native installation or silent launch.
- Browser Mode is always available.
- The first SDK can be tested with mock transports without pretending that a production bridge exists.
- A real extension/native host, installer, signatures and cross-platform integration tests are separate release gates.

## Evidence

- packages/awe-core-web/
- SCHEMAS/core-handshake-request.schema.json
- SCHEMAS/core-handshake-response.schema.json
- GOVERNANCE/CORE-WEB-SDK-STATUS.md
