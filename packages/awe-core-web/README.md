# @awe/core-web

A small, dependency-free, transport-agnostic browser SDK for the AWE Core capability protocol.

## Important security boundary

This package is a **website-side client**, not the installed AWE Core runtime, browser extension, Native Messaging host, or operating-system service. It deliberately does not scan localhost ports, enumerate installed programs, or attempt to access device files.

A production integration must inject a trusted transport adapter implemented by the official browser extension/native-messaging integration. That adapter and the native host must independently validate the exact requesting origin, session, challenge, grant, expiry and capability on every operation. The browser SDK is not a security boundary against a malicious website or compromised extension.

## Quick start

```js
import { createAWECoreClient } from "@awe/core-web";

// Supply the official, origin-verifying transport adapter.
// Do not replace it with an arbitrary localhost endpoint.
const core = createAWECoreClient({
  transport: trustedAweCoreTransport,
  origin: window.location.origin
});

try {
  await core.connect();
  const permission = await core.requestCapability(
    "storage.app-sandbox",
    "Save this application's settings locally."
  );
  if (permission.granted) {
    await core.invoke({
      capability: "storage.app-sandbox",
      method: "storage.read",
      params: { key: "settings" }
    });
  }
} catch {
  // Keep the site usable in Browser Mode.
}
```

## Contract

The transport must implement:

- `handshake({ protocolVersion, origin, challenge })`
- `requestConsent({ sessionId, origin, capability, purpose, limits })`
- `invoke({ sessionId, origin, capability, grantId, method, params })`
- `close({ sessionId, origin })`

The native host must display the permission prompt itself. A webpage cannot self-approve a grant. Grants are capability-specific, expire no later than the Core session, and are cleared by disconnect.

## Development

Requires Node.js 20 or newer.

```sh
npm test
```

This SDK is an experimental 0.1.0 reference implementation. It does not yet provide a production transport, native runtime, account identity, AWENET connector, installer, updater, or signed release.
