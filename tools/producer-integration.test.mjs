// Cross-producer integration suite (WAVE-14): exercises the REAL
// producer artifacts/flows of all four programs against the 33ID
// checkers, end to end, instead of fixtures alone:
//
//   * every program's checked-in 33id.json through manifest-check +
//     release-check (the actual CLI tools, on the actual sibling dirs);
//   * each program's own account producer emitting a fresh signed
//     one-account manifest (AWENET Rust examples, AWEOS
//     awe-device-identity.sh, Cellkernel cellkernel-identity.py,
//     33ID governance-identity.mjs), validated by
//     account-aggregation-check (validateAccountAggregation);
//   * cross-program enrollment exchange: 33ID governance invite ->
//     AWEOS / Cellkernel bundle consent -> governance countersign
//     (assemble) -> checker -> holder-consent approve -> checker,
//     plus fail-closed tamper cases;
//   * AWENET invite legs over the real awe-node HTTP API (prebuilt
//     binary only, loopback, temp data dir): AWENET as holder
//     (invite -> AWEOS bundle -> AWENET assemble) and AWENET as the
//     invited program (governance invite -> AWENET bundle ->
//     governance assemble -> approve), plus fail-closed cases;
//   * dashboard render from the real sibling 33id.json manifests and a
//     real assembled aggregation manifest;
//   * the checked-in four-program signed vector through the same
//     checker at its pinned nowEpoch.
//
// Honesty rules: a sibling checkout / producer tool / prebuilt AWENET
// example binary that is unavailable is a SKIP WITH REASON (node:test
// t.skip), never a fake pass. The suite never builds inside a sibling
// repo (no writes outside this repo + a temp dir): the AWENET examples
// run only if a prebuilt binary exists and is not older than its
// sources. Producer state (keys) lives only in a temp dir and is
// deleted afterwards. Everything stays linked-local-only /
// holder-approved-local-only; approved counts are asserted exactly,
// authenticated is always false. Cellkernel holder-consent producer is
// pending approval and is deliberately NOT required here.
//
// Sibling location: $AWE_REPOS_DIR, else the parent directory of this
// repo (the awe-ecosystem/repos layout). AWEOS is looked up as
// AWEOS-sparse first, then AWEOS.
//
// Wired in by discovery: `node --test tools/*.test.mjs` picks this file
// up, so conformance-all's tools-tests job runs it too (no separate
// conformance-all job: that would duplicate the same run).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import {
  existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateAccountAggregation, summarizeAccountAggregation, PROJECT_ORDER,
} from "./account-aggregation-check.mjs";
import { validateManifest } from "./manifest-check.mjs";
import { validateEnrollmentInvite, validateEnrollmentBundle } from
  "./account-enrollment-exchange.mjs";
import { renderDashboard } from "./build-dashboard.mjs";
import { parseStrictJson } from "./strict-json.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const reposDir = process.env.AWE_REPOS_DIR
  ? resolve(process.env.AWE_REPOS_DIR) : dirname(root);

const SIBLINGS = {
  AWENET: ["AWENET"],
  AWEOS: ["AWEOS-sparse", "AWEOS"],
  AWE_OS_Cellkernel: ["AWE_OS_Cellkernel"],
};
function siblingDir(project) {
  for (const name of SIBLINGS[project] ?? []) {
    const dir = join(reposDir, name);
    if (existsSync(join(dir, "33id.json"))) return dir;
  }
  return null;
}
const projectDir = (project) =>
  project === "33ID-" ? root : siblingDir(project);

// --- process / parsing helpers -------------------------------------------
function run(cmd, args, { timeout = 60_000 } = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "",
    error: r.error ?? null };
}
function runOk(cmd, args, opts) {
  const r = run(cmd, args, opts);
  assert.equal(r.status, 0,
    `${cmd} ${args.join(" ")} exited ${r.status}: ${r.stderr.trim()}`);
  return r;
}
function parseStdoutJson(r, what) {
  const { value, errors } = parseStrictJson(r.stdout);
  assert.deepEqual(errors, [], `${what}: stdout is not strict JSON`);
  return value;
}
const onPath = (cmd) =>
  run(cmd, ["--version"], { timeout: 10_000 }).error?.code !== "ENOENT";

// One temp workspace for producer state, removed at the end. Keys are
// generated fresh by the real producers inside it and never leave it.
const work = mkdtempSync(join(tmpdir(), "33id-producer-integration-"));
after(() => rmSync(work, { recursive: true, force: true }));
const stateDir = (name) => join(work, name);
const writeJson = (name, value) => {
  const path = join(work, name);
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
  return path;
};

// Assert a producer-emitted manifest passes the authoritative checker
// with exactly the expected enrollment/missing/approved accounting.
function assertManifest(manifest, { enrolled, approved = 0 }) {
  assert.deepEqual(validateAccountAggregation(manifest), [],
    "manifest must pass account-aggregation-check");
  const s = summarizeAccountAggregation(manifest);
  assert.equal(s.status, "linked-local-only");
  assert.deepEqual(s.enrolledProjects, enrolled);
  assert.deepEqual(s.missingProjects,
    PROJECT_ORDER.filter((p) => !enrolled.includes(p)));
  assert.equal(s.approved, approved);
  assert.equal(s.authenticated, false);
  return s;
}

// --- 1. all four checked-in 33id.json: manifest + release checks ---------
for (const project of PROJECT_ORDER) {
  test(`33id.json manifest+release checks: ${project}`, (t) => {
    const dir = projectDir(project);
    if (!dir) return t.skip(
      `${project} checkout with 33id.json not found under ${reposDir} ` +
      `(set AWE_REPOS_DIR); not counted as checked`);
    const manifestPath = join(dir, "33id.json");
    const { value, errors } = parseStrictJson(readFileSync(manifestPath, "utf8"));
    assert.deepEqual(errors, [], `${manifestPath} must strict-parse`);
    assert.equal(value.project, project);
    assert.deepEqual(validateManifest(value), [],
      `${project} 33id.json must pass manifest-check rules`);
    // The real CLIs, on the real sibling directory (release-check also
    // reads the changelog the manifest points at).
    runOk(process.execPath,
      [join(root, "tools/manifest-check.mjs"), manifestPath]);
    runOk(process.execPath,
      [join(root, "tools/release-check.mjs"), dir]);
  });
}

// --- 2. each program's own producer -> checker ----------------------------
// AWENET: prebuilt example binaries only. Building here would write
// into the sibling repo, and a stale binary would not prove the
// current source, so both cases skip with the exact remedy.
function awenetExample(name) {
  const dir = siblingDir("AWENET");
  if (!dir) return { skip: `AWENET checkout not found under ${reposDir}` };
  const bin = join(dir, "target/debug/examples", name);
  if (!existsSync(bin)) return { skip:
    `prebuilt ${bin} absent; build it in AWENET with ` +
    `\`cargo build -p awep2p-core --example ${name}\` (this suite never ` +
    `writes into sibling repos)` };
  const binMtime = statSync(bin).mtimeMs;
  for (const src of [`core/examples/${name}.rs`,
    "core/src/account_aggregation.rs"]) {
    const srcPath = join(dir, src);
    if (existsSync(srcPath) && statSync(srcPath).mtimeMs > binMtime)
      return { skip:
        `${bin} is older than ${src}; rebuild the example in AWENET ` +
        `before trusting it as producer evidence` };
  }
  return { bin };
}

test("AWENET producer: emit_account_manifest -> checker", (t) => {
  const { bin, skip } = awenetExample("emit_account_manifest");
  if (skip) return t.skip(skip);
  const manifest = parseStdoutJson(runOk(bin, []), "emit_account_manifest");
  assertManifest(manifest, { enrolled: ["AWENET"] });
});

test("AWENET producer: emit_enrollment_exchange -> checker (AWENET+AWEOS)", (t) => {
  const { bin, skip } = awenetExample("emit_enrollment_exchange");
  if (skip) return t.skip(skip);
  const manifest = parseStdoutJson(runOk(bin, []), "emit_enrollment_exchange");
  assertManifest(manifest, { enrolled: ["AWENET", "AWEOS"] });
});

// Memoized producer setups so the (slow, pure-Python) Cellkernel keys
// and the other state dirs are created once and shared by the tests
// below. Each returns { skip } instead of throwing when unavailable.
const setups = {};
function setupAweos() {
  if (setups.aweos) return setups.aweos;
  const dir = siblingDir("AWEOS");
  const tool = dir && join(dir, "scripts/awe-device-identity.sh");
  if (!tool || !existsSync(tool))
    return setups.aweos = { skip: `AWEOS producer scripts/awe-device-identity.sh not found under ${reposDir}` };
  if (!onPath("openssl"))
    return setups.aweos = { skip: "openssl unavailable (AWEOS producer signs with it)" };
  const state = stateDir("aweos");
  runOk("sh", [tool, "init", "--state-dir", state]);
  return setups.aweos = { tool, state };
}
function setupCellkernel() {
  if (setups.cell) return setups.cell;
  const dir = siblingDir("AWE_OS_Cellkernel");
  const tool = dir && join(dir, "scripts/cellkernel-identity.py");
  if (!tool || !existsSync(tool))
    return setups.cell = { skip: `Cellkernel producer scripts/cellkernel-identity.py not found under ${reposDir}` };
  if (!onPath("python3"))
    return setups.cell = { skip: "python3 unavailable (Cellkernel producer is a Python tool)" };
  const state = stateDir("cellkernel");
  runOk("python3", [tool, "init", "--state-dir", state], { timeout: 120_000 });
  return setups.cell = { tool, state };
}
function setupGovernance() {
  if (setups.gov) return setups.gov;
  const tool = join(root, "tools/governance-identity.mjs");
  const state = stateDir("governance");
  runOk(process.execPath, [tool, "init", "--state-dir", state]);
  return setups.gov = { tool, state };
}

test("AWEOS producer: account-manifest (+ holder consent) -> checker", (t) => {
  const s = setupAweos();
  if (s.skip) return t.skip(s.skip);
  const manifest = parseStdoutJson(runOk("sh",
    [s.tool, "account-manifest", "--state-dir", s.state]), "AWEOS manifest");
  assertManifest(manifest, { enrolled: ["AWEOS"] });
  const approved = parseStdoutJson(runOk("sh",
    [s.tool, "account-manifest", "--holder-consent",
      "--state-dir", s.state]), "AWEOS holder-consent manifest");
  assertManifest(approved, { enrolled: ["AWEOS"], approved: 1 });
});

test("Cellkernel producer: account-manifest -> checker",
  { timeout: 180_000 }, (t) => {
    const s = setupCellkernel();
    if (s.skip) return t.skip(s.skip);
    const manifest = parseStdoutJson(runOk("python3",
      [s.tool, "account-manifest", "--state-dir", s.state],
      { timeout: 120_000 }), "Cellkernel manifest");
    // Holder consent is not required from Cellkernel (producer pending
    // approval): approved stays honestly 0.
    assertManifest(manifest, { enrolled: ["AWE_OS_Cellkernel"] });
  });

test("33ID producer: governance account-manifest -> checker", () => {
  const s = setupGovernance();
  const manifest = parseStdoutJson(runOk(process.execPath,
    [s.tool, "account-manifest", "--state-dir", s.state]),
    "governance manifest");
  assertManifest(manifest, { enrolled: ["33ID-"] });
});

// --- 3. cross-program invite -> bundle -> countersign -> checker ---------
// Governance (33ID-) is the account holder; the invited program signs
// its bundle with its own producer; governance countersigns; the
// checker is authoritative at every step. Returns the assembled
// manifest for reuse (dashboard test).
let assembledAweos = null;
function governanceInvite(project) {
  const gov = setupGovernance();
  const wrap = parseStdoutJson(runOk(process.execPath,
    [gov.tool, "invite", "--state-dir", gov.state, "--project", project]),
    `governance invite for ${project}`);
  assert.deepEqual(validateEnrollmentInvite(wrap.invite), [],
    "invite must pass the exchange checker");
  assert.equal(wrap.invite.project, project);
  return { gov, wrap,
    invitePath: writeJson(`invite-${project}.json`, wrap.invite),
    holderPath: writeJson(`holder-${project}.json`, [wrap.holderEnrollment]) };
}
function governanceAssemble(gov, invitePath, bundle, holderPath, project) {
  assert.deepEqual(
    validateEnrollmentBundle(bundle,
      parseStrictJson(readFileSync(invitePath, "utf8")).value), [],
    "bundle must pass the exchange checker before countersigning");
  const bundlePath = writeJson(`bundle-${project}.json`, bundle);
  return parseStdoutJson(runOk(process.execPath,
    [gov.tool, "assemble", "--state-dir", gov.state,
      "--invite", invitePath, "--bundle", bundlePath,
      "--holder-enrollments", holderPath]), `assemble ${project}`);
}

test("cross-program: governance invite -> AWEOS bundle -> countersign -> approve",
  (t) => {
    const aweos = setupAweos();
    if (aweos.skip) return t.skip(aweos.skip);
    // Announce first: the bundle producer rejects an announcement
    // issued after the invite window opens.
    const announcement = parseStdoutJson(runOk("sh",
      [aweos.tool, "announce", "--state-dir", aweos.state]),
      "AWEOS announcement");
    const { gov, invitePath, holderPath } = governanceInvite("AWEOS");
    const annPath = writeJson("aweos-announcement.json", announcement);
    const bundle = parseStdoutJson(runOk("sh",
      [aweos.tool, "enrollment-bundle", invitePath, annPath,
        "--state-dir", aweos.state]), "AWEOS bundle");
    assembledAweos = governanceAssemble(gov, invitePath, bundle, holderPath,
      "AWEOS");
    assertManifest(assembledAweos, { enrolled: ["AWEOS", "33ID-"] });
    // Holder consent: only the account root approves, local-only.
    const manifestPath = writeJson("assembled-aweos.json", assembledAweos);
    const approved = parseStdoutJson(runOk(process.execPath,
      [gov.tool, "approve", "--state-dir", gov.state,
        "--manifest", manifestPath]), "governance approve");
    assertManifest(approved, { enrolled: ["AWEOS", "33ID-"], approved: 2 });
  });

test("cross-program: governance invite -> Cellkernel bundle -> countersign",
  { timeout: 180_000 }, (t) => {
    const cell = setupCellkernel();
    if (cell.skip) return t.skip(cell.skip);
    const announcement = parseStdoutJson(runOk("python3",
      [cell.tool, "announce", "--state-dir", cell.state],
      { timeout: 120_000 }), "Cellkernel announcement");
    const { gov, invitePath, holderPath } =
      governanceInvite("AWE_OS_Cellkernel");
    const annPath = writeJson("cellkernel-announcement.json", announcement);
    const bundle = parseStdoutJson(runOk("python3",
      [cell.tool, "bundle", "--state-dir", cell.state,
        "--invite", invitePath, "--announcement", annPath],
      { timeout: 120_000 }), "Cellkernel bundle");
    const assembled = governanceAssemble(gov, invitePath, bundle, holderPath,
      "AWE_OS_Cellkernel");
    assertManifest(assembled,
      { enrolled: ["AWE_OS_Cellkernel", "33ID-"] });
  });

test("cross-program tamper cases fail closed (checker + assemble)", (t) => {
  const aweos = setupAweos();
  if (aweos.skip) return t.skip(aweos.skip);
  const announcement = parseStdoutJson(runOk("sh",
    [aweos.tool, "announce", "--state-dir", aweos.state]),
    "AWEOS announcement");
  const { gov, invitePath, holderPath } = governanceInvite("AWEOS");
  const annPath = writeJson("aweos-announcement-tamper.json", announcement);
  const bundle = parseStdoutJson(runOk("sh",
    [aweos.tool, "enrollment-bundle", invitePath, annPath,
      "--state-dir", aweos.state]), "AWEOS bundle");
  // Flip one character of the enrollment link signature: the exchange
  // checker must reject the bundle and assemble must refuse (non-zero
  // exit, no manifest on stdout).
  const tampered = structuredClone(bundle);
  const sig = tampered.enrollment.linkSignature;
  tampered.enrollment.linkSignature =
    (sig[0] === "A" ? "B" : "A") + sig.slice(1);
  const invite = parseStrictJson(readFileSync(invitePath, "utf8")).value;
  assert.notDeepEqual(validateEnrollmentBundle(tampered, invite), [],
    "tampered bundle must be rejected by the exchange checker");
  const tamperedPath = writeJson("bundle-tampered.json", tampered);
  const r = run(process.execPath,
    [gov.tool, "assemble", "--state-dir", gov.state,
      "--invite", invitePath, "--bundle", tamperedPath,
      "--holder-enrollments", holderPath]);
  assert.notEqual(r.status, 0, "assemble must fail closed on tampered bundle");
  assert.equal(r.stdout.trim(), "", "no manifest may be emitted on failure");
  // A countersigned manifest with a flipped root signature is rejected
  // by the aggregation checker.
  const good = governanceAssemble(gov, invitePath, bundle, holderPath,
    "AWEOS-tamper-base");
  const forged = structuredClone(good);
  forged.signature = (forged.signature[0] === "A" ? "B" : "A") +
    forged.signature.slice(1);
  assert.notDeepEqual(validateAccountAggregation(forged), [],
    "forged root signature must be rejected by the checker");
});

// --- 3b. AWENET invite legs over the real awe-node HTTP API --------------
// AWENET exports the enrollment exchange only through the node's
// loopback HTTP API (POST /api/account/enrollment/{invite,bundle,
// assemble}, GET /api/identity/announcement) -- there is no example
// binary that takes an invite file. Same honesty rule as the
// examples: run only a prebuilt target/debug/awe-node that is not
// older than the sources defining these endpoints, with all state in
// a temp data dir; otherwise skip with the exact remedy. One node is
// shared by the three tests below and killed afterwards.
function awenetNodeBin() {
  const dir = siblingDir("AWENET");
  if (!dir) return { skip: `AWENET checkout not found under ${reposDir}` };
  const bin = join(dir, "target/debug/awe-node");
  if (!existsSync(bin)) return { skip:
    `prebuilt ${bin} absent; build it in AWENET with ` +
    `\`cargo build -p awe-node\` (this suite never writes into ` +
    `sibling repos)` };
  const binMtime = statSync(bin).mtimeMs;
  for (const src of ["apps/awe-node/src/main.rs",
    "core/src/account_aggregation.rs"]) {
    const srcPath = join(dir, src);
    if (existsSync(srcPath) && statSync(srcPath).mtimeMs > binMtime)
      return { skip:
        `${bin} is older than ${src}; rebuild awe-node in AWENET ` +
        `before trusting it as producer evidence` };
  }
  return { bin };
}
const freePort = () => new Promise((resolvePort, reject) => {
  const srv = createServer();
  srv.once("error", reject);
  srv.listen(0, "127.0.0.1", () => {
    const { port } = srv.address();
    srv.close(() => resolvePort(port));
  });
});
let awenetNodePromise = null;
let awenetNodeChild = null;
after(() => { awenetNodeChild?.kill("SIGKILL"); });
function setupAwenetNode() {
  if (awenetNodePromise) return awenetNodePromise;
  awenetNodePromise = (async () => {
    const { bin, skip } = awenetNodeBin();
    if (skip) return { skip };
    const [listen, ui] = [await freePort(), await freePort()];
    const env = { ...process.env,
      AWE_DATA_DIR: stateDir("awenet-node"),
      AWE_LISTEN_ADDR: `127.0.0.1:${listen}`,
      AWE_UI_ADDR: `127.0.0.1:${ui}`,
      AWE_NO_BROWSER: "1", AWE_NO_NATIVE_UI: "1" };
    // Inherited admission/founder settings must not change what this
    // fresh local node is (same isolation as AWENET's product smoke).
    delete env.AWE_REQUIRE_ADMITTED_PEERS;
    delete env.AWE_NETWORK_FOUNDER_PUBLIC_KEY;
    delete env.AWE_NETWORK_ALLOW_CHECKPOINT_BOOTSTRAP;
    const child = spawn(bin, [], { env, stdio: ["ignore", "pipe", "pipe"] });
    awenetNodeChild = child;
    let log = "";
    child.stdout.on("data", (d) => { log = (log + d).slice(-4000); });
    child.stderr.on("data", (d) => { log = (log + d).slice(-4000); });
    const base = `http://127.0.0.1:${ui}`;
    const deadline = Date.now() + 60_000;
    for (;;) {
      if (child.exitCode !== null)
        throw new Error(`awe-node exited ${child.exitCode} before ` +
          `health; log tail: ${log}`);
      try {
        const r = await fetch(`${base}/api/health`);
        if (r.ok) break;
      } catch { /* not up yet */ }
      if (Date.now() > deadline)
        throw new Error(`awe-node did not become healthy in 60s; ` +
          `log tail: ${log}`);
      await new Promise((r) => setTimeout(r, 250));
    }
    const post = async (path, body) => {
      const r = await fetch(`${base}${path}`, { method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body) });
      const text = await r.text();
      const { value, errors } = parseStrictJson(text);
      assert.deepEqual(errors, [], `${path}: response is not strict JSON`);
      return { status: r.status, value };
    };
    const get = async (path) => {
      const r = await fetch(`${base}${path}`);
      const { value, errors } = parseStrictJson(await r.text());
      assert.deepEqual(errors, [], `${path}: response is not strict JSON`);
      return { status: r.status, value };
    };
    return { base, post, get };
  })();
  return awenetNodePromise;
}

test("AWENET holder leg: node invite -> AWEOS bundle -> node assemble",
  { timeout: 120_000 }, async (t) => {
    const node = await setupAwenetNode();
    if (node.skip) return t.skip(node.skip);
    const aweos = setupAweos();
    if (aweos.skip) return t.skip(aweos.skip);
    // Announce first so the announcement covers the invite window.
    const announcement = parseStdoutJson(runOk("sh",
      [aweos.tool, "announce", "--state-dir", aweos.state]),
      "AWEOS announcement");
    const inviteRes = await node.post("/api/account/enrollment/invite",
      { project: "AWEOS" });
    assert.equal(inviteRes.status, 200, JSON.stringify(inviteRes.value));
    const { invite, holder_enrollment: holder } = inviteRes.value;
    assert.equal(inviteRes.value.status, "linked-local-only");
    assert.equal(inviteRes.value.approval, "not-approved");
    assert.deepEqual(validateEnrollmentInvite(invite), [],
      "AWENET-issued invite must pass the exchange checker");
    assert.equal(invite.project, "AWEOS");
    assert.equal(holder.project, "AWENET");
    const invitePath = writeJson("invite-awenet-holder.json", invite);
    const annPath = writeJson("aweos-announcement-awenet.json", announcement);
    const bundle = parseStdoutJson(runOk("sh",
      [aweos.tool, "enrollment-bundle", invitePath, annPath,
        "--state-dir", aweos.state]), "AWEOS bundle for AWENET invite");
    assert.deepEqual(validateEnrollmentBundle(bundle, invite), [],
      "bundle must pass the exchange checker before countersigning");
    const assembled = await node.post("/api/account/enrollment/assemble",
      { invite, bundle, holder_enrollments: [holder] });
    assert.equal(assembled.status, 200, JSON.stringify(assembled.value));
    assertManifest(assembled.value, { enrolled: ["AWENET", "AWEOS"] });
  });

test("AWENET invited leg: governance invite -> node bundle -> assemble -> approve",
  { timeout: 120_000 }, async (t) => {
    const node = await setupAwenetNode();
    if (node.skip) return t.skip(node.skip);
    // Announce first: the node refuses a bundle whose announcement
    // does not cover the invite window.
    const annRes = await node.get("/api/identity/announcement");
    assert.equal(annRes.status, 200, JSON.stringify(annRes.value));
    assert.equal(annRes.value.project, "AWENET");
    assert.equal(annRes.value.status, "local-unapproved");
    const { gov, invitePath, holderPath } = governanceInvite("AWENET");
    const invite = parseStrictJson(readFileSync(invitePath, "utf8")).value;
    const bundleRes = await node.post("/api/account/enrollment/bundle",
      { invite, announcement: annRes.value });
    assert.equal(bundleRes.status, 200, JSON.stringify(bundleRes.value));
    const bundle = bundleRes.value;
    assert.deepEqual(validateEnrollmentBundle(bundle, invite), [],
      "AWENET bundle must pass the exchange checker");
    const assembled = governanceAssemble(gov, invitePath, bundle,
      holderPath, "AWENET");
    assertManifest(assembled, { enrolled: ["AWENET", "33ID-"] });
    const manifestPath = writeJson("assembled-awenet.json", assembled);
    const approved = parseStdoutJson(runOk(process.execPath,
      [gov.tool, "approve", "--state-dir", gov.state,
        "--manifest", manifestPath]), "governance approve AWENET");
    assertManifest(approved, { enrolled: ["AWENET", "33ID-"], approved: 2 });
  });

test("AWENET node enrollment endpoints fail closed",
  { timeout: 120_000 }, async (t) => {
    const node = await setupAwenetNode();
    if (node.skip) return t.skip(node.skip);
    // Unknown project: no invite is issued.
    const badProject = await node.post("/api/account/enrollment/invite",
      { project: "NOPE" });
    assert.equal(badProject.status, 400, JSON.stringify(badProject.value));
    assert.equal(badProject.value.invite, undefined);
    // Wrong-project invite: the node refuses to consent for AWEOS.
    const annRes = await node.get("/api/identity/announcement");
    assert.equal(annRes.status, 200);
    const { invitePath } = governanceInvite("AWEOS");
    const wrongInvite =
      parseStrictJson(readFileSync(invitePath, "utf8")).value;
    const wrong = await node.post("/api/account/enrollment/bundle",
      { invite: wrongInvite, announcement: annRes.value });
    assert.equal(wrong.status, 400, JSON.stringify(wrong.value));
    // Tampered invite signature: no consent, checker agrees.
    const { invitePath: goodPath } = governanceInvite("AWENET");
    const tampered =
      parseStrictJson(readFileSync(goodPath, "utf8")).value;
    tampered.signature =
      (tampered.signature[0] === "A" ? "B" : "A") +
      tampered.signature.slice(1);
    assert.notDeepEqual(validateEnrollmentInvite(tampered), [],
      "tampered invite must be rejected by the exchange checker");
    const forged = await node.post("/api/account/enrollment/bundle",
      { invite: tampered, announcement: annRes.value });
    assert.equal(forged.status, 400, JSON.stringify(forged.value));
    assert.equal(forged.value.enrollment, undefined,
      "no bundle enrollment may be emitted for a forged invite");
  });

// --- 4. dashboard from real manifests + real assembled manifest ----------
test("dashboard renders from real sibling 33id.json + assembled manifest", (t) => {
  const siblingManifests = [];
  for (const project of ["AWENET", "AWEOS", "AWE_OS_Cellkernel"]) {
    const dir = siblingDir(project);
    if (dir) siblingManifests.push(
      parseStrictJson(readFileSync(join(dir, "33id.json"), "utf8")).value);
  }
  if (!siblingManifests.length) return t.skip(
    `no sibling 33id.json found under ${reposDir}; dashboard sibling ` +
    `rendering not exercised`);
  const load = (rel) =>
    parseStrictJson(readFileSync(join(root, rel), "utf8")).value;
  const html = renderDashboard(
    load("PROJECTS/four-project-registry.json"),
    load("PROJECTS/ecosystem-registry.json"),
    new Date().toISOString(),
    { manifest: load("33id.json"), siblingManifests,
      nowEpoch: Math.floor(Date.now() / 1000),
      aggregationManifests: assembledAweos ? [assembledAweos] : [] });
  for (const m of siblingManifests) {
    assert.ok(html.includes(m.project), `dashboard names ${m.project}`);
    if (m.release) {
      assert.ok(html.includes(m.release.version),
        `dashboard shows ${m.project} real release version ${m.release.version}`);
      assert.ok(html.includes(m.release.channel),
        `dashboard shows ${m.project} real release channel ${m.release.channel}`);
    }
  }
  if (assembledAweos) {
    assert.ok(html.includes(assembledAweos.accountId),
      "dashboard shows the real assembled account id");
    assert.ok(html.includes("linked-local-only"),
      "dashboard keeps the honest linked-local-only status");
  }
});

// --- 5. checked-in four-program signed vector through the same checker ---
test("four-program signed vector passes checker at pinned nowEpoch", () => {
  const vector = parseStrictJson(readFileSync(join(root,
    "SCHEMAS/test-vectors/account-aggregation-four-program-vector.json"),
    "utf8")).value;
  assert.ok(Number.isInteger(vector.nowEpoch), "vector pins nowEpoch");
  assert.deepEqual(
    validateAccountAggregation(vector.validManifest,
      { nowEpoch: vector.nowEpoch }), []);
  const s = summarizeAccountAggregation(vector.validManifest);
  assert.deepEqual(s.enrolledProjects, PROJECT_ORDER);
  assert.deepEqual(s.missingProjects, []);
  assert.equal(s.approved, 0);
  assert.equal(s.authenticated, false);
  // The vector's own invite/bundle pair also passes the exchange
  // checker at the same pinned time (producer/checker agreement).
  assert.deepEqual(
    validateEnrollmentInvite(vector.invite, { nowEpoch: vector.nowEpoch }),
    []);
  assert.deepEqual(
    validateEnrollmentBundle(vector.bundle, vector.invite,
      { nowEpoch: vector.nowEpoch }), []);
});
