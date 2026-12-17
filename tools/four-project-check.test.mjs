import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateFourProjectRegistry, diffRegistryCopy } from "./four-project-check.mjs";

const valid = () =>
  JSON.parse(readFileSync(new URL("../PROJECTS/four-project-registry.json", import.meta.url), "utf8"));

test("shipped registry is valid", () => {
  assert.deepEqual(validateFourProjectRegistry(valid()), []);
});

test("out-of-scope project is rejected", () => {
  const reg = valid();
  reg.projects.push({ ...reg.projects[0], name: "AWEWEBOS", repository: "https://github.com/ARARAT33/AWEWEBOS" });
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("out-of-scope")));
});

test("runtime dependency on 33ID is rejected", () => {
  const reg = valid();
  reg.projects[1].runtimeDependencies = ["33id"];
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("runtimeDependencies")));
});

test("score without evidence is rejected", () => {
  const reg = valid();
  reg.projects[0].score = 90;
  reg.projects[0].evidence = [];
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("score requires evidence")));
});

test("AWENET gutted-main alert retired after restoration, guard kept", () => {
  // Restoration merged to main (fb3d061, ls-remote verified 2026-12-17);
  // auditedCommit has since advanced to the observed local HEAD
  // (92b6080, 2026-12-17 scoring-evidence refresh): the shipped registry
  // carries no gutted-main alert and stays valid.
  const reg = valid();
  const awenet = reg.projects.find((p) => p.name === "AWENET");
  assert.equal(awenet.alerts, undefined);
  assert.ok(!awenet.auditedCommit.startsWith("d55081f"));
  assert.deepEqual(validateFourProjectRegistry(reg), []);
  // Rolling auditedCommit back to the gutted d55081f without the alert
  // must still fail closed.
  const reg2 = valid();
  const awenet2 = reg2.projects.find((p) => p.name === "AWENET");
  awenet2.auditedCommit = "d55081fc7390bea2ff4ca1052f66adeed7183831";
  assert.ok(validateFourProjectRegistry(reg2).some((e) => e.includes("alert")));
});

test("score/grade/status consistency is enforced per project", () => {
  const reg = valid(); reg.projects[0].score = 95; reg.projects[0].grade = "F";
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("inconsistent")));
  const reg2 = valid(); reg2.projects[0].integrationStatus = "operational";
  reg2.projects[0].evidence = [];
  assert.ok(validateFourProjectRegistry(reg2).some((e) => e.includes("requires at least one evidence")));
  const reg3 = valid(); reg3.projects[0].id = "aweos";
  assert.ok(validateFourProjectRegistry(reg3).some((e) => e.includes('id must be "33id"')));
});

test("dependency map edges are closed, scoped, acyclic-by-construction", () => {
  const reg = valid();
  reg.dependencyMap.push({ from: "awenet", to: "awenet", kind: "none", runtime: false, note: "x" });
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("self-dependency")));
  const reg2 = valid();
  reg2.dependencyMap.push({ from: "awenet", to: "awewebos", kind: "planned-client", runtime: false, note: "x" });
  assert.ok(validateFourProjectRegistry(reg2).some((e) => e.includes("four-project ids")));
  const reg3 = valid();
  reg3.dependencyMap.push({ ...reg3.dependencyMap[0] });
  assert.ok(validateFourProjectRegistry(reg3).some((e) => e.includes("duplicate dependency")));
  const reg4 = valid(); reg4.dependencyMap[0].kind = "runtime-client";
  assert.ok(validateFourProjectRegistry(reg4).some((e) => e.includes("kind must be one of")));
});

test("closed format and honest capability lists", () => {
  const reg = valid(); reg.approved = true;
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("unknown field: approved")));
  const reg2 = valid(); reg2.projects[0].missingCapabilities = [""];
  assert.ok(validateFourProjectRegistry(reg2).some((e) => e.includes("missingCapabilities")));
  const reg3 = valid(); reg3.projects[0].auditedCommit = "0".repeat(40);
  assert.ok(validateFourProjectRegistry(reg3).some((e) => e.includes("not all zeros")));
});

test("generatedAt must be a real ISO date-time, not Date.parse leniency", () => {
  for (const bad of ["2026-02-31T00:00:00Z", "2026-12-16T24:00:00Z",
    "Dec 16 2026", "2026-12-16", 123, ["2026-12-16T00:00:00Z"]]) {
    const reg = valid(); reg.generatedAt = bad;
    assert.ok(validateFourProjectRegistry(reg)
      .some((e) => e.includes("generatedAt")), JSON.stringify(bad));
  }
  const reg = valid(); reg.generatedAt = "2026-12-16T18:13:23+04:00";
  assert.deepEqual(validateFourProjectRegistry(reg), []);
});

test("root PROJECT_REGISTRY.json copy is identical to the canonical registry", () => {
  const copy = JSON.parse(readFileSync(new URL("../PROJECT_REGISTRY.json", import.meta.url), "utf8"));
  assert.deepEqual(diffRegistryCopy(valid(), copy), []);
});

test("registry copy drift names the differing evidence paths", () => {
  const copy = valid();
  copy.projects[1].workBranch = "feat/stale-20261216";
  copy.projects[0].implementedCapabilities.pop();
  copy.extraClaim = true;
  const errors = diffRegistryCopy(valid(), copy);
  assert.ok(errors.some((e) => e.includes("projects[1].workBranch")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("projects[0].implementedCapabilities")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("extraClaim")), errors.join("\n"));
  // Key order alone is not drift; values are what the dashboard renders.
  const reordered = Object.fromEntries(Object.entries(valid()).reverse());
  assert.deepEqual(diffRegistryCopy(valid(), reordered), []);
});

test("CLI: drifted copy fails, identical copy passes, usage error exits 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "four-project-check-"));
  const canonical = join(dir, "canonical.json");
  const copy = join(dir, "copy.json");
  const script = fileURLToPath(new URL("./four-project-check.mjs", import.meta.url));
  writeFileSync(canonical, JSON.stringify(valid()));
  const drifted = valid();
  drifted.projects[3].missingCapabilities = ["nothing missing (fabricated)"];
  writeFileSync(copy, JSON.stringify(drifted));
  const bad = spawnSync(process.execPath, [script, canonical, copy], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /projects\[3\]\.missingCapabilities\[0\]/);
  writeFileSync(copy, JSON.stringify(valid()));
  const good = spawnSync(process.execPath, [script, canonical, copy], { encoding: "utf8" });
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /copy identical/);
  const usage = spawnSync(process.execPath, [script, "a", "b", "c"], { encoding: "utf8" });
  assert.equal(usage.status, 2);
});

test("excludedArtifacts: AWENET binaries tracked excluded-with-reason, never silently dropped", () => {
  const reg = valid();
  const awenet = reg.projects.find((p) => p.name === "AWENET");
  assert.deepEqual(awenet.excludedArtifacts.map((a) => a.path).sort(),
    ["bin/windows-x86_64/awe-node.exe", "icon.ico", "icon.png"]);
  assert.ok(awenet.excludedArtifacts.every(
    (a) => a.kind === "binary" && a.status === "excluded-from-push" && a.reason.length > 0));
  assert.deepEqual(validateFourProjectRegistry(reg), []);
  // Dropping a known binary entry (the silent-drop failure) fails.
  const dropped = valid();
  const aw2 = dropped.projects.find((p) => p.name === "AWENET");
  aw2.excludedArtifacts = aw2.excludedArtifacts.filter(
    (a) => a.path !== "bin/windows-x86_64/awe-node.exe");
  assert.ok(validateFourProjectRegistry(dropped).some(
    (e) => e.includes("awe-node.exe") && e.includes("never silently dropped")));
  // Deleting the whole field fails the same way.
  const gone = valid();
  delete gone.projects.find((p) => p.name === "AWENET").excludedArtifacts;
  assert.equal(validateFourProjectRegistry(gone)
    .filter((e) => e.includes("never silently dropped")).length, 3);
  // Resolving keeps the record and stays valid.
  const resolved = valid();
  const aw3 = resolved.projects.find((p) => p.name === "AWENET");
  aw3.excludedArtifacts[0].status = "resolved";
  aw3.excludedArtifacts[0].reason = "landed via authorized binary-capable route";
  assert.deepEqual(validateFourProjectRegistry(resolved), []);
});

test("excludedArtifacts entries are closed and fail closed", () => {
  const mutate = (fn) => {
    const reg = valid();
    fn(reg.projects.find((p) => p.name === "AWENET").excludedArtifacts);
    return validateFourProjectRegistry(reg);
  };
  assert.ok(mutate((a) => { a[0].reason = "  "; })
    .some((e) => e.includes("excluded-with-reason")));
  assert.ok(mutate((a) => { a[0].kind = "archive"; })
    .some((e) => e.includes("kind must be one of binary, workflow")));
  assert.ok(mutate((a) => { a[0].status = "pushed"; })
    .some((e) => e.includes("status must be one of")));
  assert.ok(mutate((a) => { a[0].sha256 = "x"; })
    .some((e) => e.includes("unknown field")));
  assert.ok(mutate((a) => { a.push({ ...a[0] }); })
    .some((e) => e.includes("duplicate excludedArtifacts path")));
  for (const bad of ["/abs/icon.png", "../icon.png", "a//b.png", "a\\b.png", "./icon.png"])
    assert.ok(mutate((a) => { a[1].path = bad; })
      .some((e) => e.includes("clean repo-relative")), bad);
  const reg = valid();
  reg.projects[0].excludedArtifacts = "icon.png";
  assert.ok(validateFourProjectRegistry(reg)
    .some((e) => e.includes("excludedArtifacts must be an array")));
});
