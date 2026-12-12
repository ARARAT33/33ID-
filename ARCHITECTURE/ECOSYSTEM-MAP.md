# AWE Ecosystem Map

## Architectural view

AWE is a family of cooperating products and infrastructure projects. The layers below describe intended boundaries, not a claim that all integrations are already implemented.

| Layer | Responsibility | Example project areas |
|---|---|---|
| Ecosystem identity and governance | Stable identifiers, trust contracts, standards, decisions and audits | 33ID |
| Local device runtime | Secure browser-to-device bridge, local compute/storage and capability permissions | Proposed AWE Core |
| Network and resource exchange | Peer discovery, transport, routing, distributed storage and opt-in resource sharing | AWENET / AWEp2P; CellNet concepts |
| Operating systems | Boot, kernel, drivers, native services and desktop environments | AWEOS; AWE_OS_Cellkernel |
| Browser operating environment | Browser-sandbox desktop shell, local workspace and optional peer/backend functions | AWEWEBOS |
| Applications and services | Learning, search, AI workforce, fonts, development and other products | Proschool, AWESearch, AiTeam, AWEFonts, AWEGIT |
| Public discovery | Product directory, project pages, documentation and onboarding | AWE portal |

## AWE Core relationship

AWE Core is the proposed local runtime bridge, not the operating system and not the peer network itself.

- AWE websites load in **Browser Mode** without Core.
- Core may unlock advanced local capabilities after a secure, origin-bound handshake and explicit permission.
- 33ID defines identity, authorization and compatibility contracts; Core implements the local connector.
- AWENET is an optional network connector. Connecting to AWENET does not automatically grant resource-sharing permissions.
- Native OS projects may provide platform adapters, but browser applications must not assume kernel-level access.

## Preserve distinct architectures

AWEOS and AWE_OS_Cellkernel are separate operating-system projects with different foundations. AWEOS describes a Linux-based x86_64 OS with AYUI and GNOME environments; CellKernel describes a Rust-first kernel and native userspace direction. 33ID should standardize only the boundaries they can share (identity claims, capability descriptions, package metadata, update provenance, service discovery and interoperability tests). Do not force a common kernel, ABI or implementation language.

AWEWEBOS is a browser-sandbox Web OS with an optional user-owned backend and manually configured peers. It is not interchangeable with a bootable OS. Its browser permission model and backend protocol need their own adapters.

## Boundaries

- Applications consume documented interfaces; they should not depend on another project's private database layout.
- Operating-system and kernel components expose narrow, versioned contracts to higher layers.
- Network components define transport and peer semantics independently of application business logic.
- Identity identifies principals and resources; authentication proves control of credentials; authorization decides what each principal may do.
- Core local permissions, 33ID account permissions and AWENET resource-sharing permissions are distinct and independently revocable.
- 33ID describes contracts; each implementation remains in its own project.

## Integration pattern

Prefer adapters at project boundaries. An adapter translates between a project's internal model and an accepted ecosystem contract. This avoids forcing every project to adopt the same programming language, storage engine, deployment platform or internal architecture.

## Dependency direction

Higher-level applications may depend on stable lower-level contracts. Lower-level infrastructure should not import application-specific business logic. Shared specifications must remain implementation-neutral. Optional capabilities must have fallback behavior.

## Unknowns

README-level descriptions are not source verification. Actual deployment topology, endpoint behavior, protocol support, code-level dependencies and project maturity must be audited and recorded in the registry. Do not infer implementation from names or documentation alone.
