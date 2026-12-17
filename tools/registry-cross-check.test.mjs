import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCrossCheckArgs, validateRegistryCrossCheck } from "./registry-cross-check.mjs";

const load = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const four = () => load("../PROJECTS/four-project-registry.json");
const eco = () => load("../PROJECTS/ecosystem-registry.json");
const manifest = () => load("../33id.json");
const ecoEntry = (reg, name) => reg.repositories.find((r) => r.name === name);

test("shipped registries and 33ID's own manifest agree", () => {
  assert.deepEqual(validateRegistryCrossCheck(four(), eco()), []);
  assert.deepEqual(validateRegistryCrossCheck(four(), eco(), [manifest()]), []);
});

test("ecosystem entry may lag the audit but never claim ahead of it", () => {
  // Shipped state already lags (not-assessed/L0 vs documented/L1): passes.
  const ahead = eco();
  Object.assign(ecoEntry(ahead, "AWENET"), {
    integrationStatus: "verified", maturityLevel: 4,
    evidence: ["https://github.com/ARARAT33/AWENET/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
  });
  const errors = validateRegistryCrossCheck(four(), ahead);
  assert.ok(errors.some((e) => e.includes("status verified claims ahead")), errors.join("; "));
  assert.ok(errors.some((e) => e.includes("maturityLevel L4 claims ahead")), errors.join("; "));
});

test("a score the audit never granted is a contradiction, in either document", () => {
  const scored = eco();
  Object.assign(ecoEntry(scored, "AWEOS"), {
    integrationStatus: "documented", score: 80, grade: "B",
    evidence: ["https://github.com/ARARAT33/AWEOS/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
  });
  assert.ok(validateRegistryCrossCheck(four(), scored)
    .some((e) => e.includes("score 80 contradicts audited score null")));
  const m = manifest();
  Object.assign(m.conformance, { score: 80, grade: "B" });
  assert.ok(validateRegistryCrossCheck(four(), eco(), [m])
    .some((e) => e.includes("score 80 contradicts audited score null")));
});

test("identity disagreements and a missing ecosystem entry fail", () => {
  const branch = eco();
  ecoEntry(branch, "AWEOS").defaultBranch = "main"; // audited: master
  assert.ok(validateRegistryCrossCheck(four(), branch)
    .some((e) => e.includes("defaultBranch disagrees")));
  const missing = eco();
  missing.repositories = missing.repositories.filter((r) => r.name !== "AWENET");
  missing.repositoryCount = missing.repositories.length;
  assert.ok(validateRegistryCrossCheck(four(), missing)
    .some((e) => e.includes("AWENET: missing from ecosystem registry")));
});

test("evidence must live under the project's own repository", () => {
  const borrowed = four();
  borrowed.projects.find((p) => p.name === "AWENET").evidence =
    ["https://github.com/ARARAT33/AWEOS/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"];
  assert.ok(validateRegistryCrossCheck(borrowed, eco())
    .some((e) => e.includes("not under https://github.com/ARARAT33/AWENET")));
  // Prefix trick: AWENET-evil is a different repository, not a subpath.
  const trick = manifest();
  trick.conformance.evidence = ["https://github.com/ARARAT33/33ID--evil/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"];
  // Refused: evil-repo evidence pins no auditedCommit under 33ID- itself.
  assert.ok(validateRegistryCrossCheck(four(), eco(), [trick]).length > 0);
});

test("manifests: out-of-scope, duplicate, and claim-ahead are rejected", () => {
  const alien = manifest();
  alien.project = "AWEWEBOS";
  alien.repository = "https://github.com/ARARAT33/AWEWEBOS";
  alien.conformance.evidence =
    [`https://github.com/ARARAT33/AWEWEBOS/commit/${alien.auditedCommit}`];
  assert.ok(validateRegistryCrossCheck(four(), eco(), [alien])
    .some((e) => e.includes("not one of the four mission projects")));
  assert.ok(validateRegistryCrossCheck(four(), eco(), [manifest(), manifest()])
    .some((e) => e.includes("duplicate manifest")));
  const ahead = manifest();
  Object.assign(ahead.conformance, { status: "operational", maturityLevel: 5 });
  const errors = validateRegistryCrossCheck(four(), eco(), [ahead]);
  assert.ok(errors.some((e) => e.includes("claims ahead")), errors.join("; "));
});

test("invalid input is refused, not cross-checked", () => {
  const bad = four();
  bad.projects[0].runtimeDependencies = ["33id"];
  const errors = validateRegistryCrossCheck(bad, eco());
  assert.ok(errors.some((e) => e.startsWith("four-project registry:")), errors.join("; "));
  const badManifest = manifest();
  badManifest.infrastructure.paidServices = true;
  assert.ok(validateRegistryCrossCheck(four(), eco(), [badManifest])
    .some((e) => e.includes("paidServices")));
});

test("CLI: shipped data passes, mutated copy fails, usage errors exit 2", () => {
  const tool = join(dirname(fileURLToPath(import.meta.url)), "registry-cross-check.mjs");
  const ok = spawnSync(process.execPath, [tool, "33id.json"],
    { cwd: join(dirname(fileURLToPath(import.meta.url)), ".."), encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /Registry cross-check OK: 4 audited projects/);

  const dir = mkdtempSync(join(tmpdir(), "cross-check-"));
  const mutated = eco();
  ecoEntry(mutated, "AWE_OS_Cellkernel").defaultBranch = "master";
  const ecoPath = join(dir, "eco.json");
  writeFileSync(ecoPath, JSON.stringify(mutated));
  const bad = spawnSync(process.execPath, [tool, "--eco", ecoPath], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /defaultBranch disagrees/);

  const usage = spawnSync(process.execPath, [tool, "--bogus"], { encoding: "utf8" });
  assert.equal(usage.status, 2);
  assert.throws(() => parseCrossCheckArgs(["--four"]), /requires a value/);
  const missingFile = spawnSync(process.execPath, [tool, join(dir, "nope.json")], { encoding: "utf8" });
  assert.equal(missingFile.status, 1);
  assert.match(missingFile.stderr, /cannot read file/);
});

test("evidence ownership cannot be smuggled past with dot-segments or the repo root", () => {
  for (const evil of [
    // Right string prefix, wrong project once the URL resolves.
    "https://github.com/ARARAT33/AWENET/../AWEOS/commit/abc",
    "https://github.com/ARARAT33/AWENET/%2e%2e/AWEOS/commit/abc",
    // The repository root (or root + slash) proves existence, not a claim.
    "https://github.com/ARARAT33/AWENET",
    "https://github.com/ARARAT33/AWENET/",
  ]) {
    const f = four();
    f.projects.find((p) => p.name === "AWENET").evidence = [evil];
    const errors = validateRegistryCrossCheck(f, eco());
    assert.ok(errors.length > 0, evil);
    assert.ok(errors.some((e) => e.includes("canonical") || e.includes("not under")),
      `${evil}: ${errors.join("; ")}`);
  }
  // A manifest citing only its own repository root is likewise refused.
  const m = manifest();
  m.conformance.evidence = ["https://github.com/ARARAT33/33ID-"];
  // Refused (manifest gate: root pins no auditedCommit; ownership too).
  assert.ok(validateRegistryCrossCheck(four(), eco(), [m]).length > 0);
  // Genuine subpath evidence still passes.
  const ok = manifest();
  ok.conformance.evidence = [...ok.conformance.evidence,
    "https://github.com/ARARAT33/33ID-/pull/5"];
  assert.deepEqual(validateRegistryCrossCheck(four(), eco(), [ok]), []);
});
