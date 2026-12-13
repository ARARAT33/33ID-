import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createAWECoreClient } from "../src/index.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

function makeTransport(overrides = {}) {
  const calls = [];
  return {
    calls,
    async handshake(request) {
      calls.push(["handshake", request]);
      return {
        protocolVersion: "1.0",
        coreVersion: "0.1.0",
        sessionId: "session-id-1234567890",
        challenge: request.challenge,
        capabilities: ["storage.app-sandbox", "compute.sandbox"],
        expiresAt: new Date(Date.now() + 60000).toISOString()
      };
    },
    async requestConsent(request) {
      calls.push(["consent", request]);
      return {
        capability: request.capability,
        granted: true,
        grantId: "grant-id-1234567890",
        expiresAt: new Date(Date.now() + 30000).toISOString()
      };
    },
    async invoke(request) {
      calls.push(["invoke", request]);
      return { ok: true };
    },
    async close(request) {
      calls.push(["close", request]);
    },
    ...overrides
  };
}

test("connects with a challenge-bound handshake", async () => {
  const transport = makeTransport();
  const client = createAWECoreClient({ transport, origin: "https://awe.example" });
  const status = await client.connect();
  assert.equal(status.state, "connected");
  assert.equal(status.coreVersion, "0.1.0");
  assert.equal(transport.calls[0][1].origin, "https://awe.example");
});

test("rejects a mismatched challenge", async () => {
  const transport = makeTransport({
    async handshake() {
      return {
        protocolVersion: "1.0", coreVersion: "0.1.0",
        sessionId: "session-id-1234567890", challenge: "wrong",
        capabilities: [], expiresAt: new Date(Date.now() + 60000).toISOString()
      };
    }
  });
  const client = createAWECoreClient({ transport, origin: "https://awe.example" });
  await assert.rejects(client.connect(), /challenge mismatch/);
  assert.equal(client.getStatus().state, "disconnected");
});

test("does not invoke a capability before explicit consent", async () => {
  const client = createAWECoreClient({ transport: makeTransport(), origin: "https://awe.example" });
  await client.connect();
  await assert.rejects(
    client.invoke({ capability: "storage.app-sandbox", method: "storage.read" }),
    /permission is missing/
  );
});

test("requires capability consent before invoking", async () => {
  const transport = makeTransport();
  const client = createAWECoreClient({ transport, origin: "https://awe.example" });
  await client.connect();
  const permission = await client.requestCapability("storage.app-sandbox", "Save this app's settings locally.");
  assert.equal(permission.granted, true);
  const result = await client.invoke({
    capability: "storage.app-sandbox",
    method: "storage.read",
    params: { key: "theme" }
  });
  assert.equal(result.ok, true);
  assert.equal(transport.calls.filter(call => call[0] === "invoke").length, 1);
});

test("does not store a denied permission", async () => {
  const transport = makeTransport({
    async requestConsent(request) {
      return { capability: request.capability, granted: false };
    }
  });
  const client = createAWECoreClient({ transport, origin: "https://awe.example" });
  await client.connect();
  const result = await client.requestCapability("compute.sandbox", "Run a user-approved local calculation.");
  assert.equal(result.granted, false);
  await assert.rejects(
    client.invoke({ capability: "compute.sandbox", method: "compute.run" }),
    /permission is missing/
  );
});

test("clears permissions on disconnect", async () => {
  const transport = makeTransport();
  const client = createAWECoreClient({ transport, origin: "https://awe.example" });
  await client.connect();
  await client.requestCapability("storage.app-sandbox", "Save this app's settings locally.");
  await client.disconnect();
  assert.equal(client.getStatus().state, "disconnected");
  assert.deepEqual(client.getStatus().grantedCapabilities, []);
  assert.equal(transport.calls.at(-1)[0], "close");
});

test("rejects invalid origins and unsupported capabilities", async () => {
  assert.throws(() => createAWECoreClient({ transport: makeTransport(), origin: "null" }), /origin/);
  const client = createAWECoreClient({ transport: makeTransport(), origin: "https://awe.example" });
  await assert.rejects(client.requestCapability("device.root-access", "Give this site full access to the device."), /Unsupported AWE Core capability/);
});
