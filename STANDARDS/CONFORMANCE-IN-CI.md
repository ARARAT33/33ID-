# Conformance checkers in CI — design

Status: **designed and locally dry-run; NOT running in CI.**
The current GitHub credential lacks the `workflows` permission, so
`.github/workflows/*` cannot be pushed (403 on that path). All workflow
files below are committed locally only. No CI verdict exists for them
and none is claimed; the "checkers green in every repo CI" criterion
in `FINAL_PRODUCT_CRITERIA.md` stays **UNMET** until the activation
checklist at the bottom is actually executed and observed.

## What exists locally

| File | Trigger | Runs |
|---|---|---|
| `.github/workflows/conformance.yml` | push/PR on checker-relevant paths, manual | `tools-tests` job: `node --test tools/*.test.mjs`. `conformance-all` job: `node tools/conformance-all.mjs --json` (report uploaded as artifact) |
| `.github/workflows/conformance-reusable.yml` | `workflow_call` from a sibling repo | `manifest-check` + `conformance-inspect` from this repo against the caller's checkout |
| `.github/workflows/registry.yml` | push/PR | `registry-check` + its unit suite (unchanged) |
| `.github/workflows/identity-core.yml`, `core-web-sdk.yml` | path-filtered push/PR | package `npm test` (unchanged) |

`conformance-all` is the canonical aggregate (spec:
`PROJECTS/CROSS-PROJECT-CONFORMANCE-JOB.md`). Making it the single CI
gate closes the previous gaps: `registry-cross-check`,
`release-check`, `dashboard-freshness`, and the checked-in vector
self-checks (peer-gossip fixture, device-approval, peer-identity,
account-contract) had no CI step before. Path filters were widened to
the inputs those jobs read (`dashboard/**`, `packages/**`,
`PROJECT_REGISTRY.json`, `CHANGELOG.md`, `STANDARDS/RELEASES.md`), so
a dashboard-only or changelog-only change can no longer skip the gate
that would catch its drift.

## Semantics that must survive into CI

- **Exit codes**: `conformance-all` exits 0 only if every selected
  required job passed, 1 on any failure/timeout/spawn error, 2 on
  usage error. The workflow uses `set -o pipefail` so `tee` cannot
  mask a failure.
- **NOT RUN is not PASS**: jobs needing caller-supplied input
  (device-approval, peer-identity, peer-identity-set,
  peer-identity-peers, peer-gossip, maturity-score) report NOT RUN
  without input files. This repo supplies none, so its gate is
  expected at 15 pass / 0 fail / 6 NOT RUN and `--require-all` is
  deliberately not set. A repo that *does* supply inputs should pass
  them explicitly and may then add `--require-all`.
- **Full history checkout** (`fetch-depth: 0`) wherever
  `conformance-inspect` runs: it compares the manifest
  `auditedCommit` ancestry against HEAD, which a shallow clone cannot
  verify. An outdated `auditedCommit` is a warning, not a failure —
  manifest freshness is a review concern, not a red build.
- **No network, no secrets, read-only**: checkers are dependency-free
  Node (>=20, CI pins 22); workflows declare `permissions:
  contents: read`. Nothing here needs a token beyond the default.

## How sibling repos call the checkers

Preferred: the reusable workflow. A sibling adds one job —

```yaml
jobs:
  33id-conformance:
    uses: ARARAT33/33ID-/.github/workflows/conformance-reusable.yml@<ref>
    with:
      manifest: 33id.json
```

- Pin `<ref>` to a commit SHA of 33ID- once the file is pushed.
  `@main` is a bootstrap convenience only; unpinned, a checker change
  here can break every sibling without a reviewed bump there.
- The reusable workflow checks out the caller (full history) and
  33ID- side by side, then runs `manifest-check` on the caller's
  manifest and `conformance-inspect` on the caller tree. It does not
  run this repo's registry/dashboard jobs — those describe 33ID-
  itself, not the sibling.
- Siblings with real input records (a peer announcement export, a
  device-approval request/grant, a maturity audit record) should add
  their own step invoking the corresponding checker from a pinned
  33ID- checkout with those files, instead of expecting the reusable
  workflow to invent inputs. NOT RUN must never be presented as
  coverage.
- Rejected alternative: vendoring copies of `tools/*.mjs` into each
  sibling. Copies drift silently and there is no single place to fix
  a checker bug; a pinned checkout is the same code everywhere.
- Rejected alternative: a composite action in this repo. Equivalent
  mechanics, but a reusable workflow also pins the runner, Node
  version, and permissions, which is the part siblings most often
  get wrong (shallow checkout above all).

Governance note: 33ID is the standards/identity center, not a forced
runtime dependency. Calling these checkers in CI is a conformance
*claim check* at build time; it adds no runtime coupling to any
sibling, consistent with `four-project-check`.

## Local dry-run evidence (this design, pre-push)

Every `run:` command in both workflow files was executed locally
exactly as written (Node 24 locally vs 22 pinned in CI; checkers
require >=20). The reusable workflow's two commands were dry-run
against the local AWENET checkout as a stand-in caller. Results are
recorded in the commit that adds this file and in
`AUTONOMOUS_ACTIVITY_LOG.md`; YAML syntax was validated with PyYAML.
Local dry-runs prove the commands pass on this machine — they are
not CI evidence.

## Activation checklist (when push permission exists)

1. Grant the credential the `workflows` permission (or push
   `.github/workflows/*` with an account that has it).
2. Push `conformance.yml` + `conformance-reusable.yml` on a branch,
   open a PR, and observe both jobs green on GitHub — record the run
   URL in `AUTONOMOUS_ACTIVITY_LOG.md`.
3. In each sibling repo, add the reusable-workflow job pinned to the
   merged 33ID- commit SHA; observe each sibling's run.
4. Only then update the `FINAL_PRODUCT_CRITERIA.md` checkers-in-CI
   line, citing the observed runs. Until step 3 completes for a repo,
   that repo's CI coverage is unclaimed.
