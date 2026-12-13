# AWE Core — Shared Local Runtime Specification

**Status:** Proposed  
**Version:** 0.1.0  
**Authority:** 33ID; implementation belongs to the AWE Core project.

## 1. Purpose

AWE Core is the optional-to-install, common local runtime that unlocks advanced capabilities across AWE websites and applications. It is the shared bridge between browser-based AWE products and resources explicitly made available by the user's own device.

AWE Core is not a mandatory prerequisite for viewing or using the basic web experience. Every participating AWE website must support two modes:

- **Browser Mode:** the site works using browser capabilities only, with clearly disclosed limitations.
- **Core Mode:** after a secure handshake and explicit user permission, the site may use supported local capabilities exposed by AWE Core.

A site may describe Core as required for full AWE membership or advanced functions, but it must not falsely claim that Core is installed or silently install, launch, or grant access to it.

## 2. Core responsibilities

AWE Core should provide versioned, capability-based interfaces for:
- Runtime and health information.
- 33ID identity-provider integration.
- Local storage and user-selected files.
- Compute tasks and local execution in sandboxed environments.
- AWENET connectivity, only when installed, enabled and authorized.
- Application and extension management.
- Permission prompts, consent records and revocation.
- Updates, diagnostics and compatibility reporting.

Core must not become a hidden universal administrator, unrestricted remote shell, or automatic resource-sharing daemon.

## 3. Website entry flow

1. Load the AWE website normally over HTTPS.
2. Render a usable Browser Mode immediately; do not block the page while waiting for Core.
3. Offer a standards-based Core handshake using a documented browser-to-local bridge.
4. If no valid Core response is received, remain in Browser Mode and show a non-intrusive install offer.
5. If Core responds, validate protocol version, origin, challenge nonce, session binding and advertised capabilities.
6. Explain requested capabilities and ask for user consent before enabling them.
7. Show active mode and granted permissions in a persistent, accessible UI.
8. Re-check permission and Core health before sensitive operations; support disconnect and revocation.

## 4. Detection and browser bridge

Ordinary web pages cannot safely enumerate arbitrary installed desktop applications. Core presence must be detected only through an explicit, documented bridge, such as a Native Messaging host or a narrowly scoped loopback service.

The bridge must:
- Accept requests only from registered AWE origins and explicitly approved development origins.
- Validate the browser origin and reject wildcard CORS.
- Use unpredictable, short-lived challenge nonces and bind responses to the requesting origin and session.
- Reject cross-site requests and unauthenticated state-changing operations.
- Expose a small allowlisted API, not arbitrary filesystem, process, shell or network access.
- Return only a capability manifest and health metadata before consent.
- Rate-limit requests and log security-relevant events without collecting unnecessary personal data.
- Fail closed for sensitive operations and fail open to Browser Mode for the website.

Native Messaging is preferred where supported. A loopback bridge is an implementation option, not permission to expose an unauthenticated local control server.

## 5. Browser Mode

Browser Mode may use Web APIs such as Web Workers, WebAssembly, IndexedDB, Cache Storage, File System Access where supported, and browser-managed memory. It must:
- Explain browser-specific storage, memory and execution limits.
- Avoid claiming access to the whole device.
- Never silently upload local files.
- Provide export/backup where practical.
- Degrade gracefully when a browser API is unavailable.
- Avoid treating temporary browser memory as durable storage.

## 6. Core Mode capability model

Capabilities are granted individually, not as one blanket "trust AWE" permission. Suggested capability identifiers:
- `identity.read`
- `identity.sign`
- `storage.user-selected`
- `storage.app-sandbox`
- `compute.sandbox`
- `network.awenet.connect`
- `network.awenet.share-bandwidth`
- `resources.share-cpu`
- `resources.share-storage`
- `device.notifications`

Resource sharing is always opt-in, bounded by user-defined limits, visible, pausable and revocable. No website may enable CPU, GPU, disk, bandwidth or peer relay sharing by default.

## 7. Identity and AWENET

33ID defines identity and authorization contracts; Core provides a local connector. A stable identifier is not proof of authentication. Authentication must use cryptographic proof or a trusted identity flow, and authorization must be checked for each protected operation.

AWENET is an optional connector. AWE websites must continue to work without AWENET. When available, the site may request specific network capabilities and must explain what traffic or resources will be shared.

## 8. Compatibility and updates

Core and website integrations must negotiate protocol versions and capabilities. Unknown capabilities are ignored. Breaking changes require a major protocol version and a documented migration window. Updates must be signed, verified, rollback-aware and delivered through a documented release channel.

## 9. Reference implementation status

The repository contains an experimental browser-side SDK at packages/awe-core-web/. It demonstrates transport injection, challenge-bound handshake validation, protocol-major negotiation, capability allowlisting, explicit consent requests, grant/session expiry and disconnect cleanup. It does not implement the native Core runtime, browser extension, Native Messaging host, trusted transport, identity provider, AWENET connector, installer or updater. Do not label the overall AWE Core system implemented or production-ready until those components and end-to-end security tests exist. See GOVERNANCE/CORE-WEB-SDK-STATUS.md.

## 10. Minimum acceptance criteria

- Browser Mode is usable without Core.
- Core handshake is origin-bound and challenge-based.
- No broad local privileges are granted by detection alone.
- Each sensitive capability requires explicit consent.
- Permissions can be reviewed and revoked.
- AWENET is optional and independently permissioned.
- Protocol and capability versions are documented.
- Security tests cover origin spoofing, CSRF, replay, malformed messages and unauthorized calls.
- UI exposes active mode, Core version and granted capabilities.
