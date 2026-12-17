#!/usr/bin/env node
// Validates release/versioning metadata against STANDARDS/RELEASES.md:
// the closed `release` block in a project's 33id.json (version, channel,
// changelog path, releasedAt) plus the changelog it points at
// (Keep-a-Changelog shape, honest channel labels, real dates).
// No dependencies (Node >= 20):  node release-check.mjs <repo-dir> [...]
//
// Fail-closed honesty rules: `stable` requires >=1.0.0 with no
// prerelease suffix, a releasedAt date and a matching dated changelog
// entry; alpha/beta are published labels and likewise require
// releasedAt + matching entry; `dev` must not carry releasedAt (an
// unreleased build has no release date); testnet must say "testnet" in
// its changelog. A missing release block is an error here — absence
// means "no release state declared", never "stable" — so adopting the
// standard means declaring a channel explicitly, even `dev`.
// Passing proves the metadata is well-formed and internally honest; it
// does not prove the release works (that is the evidence record's job).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isValidDateString } from "./registry-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export const CHANNELS = ["dev", "testnet", "experimental", "alpha", "beta", "stable"];
const RELEASE_FIELDS = ["version", "channel", "changelog", "releasedAt"];
const CHANGE_GROUPS = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"];
// Channels that are published release labels: they need a release date
// and a changelog entry. dev/testnet/experimental may be undated.
const PUBLISHED = ["alpha", "beta", "stable"];

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Strict SemVer 2.0.0: no leading zeros in numeric identifiers.
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function parseSemver(version) {
  if (typeof version !== "string") return null;
  const m = SEMVER_RE.exec(version);
  if (!m) return null;
  return {
    major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]),
    prerelease: m[4] ? m[4].split(".") : [],
    build: m[5] ?? null,
  };
}

// SemVer precedence (build metadata ignored); -1/0/1.
export function compareSemver(a, b) {
  for (const k of ["major", "minor", "patch"])
    if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (!a.prerelease.length && !b.prerelease.length) return 0;
  if (!a.prerelease.length) return 1; // release > prerelease
  if (!b.prerelease.length) return -1;
  for (let i = 0; i < Math.max(a.prerelease.length, b.prerelease.length); i++) {
    const x = a.prerelease[i], y = b.prerelease[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) { if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1; }
    else if (xn !== yn) return xn ? -1 : 1; // numeric < alphanumeric
    else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

export function validateReleaseBlock(release, { today } = {}) {
  const errors = [];
  if (!isObject(release))
    return ["release block missing or not an object (declare a channel " +
      "explicitly, even \"dev\"; absence never means stable)"];
  for (const k of Object.keys(release))
    if (!RELEASE_FIELDS.includes(k))
      errors.push(`unknown field: release.${k} (release block is closed; extra claims fail closed)`);
  const v = parseSemver(release.version);
  if (!v) errors.push(`release.version ${JSON.stringify(release.version)} is not strict SemVer (MAJOR.MINOR.PATCH, no leading zeros)`);
  if (!CHANNELS.includes(release.channel))
    errors.push(`release.channel ${JSON.stringify(release.channel)} must be one of ${CHANNELS.join(", ")}`);
  if ("changelog" in release &&
      (typeof release.changelog !== "string" ||
       !/^[A-Za-z0-9][A-Za-z0-9._/-]*\.md$/.test(release.changelog) ||
       release.changelog.split("/").includes("..")))
    errors.push("release.changelog must be a repository-relative .md path without \"..\"");
  if ("releasedAt" in release) {
    if (!isValidDateString(release.releasedAt))
      errors.push(`release.releasedAt ${JSON.stringify(release.releasedAt)} is not a real calendar date in YYYY-MM-DD form`);
    else if (release.releasedAt > (today ?? new Date().toISOString().slice(0, 10)))
      errors.push(`release.releasedAt ${release.releasedAt} is in the future`);
  }
  if (PUBLISHED.includes(release.channel)) {
    if (!("releasedAt" in release))
      errors.push(`channel ${release.channel} is a published label and requires release.releasedAt`);
    if (!("changelog" in release))
      errors.push(`channel ${release.channel} is a published label and requires release.changelog`);
  }
  if (release.channel === "dev" && "releasedAt" in release)
    errors.push("channel dev must not carry releasedAt (an unreleased build has no release date)");
  if (v && release.channel === "stable") {
    if (v.major < 1)
      errors.push(`channel stable requires version >= 1.0.0 (got ${release.version}; 0.x is pre-stable)`);
    if (v.prerelease.length)
      errors.push(`channel stable must not carry a prerelease suffix (got ${release.version})`);
  }
  if (v && ["dev", "testnet", "experimental"].includes(release.channel) &&
      v.major >= 1 && !v.prerelease.length)
    errors.push(`channel ${release.channel} with version ${release.version} looks stable; ` +
      "pre-stable channels use 0.x.y or a prerelease suffix naming the channel");
  return errors;
}

// Parses the changelog into { errors, releases: [{version, date}] } in
// file order. Only the structure the standard promises is checked;
// entry prose is the auditor's job.
export function parseChangelog(text, { today } = {}) {
  const errors = [], releases = [];
  if (typeof text !== "string" || !text.startsWith("# Changelog"))
    return { errors: ["changelog must start with \"# Changelog\""], releases };
  const todayStr = today ?? new Date().toISOString().slice(0, 10);
  let sawUnreleased = false, section = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      const unreleased = /^## \[Unreleased\]\s*$/.test(line);
      const m = /^## \[([^\]]+)\] - (\S+)\s*$/.exec(line);
      if (unreleased) {
        if (sawUnreleased) errors.push("changelog has more than one [Unreleased] section");
        if (releases.length) errors.push("[Unreleased] must be the first section");
        sawUnreleased = true; section = "unreleased";
      } else if (m) {
        section = "release";
        if (!parseSemver(m[1])) errors.push(`changelog version ${m[1]} is not strict SemVer`);
        if (!isValidDateString(m[2]))
          errors.push(`changelog date ${m[2]} for ${m[1]} is not a real calendar date`);
        else if (m[2] > todayStr)
          errors.push(`changelog date ${m[2]} for ${m[1]} is in the future`);
        releases.push({ version: m[1], date: m[2] });
      } else {
        errors.push(`malformed changelog section heading: ${line} ` +
          "(want \"## [Unreleased]\" or \"## [x.y.z] - YYYY-MM-DD\")");
        section = null;
      }
    } else if (line.startsWith("### ")) {
      const group = line.slice(4).trim();
      if (!CHANGE_GROUPS.includes(group))
        errors.push(`unknown changelog group: ${group} (only ${CHANGE_GROUPS.join(", ")})`);
      if (!section) errors.push(`changelog group ${group} outside any version section`);
    }
  }
  if (!sawUnreleased) errors.push("changelog must have a ## [Unreleased] section");
  const seen = new Set();
  for (let i = 0; i < releases.length; i++) {
    if (seen.has(releases[i].version))
      errors.push(`duplicate changelog version: ${releases[i].version}`);
    seen.add(releases[i].version);
    const prev = parseSemver(releases[i - 1]?.version ?? "");
    const cur = parseSemver(releases[i].version);
    if (prev && cur && compareSemver(prev, cur) <= 0)
      errors.push(`changelog versions must be in descending SemVer order (${releases[i - 1].version} before ${releases[i].version})`);
  }
  return { errors, releases };
}

// Full metadata check: manifest release block + the changelog text it
// declares (null when the declared file could not be read).
export function validateReleaseMetadata(manifest, changelogText, options = {}) {
  const release = isObject(manifest) ? manifest.release : undefined;
  const errors = validateReleaseBlock(release, options);
  if (!isObject(release)) return errors;
  if ("changelog" in release) {
    if (changelogText === null || changelogText === undefined) {
      errors.push(`declared changelog ${release.changelog} could not be read`);
      return errors;
    }
    const { errors: clErrors, releases } = parseChangelog(changelogText, options);
    errors.push(...clErrors);
    const entry = releases.find((r) => r.version === release.version);
    if (PUBLISHED.includes(release.channel) && !entry)
      errors.push(`channel ${release.channel} version ${release.version} has no dated changelog entry`);
    if (entry && "releasedAt" in release && entry.date !== release.releasedAt)
      errors.push(`release.releasedAt ${release.releasedAt} disagrees with changelog date ${entry.date} for ${release.version}`);
    if (release.channel === "testnet" && !/testnet/i.test(changelogText))
      errors.push("channel testnet must say \"testnet\" in its changelog (honesty label)");
  } else if (PUBLISHED.includes(release.channel)) {
    // Already reported by validateReleaseBlock; nothing more to check.
  }
  return errors;
}

export function checkRepoDir(dir, options = {}) {
  let manifestText;
  try { manifestText = readFileSync(join(dir, "33id.json"), "utf8"); }
  catch (e) { return [`cannot read ${join(dir, "33id.json")}: ${e.message}`]; }
  const { value: manifest, errors: parseErrors } = parseStrictJson(manifestText);
  if (parseErrors.length) return parseErrors.map((e) => `33id.json: ${e}`);
  let changelogText = null;
  const changelogPath = isObject(manifest?.release) ? manifest.release.changelog : undefined;
  if (typeof changelogPath === "string") {
    try { changelogText = readFileSync(join(dir, changelogPath), "utf8"); }
    catch { changelogText = null; }
  }
  return validateReleaseMetadata(manifest, changelogText, options);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2);
  if (dirs.length === 0) {
    console.error("usage: release-check.mjs <repo-dir> [...]");
    process.exit(2);
  }
  let failed = 0;
  for (const dir of dirs) {
    const errors = checkRepoDir(dir);
    if (errors.length) {
      failed++;
      console.error(`FAIL ${dir}:\n- ${errors.join("\n- ")}`);
    } else console.log(`OK ${dir} (release metadata honest per STANDARDS/RELEASES.md)`);
  }
  process.exit(failed ? 1 : 0);
}
