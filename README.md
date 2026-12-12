# 33ID — AWE Unity Center

**33ID is the central standards, architecture, identity and governance repository for the AWE ecosystem.**

Its purpose is to make independently developed AWE projects work as one coherent ecosystem without forcing them into one codebase, one deployment, one operator, or one technology stack.

33ID is a **coordination and specification repository**. It defines shared rules, interfaces, terminology, compatibility expectations and adoption processes. It does not silently rewrite or control the source code of other repositories.

## Mission

- Establish one shared architectural vision for all AWE projects.
- Define common identity concepts and stable identifiers.
- Standardize APIs, events, data formats, errors, permissions and versioning.
- Make projects interoperable while preserving their independence.
- Define security, privacy, accessibility, reliability and documentation baselines.
- Maintain an ecosystem map, integration registry, decisions and migration roadmap.
- Prevent duplicate incompatible implementations of the same ecosystem-wide capability.

## What 33ID is — and is not

**It is:** the source of truth for AWE-wide specifications, standards, governance, compatibility and integration contracts.

**It is not:** a central runtime, mandatory cloud server, single monolithic application, replacement for project repositories, or an assertion that every proposed capability already exists.

## Repository map

| Area | Purpose |
|---|---|
| `CHARTER.md` | Mission, scope and ecosystem principles |
| `ARCHITECTURE/` | Shared architecture and ecosystem model |
| `STANDARDS/` | Normative technical and product standards |
| `IDENTITY/` | 33ID identity model and identifier rules |
| `INTEROPERABILITY/` | Cross-project contracts and integration |
| `SECURITY/` | Security, privacy and threat-model baseline |
| `GOVERNANCE/` | Proposals, decisions, conformance and change control |
| `PROJECTS/` | Project registry and integration status |
| `MIGRATION/` | Adoption roadmap and migration guidance |
| `TEMPLATES/` | Reusable project and specification templates |
| `DECISIONS/` | Architecture Decision Records (ADRs) |

## Current status

This repository establishes the **proposed common baseline**. Project-specific implementation status must be verified against each project's source, tests and maintainers. Unknown or unaudited items are marked **TBD**, not assumed complete.

## Start here

1. Read the [Charter](CHARTER.md).
2. Understand the [ecosystem architecture](ARCHITECTURE/ECOSYSTEM-MAP.md).
3. Review [core principles](ARCHITECTURE/CORE-PRINCIPLES.md).
4. Use the [standards index](STANDARDS/README.md).
5. Check the [project integration registry](PROJECTS/INTEGRATION-REGISTRY.md).
6. Follow the [change process](GOVERNANCE/CHANGE-PROCESS.md) before proposing ecosystem-wide changes.

## Rule of authority

A specification in 33ID becomes **Accepted** only after review and an explicit decision recorded in `DECISIONS/`. Until then, it is Draft or Proposed. A document in this repository does not prove that another project implements it.

## License

No license is declared by this repository yet. Before reusing or distributing its contents, the maintainers should select and add an explicit license.
