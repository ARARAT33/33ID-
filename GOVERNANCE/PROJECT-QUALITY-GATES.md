# AWE Project Quality Gates and Release Rules

**Status:** Proposed baseline for projects registered in 33ID.

## Gate 0 — Project identity

- Canonical name, repository, maintainers and purpose are registered.
- License and contribution terms are explicit.
- Project status is labelled accurately.

## Gate 1 — Architecture

- Responsibilities and boundaries are documented.
- External dependencies and data flows are listed.
- Shared interfaces are versioned.
- No unnecessary hard dependency on a central server or paid service is introduced without a documented decision.

## Gate 2 — Security and privacy

- Threat model and permission model exist.
- Secrets are not committed.
- User data collection and retention are documented.
- Resource sharing is opt-in and revocable.
- Critical vulnerabilities block release.

## Gate 3 — Engineering quality

- Build and test instructions work from a clean checkout.
- CI runs on supported platforms.
- Errors are handled and actionable.
- Dependencies are pinned or controlled.
- Accessibility and localization are tested where relevant.

## Gate 4 — Interoperability

- Contract tests validate the 33ID interfaces claimed by the project.
- Compatibility with at least one other AWE component is demonstrated for an integration claim.
- Version negotiation and graceful fallback are tested.
- No undocumented private coupling is required.

## Gate 5 — Release readiness

- Changelog and migration notes are published.
- Version and support policy are explicit.
- Artifacts are traceable to source commits.
- Release signatures/provenance are checked where supported.
- Rollback or recovery guidance exists.

## Release labels

- **Experimental:** may change without compatibility guarantees.
- **Alpha:** incomplete; not recommended for critical use.
- **Beta:** feature-complete for a stated scope; known limitations documented.
- **Stable:** all applicable release gates pass.
- **Security-conformant:** stable plus security gate evidence.

A release label is a claim requiring evidence, not a marketing designation.
