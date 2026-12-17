import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  createLocalIdentity,
  createMemoryIdentityStore,
  verifyIdentityProof
} from "../src/index.js";

const cryptoApi = globalThis.crypto ?? webcrypto;

test("creates a stable public identifier and non-extractable private key", async () => {
  const store = createMemoryIdentityStore();
  const identity = createLocalIdentity({ cryptoApi, store });
  const profile = await identity.create();
  assert.match(profile.identityId, /^33id:ed25519:/);
  assert.equal(profile.algorithm, "Ed25519");
  const record = await store.get("33id.local-identity.v1");
  assert.equal(record.privateKey.extractable, false);
  assert.equal(record.publicKey.byteLength, 32);
});

test("refuses to overwrite an existing identity", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  await identity.create();
  await assert.rejects(identity.create(), /already exists/);
});

test("signs and verifies an audience-bound challenge", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  const profile = await identity.create();
  const proof = await identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "https://proschool.ai.studio",
    expiresAt: new Date(Date.now() + 60000).toISOString()
  });
  assert.equal(proof.identityId, profile.identityId);
  assert.equal(await verifyIdentityProof(proof, {
    cryptoApi,
    expectedAudience: "https://proschool.ai.studio"
  }), true);
});

test("rejects proof for a different audience", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  await identity.create();
  const proof = await identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "https://awe.example",
    expiresAt: new Date(Date.now() + 60000).toISOString()
  });
  assert.equal(await verifyIdentityProof(proof, {
    cryptoApi,
    expectedAudience: "https://other.example"
  }), false);
});

test("rejects tampered proof payloads", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  await identity.create();
  const proof = await identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "https://awe.example",
    expiresAt: new Date(Date.now() + 60000).toISOString()
  });
  assert.equal(await verifyIdentityProof({ ...proof, challenge: "attacker-challenge-123456789" }, {
    cryptoApi,
    expectedAudience: "https://awe.example"
  }), false);
});

test("rejects expired proofs", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  await identity.create();
  const proof = await identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "https://awe.example",
    expiresAt: new Date(Date.now() + 1000).toISOString()
  });
  assert.equal(await verifyIdentityProof(proof, {
    cryptoApi,
    expectedAudience: "https://awe.example",
    now: Date.now() + 2000
  }), false);
});

test("requires an exact HTTPS origin and bounded expiry", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  await identity.create();
  await assert.rejects(identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "http://awe.example",
    expiresAt: new Date(Date.now() + 60000).toISOString()
  }), /HTTPS origin/);
  await assert.rejects(identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "https://awe.example",
    expiresAt: new Date(Date.now() + 600000).toISOString()
  }), /within five minutes/);
});

test("deletes only the local key record", async () => {
  const store = createMemoryIdentityStore();
  const identity = createLocalIdentity({ cryptoApi, store });
  await identity.create();
  await identity.delete();
  assert.equal(await identity.getPublicIdentity(), null);
});

test("rejects non-canonical base64url aliases of publicKey/signature", async () => {
  const identity = createLocalIdentity({ cryptoApi, store: createMemoryIdentityStore() });
  await identity.create();
  const proof = await identity.signChallenge({
    challenge: "random-server-challenge-123456",
    audience: "https://awe.example",
    expiresAt: new Date(Date.now() + 60000).toISOString()
  });
  const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const aliasOf = (s) => s.slice(0, -1) + B64URL[B64URL.indexOf(s.at(-1)) + 1];
  for (const field of ["publicKey", "signature"]) {
    const aliased = { ...proof, [field]: aliasOf(proof[field]) };
    assert.notEqual(aliased[field], proof[field]);
    assert.equal(await verifyIdentityProof(aliased, {
      cryptoApi, expectedAudience: "https://awe.example"
    }), false, `${field} alias must not verify`);
  }
});
