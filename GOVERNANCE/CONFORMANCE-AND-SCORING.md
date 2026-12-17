# AWE Conformance, Evaluation and Grading System

**Status:** Proposed  
**Purpose:** Measure actual integration quality with evidence; prevent aspirational claims from being mistaken for shipped functionality.

## 1. Status labels

Each requirement receives one status:
- **Not assessed:** no review performed.
- **Not implemented:** reviewed and absent.
- **Planned:** documented intention only; earns no implementation credit.
- **Partial:** some behavior exists but acceptance tests are incomplete.
- **Implemented:** code exists and local tests pass.
- **Verified:** independent or CI evidence demonstrates acceptance criteria.
- **Exception:** approved deviation with owner, rationale, mitigation and review date.

## 2. Weighted score (100 points)

| Category | Weight | Evidence |
|---|---:|---|
| Interoperability and shared contracts | 20 | Versioned APIs/schemas, contract tests, cross-project integration |
| Security and privacy | 20 | Threat model, permission tests, secret handling, vulnerability status |
| Reliability and resilience | 15 | CI, error handling, offline/degraded mode, recovery tests |
| Local-first and user control | 15 | Local operation, explicit consent, data portability, revocation |
| UX, accessibility and internationalization | 10 | Keyboard/screen-reader checks, responsive UI, localization |
| Documentation and governance | 10 | Setup, API docs, support policy, decisions and changelog |
| Testing and release quality | 10 | Unit/integration/e2e tests, signed releases, reproducible evidence |

A category score is calculated from the proportion of applicable requirements verified, multiplied by its weight. Planned items score zero. Partial items receive at most half credit unless the requirement defines another measurable threshold.

## 3. Grade bands

| Score | Grade | Meaning |
|---:|---|---|
| 95–100 | A+ | Excellent, independently evidenced conformance |
| 90–94 | A | Strong conformance |
| 80–89 | B | Good; limited gaps |
| 70–79 | C | Basic conformance; material gaps remain |
| 60–69 | D | Weak; major integration work needed |
| 0–59 | F | Not ready to claim AWE conformance |

## 4. Mandatory gates and score caps

A numeric score cannot override a failed safety gate:
- Any unresolved critical security issue or permission bypass: **Not conformant**, grade capped at F.
- Any unauthorized resource sharing or undisclosed data transfer: **Not conformant**, grade capped at F.
- No usable Browser Mode for a website claiming the AWE Core standard: grade capped at D.
- No protocol versioning or no documented permission model: grade capped at C.
- No reproducible test evidence: status cannot exceed Implemented; grade capped at C.
- False claims about deployed or verified functionality: audit invalid until corrected.

## 5. Maturity levels

- **L0 — Unassessed:** no evidence.
- **L1 — Documented:** purpose, interfaces and risks documented.
- **L2 — Contracted:** shared contracts adopted; versioning and ownership defined.
- **L3 — Implemented:** integration code and automated tests exist.
- **L4 — Verified:** cross-project tests, security review and release evidence pass.
- **L5 — Operational:** monitored in real use, incident process active, compatibility maintained over releases.

A project must pass all requirements of a level before claiming it. A high score in one category does not compensate for a missing maturity gate.

## 6. Audit record template

For each audit record: project, repository, commit SHA, audited version, date, auditor, scope, requirement IDs, evidence links, test commands/results, category scores, grade, maturity level, exceptions, known risks and next actions.

Scores must include the audited commit and date. They expire after a breaking release or 180 days, whichever comes first.

## 7. Automation

`tools/maturity-score.mjs <audit-record.json> [--as-of YYYY-MM-DD]` computes
the score from an explicit audit record (project, full auditedCommit SHA,
auditedAt, per-category requirements with status + evidence, gates,
maturityEvidence) and nothing else. Credit: verified 1, implemented 0.75,
partial 0.5, planned/not-implemented/not-assessed 0. Any credit without
evidence, any not-assessed requirement, a missing category, false claims,
or an audit older than 180 days yields `score: null` / "Not graded" rather
than a partial number. Mandatory gates from §4 cap the grade; claimed
maturity above the evidence-backed level is an error. Covered by
`tools/maturity-score.test.mjs` in CI. The tool assigns no scores by itself:
a human auditor still supplies the record and its evidence.
