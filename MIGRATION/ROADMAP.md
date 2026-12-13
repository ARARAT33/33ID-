# AWE Unity Adoption Roadmap

This roadmap is staged to avoid destabilizing existing projects. It is a proposal, not a claim that the listed work has already happened.

## Phase 1 — Discover

- Inventory repositories, maintainers, runtimes and deployments.
- Map duplicate capabilities and cross-project dependencies.
- Identify public APIs, schemas, protocols and authentication models.
- Mark unknowns explicitly.

**Exit condition:** a reviewed ecosystem map and integration registry.

## Phase 2 — Agree on foundations

- Review and accept the charter and core principles.
- Choose canonical terminology and identifier rules.
- Accept initial API, data, security and compatibility standards.
- Record decisions as ADRs.

**Exit condition:** accepted, versioned baseline contracts.

## Phase 3 — Pilot integrations

**Progress note (2026-12-13):** An experimental browser-side AWE Core SDK, protocol schemas, Browser Mode example, unit tests and CI workflow have been added in 33ID. This is an SDK foundation only; the phase exit condition is not yet met because there is no trusted native transport or end-to-end integration with a production AWE site.

- Select a small number of low-risk cross-project integrations.
- Build adapters instead of rewriting project internals.
- Add contract tests and compatibility checks.
- Document operational and failure behavior.

**Exit condition:** at least one real integration with reproducible evidence.

## Phase 4 — Incremental adoption

- Add standards to project release checklists.
- Publish compatibility matrices.
- Migrate interfaces gradually.
- Deprecate duplicate contracts only after replacements are proven.

**Exit condition:** projects report versioned adoption status.

## Phase 5 — Ecosystem operations

- Establish recurring architecture and security reviews.
- Track vulnerabilities, compatibility and support windows.
- Maintain conformance evidence and decision history.
- Review the roadmap periodically.

## Non-goals

No mass rewrite, forced repository merger, mandatory paid hosting, mandatory central server or unreviewed breaking change is implied by this roadmap.
