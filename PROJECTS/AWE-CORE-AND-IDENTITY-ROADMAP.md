# AWE Core, 33ID and AWENET Integration Roadmap

**Status:** Proposed roadmap; implementation state is tracked separately.

## Target architecture

- **33ID:** ecosystem identity specification, stable identifiers, trust and authorization contracts, project registry and conformance governance.
- **AWE Core:** local runtime and secure browser-to-device bridge.
- **AWENET:** optional peer/network and resource-sharing layer, with explicit opt-in for each resource class.
- **AWEOS / CellKernel:** platform and low-level capabilities exposed through narrow, documented adapters.
- **AWE applications:** browser-first products that can unlock advanced local capabilities through Core.

## Identity principles

A 33ID identifier names a user, device, application or resource; it does not itself authenticate the holder. Authentication proves control of a credential. Authorization checks a specific action against policy. Recovery, key rotation, account linking and device revocation must be specified separately.

## Integration milestones

| Milestone | Deliverable | Exit evidence |
|---|---|---|
| M0 | Registry and shared vocabulary | All target projects registered; unknowns explicit |
| M1 | Identity and permission contracts | Schemas, threat model, test vectors, ADR |
| M2 | AWE Core handshake and capability manifest | Reference client, protocol tests, secure origin validation |
| M3 | Browser Mode / Core Mode reference website | Fallback and permission UX tests |
| M4 | AWENET adapter | Peer/auth/resource consent tests; no default sharing |
| M5 | OS and kernel adapters | Platform-specific interface and security review |
| M6 | Multi-project interoperability | CI contract matrix across participating repos |
| M7 | Operational readiness | Monitoring, incident response, release process, scored audit |

## Non-goals

- Replacing all projects with one monolithic repository.
- Requiring every user to install Core just to browse an AWE site.
- Assuming AWENET exists on every device.
- Treating all device resources as available to the network.
- Claiming scale, reliability or compatibility without measured tests.

## Current state

All milestones remain **Not verified** until implementation evidence and audited commit references are added. This roadmap does not imply that Core, identity federation or cross-project runtime integration is already deployed.
