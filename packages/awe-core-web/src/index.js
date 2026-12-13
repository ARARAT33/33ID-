const SUPPORTED_PROTOCOL_MAJOR = 1;
const CAPABILITIES = new Set([
  "identity.read",
  "identity.sign",
  "storage.user-selected",
  "storage.app-sandbox",
  "compute.sandbox",
  "network.awenet.connect",
  "network.awenet.share-bandwidth",
  "resources.share-cpu",
  "resources.share-storage",
  "device.notifications"
]);

function randomNonce() {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("A cryptographically secure random generator is required.");
  }
  const bytes = new Uint8Array(32);
  cryptoApi.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function isFutureDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) && time > Date.now();
}

function withTimeout(promise, timeoutMs, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label + " timed out")), timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

function assertCapability(capability) {
  if (!CAPABILITIES.has(capability)) {
    throw new TypeError("Unsupported AWE Core capability: " + capability);
  }
}

export function createAWECoreClient({ transport, origin, timeoutMs = 5000, protocolVersion = "1.0" } = {}) {
  if (!transport || typeof transport.handshake !== "function" ||
      typeof transport.requestConsent !== "function" ||
      typeof transport.invoke !== "function" ||
      typeof transport.close !== "function") {
    throw new TypeError("A trusted AWE Core transport adapter is required.");
  }
  if (typeof origin !== "string" || origin.length === 0 || origin === "null") {
    throw new TypeError("An explicit, non-opaque website origin is required.");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 30000) {
    throw new RangeError("timeoutMs must be an integer from 250 to 30000.");
  }

  let state = "disconnected";
  let session = null;
  const grants = new Map();

  function requireLiveSession() {
    if (state !== "connected" || !session || !isFutureDate(session.expiresAt)) {
      state = "disconnected";
      session = null;
      grants.clear();
      throw new Error("AWE Core session is not connected or has expired.");
    }
    return session;
  }

  return Object.freeze({
    getStatus() {
      if (session && !isFutureDate(session.expiresAt)) {
        state = "disconnected";
        session = null;
        grants.clear();
      }
      return Object.freeze({
        state,
        coreVersion: session?.coreVersion ?? null,
        protocolVersion: session?.protocolVersion ?? null,
        expiresAt: session?.expiresAt ?? null,
        grantedCapabilities: Object.freeze([...grants.keys()])
      });
    },

    async connect() {
      if (state === "connecting") throw new Error("AWE Core connection is already in progress.");
      state = "connecting";
      session = null;
      grants.clear();
      const challenge = randomNonce();
      try {
        const response = await withTimeout(
          transport.handshake({ protocolVersion, origin, challenge }),
          timeoutMs,
          "AWE Core handshake"
        );
        if (!response || response.challenge !== challenge) {
          throw new Error("AWE Core handshake challenge mismatch.");
        }
        const major = Number.parseInt(String(response.protocolVersion).split(".")[0], 10);
        if (major !== SUPPORTED_PROTOCOL_MAJOR) {
          throw new Error("Incompatible AWE Core protocol version.");
        }
        if (typeof response.sessionId !== "string" || response.sessionId.length < 16 ||
            typeof response.coreVersion !== "string" || !isFutureDate(response.expiresAt) ||
            !Array.isArray(response.capabilities) ||
            response.capabilities.some(item => !CAPABILITIES.has(item))) {
          throw new Error("AWE Core returned an invalid handshake response.");
        }
        session = Object.freeze({
          sessionId: response.sessionId,
          coreVersion: response.coreVersion,
          protocolVersion: response.protocolVersion,
          expiresAt: response.expiresAt,
          capabilities: Object.freeze([...response.capabilities])
        });
        state = "connected";
        return this.getStatus();
      } catch (error) {
        state = "disconnected";
        session = null;
        grants.clear();
        throw error;
      }
    },

    async requestCapability(capability, purpose, limits = {}) {
      assertCapability(capability);
      const active = requireLiveSession();
      if (!active.capabilities.includes(capability)) {
        throw new Error("AWE Core does not advertise this capability.");
      }
      if (typeof purpose !== "string" || purpose.trim().length < 8 || purpose.length > 500) {
        throw new TypeError("A clear capability purpose (8–500 characters) is required.");
      }
      const decision = await withTimeout(
        transport.requestConsent({
          sessionId: active.sessionId,
          origin,
          capability,
          purpose: purpose.trim(),
          limits
        }),
        timeoutMs,
        "AWE Core permission prompt"
      );
      if (!decision || decision.capability !== capability || decision.granted !== true ||
          typeof decision.grantId !== "string" || decision.grantId.length < 16 ||
          !isFutureDate(decision.expiresAt) ||
          Date.parse(decision.expiresAt) > Date.parse(active.expiresAt)) {
        grants.delete(capability);
        return Object.freeze({ granted: false, capability });
      }
      grants.set(capability, Object.freeze({
        grantId: decision.grantId,
        expiresAt: decision.expiresAt
      }));
      return Object.freeze({ granted: true, capability, expiresAt: decision.expiresAt });
    },

    async invoke({ capability, method, params = {} } = {}) {
      assertCapability(capability);
      const active = requireLiveSession();
      const grant = grants.get(capability);
      if (!grant || !isFutureDate(grant.expiresAt)) {
        grants.delete(capability);
        throw new Error("Capability permission is missing or expired.");
      }
      if (typeof method !== "string" || !/^[a-z][a-zA-Z0-9.]{1,79}$/.test(method)) {
        throw new TypeError("A valid method name is required.");
      }
      return withTimeout(
        transport.invoke({
          sessionId: active.sessionId,
          origin,
          capability,
          grantId: grant.grantId,
          method,
          params
        }),
        timeoutMs,
        "AWE Core operation"
      );
    },

    async disconnect() {
      const active = session;
      state = "disconnected";
      session = null;
      grants.clear();
      if (active) {
        await withTimeout(
          Promise.resolve(transport.close({ sessionId: active.sessionId, origin })),
          timeoutMs,
          "AWE Core disconnect"
        );
      }
    }
  });
}

export const AWE_CORE_CAPABILITIES = Object.freeze([...CAPABILITIES]);
