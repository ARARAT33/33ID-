#!/usr/bin/env node
// 33ID device-approval conformance vector runner.
//
// Executes SCHEMAS/test-vectors/device-approval-vectors.json against the
// reference checker (tools/device-approval-check.mjs) so the vector set
// is a runnable gate, not just data a test happens to read: the valid
// request and grant must be accepted at the vectors' nowEpoch, the grant
// must bind to the request, identityId must be the SHA-256 derivation of
// the shared publicKey, and every invalid request/grant/pair case must
// be rejected with an error containing its expectError substring. The
// vector file itself is also validated structurally (closed top level,
// unique case names across all groups, non-empty expectError, non-empty
// invalid groups), so a weakened/edited vector set fails loudly instead
// of silently passing. Wired into tools/conformance-all.mjs as the
// always-run `device-approval-vectors` job; that self-check never
// substitutes for --device-request/--device-grant on real supplied
// records. Passing proves key possession and a local-only grant only:
// the valid request stays `pending-local`, the grant
// `approved-local-only`, and no remote party has approved anything
// (approved: 0).
// Usage: node tools/device-approval-vectors.mjs [vectors.json]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  validateApprovalRequest, validateApprovalGrant,
  validateGrantAgainstRequest, identityIdFor,
} from "./device-approval-check.mjs";
import { parseStrictJson } from "./strict-json.mjs";

const TOP_FIELDS = ["description", "contractVersion", "nowEpoch",
  "validRequest", "validGrant",
  "invalidRequests", "invalidGrants", "invalidPairs"];
const GROUPS = ["invalidRequests", "invalidGrants", "invalidPairs"];

// Returns { results: [{name, ok, detail}], failures: [string] }.
// Never throws on hostile vector data: structural problems are failures.
export function runDeviceApprovalVectors(vectors) {
  const results = [];
  const fail = (name, detail) => results.push({ name, ok: false, detail });
  const pass = (name) => results.push({ name, ok: true, detail: "" });
  const done = () => ({ results,
    failures: results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.detail}`) });

  if (!vectors || typeof vectors !== "object" || Array.isArray(vectors)) {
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
  for (const g of GROUPS)
    if (!Array.isArray(vectors[g]) || vectors[g].length === 0)
      fail("vector set structure", `${g} must be a non-empty array`);
  if (results.some((r) => !r.ok)) return done();
  pass("vector set structure");

  const now = { nowEpoch: vectors.nowEpoch };
  const reqErrors = validateApprovalRequest(vectors.validRequest, now);
  if (reqErrors.length)
    fail("validRequest", `valid request rejected: ${reqErrors.join("; ")}`);
  else if (vectors.validRequest.status !== "pending-local")
    fail("validRequest",
      `status must stay pending-local (approved: 0), got ${JSON.stringify(vectors.validRequest.status)}`);
  else pass("validRequest");

  const grantErrors = validateApprovalGrant(vectors.validGrant, now);
  if (grantErrors.length)
    fail("validGrant", `valid grant rejected: ${grantErrors.join("; ")}`);
  else if (vectors.validGrant.status !== "approved-local-only")
    fail("validGrant",
      `status must stay approved-local-only (approved: 0), got ${JSON.stringify(vectors.validGrant.status)}`);
  else pass("validGrant");

  const pairErrors = validateGrantAgainstRequest(
    vectors.validGrant, vectors.validRequest);
  if (pairErrors.length)
    fail("valid pair binding", `grant does not bind to request: ${pairErrors.join("; ")}`);
  else if (vectors.validRequest?.publicKey !== vectors.validGrant?.publicKey ||
           vectors.validRequest?.identityId !== vectors.validGrant?.identityId)
    fail("valid pair binding",
      "validRequest/validGrant must share publicKey and identityId");
  else if (identityIdFor(vectors.validRequest.publicKey) !==
           vectors.validRequest.identityId)
    fail("valid pair binding",
      "identityId is not the SHA-256 derivation of the shared publicKey");
  else pass("valid pair binding");

  const seen = new Set();
  const runGroup = (group, validate) => {
    for (const c of vectors[group]) {
      const name = typeof c?.name === "string" && c.name ? c.name : "(unnamed case)";
      const label = `${group}: ${name}`;
      if (seen.has(label)) { fail(label, "duplicate invalid case name"); continue; }
      seen.add(label);
      if (typeof c?.expectError !== "string" || c.expectError.length === 0) {
        fail(label, "expectError must be a non-empty string"); continue;
      }
      const record = group === "invalidPairs" ? c.grant : c.record;
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        fail(label, group === "invalidPairs"
          ? "grant must be an approval-grant object"
          : "record must be an approval record object");
        continue;
      }
      let errors;
      try { errors = validate(record); }
      catch (e) { fail(label, `checker threw instead of failing closed: ${e.message}`); continue; }
      if (errors.length === 0)
        fail(label, "invalid case was ACCEPTED (fail-open)");
      else if (!errors.some((e) => e.includes(c.expectError)))
        fail(label, `rejected, but no error contains "${c.expectError}": ${errors.join("; ")}`);
      else pass(label);
    }
  };
  runGroup("invalidRequests", (r) => validateApprovalRequest(r, now));
  runGroup("invalidGrants", (r) => validateApprovalGrant(r, now));
  runGroup("invalidPairs",
    (g) => validateGrantAgainstRequest(g, vectors.validRequest));
  return done();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ??
    fileURLToPath(new URL("../SCHEMAS/test-vectors/device-approval-vectors.json",
      import.meta.url));
  let vectors;
  try {
    const { value, errors } = parseStrictJson(readFileSync(path, "utf8"));
    if (errors.length) {
      console.error(`Device-approval vectors FAILED (fail-closed):\n- ${errors.join("\n- ")}`);
      process.exit(1);
    }
    vectors = value;
  } catch (e) {
    console.error(`Device-approval vectors FAILED (fail-closed): cannot read ${path}: ${e.message}`);
    process.exit(1);
  }
  const { results, failures } = runDeviceApprovalVectors(vectors);
  for (const r of results)
    console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? "" : ` — ${r.detail}`}`);
  if (failures.length) {
    console.error(`Device-approval vectors FAILED: ${failures.length}/${results.length} checks failed.`);
    process.exit(1);
  }
  console.log(`Device-approval vectors OK: ${results.length}/${results.length} checks pass ` +
    "(valid pair accepted at nowEpoch, every invalid case rejected; " +
    "pending-local / approved-local-only, approved: 0 — NOT remote approval).");
}
