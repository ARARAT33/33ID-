#!/usr/bin/env node
// Validates a project's root 33id.json against SCHEMAS/project-manifest.schema.json
// rules plus 33ID honesty/governance rules. No dependencies (Node >= 20), so any
// project CI can run it for free:  node manifest-check.mjs path/to/33id.json [...]
//
// Hardening (fail-closed): the CLI parses with parseStrictJson, so duplicate
// object keys are rejected instead of silently keeping the last value (a way
// to smuggle a second unchecked "conformance"/"infrastructure" block past a
// checker). Objects are closed, matching the schema's
// additionalProperties:false. auditedAt must be a real, non-future calendar
// date; evidence entries must be unique https URLs without credentials.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gradeForScore, STATUSES, GRADES, validateEvidence, evidencePinnedCommit, isValidDateString } from "./registry-check.mjs";
import { validateReleaseBlock } from "./release-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

export { parseStrictJson };

const IDENTITY_STATUSES = ["not-implemented", "planned", "partial", "implemented", "verified"];
const REQUIRED = ["schemaVersion", "project", "repository", "role", "deployment",
  "identity", "capabilities", "infrastructure", "conformance", "auditedCommit", "auditedAt"];
// `release` is optional (absence = no release state declared, never
// "stable"; see STANDARDS/RELEASES.md) but closed and honesty-checked
// when present.
const TOP_FIELDS = ["$schema", ...REQUIRED, "release"];
const NESTED_FIELDS = {
  identity: ["standard", "status", "notes"],
  infrastructure: ["paidServices", "backendRequired", "hosting"],
  conformance: ["status", "maturityLevel", "score", "grade", "evidence"],
};
export const MANIFEST_SCHEMA_ID = "https://33id.awe/schemas/project-manifest.schema.json";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;

function unknownFields(obj, allowed, path) {
  if (!isObject(obj)) return [];
  return Object.keys(obj).filter((k) => !allowed.includes(k))
    .map((k) => `unknown field: ${path}${k} (manifest schema is closed; extra claims fail closed)`);
}

export function validateManifest(m, { today } = {}) {
  const errors = [];
  if (!isObject(m)) return ["manifest must be an object"];
  errors.push(...unknownFields(m, TOP_FIELDS, ""));
  for (const key of REQUIRED) if (!(key in m)) errors.push(`missing required field: ${key}`);
  if ("$schema" in m && m.$schema !== MANIFEST_SCHEMA_ID)
    errors.push(`$schema must be ${MANIFEST_SCHEMA_ID}`);
  if (m.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(m.project ?? ""))
    errors.push("project must be a non-empty repository name (letters, digits, . _ -)");
  if (!/^https:\/\/github\.com\/ARARAT33\/[^/]+$/.test(m.repository ?? ""))
    errors.push("repository must be https://github.com/ARARAT33/<name>");
  else if (m.project && !m.repository.endsWith(`/${m.project}`))
    errors.push(`repository must end with /${m.project} (project name)`);
  if (!nonEmpty(m.role)) errors.push("role must be a non-empty string");
  if (!nonEmpty(m.deployment)) errors.push("deployment must be a non-empty string");
  for (const [section, allowed] of Object.entries(NESTED_FIELDS)) {
    if (section in m && !isObject(m[section])) errors.push(`${section} must be an object`);
    errors.push(...unknownFields(m[section], allowed, `${section}.`));
  }
  if (m.identity?.standard !== "33ID") errors.push("identity.standard must be 33ID");
  if (!IDENTITY_STATUSES.includes(m.identity?.status))
    errors.push(`invalid identity.status ${m.identity?.status}`);
  if ("notes" in (m.identity ?? {}) && typeof m.identity.notes !== "string")
    errors.push("identity.notes must be a string");
  if (!Array.isArray(m.capabilities) || m.capabilities.length === 0)
    errors.push("capabilities must be a non-empty array of strings");
  else if (m.capabilities.some((c) => !nonEmpty(c) || c !== c.trim()))
    errors.push("capabilities entries must be non-empty strings without surrounding whitespace");
  else if (new Set(m.capabilities).size !== m.capabilities.length)
    errors.push("capabilities must be unique");
  // Governance: 100% free infrastructure, no required backend.
  if (m.infrastructure?.paidServices !== false)
    errors.push("infrastructure.paidServices must be false");
  if (m.infrastructure?.backendRequired !== false)
    errors.push("infrastructure.backendRequired must be false (local-first)");
  if (!nonEmpty(m.infrastructure?.hosting))
    errors.push("infrastructure.hosting must be a non-empty string");
  const c = isObject(m.conformance) ? m.conformance : {};
  if (!STATUSES.includes(c.status)) errors.push(`invalid conformance.status ${c.status}`);
  if (!Number.isInteger(c.maturityLevel) || c.maturityLevel < 0 || c.maturityLevel > 5)
    errors.push("conformance.maturityLevel must be integer 0-5");
  if (c.score !== null && (!Number.isInteger(c.score) || c.score < 0 || c.score > 100))
    errors.push("conformance.score must be null or integer 0-100");
  if (!GRADES.includes(c.grade)) errors.push(`invalid conformance.grade ${c.grade}`);
  else if (c.grade !== gradeForScore(c.score))
    errors.push(`grade ${c.grade} inconsistent with score ${c.score}`);
  if (c.status === "not-assessed" && c.score !== null)
    errors.push("not-assessed projects must have score null");
  if (c.status === "not-assessed" && c.maturityLevel !== 0)
    errors.push("not-assessed projects must have maturityLevel 0");
  errors.push(...validateEvidence(c.evidence, "conformance"));
  const evidence = Array.isArray(c.evidence) ? c.evidence : [];
  // Honesty gates: no credit without evidence.
  if (c.score !== null && evidence.length === 0) errors.push("a score requires evidence");
  if (["implemented", "verified", "operational"].includes(c.status) && evidence.length === 0)
    errors.push(`conformance.status ${c.status} requires evidence`);
  if (["implemented", "verified"].includes(m.identity?.status) && evidence.length === 0)
    errors.push(`identity.status ${m.identity.status} requires evidence`);
  if ((c.maturityLevel ?? 0) >= 3 && evidence.length === 0)
    errors.push(`maturity L${c.maturityLevel} requires evidence`);
  if (!/^[0-9a-f]{40}$/.test(m.auditedCommit ?? "") || /^0{40}$/.test(m.auditedCommit ?? ""))
    errors.push("auditedCommit must be a full 40-hex SHA (not all zeros)");
  // Evidence must back the audited commit itself: a manifest whose every
  // evidence URL pins an older commit (observed in a sibling manifest
  // 2026-12-16: audited d641be6, evidence all cf4d478) claims capabilities
  // at auditedCommit that its proof never shows.
  else if (evidence.length > 0 &&
      !evidence.some((e) => evidencePinnedCommit(e) === m.auditedCommit &&
        typeof e === "string" && e.startsWith(`${m.repository}/`)))
    errors.push(`conformance.evidence must include at least one URL pinned ` +
      `to auditedCommit ${m.auditedCommit} (evidence at another commit does ` +
      `not back claims audited at this commit)`);
  if ("release" in m) errors.push(...validateReleaseBlock(m.release, { today }));
  if (typeof m.auditedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(m.auditedAt))
    errors.push("auditedAt must be YYYY-MM-DD");
  else if (!isValidDateString(m.auditedAt))
    errors.push(`auditedAt ${m.auditedAt} is not a real calendar date`);
  else if (m.auditedAt > (today ?? new Date().toISOString().slice(0, 10)))
    errors.push(`auditedAt ${m.auditedAt} is in the future`);
  return errors;
}

// Full text-level check used by the CLI: strict parse + validation.
export function validateManifestText(text, options) {
  const { value, errors } = parseStrictJson(text);
  if (errors.length) return errors;
  return validateManifest(value, options);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = process.argv.slice(2);
  if (paths.length === 0) {
    console.error("usage: manifest-check.mjs <33id.json> [...]");
    process.exit(2);
  }
  let failed = 0;
  for (const path of paths) {
    let errors;
    try {
      errors = validateManifestText(readFileSync(path, "utf8"));
    } catch (e) {
      errors = [`cannot read file: ${e.message}`];
    }
    if (errors.length) {
      failed++;
      console.error(`FAIL ${path}:\n- ${errors.join("\n- ")}`);
    } else console.log(`OK ${path}`);
  }
  process.exit(failed ? 1 : 0);
}
