import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseSemver, compareSemver, validateReleaseBlock,
  parseChangelog, validateReleaseMetadata, checkRepoDir,
} from "./release-check.mjs";

const TODAY = { today: "2026-12-17" };
const CHANGELOG = `# Changelog

## [Unreleased]

### Added
- Next thing.

## [0.2.0] - 2026-12-10

### Fixed
- A bug.

## [0.1.0] - 2026-12-01

### Added
- First cut.
`;
const manifest = (release) => ({ project: "33ID-", release });

test("strict SemVer parsing and precedence", () => {
  assert.deepEqual(parseSemver("1.2.3"), { major: 1, minor: 2, patch: 3, prerelease: [], build: null });
  assert.deepEqual(parseSemver("0.1.0-testnet.2+build5").prerelease, ["testnet", "2"]);
  for (const bad of ["1.02.3", "1.2", "v1.2.3", "1.2.3-", "01.2.3", "", 123, null])
    assert.equal(parseSemver(bad), null, `rejects ${bad}`);
  assert.equal(compareSemver(parseSemver("1.0.0"), parseSemver("1.0.0-rc.1")), 1);
  assert.equal(compareSemver(parseSemver("1.0.0-alpha"), parseSemver("1.0.0-alpha.1")), -1);
  assert.equal(compareSemver(parseSemver("1.0.0-alpha.1"), parseSemver("1.0.0-alpha.beta")), -1);
  assert.equal(compareSemver(parseSemver("2.0.0"), parseSemver("10.0.0")), -1);
});

test("honest dev block passes; missing block fails closed", () => {
  assert.deepEqual(validateReleaseBlock(
    { version: "0.1.0", channel: "dev", changelog: "CHANGELOG.md" }, TODAY), []);
  assert.ok(validateReleaseBlock(undefined, TODAY)[0].includes("never means stable"));
  assert.ok(validateReleaseBlock(null, TODAY).length);
});

test("stable honesty: >=1.0.0, no prerelease, date + changelog required", () => {
  const ok = { version: "1.0.0", channel: "stable", changelog: "CHANGELOG.md", releasedAt: "2026-12-10" };
  assert.deepEqual(validateReleaseBlock(ok, TODAY), []);
  assert.ok(validateReleaseBlock({ ...ok, version: "0.9.0" }, TODAY)
    .some((e) => e.includes(">= 1.0.0")));
  assert.ok(validateReleaseBlock({ ...ok, version: "1.0.0-rc.1" }, TODAY)
    .some((e) => e.includes("prerelease")));
  const { releasedAt, ...noDate } = ok;
  assert.ok(validateReleaseBlock(noDate, TODAY).some((e) => e.includes("releasedAt")));
  const { changelog, ...noLog } = ok;
  assert.ok(validateReleaseBlock(noLog, TODAY).some((e) => e.includes("changelog")));
});

test("dev must not claim a release date; pre-stable channels must not look stable", () => {
  assert.ok(validateReleaseBlock(
    { version: "0.1.0", channel: "dev", releasedAt: "2026-12-10" }, TODAY)
    .some((e) => e.includes("dev must not carry releasedAt")));
  assert.ok(validateReleaseBlock({ version: "1.0.0", channel: "testnet" }, TODAY)
    .some((e) => e.includes("looks stable")));
  assert.deepEqual(validateReleaseBlock(
    { version: "1.0.0-testnet.1", channel: "testnet" }, TODAY), []);
});

test("unknown channel/field, bad version, fake and future dates rejected", () => {
  assert.ok(validateReleaseBlock({ version: "0.1.0", channel: "mainnet" }, TODAY)
    .some((e) => e.includes("channel")));
  assert.ok(validateReleaseBlock({ version: "0.1.0", channel: "dev", signed: true }, TODAY)
    .some((e) => e.includes("unknown field: release.signed")));
  assert.ok(validateReleaseBlock({ version: "1.02.0", channel: "dev" }, TODAY)
    .some((e) => e.includes("not strict SemVer")));
  assert.ok(validateReleaseBlock(
    { version: "0.1.0", channel: "beta", changelog: "CHANGELOG.md", releasedAt: "2026-02-30" }, TODAY)
    .some((e) => e.includes("not a real calendar date")));
  assert.ok(validateReleaseBlock(
    { version: "0.1.0", channel: "beta", changelog: "CHANGELOG.md", releasedAt: "2027-01-01" }, TODAY)
    .some((e) => e.includes("in the future")));
  assert.ok(validateReleaseBlock(
    { version: "0.1.0", channel: "dev", changelog: "../CHANGELOG.md" }, TODAY)
    .some((e) => e.includes("repository-relative")));
});

test("well-formed changelog parses newest-first", () => {
  const { errors, releases } = parseChangelog(CHANGELOG, TODAY);
  assert.deepEqual(errors, []);
  assert.deepEqual(releases, [
    { version: "0.2.0", date: "2026-12-10" },
    { version: "0.1.0", date: "2026-12-01" },
  ]);
});

test("changelog structure violations are rejected", () => {
  const bad = (text, needle) =>
    assert.ok(parseChangelog(text, TODAY).errors.some((e) => e.includes(needle)), needle);
  bad("## [Unreleased]\n", "# Changelog");
  bad("# Changelog\n\n## [0.1.0] - 2026-12-01\n", "[Unreleased]");
  bad("# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-02-30\n", "not a real calendar date");
  bad("# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2027-01-01\n", "in the future");
  bad("# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-12-01\n\n## [0.1.0] - 2026-12-01\n", "duplicate");
  bad("# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-12-01\n\n## [0.2.0] - 2026-12-02\n", "descending");
  bad("# Changelog\n\n## [Unreleased]\n\n### Shipped\n- x\n", "unknown changelog group");
  bad("# Changelog\n\n## [Unreleased]\n\n## 0.1.0\n", "malformed");
});

test("published label needs a matching dated changelog entry", () => {
  const beta = manifest({ version: "0.2.0", channel: "beta", changelog: "CHANGELOG.md", releasedAt: "2026-12-10" });
  assert.deepEqual(validateReleaseMetadata(beta, CHANGELOG, TODAY), []);
  const wrongDate = manifest({ ...beta.release, releasedAt: "2026-12-11" });
  assert.ok(validateReleaseMetadata(wrongDate, CHANGELOG, TODAY)
    .some((e) => e.includes("disagrees with changelog date")));
  const unlisted = manifest({ ...beta.release, version: "0.3.0" });
  assert.ok(validateReleaseMetadata(unlisted, CHANGELOG, TODAY)
    .some((e) => e.includes("no dated changelog entry")));
  assert.ok(validateReleaseMetadata(beta, null, TODAY)
    .some((e) => e.includes("could not be read")));
});

test("testnet must carry its honesty label in the changelog", () => {
  const m = manifest({ version: "0.2.0", channel: "testnet", changelog: "CHANGELOG.md" });
  assert.ok(validateReleaseMetadata(m, CHANGELOG, TODAY)
    .some((e) => e.includes("must say \"testnet\"")));
  const labelled = CHANGELOG.replace("First cut.", "First testnet cut; balances are not real.");
  assert.deepEqual(validateReleaseMetadata(m, labelled, TODAY), []);
});

test("this repository's own release metadata is honest (dev, unreleased)", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  assert.deepEqual(checkRepoDir(root), []);
  const r = spawnSync(process.execPath,
    [join(root, "tools", "release-check.mjs"), root], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("OK"));
});

test("CLI usage error exits 2 and a repo without a release block fails", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const usage = spawnSync(process.execPath,
    [join(root, "tools", "release-check.mjs")], { encoding: "utf8" });
  assert.equal(usage.status, 2);
  const missing = spawnSync(process.execPath,
    [join(root, "tools", "release-check.mjs"), join(root, "tools")], { encoding: "utf8" });
  assert.equal(missing.status, 1);
});
