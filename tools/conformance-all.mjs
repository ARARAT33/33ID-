#!/usr/bin/env node
// One-command cross-project conformance runner (spec:
// PROJECTS/CROSS-PROJECT-CONFORMANCE-JOB.md).
//
// Runs every existing local 33ID checker and test suite in sequence and
// reports an aggregate, fail-closed exit code:
//   0  every selected required job passed
//   1  at least one job failed, timed out, or could not be spawned
//   2  usage error (unknown flag/job, missing value, bad root) — nothing ran
//
// The checked-in cross-project peer-gossip fixture
// (SCHEMAS/test-vectors/peer-gossip-payload.json) is always self-checked
// at the peer-identity vectors' nowEpoch (its announcements are
// future-dated relative to wall clock, so the plain CLI would reject
// them); that proves the fixture other projects test against still
// passes the gossip contract and still holds exactly the signed AWENET
// + AWEOS vector announcements. It does NOT substitute for checking a
// real supplied payload: --peer-gossip stays NOT RUN without input.
// Likewise the checked-in device-approval vectors
// (SCHEMAS/test-vectors/device-approval-vectors.json) are always
// self-checked via tools/device-approval-vectors.mjs at their nowEpoch
// (pending-local / approved-local-only, approved: 0); that never
// substitutes for --device-request/--device-grant on real records.
// Likewise the checked-in peer-identity vectors
// (SCHEMAS/test-vectors/peer-identity-vectors.json) are always
// self-checked via tools/peer-identity-vectors.mjs (AWENET+AWEOS valid
// records, cross-project identity binding, every invalid case rejected);
// that proves key possession only and never substitutes for
// --peer-announcement on a real supplied announcement. Likewise the
// checked-in account-contract vectors
// (SCHEMAS/test-vectors/account-contract-vectors.json) are always
// self-checked via tools/account-contract-vectors.mjs (invite -> bundle ->
// countersigned manifest -> holder consent, every signed invalid case
// rejected); linked-local-only / holder-approved-local-only, never
// third-party approval or authentication, and never a substitute for
// checking a real supplied account manifest.
// Jobs that need an input file (device-approval, peer-identity,
// maturity-score) are reported NOT RUN when no input is supplied; they are
// never silently counted as passed. `--require-all` turns NOT RUN into a
// failure. All jobs are local: no network, no writes (build-dashboard.mjs
// is a builder, not a checker, and is deliberately excluded; dashboard
// drift is covered by dashboard-freshness-check).
//
// Usage:
//   node tools/conformance-all.mjs [--root <dir>] [--only id,id]
//     [--repo <dir>]... [--manifest <path>]...
//     [--device-request <json> [--device-grant <json>]]
//     [--peer-announcement <json>] [--peer-identity-set <json>]
//     [--peer-identity-peers <json>] [--peer-gossip <json>]
//     [--audit-record <json> [--as-of YYYY-MM-DD]]
//     [--require-all] [--timeout-ms <n>] [--json] [--list]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "./strict-json.mjs";
import { validateGossipText } from "./peer-gossip-check.mjs";
import { isValidDateString } from "./registry-check.mjs";

export const NESTED_ENV = "AWE_CONFORMANCE_ALL_NESTED";
export const DEFAULT_TIMEOUT_MS = 180_000;

const VALUE_FLAGS = {
  "--root": "root",
  "--only": "only",
  "--device-request": "deviceRequest",
  "--device-grant": "deviceGrant",
  "--peer-announcement": "peerAnnouncement",
  "--peer-identity-set": "peerIdentitySet",
  "--peer-identity-peers": "peerIdentityPeers",
  "--peer-gossip": "peerGossip",
  "--audit-record": "auditRecord",
  "--as-of": "asOf",
  "--timeout-ms": "timeoutMs",
};
const MULTI_FLAGS = { "--repo": "repos", "--manifest": "manifests" };
const BOOL_FLAGS = { "--require-all": "requireAll", "--json": "json", "--list": "list" };

export function parseArgs(argv) {
  const opts = {
    root: null, only: null, repos: [], manifests: [],
    deviceRequest: null, deviceGrant: null, peerAnnouncement: null,
    peerIdentitySet: null, peerIdentityPeers: null, peerGossip: null,
    auditRecord: null, asOf: null, timeoutMs: DEFAULT_TIMEOUT_MS,
    requireAll: false, json: false, list: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag in BOOL_FLAGS) { opts[BOOL_FLAGS[flag]] = true; continue; }
    const key = VALUE_FLAGS[flag] ?? MULTI_FLAGS[flag];
    if (!key) throw new Error(`unknown argument: ${flag}`);
    const value = argv[++i];
    if (value === undefined || value.startsWith("--"))
      throw new Error(`${flag} requires a value`);
    if (flag in MULTI_FLAGS) opts[key].push(value);
    else if (flag === "--only") opts.only = value.split(",").map((s) => s.trim()).filter(Boolean);
    else if (flag === "--timeout-ms") {
      const n = Number(value);
      if (!Number.isInteger(n) || n <= 0) throw new Error(`--timeout-ms must be a positive integer (got "${value}")`);
      opts.timeoutMs = n;
    } else opts[key] = value;
  }
  if (opts.deviceGrant && !opts.deviceRequest)
    throw new Error("--device-grant requires --device-request");
  if (opts.asOf && !opts.auditRecord)
    throw new Error("--as-of requires --audit-record");
  // A fake --as-of is a usage error here, not something to pass through
  // (or silently ignore when --only excludes the maturity-score job).
  if (opts.asOf && !isValidDateString(opts.asOf))
    throw new Error(`--as-of must be a real calendar date in YYYY-MM-DD form (got "${opts.asOf}")`);
  if (opts.only !== null && opts.only.length === 0)
    throw new Error("--only must name at least one job");
  return opts;
}

// A job: { id, title, kind: "command"|"strict-json"|"peer-gossip-fixture"|"not-run", argv?, cwd?,
//          reason? } — argv[0] is the script path relative to root, run with
// the current Node executable. "not-run" jobs carry the reason they cannot
// run, so the report is explicit instead of silently omitting them.
export function buildJobs(opts, { nested = false } = {}) {
  const tool = (name, ...args) => ({ kind: "command", argv: [join("tools", name), ...args] });
  const inputJob = (id, title, input, job) => input
    ? { id, title, ...job }
    : { id, title, kind: "not-run", reason: "no input supplied" };
  const jobs = [
    { id: "registry-check", title: "Ecosystem registry valid", ...tool("registry-check.mjs") },
    { id: "four-project-check", title: "Four-project registry valid (no runtime coupling)", ...tool("four-project-check.mjs") },
    { id: "registry-cross-check", title: "Registries + manifests agree (no claim ahead of audit)",
      ...tool("registry-cross-check.mjs", "33id.json", ...opts.manifests) },
    { id: "manifest-check", title: "33id.json manifest(s) valid",
      ...tool("manifest-check.mjs", "33id.json", ...opts.manifests) },
    { id: "release-check", title: "Release metadata honest (manifest release block + changelog, STANDARDS/RELEASES.md)",
      ...tool("release-check.mjs", ".") },
    { id: "dashboard-freshness", title: "Dashboard matches checked-in registries", ...tool("dashboard-freshness-check.mjs") },
    { id: "conformance-inspect", title: "Conformance inspector (this repo + --repo checkouts)",
      ...tool("conformance-inspect.mjs", ".", ...opts.repos) },
    { id: "schemas-strict-json", title: "SCHEMAS/*.json + test-vectors strict-parse (no duplicate keys)", kind: "strict-json" },
    { id: "peer-gossip-fixture", title: "Checked-in peer-gossip fixture passes gossip contract at vectors nowEpoch (AWENET+AWEOS, approved: 0)", kind: "peer-gossip-fixture" },
    { id: "device-approval-vectors", title: "Checked-in device-approval vectors pass at nowEpoch (pending-local/approved-local-only, approved: 0; invalid cases rejected)",
      ...tool("device-approval-vectors.mjs") },
    { id: "peer-identity-vectors", title: "Checked-in peer-identity vectors pass (AWENET+AWEOS valid, identity binding, invalid rejected; key possession only, NOT approval)",
      ...tool("peer-identity-vectors.mjs") },
    { id: "account-contract-vectors", title: "Checked-in account-contract vectors pass (invite/bundle/countersign/holder-consent flow, signed invalid cases rejected; linked-local-only, NOT approval/authentication)",
      ...tool("account-contract-vectors.mjs") },
    inputJob("device-approval-check", "Device approval request/grant valid", opts.deviceRequest,
      tool("device-approval-check.mjs", opts.deviceRequest ?? "",
        ...(opts.deviceGrant ? [opts.deviceGrant] : []))),
    inputJob("peer-identity-check", "Peer identity announcement valid", opts.peerAnnouncement,
      tool("peer-identity-check.mjs", opts.peerAnnouncement ?? "")),
    inputJob("peer-identity-set-check", "Peer identity announcement set valid (no duplicates/replay)", opts.peerIdentitySet,
      tool("peer-identity-set-check.mjs", opts.peerIdentitySet ?? "")),
    inputJob("peer-identity-peers-check", "AWENET /api/identity/peers output passes the set check", opts.peerIdentityPeers,
      tool("peer-identity-peers-check.mjs", opts.peerIdentityPeers ?? "")),
    inputJob("peer-gossip-check", "Peer-gossip export/sync payload is the closed {announcements:[...]} shape", opts.peerGossip,
      tool("peer-gossip-check.mjs", opts.peerGossip ?? "")),
    inputJob("maturity-score", "Maturity audit record scores cleanly", opts.auditRecord,
      tool("maturity-score.mjs", opts.auditRecord ?? "",
        ...(opts.asOf ? ["--as-of", opts.asOf] : []))),
    nested
      ? { id: "tools-tests", title: "tools/*.test.mjs unit suites", kind: "not-run",
          reason: "nested invocation (already inside the tools test suite)" }
      : { id: "tools-tests", title: "tools/*.test.mjs unit suites", kind: "command",
          argv: ["--test", "tools/*.test.mjs"], testSuite: true },
    { id: "identity-core-tests", title: "packages/identity-core test suite", kind: "command",
      argv: ["--test"], cwd: join("packages", "identity-core") },
    { id: "core-web-tests", title: "packages/awe-core-web test suite", kind: "command",
      argv: ["--test"], cwd: join("packages", "awe-core-web") },
  ];
  if (opts.only) {
    const known = new Set(jobs.map((j) => j.id));
    const unknown = opts.only.filter((id) => !known.has(id));
    // Fail closed: a typo in --only must not silently run a subset and pass.
    if (unknown.length) throw new Error(`unknown job id(s): ${unknown.join(", ")} (known: ${[...known].join(", ")})`);
    return jobs.filter((j) => opts.only.includes(j.id));
  }
  return jobs;
}

// Default executor: spawn `node <argv...>` under root. A missing script,
// spawn error, signal, or timeout is a failure, never a pass.
export function defaultExec(root, timeoutMs) {
  return (job) => {
    if (job.kind === "strict-json") return runStrictJsonSweep(root);
    if (job.kind === "peer-gossip-fixture") return runPeerGossipFixtureCheck(root);
    const script = job.argv[0];
    if (!script.startsWith("--") && !existsSync(join(root, script)))
      return { status: null, stdout: "", stderr: `checker not found: ${script}` };
    const r = spawnSync(process.execPath, job.argv, {
      cwd: job.cwd ? join(root, job.cwd) : root,
      encoding: "utf8",
      timeout: timeoutMs,
      // Guard against the tools-tests job recursing into this runner.
      env: { ...process.env, [NESTED_ENV]: "1" },
    });
    if (r.error?.code === "ETIMEDOUT")
      return { status: null, stdout: r.stdout ?? "", stderr: `timed out after ${timeoutMs}ms` };
    if (r.error)
      return { status: null, stdout: r.stdout ?? "", stderr: `spawn error: ${r.error.message}` };
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
}

function runStrictJsonSweep(root) {
  const files = [];
  for (const dir of ["SCHEMAS", join("SCHEMAS", "test-vectors")]) {
    const abs = join(root, dir);
    if (!existsSync(abs)) return { status: null, stdout: "", stderr: `missing directory: ${dir}` };
    for (const name of readdirSync(abs).filter((n) => n.endsWith(".json")).sort())
      files.push(join(dir, name));
  }
  if (!files.length) return { status: null, stdout: "", stderr: "no schema JSON files found" };
  const bad = [];
  for (const f of files) {
    let text;
    try { text = readFileSync(join(root, f), "utf8"); }
    catch (e) { bad.push(`${f}: read error: ${e.message}`); continue; }
    const { errors } = parseStrictJson(text);
    if (errors.length) bad.push(`${f}: ${errors.join("; ")}`);
  }
  return bad.length
    ? { status: 1, stdout: "", stderr: bad.join("\n") }
    : { status: 0, stdout: `${files.length} schema/vector files strict-parse OK`, stderr: "" };
}

// Always-run self-check of the checked-in gossip fixture. Fail-closed:
// missing/unparseable fixture or vectors, a non-integer nowEpoch, any
// gossip-contract error (empty batch, forged status, bad signature,
// expiry at nowEpoch, ...), or member drift from the signed vector
// announcements is a failure, never a pass.
export function runPeerGossipFixtureCheck(root) {
  const fixtureRel = join("SCHEMAS", "test-vectors", "peer-gossip-payload.json");
  const vectorsRel = join("SCHEMAS", "test-vectors", "peer-identity-vectors.json");
  const read = (rel) => {
    try { return { text: readFileSync(join(root, rel), "utf8") }; }
    catch (e) { return { error: `${rel}: cannot read: ${e.message}` }; }
  };
  const fixture = read(fixtureRel), vectorsFile = read(vectorsRel);
  const readErrors = [fixture.error, vectorsFile.error].filter(Boolean);
  if (readErrors.length) return { status: 1, stdout: "", stderr: readErrors.join("\n") };
  const vectors = parseStrictJson(vectorsFile.text);
  if (vectors.errors.length)
    return { status: 1, stdout: "", stderr: `${vectorsRel}: ${vectors.errors.join("; ")}` };
  const { nowEpoch, validAwenetPeer, validAweosDevice } = vectors.value ?? {};
  if (!Number.isInteger(nowEpoch) || !validAwenetPeer || !validAweosDevice)
    return { status: 1, stdout: "", stderr: `${vectorsRel}: missing integer nowEpoch or valid vector announcements` };
  const errors = validateGossipText(fixture.text, { nowEpoch });
  if (!errors.length) {
    const { value } = parseStrictJson(fixture.text);
    if (JSON.stringify(value.announcements) !==
        JSON.stringify([validAwenetPeer, validAweosDevice]))
      errors.push("fixture announcements drifted from the signed AWENET+AWEOS vector announcements");
  }
  return errors.length
    ? { status: 1, stdout: "", stderr: errors.map((e) => `${fixtureRel}: ${e}`).join("\n") }
    : { status: 0, stderr: "", stdout:
        `${fixtureRel}: 2 announcements (AWENET+AWEOS, same identity, ` +
        `local-unapproved, approved: 0) valid at nowEpoch ${nowEpoch}` };
}

// Runs every job even after failures, so one report shows all breakage.
export function runJobs(jobs, exec) {
  return jobs.map((job) => {
    if (job.kind === "not-run")
      return { id: job.id, title: job.title, outcome: "not-run", detail: job.reason };
    let r;
    try { r = exec(job); }
    catch (e) { r = { status: null, stdout: "", stderr: `executor threw: ${e.message}` }; }
    return {
      id: job.id, title: job.title,
      outcome: r.status === 0 ? "pass" : "fail",
      exitCode: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "",
    };
  });
}

export function aggregate(results, { requireAll = false } = {}) {
  if (!results.length) return 1; // zero jobs can never be a pass
  const failed = results.some((r) => r.outcome === "fail");
  const notRun = results.some((r) => r.outcome === "not-run");
  return failed || (requireAll && notRun) ? 1 : 0;
}

export function formatReport(results, exitCode) {
  const lines = results.map((r) => {
    const mark = r.outcome === "pass" ? "PASS" : r.outcome === "fail" ? "FAIL" : "NOT RUN";
    const detail = r.outcome === "not-run" ? ` (${r.detail})`
      : r.outcome === "fail" ? ` (exit ${r.exitCode ?? "none"})` : "";
    return `[${mark}] ${r.id} — ${r.title}${detail}`;
  });
  const n = (o) => results.filter((r) => r.outcome === o).length;
  lines.push(`conformance-all: ${n("pass")} passed, ${n("fail")} failed, ${n("not-run")} not run -> exit ${exitCode}`);
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let opts, jobs;
  try {
    opts = parseArgs(process.argv.slice(2));
    jobs = buildJobs(opts, { nested: process.env[NESTED_ENV] === "1" });
  } catch (e) {
    console.error(`conformance-all: ${e.message}`);
    process.exit(2);
  }
  const root = opts.root
    ? resolve(opts.root)
    : join(dirname(fileURLToPath(import.meta.url)), "..");
  if (!existsSync(root)) {
    console.error(`conformance-all: root not found: ${root}`);
    process.exit(2);
  }
  if (opts.list) {
    for (const j of jobs) console.log(`${j.id}\t${j.title}${j.kind === "not-run" ? ` (not run: ${j.reason})` : ""}`);
    process.exit(0);
  }
  const results = runJobs(jobs, defaultExec(root, opts.timeoutMs));
  const exitCode = aggregate(results, { requireAll: opts.requireAll });
  if (opts.json) {
    console.log(JSON.stringify({ root, exitCode, results }, null, 2));
  } else {
    for (const r of results) {
      if (r.outcome !== "fail") continue;
      console.error(`\n--- ${r.id} output ---`);
      if (r.stdout.trim()) console.error(r.stdout.trimEnd());
      if (r.stderr.trim()) console.error(r.stderr.trimEnd());
    }
    console.log(formatReport(results, exitCode));
  }
  process.exit(exitCode);
}
