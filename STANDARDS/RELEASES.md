# Release and Versioning Standard

**Status:** Proposed (becomes Accepted only through the governance process
and a recorded ADR, like every standard in this directory).
**Scope:** the four mission projects — AWENET, AWEOS, AWE_OS_Cellkernel,
33ID-. 33ID publishes this standard and the checker; it is never a runtime
dependency of a release. A project must be able to build, test and release
with 33ID unavailable.
**Automation:** `tools/release-check.mjs` validates the machine-readable
parts of this standard (manifest `release` block + changelog). It assigns
no credit by itself; the evidence rules below still require a human
auditor, exactly as in `GOVERNANCE/CONFORMANCE-AND-SCORING.md`.

This document extends `STANDARDS/COMPATIBILITY.md` (SemVer basics,
breaking-change process) and the release labels in
`GOVERNANCE/PROJECT-QUALITY-GATES.md`. Where they overlap, the stricter
rule wins. A release label is a claim requiring evidence, not a marketing
designation.

## 1. Version scheme per project type

All released artifacts use Semantic Versioning 2.0.0
(`MAJOR.MINOR.PATCH`, optional `-prerelease`, optional `+build`).
What counts as the "public contract" differs by project type:

| Project type | Public contract (MAJOR = breaking) | MINOR | PATCH |
|---|---|---|---|
| Standards/schemas/SDK (33ID-) | Schema or contract change that rejects previously valid data or changes field meaning; removed/renamed checker rule that other projects rely on | Backward-compatible schema additions, new optional fields, new checkers/vectors | Doc fixes, checker bug fixes that only reject previously-invalid input |
| Network node/protocol (AWENET) | Wire/API incompatibility: old peers cannot interoperate, identity/account record format change, economy/ledger rule change | Backward-compatible endpoints, capabilities, optional fields | Bug fixes with no wire change |
| OS / user environment (AWEOS) | Removed/renamed system interface, config format, or account/identity behavior that breaks existing installs or user data | New applications/surfaces, backward-compatible settings | Fixes, security updates |
| Kernel (AWE_OS_Cellkernel) | Syscall ABI change (number, signature, semantics), boot/image format change, cell/process model change | New syscalls/capabilities that old programs ignore safely | Fixes with identical ABI |

Rules for every type:

- `0.x.y` means pre-stable: anything may change, but breaking changes
  still bump MINOR and must be called out in the changelog. `0.0.x` is
  for initial development only.
- A version, once published in any channel, is immutable. Never re-tag,
  rebuild-and-replace, or silently move a version to another commit;
  publish a new PATCH instead.
- Prerelease identifiers name the channel: `-dev.N`, `-alpha.N`,
  `-beta.N`, `-rc.N`, `-testnet.N`. Build metadata (`+...`) never
  changes precedence and must not encode a different release.
- Contract/schema versions inside data (e.g. `schemaVersion`, `awe.*.v1`
  identifiers) are versioned independently of the product version; a
  release notes entry must list any contract version it introduces or
  drops. Matching version strings are not proof of compatibility —
  compatibility is tested (see COMPATIBILITY.md).
- The git tag for a release is `v<version>` and points at the exact
  audited commit the release evidence names.

## 2. Release channels and honesty labels

Every build a user can obtain belongs to exactly one channel. The channel
is declared in the project's `33id.json` `release.channel` (section 6)
and must match the label used in the UI, download page and changelog.

| Channel | Meaning | Version shape | May claim |
|---|---|---|---|
| `dev` | Local/CI builds from a work branch; not a release | `0.x.y` or `-dev.N` | Nothing user-facing; no `releasedAt` |
| `testnet` | Real code against a test network / simulated economy; value, coins and balances are NOT real, spendable or redeemable | `0.x.y` or `-testnet.N` | "testnet" must appear wherever balances/rewards are shown |
| `experimental` | Published for evaluation; may change without compatibility guarantees | `0.x.y` or prerelease | Known limitations listed |
| `alpha` | Incomplete; not recommended for critical use | prerelease or `0.x.y` | Stated scope only |
| `beta` | Feature-complete for a stated scope; known limitations documented | prerelease or `0.x.y` | Stated scope only |
| `stable` | All applicable release gates pass (PROJECT-QUALITY-GATES Gate 5) | `>=1.0.0`, no prerelease | Support policy of section 5 |

Honesty rules (checker-enforced where marked):

- `stable` requires version `>= 1.0.0` with no prerelease suffix, a
  `releasedAt` date, and a dated changelog entry for that exact version.
- `alpha`/`beta` are published labels: they require `releasedAt` and a
  matching dated changelog entry. `dev` must not carry `releasedAt` —
  an unreleased build has no release date.
- `testnet` artifacts and UIs must say "testnet" (or the localized
  equivalent) next to every balance, reward or settlement figure, and
  must never present testnet accrual as paid, spendable or convertible.
  The changelog for a testnet release must contain the word "testnet".
- No channel may borrow a stronger channel's language: a `dev` or
  `testnet` build must not be called "stable", "mainnet", "production"
  or "final" in UI, docs or registry capability claims.
- Downgrading a channel (e.g. stable -> beta after a critical defect)
  is allowed and encouraged over keeping a false label; record it in
  the changelog under `Security` or `Changed` with the reason.

## 3. Changelog format

Each project keeps `CHANGELOG.md` at the repository root, in
Keep-a-Changelog shape, newest first:

```markdown
# Changelog

## [Unreleased]

### Added
- ...

## [0.2.0] - 2026-12-20

### Fixed
- ...
```

- Exactly one `## [Unreleased]` section, first; every change that is
  user- or contract-visible lands there in the same commit as the code.
- Released sections are `## [<semver>] - YYYY-MM-DD` with a real,
  non-future calendar date; versions are unique and in descending
  SemVer order.
- Change groups are only: `Added`, `Changed`, `Deprecated`, `Removed`,
  `Fixed`, `Security`. Breaking changes are prefixed `BREAKING:` and
  link the migration note.
- Entries state observed facts (what changed, what was tested), never
  aspirational claims. "Implemented X" requires the code and its tests
  in the same release; planned work belongs in the roadmap, not the
  changelog.
- A release moves the Unreleased entries under the new version heading;
  an empty Unreleased section remains for the next cycle.

## 4. Artifacts, checksums, signatures

- Every published artifact is traceable to one source commit (the tag
  commit) and one version; the release record lists artifact name,
  size, SHA-256 checksum and build command/environment.
- Checksums are published next to the artifacts (`SHA256SUMS` or
  equivalent) over a channel the artifact host cannot silently rewrite
  alone (e.g. committed in the repository at the tag).
- Where a signing identity exists, artifacts and `SHA256SUMS` are
  signed and the verification key + procedure are documented in the
  repo. Where none exists yet, the release record says so explicitly
  ("unsigned: no release signing identity yet") instead of implying
  provenance. Inventing a signature or checksum is a false claim and
  invalidates the audit (CONFORMANCE-AND-SCORING section 4).
- Reproducible builds are the goal: same commit + documented toolchain
  should rebuild bit-identical artifacts; until then, record the exact
  toolchain versions used.
- Free-infrastructure rule still applies: release hosting must not
  require paid services, cards or paid backends.

## 5. Deprecation and support policy

- A public contract element is deprecated before it is removed:
  announce in the changelog (`Deprecated`), name the replacement, and
  keep it working for at least one MINOR release (pre-1.0) or one
  MAJOR cycle (stable), unless keeping it is itself a security risk.
- Removal happens only in a MAJOR release (or MINOR while `0.x`) and is
  listed under `Removed` with a migration path.
- Support window: the latest `stable` release line receives security
  fixes; older lines are supported only if the project's release record
  says so explicitly. `dev`/`testnet`/`experimental`/`alpha`/`beta`
  builds carry no support promise and must say so.
- Security fixes are backported as PATCH releases with a `Security`
  changelog entry describing impact without exploit detail before users
  can upgrade. Critical vulnerabilities block a `stable` release
  (PROJECT-QUALITY-GATES Gate 2).
- End-of-life of a line is announced in the changelog and registry
  before it takes effect, never retroactively.

## 6. Required version fields in `33id.json`

A project's manifest declares its current release state in an optional
but, once present, closed `release` object (schema:
`SCHEMAS/project-manifest.schema.json`; validated by
`tools/manifest-check.mjs` and `tools/release-check.mjs`):

```json
"release": {
  "version": "0.1.0",
  "channel": "dev",
  "changelog": "CHANGELOG.md"
}
```

| Field | Required | Rule |
|---|---|---|
| `version` | yes | Strict SemVer 2.0.0, no leading zeros |
| `channel` | yes | One of `dev`, `testnet`, `experimental`, `alpha`, `beta`, `stable` |
| `changelog` | for alpha/beta/stable; recommended always | Repository-relative path to the changelog, no `..`, `.md` |
| `releasedAt` | for alpha/beta/stable; forbidden for `dev` | Real, non-future `YYYY-MM-DD`; must match the changelog entry date for `version` |

Absence of the `release` block means "no release state declared" — the
honest default for a project that has never released. It must never be
read as `stable`. `tools/release-check.mjs <repo-dir>` fails closed on a
missing block so a project adopting this standard declares its channel
explicitly, even if that channel is `dev`.

## 7. Evidence a release must carry

A release (alpha or stronger) is not done until its record — changelog
entry plus registry/manifest update — carries observed evidence, in the
same evidence-based style as the four-project registry:

- Exact version, channel, tag and full audited commit SHA.
- Test evidence: commands run and observed counts (e.g.
  `node --test tools/*.test.mjs` 285/285), recorded from the actual run,
  including failures and skipped suites. Local vs CI evidence is
  distinguished; a local run is never reported as a CI verdict.
- Boot/runtime evidence where applicable: AWEOS image boot and
  Cellkernel QEMU/UEFI boot evidence (command, serial/console result)
  for any release claiming bootability; AWENET multi-node evidence for
  any release claiming network operation beyond loopback. Absent
  evidence means the claim is absent too.
- Conformance evidence: `tools/conformance-all.mjs` result for the
  contracts the release claims, and the maturity-score audit record if
  a score/grade is claimed. Scores stay `null` / "Not graded" until a
  complete audit record passes the evidence gates — a release never
  raises a score by itself.
- Artifact list with SHA-256 checksums and signature status
  (section 4), known limitations, and upgrade/rollback guidance.
- Honest state separation: local commit, pushed branch, merged PR and
  published release are four different facts and are reported as such.

## 8. Checker

`node tools/release-check.mjs <repo-dir> [...]` reads each repo's
`33id.json` (strict JSON, duplicate keys rejected) and its declared
changelog, and fails closed on: missing/unknown release fields, invalid
SemVer, unknown channel, channel/version-shape dishonesty (section 2),
missing or malformed changelog (section 3), fake or future dates, and
manifest/changelog version or date mismatch. It runs in
`tools/conformance-all.mjs` for this repository; other projects run it
against their own checkout. Passing the checker proves the metadata is
well-formed and internally honest — it does not prove the release works;
that is what the evidence in section 7 is for.
