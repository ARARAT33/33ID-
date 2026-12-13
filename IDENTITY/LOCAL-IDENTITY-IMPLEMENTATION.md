# 33ID Local Identity — Reference Implementation

**Status:** Experimental 0.1.0 library; not a complete account/federation service.

The package at packages/identity-core implements local Ed25519 identity primitives. A local private key is generated as non-extractable Web Crypto key material and stored via a structured-clone adapter. The public identifier is derived from the SHA-256 digest of the raw public key:

`33id:ed25519:<base64url-sha256-public-key>`

A relying service can issue a cryptographically random, single-use challenge. The local identity signs a canonical proof bound to the exact HTTPS audience and a maximum five-minute validity period. The relying service verifies the signature, audience, expiry and identity identifier.

## Critical security boundaries

- A 33ID identifier is public and is not authentication by itself.
- A signature proves possession of the corresponding private key for the signed payload; it does not grant authorization.
- Relying services must generate high-entropy challenges and persistently reject nonce reuse.
- The private key is never returned by the package or included in proofs.
- IndexedDB CryptoKey persistence depends on browser/platform support.
- The in-memory adapter is for tests only and is not durable storage.
- Device loss, secure backup, recovery, key rotation, revocation, multi-device identity, federation and account linking remain unimplemented.
- A compromised browser/device can still invoke the key for signing; non-extractability does not prevent malware from using an unlocked runtime.

## Conformance tests

The package tests key non-extractability, stable identifiers, challenge signing, signature verification, audience mismatch, payload tampering, expiry, HTTPS requirements and local record deletion.
