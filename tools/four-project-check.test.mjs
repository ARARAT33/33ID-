import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateFourProjectRegistry } from "./four-project-check.mjs";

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

test("AWENET gutted-main alert cannot be silently dropped", () => {
  const reg = valid();
  delete reg.projects.find((p) => p.name === "AWENET").alerts;
  assert.ok(validateFourProjectRegistry(reg).some((e) => e.includes("alert")));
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
