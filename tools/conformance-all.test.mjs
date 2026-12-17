import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  aggregate, buildJobs, formatReport, parseArgs, runJobs,
  runPeerGossipFixtureCheck, NESTED_ENV,
} from "./conformance-all.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const defaults = () => parseArgs([]);

test("parseArgs: defaults and flags", () => {
  const o = defaults();
  assert.equal(o.only, null);
  assert.equal(o.requireAll, false);
  const p = parseArgs(["--repo", "../AWENET", "--repo", "../AWEOS-sparse",
    "--manifest", "../AWENET/33id.json", "--only", "registry-check,manifest-check",
    "--require-all", "--timeout-ms", "5000"]);
  assert.deepEqual(p.repos, ["../AWENET", "../AWEOS-sparse"]);
  assert.deepEqual(p.only, ["registry-check", "manifest-check"]);
  assert.equal(p.requireAll, true);
  assert.equal(p.timeoutMs, 5000);
});

test("parseArgs: usage errors fail closed", () => {
  assert.throws(() => parseArgs(["--bogus"]), /unknown argument/);
  assert.throws(() => parseArgs(["--repo"]), /requires a value/);
  assert.throws(() => parseArgs(["--repo", "--json"]), /requires a value/);
  assert.throws(() => parseArgs(["--timeout-ms", "0"]), /positive integer/);
  assert.throws(() => parseArgs(["--timeout-ms", "soon"]), /positive integer/);
  assert.throws(() => parseArgs(["--device-grant", "g.json"]), /requires --device-request/);
  assert.throws(() => parseArgs(["--as-of", "2026-12-16"]), /requires --audit-record/);
  assert.throws(() => parseArgs(["--only", " , "]), /at least one job/);
});

test("buildJobs: covers every local checker and suite exactly once", () => {
  const jobs = buildJobs(defaults());
  const ids = jobs.map((j) => j.id);
  assert.deepEqual(ids, [
    "registry-check", "four-project-check", "registry-cross-check", "manifest-check",
    "release-check",
    "dashboard-freshness", "conformance-inspect", "schemas-strict-json",
    "peer-gossip-fixture", "device-approval-vectors", "peer-identity-vectors",
    "account-contract-vectors",
    "device-approval-check", "peer-identity-check", "peer-identity-set-check",
    "peer-identity-peers-check", "peer-gossip-check",
    "maturity-score",
    "tools-tests", "identity-core-tests", "core-web-tests",
  ]);
  assert.equal(new Set(ids).size, ids.length);
});

test("buildJobs: input-driven checkers are explicitly not-run without input", () => {
  const jobs = buildJobs(defaults());
  for (const id of ["device-approval-check", "peer-identity-check", "peer-identity-set-check", "peer-identity-peers-check", "peer-gossip-check", "maturity-score"]) {
    const j = jobs.find((x) => x.id === id);
    assert.equal(j.kind, "not-run", id);
    assert.match(j.reason, /no input/);
  }
  const withInputs = buildJobs(parseArgs([
    "--device-request", "req.json", "--device-grant", "grant.json",
    "--peer-announcement", "ann.json", "--peer-identity-set", "set.json",
    "--peer-identity-peers", "peers.json", "--peer-gossip", "gossip.json",
    "--audit-record", "audit.json", "--as-of", "2026-12-16",
    "--repo", "../AWENET", "--manifest", "../AWENET/33id.json",
  ]));
  const byId = Object.fromEntries(withInputs.map((j) => [j.id, j]));
  assert.deepEqual(byId["device-approval-check"].argv.slice(1), ["req.json", "grant.json"]);
  assert.deepEqual(byId["peer-identity-check"].argv.slice(1), ["ann.json"]);
  assert.deepEqual(byId["peer-identity-set-check"].argv.slice(1), ["set.json"]);
  assert.deepEqual(byId["peer-identity-peers-check"].argv.slice(1), ["peers.json"]);
  assert.deepEqual(byId["peer-gossip-check"].argv.slice(1), ["gossip.json"]);
  assert.deepEqual(byId["maturity-score"].argv.slice(1), ["audit.json", "--as-of", "2026-12-16"]);
  assert.deepEqual(byId["conformance-inspect"].argv.slice(1), [".", "../AWENET"]);
  assert.deepEqual(byId["manifest-check"].argv.slice(1), ["33id.json", "../AWENET/33id.json"]);
});

test("buildJobs: --only selects a subset; unknown id throws (no silent subset pass)", () => {
  const jobs = buildJobs(parseArgs(["--only", "manifest-check,registry-check"]));
  assert.deepEqual(jobs.map((j) => j.id), ["registry-check", "manifest-check"]);
  assert.throws(() => buildJobs(parseArgs(["--only", "registry-check,typo"])), /unknown job id/);
});

test("buildJobs: nested invocation marks tools-tests not-run (no recursion)", () => {
  const jobs = buildJobs(defaults(), { nested: true });
  const t = jobs.find((j) => j.id === "tools-tests");
  assert.equal(t.kind, "not-run");
  assert.match(t.reason, /nested/);
});

test("runJobs: continues after failure, preserves order, captures output", () => {
  const jobs = buildJobs(parseArgs(["--only", "registry-check,four-project-check,manifest-check"]));
  const seen = [];
  const results = runJobs(jobs, (job) => {
    seen.push(job.id);
    return job.id === "four-project-check"
      ? { status: 1, stdout: "", stderr: "boom" }
      : { status: 0, stdout: "ok", stderr: "" };
  });
  assert.deepEqual(seen, ["registry-check", "four-project-check", "manifest-check"]);
  assert.deepEqual(results.map((r) => r.outcome), ["pass", "fail", "pass"]);
  assert.equal(results[1].stderr, "boom");
});

test("runJobs: spawn failure (null status) and executor throw are failures", () => {
  const jobs = buildJobs(parseArgs(["--only", "registry-check,manifest-check"]));
  const [a] = runJobs([jobs[0]], () => ({ status: null, stdout: "", stderr: "timed out" }));
  assert.equal(a.outcome, "fail");
  const [b] = runJobs([jobs[1]], () => { throw new Error("kaboom"); });
  assert.equal(b.outcome, "fail");
  assert.match(b.stderr, /kaboom/);
});

test("aggregate: fail-closed exit codes", () => {
  const r = (outcome) => ({ id: outcome, title: outcome, outcome });
  assert.equal(aggregate([r("pass"), r("pass")]), 0);
  assert.equal(aggregate([r("pass"), r("fail")]), 1);
  assert.equal(aggregate([r("pass"), r("not-run")]), 0);
  assert.equal(aggregate([r("pass"), r("not-run")], { requireAll: true }), 1);
  assert.equal(aggregate([]), 1);
});

test("formatReport: not-run is visible, never counted as pass", () => {
  const out = formatReport([
    { id: "a", title: "A", outcome: "pass" },
    { id: "b", title: "B", outcome: "not-run", detail: "no input supplied" },
  ], 0);
  assert.match(out, /\[PASS\] a/);
  assert.match(out, /\[NOT RUN\] b .*no input supplied/);
  assert.match(out, /1 passed, 0 failed, 1 not run -> exit 0/);
});

const cli = (args, env = {}) => spawnSync(
  process.execPath, [join("tools", "conformance-all.mjs"), ...args],
  { cwd: root, encoding: "utf8", env: { ...process.env, ...env } });

test("CLI: --list exits 0 and names every job", () => {
  const r = cli(["--list"]);
  assert.equal(r.status, 0, r.stderr);
  for (const id of ["registry-check", "dashboard-freshness", "tools-tests", "core-web-tests"])
    assert.match(r.stdout, new RegExp(`^${id}\\t`, "m"));
});

test("CLI: unknown job and bad root exit 2 without running anything", () => {
  assert.equal(cli(["--only", "nope"]).status, 2);
  assert.equal(cli(["--root", join(root, "does-not-exist-xyz")]).status, 2);
  assert.equal(cli(["--bogus"]).status, 2);
});

test("CLI: real checker subset passes against this repo", () => {
  const r = cli(["--only", "registry-check,four-project-check,manifest-check,dashboard-freshness,schemas-strict-json"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /5 passed, 0 failed, 0 not run -> exit 0/);
});

test("CLI: --require-all fails when input jobs have no input", () => {
  const r = cli(["--only", "registry-check,peer-identity-check", "--require-all"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /\[NOT RUN\] peer-identity-check/);
});

test("CLI: nested env prevents tools-tests recursion", () => {
  const r = cli(["--only", "tools-tests"], { [NESTED_ENV]: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\[NOT RUN\] tools-tests .*nested/);
});

test("parseArgs: --as-of must be a real calendar date (usage error, not a silent pass)", () => {
  for (const bad of ["2026-99-99", "2026-02-31", "not-a-date", "2026-12-16T00:00:00Z"])
    assert.throws(
      () => parseArgs(["--audit-record", "audit.json", "--as-of", bad]),
      /--as-of must be a real calendar date/, bad);
  assert.equal(
    parseArgs(["--audit-record", "audit.json", "--as-of", "2024-02-29"]).asOf,
    "2024-02-29");
});

test("peer-gossip-fixture: always-run self-check, distinct from --peer-gossip input job", () => {
  // No input and nested invocation: fixture job still runs (it checks
  // checked-in data), while a real supplied payload stays NOT RUN.
  for (const jobs of [buildJobs(defaults()), buildJobs(defaults(), { nested: true })]) {
    assert.equal(jobs.find((j) => j.id === "peer-gossip-fixture").kind,
      "peer-gossip-fixture");
    assert.equal(jobs.find((j) => j.id === "peer-gossip-check").kind, "not-run");
  }
  const ok = runPeerGossipFixtureCheck(root);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /AWENET\+AWEOS.*approved: 0/);
  const r = cli(["--only", "peer-gossip-fixture", "--require-all"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\[PASS\] peer-gossip-fixture/);
  assert.match(r.stdout, /1 passed, 0 failed, 0 not run -> exit 0/);
});

test("peer-gossip-fixture: tampered/missing fixture fails closed", () => {
  const makeRoot = (fixtureText) => {
    const dir = mkdtempSync(join(tmpdir(), "gossip-fixture-"));
    cpSync(join(root, "SCHEMAS", "test-vectors"), join(dir, "SCHEMAS", "test-vectors"),
      { recursive: true });
    if (fixtureText !== null)
      writeFileSync(join(dir, "SCHEMAS", "test-vectors", "peer-gossip-payload.json"),
        fixtureText);
    return dir;
  };
  const fixture = JSON.parse(readFileSync(join(
    root, "SCHEMAS", "test-vectors", "peer-gossip-payload.json"), "utf8"));
  // Empty batch: no heartbeat semantics, even for the fixture.
  assert.equal(runPeerGossipFixtureCheck(makeRoot('{"announcements":[]}')).status, 1);
  // Forged approval on a member.
  const forged = structuredClone(fixture);
  forged.announcements[0].status = "approved";
  const forgedResult = runPeerGossipFixtureCheck(makeRoot(JSON.stringify(forged)));
  assert.equal(forgedResult.status, 1);
  assert.match(forgedResult.stderr, /peer-gossip-payload\.json/);
  // Valid gossip but drifted from the signed vector pair (one member).
  const drifted = { announcements: [fixture.announcements[0]] };
  const driftResult = runPeerGossipFixtureCheck(makeRoot(JSON.stringify(drifted)));
  assert.equal(driftResult.status, 1);
  assert.match(driftResult.stderr, /drifted/);
  // Empty fixture file; missing tree below.
  const missing = makeRoot(null);
  writeFileSync(join(missing, "SCHEMAS", "test-vectors", "peer-gossip-payload.json"), "");
  assert.equal(runPeerGossipFixtureCheck(missing).status, 1);
  assert.equal(runPeerGossipFixtureCheck(join(tmpdir(), "no-such-root-xyz")).status, 1);
});

test("device-approval-vectors: always-run self-check, distinct from --device-request input job", () => {
  // No input and nested invocation: vector job still runs (checked-in
  // data), while real supplied records stay NOT RUN.
  for (const jobs of [buildJobs(defaults()), buildJobs(defaults(), { nested: true })]) {
    const j = jobs.find((x) => x.id === "device-approval-vectors");
    assert.equal(j.kind, "command");
    assert.deepEqual(j.argv, [join("tools", "device-approval-vectors.mjs")]);
    assert.equal(jobs.find((x) => x.id === "device-approval-check").kind, "not-run");
  }
  const r = cli(["--only", "device-approval-vectors", "--require-all"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\[PASS\] device-approval-vectors/);
  assert.match(r.stdout, /1 passed, 0 failed, 0 not run -> exit 0/);
});

test("peer-identity-vectors: always-run self-check, distinct from --peer-announcement input job", () => {
  for (const jobs of [buildJobs(defaults()), buildJobs(defaults(), { nested: true })]) {
    const j = jobs.find((x) => x.id === "peer-identity-vectors");
    assert.equal(j.kind, "command");
    assert.deepEqual(j.argv, [join("tools", "peer-identity-vectors.mjs")]);
    assert.equal(jobs.find((x) => x.id === "peer-identity-check").kind, "not-run");
  }
  const r = cli(["--only", "peer-identity-vectors", "--require-all"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\[PASS\] peer-identity-vectors/);
  assert.match(r.stdout, /1 passed, 0 failed, 0 not run -> exit 0/);
});

test("account-contract-vectors: always-run self-check of the SDK vector set", () => {
  for (const jobs of [buildJobs(defaults()), buildJobs(defaults(), { nested: true })]) {
    const j = jobs.find((x) => x.id === "account-contract-vectors");
    assert.equal(j.kind, "command");
    assert.deepEqual(j.argv, [join("tools", "account-contract-vectors.mjs")]);
  }
  const r = cli(["--only", "account-contract-vectors", "--require-all"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\[PASS\] account-contract-vectors/);
  assert.match(r.stdout, /1 passed, 0 failed, 0 not run -> exit 0/);
});
