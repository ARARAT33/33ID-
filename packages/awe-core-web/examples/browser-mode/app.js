const status = document.querySelector("#status");
const detail = document.querySelector("#detail");
const button = document.querySelector("#connect");

button.addEventListener("click", async () => {
  // The example intentionally has no implicit localhost probing or fake bridge.
  const adapter = globalThis.aweCoreTrustedTransport;
  if (!adapter) {
    status.textContent = "Browser Mode — no trusted AWE Core adapter is installed.";
    detail.textContent = "You can continue using this website. Install only an official, signed AWE Core integration when one is released.";
    return;
  }
  try {
    const { createAWECoreClient } = await import("../../src/index.js");
    const core = createAWECoreClient({ transport: adapter, origin: location.origin });
    const connected = await core.connect();
    status.textContent = "Core connected — version " + connected.coreVersion;
    detail.textContent = "No capabilities are enabled yet. Each capability requires a separate permission prompt.";
  } catch {
    status.textContent = "Browser Mode — Core could not be securely connected.";
    detail.textContent = "No local capability was enabled.";
  }
});
