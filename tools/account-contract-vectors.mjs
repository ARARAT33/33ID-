#!/usr/bin/env node
// 33ID account-contract conformance vector runner (developer SDK gate;
// see IDENTITY/ACCOUNT-SDK.md and IDENTITY/ACCOUNT-AGGREGATION-CONTRACT.md).
//
// Executes SCHEMAS/test-vectors/account-contract-vectors.json against the
// reference checkers so the vector set is a runnable gate, not just data a
// test happens to read: the valid invite -> bundle -> countersigned
// three-program manifest -> holder-approved manifest flow must validate
// with the honest summaries (approved 0 before holder consent, approved 3
// holder-approved-local-only after, AWE_OS_Cellkernel honestly missing,
// authenticated false throughout), and every invalid case — genuinely
// signed records that must still fail closed (forged invite, status/scope
// upgrades, replayed/under-covering/summary-only bundle, enrollment
// without consent, duplicate/out-of-order/unknown enrollments, partial or
// transplanted holder consent, expiry) — must be rejected with an error
// containing its expectError substring. Bundle cases are validated against
// the valid invite; a case may carry its own nowEpoch (expiry case). The
// vector file itself is validated structurally (closed top level, unique
// case names, known kinds, non-empty expectError), so a weakened/edited
// vector set fails loudly instead of silently passing. Other
// implementations (AWENET, AWEOS, Cellkernel, 33ID-) must produce the same
// accept/reject outcome for every case; passing proves key possession +
// consent to link (and, with holderConsent, the holder's local approval)
// only, never third-party approval or account authentication.
// Usage: node tools/account-contract-vectors.mjs [vectors.json]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ACCOUNT_NOTE, accountManifestDigest, summarizeAccountAggregation,
  validateAccountAggregation,
} from "./account-aggregation-check.mjs";
import {
  validateEnrollmentBundle, validateEnrollmentInvite,
} from "./account-enrollment-exchange.mjs";
import { parseStrictJson } from "./strict-json.mjs";

const TOP_FIELDS = ["description", "contractVersion", "nowEpoch", "invite",
  "bundle", "holderEnrollments", "validManifest", "approvedManifest",
  "invalidCases"];
const CASE_FIELDS = ["name", "kind", "nowEpoch", "expectError", "record"];
const KINDS = ["invite", "bundle", "manifest"];
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// Returns { results: [{name, ok, detail}], failures: [string] }.
// Never throws on hostile vector data: structural problems are failures.
export function runAccountContractVectors(vectors) {
  const results = [];
  const fail = (name, detail) => results.push({ name, ok: false, detail });
  const pass = (name) => results.push({ name, ok: true, detail: "" });
  const done = () => ({ results,
    failures: results.filter((r) => !r.ok)
      .map((r) => `${r.name}: ${r.detail}`) });

  if (!isObj(vectors)) {
    fail("vector set structure", "vectors must be an object");
    return done();
  }
  for (const k of Object.keys(vectors))
    if (!TOP_FIELDS.includes(k))
      fail("vector set structure", `unknown top-level field: ${k}`);
  if (vectors.contractVersion !== 1)
    fail("vector set structure",
      `contractVersion must be 1 (got ${JSON.stringify(vectors.contractVersion)})`);
  if (!Number.isInteger(vectors.nowEpoch))
    fail("vector set structure", "nowEpoch must be integer epoch seconds");
  if (!Array.isArray(vectors.holderEnrollments) ||
      vectors.holderEnrollments.length === 0)
    fail("vector set structure", "holderEnrollments must be a non-empty array");
  if (!Array.isArray(vectors.invalidCases) || vectors.invalidCases.length === 0)
    fail("vector set structure", "invalidCases must be a non-empty array");
  if (results.some((r) => !r.ok)) return done();
  pass("vector set structure");

  const now = { nowEpoch: vectors.nowEpoch };
  const { invite, bundle, holderEnrollments, validManifest, approvedManifest } =
    vectors;

  const inviteErrors = validateEnrollmentInvite(invite, now);
  if (inviteErrors.length)
    fail("valid invite", `valid invite rejected: ${inviteErrors.join("; ")}`);
  else pass("valid invite");

  const bundleErrors = validateEnrollmentBundle(bundle, invite, now);
  if (bundleErrors.length)
    fail("valid bundle", `valid bundle rejected: ${bundleErrors.join("; ")}`);
  else pass("valid bundle");

  const manifestErrors = validateAccountAggregation(validManifest, now);
  if (manifestErrors.length) {
    fail("valid manifest", `valid manifest rejected: ${manifestErrors.join("; ")}`);
  } else {
    const s = summarizeAccountAggregation(validManifest);
    const enrolled = validManifest.enrollments.map((e) => e.project);
    // The assembled manifest is exactly the bundle enrollment plus the
    // holder enrollments, verbatim, under the invite nonce/window — the
    // countersignature added nothing and dropped nobody.
    const verbatim = [bundle?.enrollment, ...holderEnrollments].every((e) =>
      validManifest.enrollments.some((m) =>
        JSON.stringify(m) === JSON.stringify(e)));
    if (s.approved !== 0 || s.authenticated !== false ||
        s.status !== "linked-local-only")
      fail("valid manifest",
        `summary must be linked-local-only/approved 0/authenticated false, got ${JSON.stringify(s)}`);
    else if (!verbatim || validManifest.nonce !== invite?.nonce ||
        validManifest.accountId !== invite?.accountId)
      fail("valid manifest",
        "manifest must carry bundle + holder enrollments verbatim under the invite account/nonce");
    else if (enrolled.length + s.missingProjects.length !== 4)
      fail("valid manifest", "enrolled + missing must account for all four projects");
    else pass("valid manifest");
  }

  const approvedErrors = validateAccountAggregation(approvedManifest, now);
  if (approvedErrors.length) {
    fail("holder-approved manifest",
      `approved manifest rejected: ${approvedErrors.join("; ")}`);
  } else {
    const s = summarizeAccountAggregation(approvedManifest);
    const enrolled = approvedManifest.enrollments.map((e) => e.project);
    if (s.approved !== enrolled.length || s.authenticated !== false ||
        !s.holderApproval.startsWith("holder-approved-local-only") ||
        JSON.stringify(s.approvedProjects) !== JSON.stringify(enrolled))
      fail("holder-approved manifest",
        `summary must approve exactly the enrolled projects locally, got ${JSON.stringify(s)}`);
    else if (approvedManifest.holderConsent?.manifestDigest !==
        accountManifestDigest(approvedManifest))
      fail("holder-approved manifest", "holderConsent digest does not bind the manifest");
    else {
      // Stripping the consent returns the same manifest to approved 0:
      // approval lives in the consent record, nowhere else.
      const stripped = JSON.parse(JSON.stringify(approvedManifest));
      delete stripped.holderConsent;
      stripped.note = ACCOUNT_NOTE;
      const stripErrors = validateAccountAggregation(stripped, now);
      if (stripErrors.length ||
          summarizeAccountAggregation(stripped).approved !== 0)
        fail("holder-approved manifest",
          `consent-stripped manifest must validate with approved 0: ${stripErrors.join("; ")}`);
      else pass("holder-approved manifest");
    }
  }

  const seen = new Set();
  for (const c of vectors.invalidCases) {
    const name = typeof c?.name === "string" && c.name ? c.name : "(unnamed case)";
    if (seen.has(name)) { fail(name, "duplicate invalid case name"); continue; }
    seen.add(name);
    if (!isObj(c) || Object.keys(c).some((k) => !CASE_FIELDS.includes(k))) {
      fail(name, `case fields must be exactly ${CASE_FIELDS.join("/")}`); continue;
    }
    if (!KINDS.includes(c.kind)) {
      fail(name, `kind must be one of ${KINDS.join(", ")}`); continue;
    }
    if (typeof c.expectError !== "string" || c.expectError.length === 0) {
      fail(name, "expectError must be a non-empty string"); continue;
    }
    if (!isObj(c.record)) { fail(name, "record must be an object"); continue; }
    if (c.nowEpoch !== undefined && !Number.isInteger(c.nowEpoch)) {
      fail(name, "nowEpoch must be integer epoch seconds"); continue;
    }
    const at = { nowEpoch: c.nowEpoch ?? vectors.nowEpoch };
    const errors = c.kind === "invite"
      ? validateEnrollmentInvite(c.record, at)
      : c.kind === "bundle"
        ? validateEnrollmentBundle(c.record, invite, at)
        : validateAccountAggregation(c.record, at);
    if (errors.length === 0)
      fail(name, `invalid ${c.kind} was ACCEPTED (fail-open)`);
    else if (!errors.some((e) => e.includes(c.expectError)))
      fail(name, `rejected, but no error contains "${c.expectError}": ${errors.join("; ")}`);
    else pass(name);
  }
  return done();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ??
    fileURLToPath(new URL(
      "../SCHEMAS/test-vectors/account-contract-vectors.json", import.meta.url));
  let vectors;
  try {
    const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
    if (errors.length) {
      console.error(`Account-contract vectors FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
      process.exit(1);
    }
    vectors = value;
  } catch (e) {
    console.error(`Account-contract vectors FAILED (fail-closed): cannot read ${path}: ${e.message}`);
    process.exit(1);
  }
  const { results, failures } = runAccountContractVectors(vectors);
  for (const r of results)
    console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? "" : ` — ${r.detail}`}`);
  if (failures.length) {
    console.error(`Account-contract vectors FAILED: ${failures.length}/${results.length} checks failed.`);
    process.exit(1);
  }
  console.log(`Account-contract vectors OK: ${results.length}/${results.length} checks pass ` +
    "(invite/bundle/manifest/holder-consent flow accepted, every invalid " +
    "case rejected; linked-local-only / holder-approved-local-only, NOT " +
    "third-party approval or account authentication).");
}
