#!/usr/bin/env node
// Cross-consistency checker for the checked-in governance data.
//
// Each existing checker validates ONE document in isolation:
// four-project-check (audited mission registry), registry-check
// (ecosystem discovery snapshot), manifest-check (one project's
// 33id.json). Nothing verified that the documents agree with each
// other, so the dashboard could render contradictory claims side by
// side — e.g. the ecosystem snapshot or a project manifest claiming a
// higher status/maturity/score than the audited four-project registry
// grants, a default-branch disagreement, or evidence URLs pointing at
// a DIFFERENT project's repository (misattributed proof).
//
// Rules (fail-closed; both registries and every manifest must first
// pass their own validators — cross-checking invalid input is refused):
//   - every four-project entry appears exactly once in the ecosystem
//     registry, with identical repository URL and defaultBranch;
//   - the ecosystem entry and any supplied manifest must never claim
//     AHEAD of the audited four-project entry: integration status rank
//     and maturityLevel may lag (a stale snapshot/manifest is outdated,
//     which conformance-inspect already reports) but never exceed it;
//   - a non-null score in the ecosystem entry or a manifest must equal
//     the audited score exactly (a score the audit never granted, or a
//     different one, is a contradiction, not staleness);
//   - every evidence URL recorded for a project — in either registry
//     or its manifest — must live strictly below that project's own
//     repository URL (the repository root alone proves existence, not
//     the claim), compared on the parsed URL rather than by string
//     prefix, so one project's commits cannot prove another's claims
//     and dot-segment tricks cannot smuggle a foreign path past a
//     prefix test;
//   - manifests must name one of the four projects, at most one
//     manifest per project, with the registry's repository URL.
//
// 33ID stays a governance center, never a runtime dependency: this
// reads checked-in JSON only, no network, no writes.
// Usage: node tools/registry-cross-check.mjs [--four <path>]
//          [--eco <path>] [manifest.json ...]
// Defaults: the checked-in registries; no manifests.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateFourProjectRegistry, EXPECTED } from "./four-project-check.mjs";
import { validateRegistry, STATUSES } from "./registry-check.mjs";
import { validateManifest } from "./manifest-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

const rank = (status) => STATUSES.indexOf(status);

// A claim set (ecosystem entry or manifest conformance block) may lag
// the audited entry but must never exceed it.
function claimAheadErrors(label, claim, audited) {
  const errors = [];
  if (rank(claim.status) > rank(audited.integrationStatus))
    errors.push(`${label}: status ${claim.status} claims ahead of audited ` +
      `four-project status ${audited.integrationStatus} for ${audited.name}`);
  if (claim.maturityLevel > audited.maturityLevel)
    errors.push(`${label}: maturityLevel L${claim.maturityLevel} claims ahead of ` +
      `audited L${audited.maturityLevel} for ${audited.name}`);
  if (claim.score !== null && claim.score !== audited.score)
    errors.push(`${label}: score ${claim.score} contradicts audited score ` +
      `${audited.score} for ${audited.name} (a score must come from the audit)`);
  return errors;
}

// Ownership is decided on the parsed URL: same origin as the repository
// and a pathname strictly below the repository path, with a non-empty
// first segment below it. A string-prefix test is not sufficient —
// "<repo>/../<other>/commit/<sha>" has the right prefix but resolves to
// the other project (validateEvidence rejects such non-canonical forms
// too; this is the second, independent layer). The bare repository root
// is not evidence for any claim.
function evidenceOwnershipErrors(label, evidence, repository) {
  const repo = new URL(repository);
  const prefix = `${repo.pathname}/`;
  return (evidence ?? [])
    .filter((e) => {
      let url = null;
      try { url = typeof e === "string" ? new URL(e) : null; } catch { /* not owned */ }
      return !url || url.origin !== repo.origin ||
        !url.pathname.startsWith(prefix) ||
        url.pathname.slice(prefix.length).split("/")[0] === "";
    })
    .map((e) => `${label}: evidence ${e} is not under ${repository}/ ` +
      `(another project's proof, or the repository root alone, cannot back this claim)`);
}

export function validateRegistryCrossCheck(four, eco, manifests = []) {
  const base = [
    ...validateFourProjectRegistry(four).map((e) => `four-project registry: ${e}`),
    ...validateRegistry(eco).map((e) => `ecosystem registry: ${e}`),
  ];
  if (base.length) return base; // refuse to cross-check invalid input
  const errors = [];
  const ecoByName = new Map(eco.repositories.map((r) => [r.name, r]));
  const auditedByName = new Map(four.projects.map((p) => [p.name, p]));

  for (const p of four.projects) {
    const entry = ecoByName.get(p.name);
    if (!entry) {
      errors.push(`${p.name}: missing from ecosystem registry ` +
        `(dashboard would show the audited project with no ecosystem entry)`);
      continue;
    }
    if (entry.repository !== p.repository)
      errors.push(`${p.name}: repository disagrees (four-project ${p.repository} ` +
        `vs ecosystem ${entry.repository})`);
    if (entry.defaultBranch !== p.defaultBranch)
      errors.push(`${p.name}: defaultBranch disagrees (four-project ` +
        `${p.defaultBranch} vs ecosystem ${entry.defaultBranch})`);
    errors.push(...claimAheadErrors(`${p.name} ecosystem entry`,
      { status: entry.integrationStatus, maturityLevel: entry.maturityLevel, score: entry.score }, p));
    errors.push(...evidenceOwnershipErrors(`${p.name} four-project entry`, p.evidence, p.repository));
    errors.push(...evidenceOwnershipErrors(`${p.name} ecosystem entry`, entry.evidence, p.repository));
  }

  const seenManifests = new Set();
  for (const m of manifests) {
    const label = `manifest ${m?.project ?? "<unnamed>"}`;
    const manifestErrors = validateManifest(m);
    if (manifestErrors.length) {
      errors.push(...manifestErrors.map((e) => `${label}: ${e}`));
      continue;
    }
    if (!EXPECTED.includes(m.project)) {
      errors.push(`${label}: not one of the four mission projects (${EXPECTED.join(", ")})`);
      continue;
    }
    if (seenManifests.has(m.project)) {
      errors.push(`${label}: duplicate manifest for ${m.project} ` +
        `(two manifests could claim different conformance)`);
      continue;
    }
    seenManifests.add(m.project);
    const audited = auditedByName.get(m.project);
    if (m.repository !== audited.repository)
      errors.push(`${label}: repository ${m.repository} disagrees with ` +
        `four-project registry ${audited.repository}`);
    errors.push(...claimAheadErrors(label,
      { status: m.conformance.status, maturityLevel: m.conformance.maturityLevel, score: m.conformance.score },
      audited));
    errors.push(...evidenceOwnershipErrors(label, m.conformance.evidence, audited.repository));
  }
  return errors;
}

export function parseCrossCheckArgs(argv) {
  const opts = { four: null, eco: null, manifests: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--four" || arg === "--eco") {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--"))
        throw new Error(`${arg} requires a value`);
      opts[arg.slice(2)] = value;
    } else if (arg.startsWith("--")) {
      throw new Error(`unknown argument: ${arg}`);
    } else {
      opts.manifests.push(arg);
    }
  }
  return opts;
}

function loadStrict(path, label, errors) {
  try {
    const { value, errors: parseErrors } = parseStrictJson(readFileSync(path, "utf8"));
    if (parseErrors.length) errors.push(...parseErrors.map((e) => `${label}: ${e}`));
    return value;
  } catch (e) {
    errors.push(`${label}: cannot read file: ${e.message}`);
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let opts;
  try {
    opts = parseCrossCheckArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`registry-cross-check: ${e.message}`);
    process.exit(2);
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const errors = [];
  const four = loadStrict(opts.four ?? join(root, "PROJECTS/four-project-registry.json"),
    "four-project registry", errors);
  const eco = loadStrict(opts.eco ?? join(root, "PROJECTS/ecosystem-registry.json"),
    "ecosystem registry", errors);
  const manifests = opts.manifests.map((path) => loadStrict(path, `manifest ${path}`, errors));
  if (!errors.length) errors.push(...validateRegistryCrossCheck(four, eco, manifests));
  if (errors.length) {
    console.error(`Registry cross-check FAILED (${errors.length}):\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`Registry cross-check OK: ${four.projects.length} audited projects agree ` +
    `with the ecosystem registry${manifests.length ? ` and ${manifests.length} manifest(s)` : ""}; ` +
    `no claim ahead of the audit, all evidence under its own repository.`);
}
