# Cross-project conformance job — specification

One command runs every existing local 33ID checker and test suite and
returns a single fail-closed aggregate exit code. This document is the
spec; the implementation is [`tools/conformance-all.mjs`](../tools/conformance-all.mjs)
(tests: `node --test tools/conformance-all.test.mjs`).

```sh
node tools/conformance-all.mjs            # everything runnable locally
node tools/conformance-all.mjs --list     # job ids and titles
node tools/conformance-all.mjs --json     # machine-readable report
```

33ID remains a governance/standards center, never a runtime dependency:
this job only reads checked-in files and sibling checkouts. It performs
no network access and writes nothing.

## Exit codes (fail-closed)

| Code | Meaning |
|---|---|
| 0 | Every selected required job passed. |
| 1 | At least one job failed, timed out, could not be spawned, or (with `--require-all`) was NOT RUN. Zero selected jobs is also 1. |
| 2 | Usage error — unknown flag or job id, missing flag value, nonexistent `--root`. Nothing ran. A typo in `--only` therefore can never silently run a subset and pass. |

All selected jobs run even after a failure, so one report shows all
breakage. Failed jobs' captured stdout/stderr is printed before the
summary; `--json` emits `{ root, exitCode, results[] }` instead.

## Jobs

Run in this order, sequentially, each as `node <script>` with the repo
root as working directory (package suites run in their package dir),
a per-job timeout (`--timeout-ms`, default 180000), and the current
Node executable. A missing checker script is a failure, not a skip.

| Job id | Command | Input |
|---|---|---|
| `registry-check` | `node tools/registry-check.mjs` | — |
| `four-project-check` | `node tools/four-project-check.mjs` | — |
| `registry-cross-check` | `node tools/registry-cross-check.mjs 33id.json [--manifest <path>]...` | extra manifests optional |
| `manifest-check` | `node tools/manifest-check.mjs 33id.json [--manifest <path>]...` | extra manifests optional |
| `dashboard-freshness` | `node tools/dashboard-freshness-check.mjs` | — |
| `conformance-inspect` | `node tools/conformance-inspect.mjs . [--repo <dir>]...` | extra checkouts optional |
| `schemas-strict-json` | strict-parse `SCHEMAS/*.json` + `SCHEMAS/test-vectors/*.json` (duplicate keys rejected) | — |
| `peer-gossip-fixture` | always-run self-check: `SCHEMAS/test-vectors/peer-gossip-payload.json` passes the gossip contract at the vectors' `nowEpoch` and still holds exactly the signed AWENET+AWEOS vector announcements (approved: 0); does not substitute for `--peer-gossip` on a real payload | — |
| `device-approval-vectors` | always-run self-check: `node tools/device-approval-vectors.mjs` executes `SCHEMAS/test-vectors/device-approval-vectors.json` at its `nowEpoch` (valid pair pending-local/approved-local-only, approved: 0; every invalid request/grant/pair rejected); does not substitute for `--device-request` on real records | — |
| `peer-identity-vectors` | always-run self-check: `node tools/peer-identity-vectors.mjs` executes `SCHEMAS/test-vectors/peer-identity-vectors.json` (AWENET+AWEOS valid records accepted, cross-project identity binding, every invalid case rejected; key possession only, NOT approval); does not substitute for `--peer-announcement` on a real announcement | — |
| `device-approval-check` | `node tools/device-approval-check.mjs <request.json> [grant.json]` | `--device-request` (+ `--device-grant`) |
| `peer-identity-check` | `node tools/peer-identity-check.mjs <announcement.json>` | `--peer-announcement` |
| `peer-identity-set-check` | `node tools/peer-identity-set-check.mjs <set.json>` | `--peer-identity-set` |
| `maturity-score` | `node tools/maturity-score.mjs <audit-record.json> [--as-of YYYY-MM-DD]` | `--audit-record` (+ `--as-of`) |
| `tools-tests` | `node --test tools/*.test.mjs` | — |
| `identity-core-tests` | `node --test` in `packages/identity-core` | — |
| `core-web-tests` | `node --test` in `packages/awe-core-web` | — |

`registry-cross-check` is the only job that compares documents with
each other: the ecosystem snapshot and every supplied manifest may lag
the audited four-project registry (outdated, reported by
`conformance-inspect`) but must never claim a higher status/maturity
or a score the audit never granted, repository/default-branch must
agree, and every evidence URL must live under its own project's
repository.

### NOT RUN is explicit, never a pass

The four input-driven checkers cannot run without an input file. When
no input is supplied they are reported `[NOT RUN] ... (no input
supplied)`, excluded from the pass count, and do not fail the default
aggregate. `--require-all` makes any NOT RUN job fail the aggregate
(exit 1) — use it when inputs are expected to exist.

### Cross-project invocation

Sibling checkouts are inspected, never modified. Paths are resolved
relative to the 33ID- root:

```sh
node tools/conformance-all.mjs \
  --repo ../AWENET --repo ../AWEOS-sparse --repo ../AWE_OS_Cellkernel \
  --manifest ../AWENET/33id.json \
  --manifest ../AWEOS-sparse/33id.json \
  --manifest ../AWE_OS_Cellkernel/33id.json
```

An absent sibling checkout fails `conformance-inspect`/`manifest-check`
(missing manifest), which is the honest result — it is not downgraded
to a warning by this runner.

### Deliberate exclusions

- `tools/build-dashboard.mjs` is a builder (it writes
  `dashboard/index.html`), not a checker. Dashboard drift is covered
  read-only by `dashboard-freshness`.
- `tools/strict-json.mjs` is a library; it is exercised by
  `schemas-strict-json` and its own unit suite inside `tools-tests`.
- No job contacts the network, GitHub, or another project's runtime.

### Recursion guard

`tools-tests` runs this runner's own test file. The runner sets
`AWE_CONFORMANCE_ALL_NESTED=1` for every child process; a nested
invocation marks `tools-tests` NOT RUN (reason: nested) instead of
recursing. A direct user invocation always runs the full suite.

## Relationship to CI

Existing workflows (`registry.yml`, `conformance.yml`,
`identity-core.yml`, `core-web-sdk.yml`) cover subsets of these jobs.
This runner is the canonical local equivalent and the proposed single
CI step (`node tools/conformance-all.mjs`) once workflow edits are
permitted; until then the workflows are unchanged and this spec does
not claim CI runs the aggregate.
