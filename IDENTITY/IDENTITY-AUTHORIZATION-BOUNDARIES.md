# 33ID Identity, Authentication and Authorization Boundaries

**Status:** Proposed

These concepts must remain separate across all AWE projects.

## Identifier

A 33ID identifier names a subject such as a person/account, device, application, service or resource. An identifier is not a password, proof of ownership, session token or permission.

## Authentication

Authentication establishes control of a credential. Implementations should prefer modern cryptographic authentication and avoid treating a public identifier, email address, device name or browser fingerprint as proof.

Authentication flows must define:
- Credential creation and protected storage.
- Challenge/response or trusted federation flow.
- Session lifetime and renewal.
- Key rotation and recovery.
- Device/session revocation.
- Account linking and unlinking.
- Lost-device and compromised-key procedures.

## Authorization

Authorization decides whether an authenticated principal may perform a specific action on a specific resource. Use least privilege, explicit scopes, short-lived grants where practical and auditable revocation.

AWE Core capability permissions are local grants and must not automatically become cloud-account permissions. AWENET resource-sharing permissions must be separate for CPU, GPU, storage, bandwidth and peer relay.

## Privacy

Do not expose stable device fingerprints or private identity claims in public discovery. Share only the minimum claims required for a transaction. Identity providers and relying applications must document retention, data use and deletion.

## Interoperability

All identity tokens and claims crossing project boundaries require an explicit schema, issuer/audience validation, expiry, signature or equivalent proof validation, and versioning. Never accept an unsigned user-supplied identity string as authenticated identity.

## Acceptance criteria

- Identifier and authentication are separate in code and documentation.
- Authorization is checked at each protected boundary.
- Sessions and device credentials can be revoked.
- Local Core permissions are independent and revocable.
- AWENET resource sharing is opt-in and granular.
- Sensitive tokens and private keys are never logged or committed.
- Cross-project identity tests include expired, malformed, wrong-audience and revoked credentials.
