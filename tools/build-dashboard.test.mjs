import { test } from "node:test";
import assert from "node:assert/strict";
import {
  renderDashboard, languageFacet, languageKeyOf,
  evidenceFacet, evidenceKeyOf, evidenceCountOf,
  branchFacet, branchKeyOf,
} from "./build-dashboard.mjs";

// Fixtures are FULLY valid registries: renderDashboard now refuses to
// build unless both pass their governance validators.
const IDS = { "33ID-": "33id", AWENET: "awenet", AWEOS: "aweos", AWE_OS_Cellkernel: "cellkernel" };
const project = (name = "AWENET", over = {}) => ({
  id: IDS[name], name, repository: `https://github.com/ARARAT33/${name}`,
  role: "Decentralized networking", integrationStatus: "documented",
  maturityLevel: 1, score: null, grade: "Not graded", evidence: [],
  defaultBranch: "main", workBranch: "feat/x", auditedCommit: "a".repeat(40),
  runtimeDependencies: [], implementedCapabilities: ["node"], missingCapabilities: ["ui"],
  ...(name === "AWENET" ? { alerts: ["remote main gutted; restoration local"],
    excludedArtifacts: ["bin/windows-x86_64/awe-node.exe", "icon.ico", "icon.png"]
      .map((path) => ({ path, kind: "binary", status: "excluded-from-push",
        reason: "text snapshot push route cannot carry binary files" })) } : {}),
  ...over,
});
const four = (projects) => ({
  schemaVersion: "1", owner: "ARARAT33", scope: "four-project",
  generatedAt: "2026-12-16T18:00:00+04:00", projects, taskQueue: ["next"],
  dependencyMap: [{ from: "awenet", to: "33id", kind: "standards-only", runtime: false, note: "n" }],
});
const eco = { generatedAt: "2026-12-16T15:48:00+04:00", source: "search", owner: "ARARAT33",
  repositoryCount: 1,
  repositories: [{ name: "AWENET", repository: "https://github.com/ARARAT33/AWENET",
    defaultBranch: "main", language: "Rust", visibility: "public", archived: false,
    fork: false, openIssues: 0, integrationStatus: "not-assessed", maturityLevel: 0,
    score: null, grade: "Not graded", evidence: [],
    updatedAt: "2026-12-16T00:00:00Z" }] };
const fourProjects = () => [project(), project("AWEOS"),
  project("33ID-"), project("AWE_OS_Cellkernel")];

test("renders real registry values, null score as Not graded", () => {
  const html = renderDashboard(four(fourProjects()), eco, "2026-12-16T18:30:00Z");
  assert.match(html, /AWENET/);
  assert.match(html, /Not graded \(no evidence-based score yet\)/);
  assert.match(html, /standards-only/);
  assert.match(html, /All registered repositories \(1\)/);
});

test("escapes registry data and refuses non-GitHub hrefs", () => {
  const evil = fourProjects();
  evil[0] = project("AWENET", { role: "<script>alert(1)</script>" });
  const html = renderDashboard(four(evil), eco, "t");
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
  // A non-canonical repository URL never reaches the page at all:
  // the validator rejects it before rendering.
  const badUrl = fourProjects();
  badUrl[0] = project("AWENET", { repository: "javascript:alert(1)" });
  assert.throws(() => renderDashboard(four(badUrl), eco, "t"), /repository must be/);
});

test("fail-closed on wrong project count or missing repositories", () => {
  assert.throws(() => renderDashboard(four([project()]), eco, "t"), /missing project/);
  assert.throws(() => renderDashboard(four(fourProjects()), {}, "t"), /repositories/);
});

test("refuses to render claims the governance checkers reject", () => {
  // Score without evidence.
  const scored = fourProjects();
  scored[0] = project("AWENET", { score: 82, grade: "B" });
  assert.throws(() => renderDashboard(four(scored), eco, "t"), /score requires evidence/);
  // Runtime dependency on 33ID.
  const coupled = fourProjects();
  coupled[0] = project("AWENET", { runtimeDependencies: ["33id"] });
  assert.throws(() => renderDashboard(four(coupled), eco, "t"), /runtimeDependencies must be/);
  // Out-of-scope fifth project.
  const extra = [...fourProjects(), project("AWENET", { name: "Other" })];
  assert.throws(() => renderDashboard(four(extra), eco, "t"), /out-of-scope|duplicate/);
  // Ecosystem registry with a duplicate entry.
  const dupEco = { ...eco, repositoryCount: 2,
    repositories: [eco.repositories[0], eco.repositories[0]] };
  assert.throws(() => renderDashboard(four(fourProjects()), dupEco, "t"), /duplicate/);
});

test("renders evidence links, task queue and computed summary", () => {
  const ps = fourProjects();
  ps[0] = project("AWENET", {
    evidence: ["https://github.com/ARARAT33/AWENET/commit/" + "b".repeat(40)] });
  const html = renderDashboard(four(ps), eco, "t");
  // Evidence is visible, as a link, not hidden behind the score.
  assert.match(html, /<h3>Evidence<\/h3>/);
  assert.match(html, new RegExp(
    'href="https://github\\.com/ARARAT33/AWENET/commit/' + "b".repeat(40) + '"'));
  // Projects without evidence say so honestly.
  assert.match(html, /none recorded/);
  // The registry task queue is rendered, not dropped.
  assert.match(html, /<h2>Task queue<\/h2>/);
  assert.match(html, /<li>next<\/li>/);
  // Summary counts are computed from the data: 4 projects, 0 graded,
  // 1 alert (AWENET fixture), 1 repo, 1 not-assessed.
  assert.match(html, /4 four-project entries/);
  assert.match(html, /0 graded/);
  assert.match(html, /1 active alert/);
  assert.match(html, /1 of 1 repositories not yet assessed/);
});

test("ecosystem table shows recorded fields and a client-side filter", () => {
  const rich = { ...eco, repositories: [{ ...eco.repositories[0],
    description: "P2P <b>node</b>", openIssues: 3, archived: true, fork: true }] };
  const html = renderDashboard(four(fourProjects()), rich, "t");
  assert.match(html, /P2P &lt;b&gt;node&lt;\/b&gt;/); // escaped, not markup
  assert.doesNotMatch(html, /P2P <b>node<\/b>/);
  assert.match(html, /<td>main<\/td>/); // default branch
  assert.match(html, /public/); // visibility
  assert.match(html, /archived/);
  assert.match(html, /fork/);
  assert.match(html, /<td>3<\/td>/); // open issues
  // Static filter: no network, rows matched via textContent only.
  assert.match(html, /id="repo-filter"/);
  assert.match(html, /id="repo-table"/);
  assert.match(html, /textContent\.toLowerCase\(\)\.includes/);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
  assert.match(html, /scope="col"/); // accessible table headers
});

test("registry search/filter facets derive from recorded status/maturity", () => {
  const repo = (over) => ({ ...eco.repositories[0], ...over });
  const varied = { ...eco, repositoryCount: 3, repositories: [
    repo({}),
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      integrationStatus: "documented", maturityLevel: 1 }),
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      integrationStatus: "documented", maturityLevel: 2,
      score: 82, grade: "B",
      evidence: ["https://github.com/ARARAT33/AWE/pull/1"] }),
  ] };
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Facet controls exist; options are exactly the values present
  // (no invented statuses/levels, none of the recorded ones missing).
  assert.match(html, /id="repo-filter"/);
  assert.match(html, /id="repo-status-filter"/);
  assert.match(html, /id="repo-maturity-filter"/);
  assert.match(html, /<option value="">All statuses<\/option>/);
  assert.match(html, /<option value="documented">documented<\/option>/);
  assert.match(html, /<option value="not-assessed">not-assessed<\/option>/);
  assert.doesNotMatch(html, /<option value="operational">/);
  assert.match(html, /<option value="0">L0<\/option>/);
  assert.match(html, /<option value="1">L1<\/option>/);
  assert.match(html, /<option value="2">L2<\/option>/);
  assert.doesNotMatch(html, /<option value="5">/);
  // Rows carry the exact registry values the client filter matches on.
  assert.match(html, /data-name="awenet" data-status="not-assessed" data-maturity="0"/);
  assert.match(html, /data-name="aweos" data-status="documented" data-maturity="1"/);
  assert.match(html, /data-name="awe" data-status="documented" data-maturity="2"/);
  assert.match(html, /row\.dataset\.status === statusSel\.value/);
  assert.match(html, /row\.dataset\.maturity === maturitySel\.value/);
  assert.match(html, /id="repo-empty"/); // honest no-match state
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
});

test("per-repository detail panel shows registry fields honestly", () => {
  const rich = { ...eco, repositories: [{ ...eco.repositories[0],
    description: null, language: null, archived: null, fork: false,
    openIssues: null, notes: "checked <b>locally</b> 2026-12-17" }] };
  const html = renderDashboard(four(fourProjects()), rich, "t");
  assert.match(html, /class="repo-detail-toggle" aria-expanded="false" aria-controls="repo-detail-0"/);
  assert.match(html, /<tr class="repo-detail" id="repo-detail-0" hidden>/);
  assert.match(html, /AWENET — registry detail/);
  // Null score is "not assessed", never 0 or an invented grade.
  assert.match(html, /not assessed — Not graded \(no evidence-based score yet\)/);
  assert.doesNotMatch(html, /<dt>Score<\/dt><dd>0/);
  // Absent fields say so; recorded booleans render as yes/no.
  assert.match(html, /<dt>Description<\/dt><dd>not recorded<\/dd>/);
  assert.match(html, /<dt>Language<\/dt><dd>not recorded<\/dd>/);
  assert.match(html, /<dt>Archived<\/dt><dd>not recorded<\/dd>/);
  assert.match(html, /<dt>Fork<\/dt><dd>no<\/dd>/);
  assert.match(html, /<dt>Open issues<\/dt><dd>not recorded<\/dd>/);
  assert.match(html, /<dt>Status<\/dt><dd>not-assessed<\/dd>/);
  assert.match(html, /<dt>Maturity<\/dt><dd>L0<\/dd>/);
  // Notes are escaped, evidence absence is stated, toggle is wired.
  assert.match(html, /checked &lt;b&gt;locally&lt;\/b&gt;/);
  assert.doesNotMatch(html, /checked <b>locally<\/b>/);
  assert.match(html, /<h4>Evidence<\/h4><p class="muted">none recorded<\/p>/);
  assert.match(html, /aria-expanded", String\(!detail\.hidden\)/);
  // No-JS readers still see every detail panel.
  assert.match(html, /<noscript>.*\.repo-detail\{display:table-row\}/s);
});

test("repository table column sorting: controls, data attrs, aria-sort wiring", () => {
  const repo = (over) => ({ ...eco.repositories[0], ...over });
  const varied = { ...eco, repositoryCount: 3, repositories: [
    repo({ openIssues: 10, language: "Rust",
      evidence: ["https://github.com/ARARAT33/AWENET/commit/" + "b".repeat(40),
        "https://github.com/ARARAT33/AWENET/pull/165"],
      updatedAt: "2026-12-10T00:00:00Z" }),
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      integrationStatus: "documented", maturityLevel: 2, openIssues: 2,
      evidence: ["https://github.com/ARARAT33/AWEOS/pull/92"],
      language: null, updatedAt: "2026-12-16T00:00:00Z" }),
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      integrationStatus: "documented", maturityLevel: 1, openIssues: null,
      language: "Shell", updatedAt: "2026-12-01T00:00:00Z" }),
  ] };
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Exactly the seven sortable columns get header buttons; the rest
  // of the header row stays plain text (no invented sort facets —
  // Score in particular stays unsortable: null is not a rank).
  assert.equal((html.match(/class="repo-sort"/g) ?? []).length, 7);
  for (const [key, label] of [["repository", "Repository"],
      ["status", "Status"], ["maturity", "Maturity"],
      ["evidence", "Evidence entries"],
      ["language", "Language"], ["issues", "Open issues"],
      ["updated", "Updated"]])
    assert.match(html, new RegExp(
      `<th scope="col" data-sort-key="${key}">` +
      `<button type="button" class="repo-sort" data-sort="${key}" ` +
      `aria-label="Sort by ${label}">`));
  assert.doesNotMatch(html, /data-sort="(description|score|branch|visibility|detail)"/);
  // No column is sorted until the reader clicks: aria-sort exists only
  // in the script that sets it on the active th, never in static HTML.
  assert.doesNotMatch(html, /<th[^>]*aria-sort/);
  assert.match(html, /th\.setAttribute\("aria-sort", sortDir === 1 \? "ascending" : "descending"\)/);
  assert.match(html, /th\.removeAttribute\("aria-sort"\)/);
  // Rows carry the exact recorded values the sorter compares; absent
  // language/issues stay empty (sorted last), never an invented 0.
  assert.match(html, /data-sort-repository="AWENET" data-sort-language="Rust" data-sort-issues="10" data-sort-updated="2026-12-10T00:00:00Z" data-sort-evidence="2"/);
  assert.match(html, /data-sort-repository="AWEOS" data-sort-language="" data-sort-issues="2" data-sort-updated="2026-12-16T00:00:00Z" data-sort-evidence="1"/);
  // An empty recorded evidence array is a real 0 (sorted among the
  // counts), never blank/unknown.
  assert.match(html, /data-sort-repository="AWE" data-sort-language="Shell" data-sort-issues="" data-sort-updated="2026-12-01T00:00:00Z" data-sort-evidence="0"/);
  // Numeric-aware maturity/issues, date-aware Updated, localeCompare
  // otherwise, asc/desc toggle on repeat click, registry-order ties.
  assert.match(html, /Number\(row\.dataset\.maturity\)/);
  assert.match(html, /Number\(row\.dataset\.sortIssues\)/);
  assert.match(html, /row\.dataset\.sortEvidence === "" \? null : Number\(row\.dataset\.sortEvidence\)/);
  assert.match(html, /Date\.parse\(row\.dataset\.sortUpdated/);
  assert.match(html, /va\.localeCompare\(vb\)/);
  assert.match(html, /if \(sortKey === key\) \{ sortDir = -sortDir; \}/);
  assert.match(html, /registryOrder\.get\(a\) - registryOrder\.get\(b\)/);
  // Sorting re-appends each detail row directly under its repository
  // row and never touches hidden state, so it composes with the
  // existing search/filters/detail toggles.
  assert.match(html, /tbody\.appendChild\(row\);\s+var detail = detailFor\(row\);\s+if \(detail\) tbody\.appendChild\(detail\);/);
  assert.match(html, /id="repo-status-filter"/);
  assert.match(html, /class="repo-detail-toggle"/);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
});

test("language facet: recorded values + counts, absence kept separate", () => {
  const repo = (over) => ({ ...eco.repositories[0], ...over });
  const varied = { ...eco, repositoryCount: 5, repositories: [
    repo({ language: "Rust" }),
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      language: "Rust" }),
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      language: null }),
    repo({ name: "AWER", repository: "https://github.com/ARARAT33/AWER",
      language: "HTML" }),
    // A recorded language literally named like the absence bucket must
    // not collide with it: keys are namespaced.
    repo({ name: "Hayer", repository: "https://github.com/ARARAT33/Hayer",
      language: "not-recorded" }),
  ] };
  // Count descending, then name; the absence bucket always last.
  assert.deepEqual(languageFacet(varied.repositories), [
    { key: "recorded:Rust", label: "Rust", count: 2 },
    { key: "recorded:HTML", label: "HTML", count: 1 },
    { key: "recorded:not-recorded", label: "not-recorded", count: 1 },
    { key: "not-recorded", label: "language not recorded", count: 1 },
  ]);
  assert.equal(languageKeyOf({ language: "Rust" }), "recorded:Rust");
  assert.equal(languageKeyOf({ language: null }), "not-recorded");
  assert.equal(languageKeyOf({ language: "" }), "not-recorded");
  assert.equal(languageKeyOf({}), "not-recorded");
  assert.deepEqual(languageFacet([]), []);
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Summary + filter options carry exactly the present values with
  // counts — no empty facets, no invented language.
  assert.match(html, /Recorded language values, by repository count: 2 Rust, 1 HTML, 1 not-recorded, 1 language not recorded\./);
  assert.match(html, /not lines of code or language share/);
  assert.match(html, /<select id="repo-language-filter"><option value="">All languages<\/option><option value="recorded:Rust">Rust — 2<\/option><option value="recorded:HTML">HTML — 1<\/option><option value="recorded:not-recorded">not-recorded — 1<\/option><option value="not-recorded">language not recorded — 1<\/option><\/select>/);
  assert.doesNotMatch(html, /<option value="recorded:(Python|Shell|TypeScript)"/);
  // Rows carry the namespaced key the client filter matches on; the
  // null-language row is the absence bucket, never a guessed language.
  assert.equal((html.match(/data-language-key="recorded:Rust"/g) ?? []).length, 2);
  assert.equal((html.match(/data-language-key="not-recorded"/g) ?? []).length, 1);
  assert.match(html, /row\.dataset\.languageKey === languageSel\.value/);
  assert.match(html, /languageSel\.addEventListener\("change", apply\)/);
  assert.match(html, /id="repo-empty"/); // honest no-match state, shared
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
  // All recorded: no absence bucket is offered.
  const allRecorded = renderDashboard(four(fourProjects()), eco, "t");
  assert.match(allRecorded, /<option value="recorded:Rust">Rust — 1<\/option>/);
  assert.doesNotMatch(allRecorded, /<option value="not-recorded">/);
  assert.doesNotMatch(allRecorded, /language not recorded —/);
});

test("evidence facet: recorded presence vs absence, honest counts", () => {
  const repo = (over) => ({ ...eco.repositories[0], ...over });
  const varied = { ...eco, repositoryCount: 4, repositories: [
    // Two entries still count as ONE repository with evidence, and
    // presence alone earns no score (score stays null/Not graded).
    repo({ evidence: ["https://github.com/ARARAT33/AWENET/commit/" + "b".repeat(40),
      "https://github.com/ARARAT33/AWENET/pull/165"] }),
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      evidence: ["https://github.com/ARARAT33/AWEOS/pull/92"] }),
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      evidence: [] }),
    repo({ name: "AWER", repository: "https://github.com/ARARAT33/AWER",
      evidence: [] }),
  ] };
  assert.deepEqual(evidenceFacet(varied.repositories), [
    { key: "has-evidence", label: "evidence recorded", count: 2 },
    { key: "no-evidence", label: "no evidence recorded", count: 2 },
  ]);
  assert.equal(evidenceKeyOf({ evidence: ["x"] }), "has-evidence");
  assert.equal(evidenceKeyOf({ evidence: [] }), "no-evidence");
  assert.equal(evidenceKeyOf({ evidence: null }), "no-evidence");
  assert.equal(evidenceKeyOf({}), "no-evidence");
  assert.deepEqual(evidenceFacet([]), []);
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Summary + filter options carry exactly the present buckets with
  // repository counts, and presence is never read as a score.
  assert.match(html, /Recorded evidence, by repository count: 2 evidence recorded, 2 no evidence recorded\./);
  assert.match(html, /does not by itself earn a score/);
  assert.match(html, /not that none exists anywhere/);
  assert.match(html, /<select id="repo-evidence-filter"><option value="">All evidence states<\/option><option value="has-evidence">evidence recorded — 2<\/option><option value="no-evidence">no evidence recorded — 2<\/option><\/select>/);
  // Rows carry the key the client filter matches on.
  assert.equal((html.match(/data-evidence-key="has-evidence"/g) ?? []).length, 2);
  assert.equal((html.match(/data-evidence-key="no-evidence"/g) ?? []).length, 2);
  assert.match(html, /row\.dataset\.evidenceKey === evidenceSel\.value/);
  assert.match(html, /evidenceSel\.addEventListener\("change", apply\)/);
  assert.match(html, /id="repo-empty"/); // honest no-match state, shared
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
  // Evidence present but score null: still Not graded, never graded
  // by presence alone.
  assert.match(html, /<td>Not graded<\/td>/);
  // Only one bucket present: no empty facet is offered either way.
  const noneRecorded = renderDashboard(four(fourProjects()), eco, "t");
  assert.match(noneRecorded, /<option value="no-evidence">no evidence recorded — 1<\/option>/);
  assert.doesNotMatch(noneRecorded, /<option value="has-evidence">/);
  const allRecorded = renderDashboard(four(fourProjects()),
    { ...eco, repositories: [repo({
      evidence: ["https://github.com/ARARAT33/AWENET/pull/165"] })] }, "t");
  assert.match(allRecorded, /<option value="has-evidence">evidence recorded — 1<\/option>/);
  assert.doesNotMatch(allRecorded, /<option value="no-evidence">/);
});

test("evidence entry count: column, total, sort key, quantity not quality", () => {
  const repo = (over) => ({ ...eco.repositories[0], ...over });
  assert.equal(evidenceCountOf({ evidence: ["a", "b", "c"] }), 3);
  assert.equal(evidenceCountOf({ evidence: [] }), 0);
  assert.equal(evidenceCountOf({ evidence: null }), null);
  assert.equal(evidenceCountOf({}), null);
  const varied = { ...eco, repositoryCount: 3, repositories: [
    repo({ evidence: ["https://github.com/ARARAT33/AWENET/commit/" + "b".repeat(40),
      "https://github.com/ARARAT33/AWENET/pull/165"] }),
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      evidence: ["https://github.com/ARARAT33/AWEOS/pull/92"] }),
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      evidence: [] }),
  ] };
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Honest computed total: 2+1+0 entries across 3 repositories.
  assert.match(html, /In total 3 evidence entries are\nrecorded across 3 repositories\./);
  assert.match(html, /ordering by quantity only, never by quality,\nand a higher count earns no score/);
  // The count renders next to the (still null) score: 2/1/0 recorded
  // entries, every score Not graded — count never becomes a grade.
  assert.match(html, /<td>Not graded<\/td><td>2<\/td>/);
  assert.match(html, /<td>Not graded<\/td><td>1<\/td>/);
  assert.match(html, /<td>Not graded<\/td><td>0<\/td>/);
  assert.equal((html.match(/<td>Not graded<\/td>/g) ?? []).length, 3);
  // Detail panels state the same recorded count; colspan covers the
  // new column.
  assert.match(html, /<dt>Evidence entries<\/dt><dd>2 recorded<\/dd>/);
  assert.match(html, /<dt>Evidence entries<\/dt><dd>0 recorded<\/dd>/);
  assert.match(html, /<td colspan="12">/);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
});

test("scored project shows score and grade", () => {
  const ps = fourProjects();
  ps[0] = project("AWENET", { score: 82, grade: "B",
    evidence: ["https://github.com/ARARAT33/AWENET/pull/1"] });
  assert.match(renderDashboard(four(ps), eco, "t"), /82\/100 — B/);
});

test("peers section: honest absence, validated listing, fail-closed invalid", async () => {
  const { readFileSync } = await import("node:fs");
  const vectors = JSON.parse(readFileSync(
    new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
  const bare = renderDashboard(four(fourProjects()), eco, "t");
  assert.match(bare, /No peers listing supplied at build time/);
  assert.doesNotMatch(bare, /approved: 0/);
  const payload = { peers: [vectors.validAwenetPeer, vectors.validAweosDevice] };
  const html = renderDashboard(four(fourProjects()), eco, "t",
    { peersPayload: payload, nowEpoch: vectors.nowEpoch });
  assert.match(html, /Peer identity announcements \(2\)/);
  assert.match(html, /local-unapproved/);
  assert.match(html, /approved: 0/);
  assert.ok(html.includes(vectors.validAwenetPeer.identityId));
  // Trust-claiming or forged listings refuse the whole build.
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { peersPayload: { peers: payload.peers, approvedCount: 2 },
      nowEpoch: vectors.nowEpoch }), /peers listing invalid/);
  const forged = structuredClone(payload);
  forged.peers[0].status = "approved";
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { peersPayload: forged, nowEpoch: vectors.nowEpoch }),
    /peers listing invalid/);
});

test("one-account overview: real linkage, honest unknown approval", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const html = renderDashboard(four(fourProjects()), eco, "t", { manifest });
  assert.match(html, /id="one-account"/);
  assert.match(html, /One account, all programs/);
  assert.match(html, /<dt>Registry owner \(one account\)<\/dt><dd>ARARAT33<\/dd>/);
  // Subject kinds come from the peer-identity contract, links from the
  // dependency map (fixture: only awenet -> 33id standards-only edge).
  assert.match(html, /awenet-peer/);
  assert.match(html, /aweos-device/);
  assert.match(html, /cellkernel-node/);
  assert.match(html, /33id-governance/);
  assert.match(html, /standards-only \(no runtime dependency\)/);
  assert.match(html, /identity\/governance center itself/);
  assert.match(html, /no link to 33ID recorded/); // AWEOS/Cellkernel in fixture
  // Identity status + device-approval gap are the manifest's real values.
  assert.match(html, new RegExp(`status: ${manifest.identity.status}`));
  assert.match(html, /missing: device approval reference implementation/);
  // No listing, no approval record: unknown / not approved, never signed in.
  assert.match(html, /unknown \/ not approved/);
  assert.match(html, /Linked identities unknown/);
  assert.doesNotMatch(html, /approved: 0/);
  assert.doesNotMatch(html, /signed in as|account approved/i);
  // Without a manifest the identity status is unknown, not invented.
  const bare = renderDashboard(four(fourProjects()), eco, "t");
  assert.match(bare, /unknown — 33ID manifest \(33id\.json\) not supplied/);
  // An invalid manifest refuses the build (fail-closed).
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { manifest: { ...manifest, identity: { standard: "33ID", status: "approved" } } }),
    /33ID manifest invalid/);
});

test("one-account overview: same identity linking programs from peers listing", async () => {
  const { readFileSync } = await import("node:fs");
  const vectors = JSON.parse(readFileSync(
    new URL("../SCHEMAS/test-vectors/peer-identity-vectors.json", import.meta.url), "utf8"));
  // Vector pair is one throwaway key announcing as AWENET peer + AWEOS
  // device: exactly one identity linking two programs.
  assert.equal(vectors.validAwenetPeer.identityId,
    vectors.validAweosDevice.identityId);
  const html = renderDashboard(four(fourProjects()), eco, "t", {
    peersPayload: { peers: [vectors.validAwenetPeer, vectors.validAweosDevice] },
    nowEpoch: vectors.nowEpoch,
  });
  assert.match(html, /1 distinct identity in the supplied listing; 1 announce in more than one program/);
  assert.ok(html.includes(
    `<code>${vectors.validAwenetPeer.identityId}</code> — AWENET, AWEOS`));
  assert.match(html, /not approved \(local-unapproved announcements only\)/);
  assert.match(html, /2 validated, all local-unapproved, approved: 0/);
});

test("aggregation section: honest absence, validated manifest, fail-closed forged", async () => {
  const { readFileSync } = await import("node:fs");
  const vectors = JSON.parse(readFileSync(
    new URL("../SCHEMAS/test-vectors/account-aggregation-vectors.json", import.meta.url), "utf8"));
  const bare = renderDashboard(four(fourProjects()), eco, "t");
  assert.match(bare, /No account-aggregation manifest supplied at build time/);
  assert.match(bare, /unknown here, not zero/);
  const html = renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: vectors.validManifest, nowEpoch: vectors.nowEpoch,
  });
  assert.match(html, /Account aggregation manifest \(validated\)/);
  assert.ok(html.includes(vectors.validManifest.accountId));
  assert.match(html, /linked-local-only/);
  assert.match(html, /approved: 0,\s+authenticated: false/);
  assert.match(html, /<dt>Enrolled programs<\/dt><dd>AWENET, AWEOS<\/dd>/);
  assert.match(html, /<dt>Not enrolled<\/dt><dd>AWE_OS_Cellkernel, 33ID-<\/dd>/);
  for (const e of vectors.validManifest.enrollments)
    assert.ok(html.includes(e.identityId), e.project);
  // All four canonical programs appear as table rows: enrolled ones
  // with their identity, the rest as honest not-enrolled rows, plus
  // an enrollment-coverage meter (2 of 4 for this vector).
  assert.match(html, /<meter min="0" max="4" value="2">2 of 4<\/meter> 2 of 4 programs enrolled/);
  assert.match(html, /<td>AWE_OS_Cellkernel<\/td><td colspan="5" class="muted">not enrolled/);
  assert.match(html, /<td>33ID-<\/td><td colspan="5" class="muted">not enrolled/);
  assert.equal((html.match(/not enrolled — this account has no/g) ?? []).length, 2);
  // Forged status / expired manifest refuse the whole build.
  const forged = structuredClone(vectors.validManifest);
  forged.status = "approved";
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: forged, nowEpoch: vectors.nowEpoch,
  }), /account-aggregation manifest invalid/);
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: vectors.validManifest,
    nowEpoch: vectors.validManifest.expiresAtEpoch,
  }), /account-aggregation manifest invalid/);
});

test("multiple aggregation manifests: per-account, never merged", async () => {
  const { readFileSync } = await import("node:fs");
  const combined = JSON.parse(readFileSync(
    new URL("../SCHEMAS/test-vectors/account-aggregation-vectors.json", import.meta.url), "utf8"));
  const aweos = JSON.parse(readFileSync(
    new URL("../SCHEMAS/test-vectors/account-aggregation-aweos-vector.json", import.meta.url), "utf8"));
  // Both fixtures are real producer/contract manifests with distinct
  // account roots; evaluate each at a time valid for both if possible,
  // else render separately-validated manifests via their own epochs is
  // impossible in one build — so this test uses the combined manifest
  // twice plus checks distinct-root accounting with the AWEOS fixture
  // only when windows overlap.
  const lo = Math.max(combined.validManifest.issuedAtEpoch, aweos.validManifest.issuedAtEpoch);
  const hi = Math.min(combined.validManifest.expiresAtEpoch, aweos.validManifest.expiresAtEpoch);
  if (lo < hi) {
    const html = renderDashboard(four(fourProjects()), eco, "t", {
      aggregationManifests: [combined.validManifest, aweos.validManifest],
      nowEpoch: lo,
    });
    assert.match(html, /2 aggregation manifests supplied, 2 distinct account root\(s\)/);
    assert.match(html, /not merged: coverage is never unioned/);
    assert.ok(html.includes(combined.validManifest.accountId));
    assert.ok(html.includes(aweos.validManifest.accountId));
    assert.equal((html.match(/Account aggregation manifest \(validated\)/g) ?? []).length, 2);
  } else {
    const html = renderDashboard(four(fourProjects()), eco, "t", {
      aggregationManifests: [combined.validManifest, combined.validManifest],
      nowEpoch: combined.nowEpoch,
    });
    assert.match(html, /2 aggregation manifests supplied, 1 distinct account root\(s\)/);
  }
  // One forged manifest among valid ones refuses the whole build.
  const forged = structuredClone(combined.validManifest);
  forged.status = "approved";
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifests: [combined.validManifest, forged],
    nowEpoch: combined.nowEpoch,
  }), /account-aggregation manifest invalid \(supplied manifest 2\)/);
});

test("exchange manifest: AWENET + AWEOS enrolled in one account, rest honest", async () => {
  const { readFileSync } = await import("node:fs");
  // Real cross-program exchange fixture (invite -> bundle ->
  // countersign; AWENET core logic + real AWEOS producer), not the
  // synthetic combined vector: one account, two programs enrolled.
  const exchange = JSON.parse(readFileSync(new URL(
    "../SCHEMAS/test-vectors/account-enrollment-exchange-vectors.json",
    import.meta.url), "utf8"));
  const html = renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: exchange.validManifest, nowEpoch: exchange.nowEpoch,
  });
  assert.match(html, /Account aggregation manifest \(validated\)/);
  assert.ok(html.includes(exchange.validManifest.accountId));
  assert.match(html, /linked-local-only/);
  assert.match(html, /approved: 0,\s+authenticated: false/);
  assert.match(html, /cross-program enrollment exchange/);
  assert.match(html, /<dt>Enrolled programs<\/dt><dd>AWENET, AWEOS<\/dd>/);
  assert.match(html, /<dt>Not enrolled<\/dt><dd>AWE_OS_Cellkernel, 33ID-<\/dd>/);
  for (const e of exchange.validManifest.enrollments)
    assert.ok(html.includes(e.identityId), e.project);
  assert.match(html, /<meter min="0" max="4" value="2">2 of 4<\/meter> 2 of 4 programs enrolled/);
  assert.match(html, /<td>AWE_OS_Cellkernel<\/td><td colspan="5" class="muted">not enrolled/);
  assert.match(html, /<td>33ID-<\/td><td colspan="5" class="muted">not enrolled/);
  assert.equal((html.match(/not enrolled — this account has no/g) ?? []).length, 2);
  // Expired exchange manifest refuses the build like any other.
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: exchange.validManifest,
    nowEpoch: exchange.validManifest.expiresAtEpoch,
  }), /account-aggregation manifest invalid/);
});

test("four-program manifest: dashboard shows 4 of 4 enrolled, none missing", async () => {
  const { readFileSync } = await import("node:fs");
  // Real-producer four-program fixture (governance invite, Cellkernel
  // producer bundle, AWENET/AWEOS/33ID- holder enrollments): the
  // dashboard must render full coverage honestly — linked-local-only,
  // approved 0, no not-enrolled rows.
  const fourVector = JSON.parse(readFileSync(new URL(
    "../SCHEMAS/test-vectors/account-aggregation-four-program-vector.json",
    import.meta.url), "utf8"));
  const html = renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: fourVector.validManifest,
    nowEpoch: fourVector.nowEpoch,
  });
  assert.match(html, /Account aggregation manifest \(validated\)/);
  assert.ok(html.includes(fourVector.validManifest.accountId));
  assert.match(html, /linked-local-only/);
  assert.match(html, /approved: 0,\s+authenticated: false/);
  assert.match(html, /<dt>Enrolled programs<\/dt><dd>AWENET, AWEOS, AWE_OS_Cellkernel, 33ID-<\/dd>/);
  assert.match(html, /<dt>Not enrolled<\/dt><dd>none<\/dd>/);
  assert.match(html, /<meter min="0" max="4" value="4">4 of 4<\/meter> 4 of 4 programs enrolled/);
  assert.equal((html.match(/not enrolled — this account has no/g) ?? []).length, 0);
  // Enrolled is not approved: every row says so, none claims approval.
  assert.equal((html.match(/enrolled — not holder-approved \(no holder consent\)/g) ?? []).length, 4);
  assert.match(html, /4 enrolled program\(s\) not holder-approved/);
  assert.doesNotMatch(html, /<td>holder-approved-local-only<\/td>/);
  for (const e of fourVector.validManifest.enrollments)
    assert.ok(html.includes(e.identityId), e.project);
  // Expired four-program manifest refuses the build like any other.
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: fourVector.validManifest,
    nowEpoch: fourVector.validManifest.expiresAtEpoch,
  }), /account-aggregation manifest invalid/);
});

test("holder-consent manifest: approved shown only when checker-valid", async () => {
  const { readFileSync } = await import("node:fs");
  // Real signed fixture: holderConsent embedded, approved 4.
  const holder = JSON.parse(readFileSync(new URL(
    "../SCHEMAS/test-vectors/account-holder-consent-vector.json",
    import.meta.url), "utf8"));
  const html = renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: holder.validManifest, nowEpoch: holder.nowEpoch,
  });
  assert.match(html, /holder-approved-local-only/);
  assert.match(html, /approved: 4,\s+authenticated: false/);
  assert.match(html, /<dt>Holder approval<\/dt><dd>holder-approved-local-only/);
  assert.match(html, /approved programs: AWENET, AWEOS, AWE_OS_Cellkernel, 33ID-/);
  assert.match(html, /<meter min="0" max="4" value="4">4 of 4<\/meter> 4 of 4 programs holder-approved \(local only\)/);
  assert.match(html, /not third-party or governance approval/);
  // Per-program rows carry the checker-validated approval state.
  assert.equal((html.match(/<td>holder-approved-local-only<\/td>/g) ?? []).length, 4);
  assert.doesNotMatch(html, /enrolled — not holder-approved/);
  assert.doesNotMatch(html, /signed in as|account approved/i);
  // Forged consent signature refuses the whole build (never renders
  // an approved state the checker would reject).
  const forged = structuredClone(holder.validManifest);
  forged.holderConsent.signature = forged.signature;
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: forged, nowEpoch: holder.nowEpoch,
  }), /account-aggregation manifest invalid.*holderConsent/s);
  // Expired consent (manifest still valid) also refuses the build.
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t", {
    aggregationManifest: holder.validManifest,
    nowEpoch: holder.validManifest.holderConsent.expiresAtEpoch,
  }), /account-aggregation manifest invalid.*holderConsent has expired/s);
});

test("release blocks: only loaded manifest data, honest channel labels", async () => {
  const { readFileSync } = await import("node:fs");
  const manifest = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  const html = renderDashboard(four(fourProjects()), eco, "t", { manifest });
  // 33ID-'s own declared block, exactly as recorded, dev = unreleased.
  assert.match(html, /<dt>Release<\/dt><dd>0\.1\.0 — channel dev \(unreleased development build — no release claimed\); changelog <code>CHANGELOG\.md<\/code><\/dd>/);
  assert.doesNotMatch(html, /; released \d{4}-\d{2}-\d{2}/);
  // The other three projects: release state lives in their own
  // manifests, which this build does not load — honestly not recorded,
  // never a copied/guessed version.
  assert.equal((html.match(/not recorded in the data loaded by this dashboard/g) ?? []).length, 3);
  // Without a manifest, all four are not recorded.
  const bare = renderDashboard(four(fourProjects()), eco, "t");
  assert.equal((bare.match(/not recorded in the data loaded by this dashboard/g) ?? []).length, 4);
  // Manifest without a release block: absence never means stable.
  const { release, ...noRelease } = manifest;
  assert.match(renderDashboard(four(fourProjects()), eco, "t", { manifest: noRelease }),
    /no release block declared in 33id\.json \(absence never means stable\)/);
  // testnet is labeled not-a-production-release; a dated stable block
  // (the only kind allowed a release date) renders its recorded date.
  const testnet = { ...manifest, release: { version: "0.1.0", channel: "testnet", changelog: "CHANGELOG.md" } };
  assert.match(renderDashboard(four(fourProjects()), eco, "t", { manifest: testnet }),
    /0\.1\.0 — channel testnet \(test network only — not a production release\)/);
  const stable = { ...manifest, release: { version: "1.0.0", channel: "stable", changelog: "CHANGELOG.md", releasedAt: "2026-12-01" } };
  assert.match(renderDashboard(four(fourProjects()), eco, "t", { manifest: stable }),
    /1\.0\.0 — channel stable \(stable channel\); released 2026-12-01/);
  // Fail-closed, same rules as release-check: dev with a release date,
  // stable below 1.0.0, unknown field, non-SemVer version all refuse.
  for (const bad of [
    { version: "0.1.0", channel: "dev", releasedAt: "2026-12-01" },
    { version: "0.1.0", channel: "stable", changelog: "CHANGELOG.md", releasedAt: "2026-12-01" },
    { version: "0.1.0", channel: "dev", downloadUrl: "https://example.invalid/x" },
    { version: "v0.1", channel: "dev" },
  ]) assert.throws(
    () => renderDashboard(four(fourProjects()), eco, "t",
      { manifest: { ...manifest, release: bad } }),
    /release block invalid/);
});

test("sibling manifests: release blocks render from their own 33id.json", async () => {
  const { readFileSync } = await import("node:fs");
  const base = JSON.parse(readFileSync(
    new URL("../33id.json", import.meta.url), "utf8"));
  // Fixtures mirror the real sibling declarations (AWENET testnet
  // 0.1.0, AWEOS dev 0.1.0, Cellkernel dev 0.2.1) on a valid manifest
  // skeleton; each block must land on its own project's card only.
  const sibling = (name, release) => ({ ...structuredClone(base),
    project: name, repository: `https://github.com/ARARAT33/${name}`,
    conformance: { ...base.conformance, evidence: [
      `https://github.com/ARARAT33/${name}/commit/${base.auditedCommit}`] },
    ...(release === undefined ? {} : { release }) });
  const awenet = sibling("AWENET",
    { version: "0.1.0", channel: "testnet", changelog: "CHANGELOG.md" });
  const aweos = sibling("AWEOS",
    { version: "0.1.0", channel: "dev", changelog: "CHANGELOG.md" });
  const cellkernel = sibling("AWE_OS_Cellkernel",
    { version: "0.2.1", channel: "dev", changelog: "CHANGELOG.md" });
  const html = renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [awenet, aweos, cellkernel] });
  assert.match(html, /<dt>Release<\/dt><dd>0\.1\.0 — channel testnet \(test network only — not a production release\); changelog <code>CHANGELOG\.md<\/code><\/dd>/);
  assert.match(html, /<dt>Release<\/dt><dd>0\.2\.1 — channel dev \(unreleased development build — no release claimed\); changelog <code>CHANGELOG\.md<\/code><\/dd>/);
  // All four manifests loaded: no not-recorded release rows remain,
  // and no release date is invented for undated channels.
  assert.equal((html.match(/not recorded in the data loaded by this dashboard/g) ?? []).length, 0);
  assert.doesNotMatch(html, /; released \d{4}-\d{2}-\d{2}/);
  // Partial supply: only the supplied sibling renders; the rest stay
  // honestly not recorded (never copied from a sibling's block).
  const partial = renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [awenet] });
  assert.match(partial, /channel testnet/);
  assert.equal((partial.match(/not recorded in the data loaded by this dashboard/g) ?? []).length, 2);
  assert.doesNotMatch(partial, /0\.2\.1/);
  // Supplied sibling without a release block: absence never stable.
  const { release: _drop, ...aweosNoRelease } = aweos;
  const noBlock = renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [aweosNoRelease] });
  assert.match(noBlock, /no release block declared in 33id\.json \(absence never means stable\)/);
  // Fail-closed: invalid sibling release block (dev + date), invalid
  // sibling manifest, out-of-scope project, and duplicates refuse.
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [sibling("AWENET",
      { version: "0.1.0", channel: "dev", releasedAt: "2026-12-01" })] }),
    /sibling manifest \(AWENET\) release block invalid/);
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [{ ...awenet, identity: { standard: "33ID", status: "approved" } }] }),
    /sibling manifest \(AWENET\) invalid/);
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [sibling("Other",
      { version: "0.1.0", channel: "dev" })] }),
    /outside the four-project scope/);
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [awenet, awenet] }),
    /duplicate manifest for project AWENET/);
  assert.throws(() => renderDashboard(four(fourProjects()), eco, "t",
    { manifest: base, siblingManifests: [base] }),
    /duplicate manifest for project 33ID-/);
});

test("freshness buckets derive from recorded updatedAt vs registry snapshot", async () => {
  const { freshnessOf } = await import("./build-dashboard.mjs");
  // eco.generatedAt = 2026-12-16T15:48:00+04:00 = 11:48:00Z.
  const snap = eco.generatedAt;
  // Exact bucket boundaries (whole days before the snapshot).
  assert.deepEqual(freshnessOf("2026-11-16T11:48:00Z", snap),
    { bucket: "fresh", ageDays: 30, label: "fresh · 30d before snapshot" });
  assert.equal(freshnessOf("2026-11-15T11:48:00Z", snap).bucket, "aging"); // 31d
  assert.equal(freshnessOf("2026-09-17T11:48:00Z", snap).bucket, "aging"); // 90d
  assert.equal(freshnessOf("2026-09-16T11:48:00Z", snap).bucket, "stale"); // 91d
  assert.equal(freshnessOf("2025-12-16T11:48:00Z", snap).bucket, "stale"); // 365d
  assert.equal(freshnessOf("2025-12-15T11:48:00Z", snap).bucket, "dormant"); // 366d
  // Partial days floor, never round up into the next bucket.
  assert.equal(freshnessOf("2026-11-16T12:48:00Z", snap).ageDays, 29);
  // After the snapshot is an anomaly, never clamped to fresh; bad or
  // missing dates are unknown, never guessed.
  assert.equal(freshnessOf("2026-12-17T00:00:00Z", snap).bucket, "after-snapshot");
  assert.equal(freshnessOf(null, snap).bucket, "unknown");
  assert.equal(freshnessOf("2026-12-16T00:00:00Z", "junk").ageDays, null);

  const repo = (over) => ({ ...eco.repositories[0], ...over });
  const varied = { ...eco, repositoryCount: 5, repositories: [
    repo({ updatedAt: "2026-11-16T11:48:00Z" }), // fresh 30d
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      updatedAt: "2026-11-15T11:48:00Z" }), // aging 31d
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      updatedAt: "2026-09-16T11:48:00Z" }), // stale 91d
    repo({ name: "OLD", repository: "https://github.com/ARARAT33/OLD",
      updatedAt: "2025-12-15T11:48:00Z" }), // dormant 366d
    repo({ name: "FUTURE", repository: "https://github.com/ARARAT33/FUTURE",
      updatedAt: "2026-12-17T00:00:00Z" }), // after snapshot
  ] };
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Filter facet: exactly the buckets present, with computed counts.
  assert.match(html, /id="repo-freshness-filter"/);
  assert.match(html, /<option value="">All freshness<\/option>/);
  assert.match(html, /<option value="fresh">fresh \(≤30d\) — 1<\/option>/);
  assert.match(html, /<option value="aging">aging \(31–90d\) — 1<\/option>/);
  assert.match(html, /<option value="stale">stale \(91–365d\) — 1<\/option>/);
  assert.match(html, /<option value="dormant">dormant \(&gt;365d\) — 1<\/option>/);
  assert.match(html, /<option value="after-snapshot">updated after registry snapshot — 1<\/option>/);
  assert.doesNotMatch(html, /<option value="unknown">/);
  // Rows carry bucket + exact age; badge and detail panel agree.
  assert.match(html, /data-freshness="fresh" data-age-days="30"/);
  assert.match(html, /data-freshness="dormant" data-age-days="366"/);
  assert.match(html, /data-freshness="after-snapshot" data-age-days="-1"/);
  assert.match(html, /class="freshness freshness-stale">stale · 91d before snapshot<\/span>/);
  assert.match(html, /<dt>Freshness<\/dt><dd>fresh · 30d before snapshot \(registry snapshot 2026-12-16T15:48:00\+04:00\)<\/dd>/);
  // Summary states the snapshot basis and that it is not a score.
  assert.match(html, /Freshness at the registry snapshot \(2026-12-16T15:48:00\+04:00\)/);
  assert.match(html, /1 fresh \(≤30d\), 1 aging \(31–90d\), 1 stale \(91–365d\), 1 dormant \(&gt;365d\), 1 updated after registry snapshot/);
  assert.match(html, /not a quality score/);
  // Filter composes with the existing search/status/maturity filters.
  assert.match(html, /row\.dataset\.freshness === freshnessSel\.value/);
  assert.match(html, /freshnessSel\.addEventListener\("change", apply\)/);
  assert.match(html, /id="repo-status-filter"/);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
  // A registry with only fresh repos offers no empty freshness facets.
  const onlyFresh = renderDashboard(four(fourProjects()), eco, "t");
  assert.match(onlyFresh, /<option value="fresh">fresh \(≤30d\) — 1<\/option>/);
  assert.doesNotMatch(onlyFresh, /<option value="(aging|stale|dormant|after-snapshot|unknown)">/);
});

test("default-branch facet: recorded values + counts, absence separate", async () => {
  const repo = (over) => ({ ...eco.repositories[0], ...over });
  const varied = { ...eco, repositoryCount: 5, repositories: [
    repo({ defaultBranch: "main" }),
    repo({ name: "AWEOS", repository: "https://github.com/ARARAT33/AWEOS",
      defaultBranch: "master" }),
    repo({ name: "AWE", repository: "https://github.com/ARARAT33/AWE",
      defaultBranch: "main" }),
    repo({ name: "AWER", repository: "https://github.com/ARARAT33/AWER",
      defaultBranch: "Real" }),
    // A recorded branch literally named like the absence bucket must
    // not collide with it: keys are namespaced.
    repo({ name: "Hayer", repository: "https://github.com/ARARAT33/Hayer",
      defaultBranch: "not-recorded" }),
  ] };
  // Count descending, then name (localeCompare); absence always last.
  // The registry validator requires a non-empty defaultBranch, so the
  // absence bucket is exercised at unit level only, never rendered
  // from an invalid registry.
  assert.deepEqual(branchFacet([
    ...varied.repositories, { defaultBranch: null }, {}]), [
    { key: "recorded:main", label: "main", count: 2 },
    { key: "recorded:master", label: "master", count: 1 },
    { key: "recorded:not-recorded", label: "not-recorded", count: 1 },
    { key: "recorded:Real", label: "Real", count: 1 },
    { key: "not-recorded", label: "default branch not recorded", count: 2 },
  ]);
  assert.equal(branchKeyOf({ defaultBranch: "main" }), "recorded:main");
  assert.equal(branchKeyOf({ defaultBranch: null }), "not-recorded");
  assert.equal(branchKeyOf({ defaultBranch: "  " }), "not-recorded");
  assert.equal(branchKeyOf({}), "not-recorded");
  assert.deepEqual(branchFacet([]), []);
  const html = renderDashboard(four(fourProjects()), varied, "t");
  // Summary + filter options carry exactly the present values with
  // counts — no empty facets, no assumed "main", no quality claim.
  assert.match(html, /Recorded default-branch values, by repository count: 2 main, 1 master, 1 not-recorded, 1 Real\./);
  assert.match(html, /not a quality or maturity signal and earns\nno score/);
  assert.match(html, /<select id="repo-branch-filter"><option value="">All default branches<\/option><option value="recorded:main">main — 2<\/option><option value="recorded:master">master — 1<\/option><option value="recorded:not-recorded">not-recorded — 1<\/option><option value="recorded:Real">Real — 1<\/option><\/select>/);
  assert.doesNotMatch(html, /<option value="not-recorded">default branch not recorded/);
  // Rows carry the namespaced key the client filter matches on, and
  // the branch facet never grades: every score stays Not graded.
  assert.equal((html.match(/data-branch-key="recorded:main"/g) ?? []).length, 2);
  assert.equal((html.match(/data-branch-key="recorded:master"/g) ?? []).length, 1);
  assert.equal((html.match(/<td>Not graded<\/td>/g) ?? []).length, 5);
  assert.match(html, /row\.dataset\.branchKey === branchSel\.value/);
  assert.match(html, /branchSel\.addEventListener\("change", apply\)/);
  assert.match(html, /id="repo-empty"/); // honest no-match state, shared
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest/);
  // Real checked-in registry distribution, exactly as recorded:
  // 44 main + 1 AWEC + 1 master + 1 Real = 47 repositories.
  const { readFileSync } = await import("node:fs");
  const realEco = JSON.parse(readFileSync(
    new URL("../PROJECTS/ecosystem-registry.json", import.meta.url), "utf8"));
  assert.deepEqual(branchFacet(realEco.repositories), [
    { key: "recorded:main", label: "main", count: 44 },
    { key: "recorded:AWEC", label: "AWEC", count: 1 },
    { key: "recorded:master", label: "master", count: 1 },
    { key: "recorded:Real", label: "Real", count: 1 },
  ]);
});
