const ALGORITHM = "Ed25519";
const RECORD_KEY = "33id.local-identity.v1";
const MAX_PROOF_LIFETIME_MS = 5 * 60 * 1000;

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlToBytes(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new TypeError("Invalid base64url value.");
  }
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function canonicalProofPayload(proof) {
  return JSON.stringify({
    version: 1,
    algorithm: ALGORITHM,
    identityId: proof.identityId,
    challenge: proof.challenge,
    audience: proof.audience,
    issuedAt: proof.issuedAt,
    expiresAt: proof.expiresAt
  });
}

function assertCrypto(cryptoApi) {
  if (!cryptoApi?.subtle || !cryptoApi?.getRandomValues) {
    throw new Error("Web Crypto is required; use a secure context.");
  }
}

function assertStore(store) {
  if (!store || typeof store.get !== "function" ||
      typeof store.set !== "function" || typeof store.delete !== "function") {
    throw new TypeError("A secure structured-clone storage adapter is required.");
  }
}

export function createMemoryIdentityStore() {
  const records = new Map();
  return Object.freeze({
    async get(key) { return records.get(key) ?? null; },
    async set(key, value) { records.set(key, value); },
    async delete(key) { records.delete(key); }
  });
}

export function createIndexedDbIdentityStore({
  indexedDBApi = globalThis.indexedDB,
  databaseName = "33id-identity",
  storeName = "keys"
} = {}) {
  if (!indexedDBApi) throw new Error("IndexedDB is not available in this environment.");
  let databasePromise;
  const open = () => {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDBApi.open(databaseName, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("Unable to open identity database."));
      });
    }
    return databasePromise;
  };
  const transact = async (mode, operation) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      let request;
      try { request = operation(store); }
      catch (error) { reject(error); return; }
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error ?? new Error("Identity storage transaction failed."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Identity storage transaction aborted."));
    });
  };
  return Object.freeze({
    get(key) { return transact("readonly", store => store.get(key)); },
    set(key, value) { return transact("readwrite", store => store.put(value, key)); },
    delete(key) { return transact("readwrite", store => store.delete(key)); }
  });
}

export async function verifyIdentityProof(proof, {
  expectedAudience,
  cryptoApi = globalThis.crypto,
  now = Date.now()
} = {}) {
  assertCrypto(cryptoApi);
  if (typeof expectedAudience !== "string" || expectedAudience.length === 0) return false;
  if (!proof || proof.version !== 1 || proof.algorithm !== ALGORITHM ||
      typeof proof.identityId !== "string" ||
      typeof proof.challenge !== "string" || proof.challenge.length < 16 ||
      proof.challenge.length > 256 ||
      typeof proof.audience !== "string" ||
      (expectedAudience && proof.audience !== expectedAudience) ||
      typeof proof.issuedAt !== "string" || typeof proof.expiresAt !== "string" ||
      typeof proof.publicKey !== "string" || typeof proof.signature !== "string") {
    return false;
  }
  const issuedAt = Date.parse(proof.issuedAt);
  const expiresAt = Date.parse(proof.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
      issuedAt > now + 30000 || expiresAt <= now ||
      expiresAt <= issuedAt || expiresAt - issuedAt > MAX_PROOF_LIFETIME_MS) {
    return false;
  }
  let publicBytes;
  let signatureBytes;
  try {
    publicBytes = base64UrlToBytes(proof.publicKey);
    signatureBytes = base64UrlToBytes(proof.signature);
  } catch {
    return false;
  }
  if (publicBytes.byteLength !== 32 || signatureBytes.byteLength !== 64) return false;
  // Canonical base64url only: a padding-bit flip in the last character
  // decodes to the same bytes, giving one key/signature several string
  // forms. Re-encoding must round-trip exactly.
  if (bytesToBase64Url(publicBytes) !== proof.publicKey ||
      bytesToBase64Url(signatureBytes) !== proof.signature) return false;
  const digest = new Uint8Array(await cryptoApi.subtle.digest("SHA-256", publicBytes));
  const expectedId = "33id:ed25519:" + bytesToBase64Url(digest);
  if (expectedId !== proof.identityId) return false;
  try {
    const publicKey = await cryptoApi.subtle.importKey(
      "raw", publicBytes, { name: ALGORITHM }, false, ["verify"]
    );
    return await cryptoApi.subtle.verify(
      { name: ALGORITHM },
      publicKey,
      signatureBytes,
      new TextEncoder().encode(canonicalProofPayload(proof))
    );
  } catch {
    return false;
  }
}

export function createLocalIdentity({
  cryptoApi = globalThis.crypto,
  store,
  now = Date.now
} = {}) {
  assertCrypto(cryptoApi);
  assertStore(store);
  let cachedRecord = null;

  async function loadRecord() {
    if (cachedRecord) return cachedRecord;
    const record = await store.get(RECORD_KEY);
    if (!record) return null;
    if (record.algorithm !== ALGORITHM || !record.privateKey ||
        !(record.publicKey instanceof Uint8Array) || record.publicKey.byteLength !== 32 ||
        typeof record.identityId !== "string" || typeof record.createdAt !== "string") {
      throw new Error("Stored 33ID identity record is invalid.");
    }
    cachedRecord = record;
    return record;
  }

  async function publicProfile(record) {
    return Object.freeze({
      version: 1,
      algorithm: ALGORITHM,
      identityId: record.identityId,
      publicKey: bytesToBase64Url(record.publicKey),
      createdAt: record.createdAt
    });
  }

  return Object.freeze({
    async create() {
      if (await loadRecord()) throw new Error("A local 33ID identity already exists in this store.");
      const pair = await cryptoApi.subtle.generateKey(
        { name: ALGORITHM }, false, ["sign", "verify"]
      );
      if (pair.privateKey.extractable !== false) {
        throw new Error("The platform did not create a non-extractable private key.");
      }
      const publicKey = new Uint8Array(await cryptoApi.subtle.exportKey("raw", pair.publicKey));
      const digest = new Uint8Array(await cryptoApi.subtle.digest("SHA-256", publicKey));
      const record = {
        version: 1,
        algorithm: ALGORITHM,
        identityId: "33id:ed25519:" + bytesToBase64Url(digest),
        publicKey,
        privateKey: pair.privateKey,
        createdAt: new Date(now()).toISOString()
      };
      await store.set(RECORD_KEY, record);
      cachedRecord = record;
      return publicProfile(record);
    },

    async getPublicIdentity() {
      const record = await loadRecord();
      return record ? publicProfile(record) : null;
    },

    async signChallenge({ challenge, audience, expiresAt } = {}) {
      const record = await loadRecord();
      if (!record) throw new Error("No local 33ID identity exists.");
      if (typeof challenge !== "string" || challenge.length < 16 || challenge.length > 256) {
        throw new TypeError("Challenge must contain 16–256 characters.");
      }
      let audienceUrl;
      try { audienceUrl = new URL(audience); }
      catch { throw new TypeError("A valid HTTPS audience origin is required."); }
      if (audienceUrl.protocol !== "https:" || audienceUrl.origin !== audience) {
        throw new TypeError("Audience must be an exact HTTPS origin.");
      }
      const issuedAt = new Date(now()).toISOString();
      const expiry = Date.parse(expiresAt);
      if (!Number.isFinite(expiry) || expiry <= now() || expiry - now() > MAX_PROOF_LIFETIME_MS) {
        throw new TypeError("Proof expiry must be within five minutes.");
      }
      const proof = {
        version: 1,
        algorithm: ALGORITHM,
        identityId: record.identityId,
        challenge,
        audience,
        issuedAt,
        expiresAt: new Date(expiry).toISOString(),
        publicKey: bytesToBase64Url(record.publicKey)
      };
      const signature = new Uint8Array(await cryptoApi.subtle.sign(
        { name: ALGORITHM },
        record.privateKey,
        new TextEncoder().encode(canonicalProofPayload(proof))
      ));
      return Object.freeze({ ...proof, signature: bytesToBase64Url(signature) });
    },

    async delete() {
      cachedRecord = null;
      await store.delete(RECORD_KEY);
    }
  });
}

export const IDENTITY_PROOF_MAX_AGE_MS = MAX_PROOF_LIFETIME_MS;
