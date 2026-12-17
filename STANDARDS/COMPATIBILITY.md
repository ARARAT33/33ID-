# Compatibility and Versioning

Release channels, changelog format, artifact/checksum/signature rules,
support policy and the manifest `release` block are defined in
[RELEASES.md](RELEASES.md); this document covers compatibility promises
and breaking-change process.

## Version scheme

Use Semantic Versioning (MAJOR.MINOR.PATCH) for released libraries and contracts where applicable:
- MAJOR: incompatible public contract change.
- MINOR: backward-compatible functionality.
- PATCH: backward-compatible fixes.

For protocols and schemas that do not map cleanly to SemVer, publish an explicit version identifier and compatibility policy.

## Compatibility promise

Each project must state which versions of shared contracts it supports. Compatibility must be tested, not inferred from matching version strings alone.

## Breaking changes

A breaking change requires:
1. A written proposal and rationale.
2. Affected-project and user impact analysis.
3. A migration guide and, where feasible, compatibility adapter.
4. A deprecation period appropriate to risk and release cadence.
5. An ADR and release notes.

## Deprecation

Mark deprecated interfaces clearly, provide a replacement, announce a removal window and avoid removing a security-critical feature in a way that creates unsafe fallback behavior.

## Conformance

Projects should publish a compatibility matrix listing contract version, implementation version, test status and known limitations.
