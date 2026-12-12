# AWE Ecosystem Map

## Architectural view

AWE is treated as a family of cooperating products and infrastructure projects. The following is a conceptual map, not a claim that every layer is already implemented.

| Layer | Responsibility | Example project areas |
|---|---|---|
| Identity and trust | Stable IDs, identity claims, trust and authorization contracts | 33ID / AWEID concepts |
| Applications | User-facing tools and workflows | Proschool, AWE applications |
| Operating environment | Device, OS and kernel capabilities | AWEOS, AWE_OS_Cellkernel |
| Network and exchange | Peer discovery, transport, resource exchange | AWENET, CellNet concepts |
| Shared contracts | APIs, schemas, events, compatibility | Defined by 33ID |
| Governance | Standards, decisions, audits and lifecycle | 33ID |

## Boundaries

- Applications consume documented interfaces; they should not depend on another project's private database layout.
- Operating-system and kernel components expose narrow, versioned contracts to higher layers.
- Network components define transport and peer semantics independently of application business logic.
- Identity identifies principals and resources; authorization decides what each principal may do.
- 33ID describes contracts; each implementation remains in its own project.

## Integration pattern

Prefer adapters at project boundaries. An adapter translates between a project's internal model and the accepted ecosystem contract. This avoids forcing every project to adopt the same programming language, storage engine or internal architecture.

## Dependency direction

Higher-level applications may depend on stable lower-level contracts. Lower-level infrastructure should not import application-specific business logic. Shared specifications must remain implementation-neutral.

## Unknowns

Actual deployment topology, existing service endpoints, protocol support and project dependencies must be audited and recorded in the project registry. Do not infer them from repository names.
