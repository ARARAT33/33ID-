# 33ID — AWE Unity Center

**33ID is the central standards, architecture, identity and governance repository for the AWE ecosystem.**

Its purpose is to make independently developed AWE projects work as one coherent ecosystem without forcing them into one codebase, one deployment, one operator, or one technology stack.

33ID is a **coordination and specification repository**. It defines shared rules, interfaces, terminology, compatibility expectations and adoption processes. It does not silently rewrite or control the source code of other repositories.

## Mission

- Establish one shared architectural vision for all AWE projects.
- Define common identity concepts and stable identifiers.
- Standardize APIs, events, data formats, errors, permissions and versioning.
- Define AWE Core as the local runtime bridge for advanced device capabilities.
- Preserve Browser Mode for sites when Core is absent; unlock Core Mode only after secure handshake and user consent.
- Make projects interoperable while preserving their independence.
- Define security, privacy, accessibility, reliability and documentation baselines.
- Maintain an ecosystem map, integration registry, decisions and migration roadmap.
- Measure actual implementation with evidence-based conformance scores.

## What 33ID is — and is not

**It is:** the source of truth for AWE-wide specifications, standards, compatibility, integration contracts and governance.

**It is not:** a central runtime, mandatory cloud server, single monolithic application, replacement for project repositories, or an assertion that every proposed capability already exists.

## Repository map

| Area | Purpose |
|---|---|
| `CHARTER.md` | Mission, scope, autonomy and ecosystem principles |
| `ARCHITECTURE/` | Shared architecture, ecosystem map and AWE Core specification |
| `STANDARDS/` | Technical, website and Core integration standards |
| `IDENTITY/` | 33ID identity model and identifier rules |
| `INTEROPERABILITY/` | Cross-project contracts and integration |
| `SECURITY/` | Security, privacy and threat models |
| `GOVERNANCE/` | Proposals, decisions, quality gates and conformance scoring |
| `PROJECTS/` | Project registry, initial audit and integration roadmap |
| `MIGRATION/` | Adoption and non-destructive migration guidance |
| `SCHEMAS/` | Machine-readable integration and audit schemas |
| `TEMPLATES/` | Reusable project and specification templates |
| `DECISIONS/` | Architecture Decision Records (ADRs) |

## Start here

1. Read the [Charter](CHARTER.md).
2. Understand the [ecosystem architecture](ARCHITECTURE/ECOSYSTEM-MAP.md).
3. Read the [AWE Core specification](ARCHITECTURE/AWE-CORE-SPEC.md).
4. Review [Core website integration](STANDARDS/CORE-INTEGRATION.md).
5. Review the [security threat model](SECURITY/CORE-THREAT-MODEL.md).
6. Check the [project integration registry](PROJECTS/INTEGRATION-REGISTRY.md).
7. Read the [initial README audit](PROJECTS/INITIAL-README-AUDIT.md).
8. Follow the [unified integration playbook](MIGRATION/UNIFIED-INTEGRATION-PLAYBOOK.md).
9. Apply the [conformance and scoring system](GOVERNANCE/CONFORMANCE-AND-SCORING.md).

## Local identity pilot

The experimental [33ID Identity Core](packages/identity-core/README.md) creates local Ed25519 identities with non-extractable private keys and signs short-lived, HTTPS-audience-bound challenges. It is not a hosted account, recovery or federation service. See [identity implementation boundaries](IDENTITY/LOCAL-IDENTITY-IMPLEMENTATION.md).

The one-account aggregation contract links one account root to per-program enrollments across AWENET, AWEOS, AWE_OS_Cellkernel and 33ID- (linked-local-only; holder consent is the only, local-only, approval path). Developers start with the [account SDK guide](IDENTITY/ACCOUNT-SDK.md); the normative contract is [ACCOUNT-AGGREGATION-CONTRACT.md](IDENTITY/ACCOUNT-AGGREGATION-CONTRACT.md), with signed conformance vectors in `SCHEMAS/test-vectors/account-contract-vectors.json` (`node tools/account-contract-vectors.mjs`).

## Executable Core pilot

The experimental [AWE Core Web SDK](packages/awe-core-web/README.md) is the first executable client-side reference implementation. It includes challenge-bound handshake handling, capability-specific permission requests, a Browser Mode example and Node.js unit tests. It is **not** the installed native Core runtime or a production transport. See the [implementation status and release gates](GOVERNANCE/CORE-WEB-SDK-STATUS.md).

## Current status and authority

The repository defines proposed common baselines. A specification becomes **Accepted** only after review and an explicit decision recorded in `DECISIONS/`. A specification does not prove that another project implements it.

Project integration scores must be based on audited commits, reproducible tests and evidence links. Unknown or unaudited items remain **Not assessed**. Planned work earns no implementation credit.

## Non-destructive rule

33ID coordinates integration; it does not merge project repositories, remove existing functionality, or force a monolithic rewrite. Each project keeps its repository and implementation autonomy while adopting shared contracts through adapters and verified migrations.

## License

No license is declared by this repository yet. Before reusing or distributing its contents, the maintainers should select and add an explicit license.
