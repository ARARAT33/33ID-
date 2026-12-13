# @awe/identity-core

Local-first 33ID identity primitives using Web Crypto Ed25519.

## What it does

- Creates a local Ed25519 signing keypair.
- Requires the private key to be non-extractable.
- Derives a stable opaque identifier from SHA-256 of the public key.
- Stores the CryptoKey through an injected structured-clone storage adapter (IndexedDB adapter included).
- Signs short-lived, audience-bound server challenges.
- Verifies proof signatures, audience, identity ID and expiry.

## Example

```js
import {
  createIndexedDbIdentityStore,
  createLocalIdentity,
  verifyIdentityProof
} from "@awe/identity-core";

const identity = createLocalIdentity({ store: createIndexedDbIdentityStore() });
const profile = await identity.getPublicIdentity() ?? await identity.create();

const proof = await identity.signChallenge({
  challenge: serverIssuedSingleUseNonce,
  audience: "https://proschool.ai.studio",
  expiresAt: new Date(Date.now() + 60_000).toISOString()
});

// A relying party verifies the proof against its own audience.
const valid = await verifyIdentityProof(proof, {
  expectedAudience: "https://proschool.ai.studio"
});
```

## Security and limitations

- This is a local key and proof library, not a complete account system, login service, federation server or recovery solution.
- The private CryptoKey is non-extractable and should be stored in IndexedDB; the in-memory store is for tests only.
- A relying service must issue unpredictable, single-use challenges and store consumed nonces to prevent replay.
- Proofs are audience-bound and expire within five minutes.
- No personal details are embedded in the 33ID identifier.
- Device loss, backup, key rotation, recovery, account linking and revocation need separate reviewed protocols.
- Use HTTPS and a secure browser context. Browser/OS compromise can still expose signing operations.
- Do not treat a valid signature as authorization; the relying service must apply its own access policy.

## Development

Requires Node.js 20 or newer. Run `npm test`.
