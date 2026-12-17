# Changelog

All notable changes to 33ID- are recorded here, per
[STANDARDS/RELEASES.md](STANDARDS/RELEASES.md). 33ID- has never published
a release: the manifest declares `version 0.1.0`, channel `dev`, with no
release date. Nothing below is a released version until a dated
`## [x.y.z]` section appears.

## [Unreleased]

### Added
- Release and versioning standard (`STANDARDS/RELEASES.md`): SemVer
  rules per project type, honest release channels
  (dev/testnet/experimental/alpha/beta/stable), changelog format,
  artifact/checksum/signature requirements, deprecation/support policy,
  release evidence requirements, and the `release` block now defined
  for `33id.json` manifests.
- `tools/release-check.mjs`: fail-closed checker for manifest release
  metadata and changelog format/channel honesty, wired into
  `tools/conformance-all.mjs`.
- Account contract SDK guide and signed conformance vectors
  (invite/bundle/countersign/holder-consent flow; linked-local-only,
  never third-party approval).
- One-account aggregation contract, enrollment exchange and
  holder-consent checkers with signed test vectors; all four mission
  programs enrolled in one account manifest fixture (linked-local-only,
  approved 0).
- Static registry dashboard rebuilt from the checked-in registries;
  null scores rendered honestly as not assessed.
