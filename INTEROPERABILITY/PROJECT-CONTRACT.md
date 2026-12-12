# Cross-Project Integration Contract

## Objective

Projects integrate through explicit, versioned contracts rather than private implementation details.

## Required contract description

For every integration, document:
- Provider and consumer projects.
- Business purpose and data exchanged.
- Interface/protocol and version.
- Authentication and authorization requirements.
- Data schema and validation rules.
- Failure modes, timeouts and retry behavior.
- Rate/resource limits.
- Offline behavior and fallback.
- Compatibility and deprecation policy.
- Test evidence and responsible maintainers.

## Integration rules

1. No hidden dependency on another project's internal database.
2. No shared secret embedded in a client application.
3. No assumption that network connectivity is permanent.
4. No unbounded retry loops or unbounded resource consumption.
5. No silent change to a public schema.
6. Every integration must have an owner and a documented failure mode.

## Adapters

Use adapters to preserve local project architecture while translating to common AWE contracts. Prefer small adapters over broad rewrites.
