# Unified AWE Integration Playbook

This playbook coordinates independent projects without replacing or rewriting them.

## Phase 1 — Inventory

For every project, record repository, default branch, purpose, runtime, build/test commands, APIs, data stores, dependencies, deployment, security model, maintainer and last verified commit. Unknown fields remain Unknown.

## Phase 2 — Boundary mapping

Identify what each project provides and consumes. Draw dependencies and classify each as:
- Shared identity
- Local runtime
- Network transport
- Resource exchange
- Application/service API
- Data format
- User interface
- Build/release infrastructure

Do not integrate by directly importing another project's private implementation.

## Phase 3 — Contract adoption

For each cross-project interaction:
1. Define a 33ID contract and schema.
2. Assign an owner and version.
3. Specify authentication, authorization, errors, timeouts and limits.
4. Add compatibility and negative tests.
5. Record an ADR.
6. Implement an adapter in each participating repository.

## Phase 4 — AWE Core rollout

1. Build the Core runtime and secure browser bridge as a standalone project.
2. Publish the capability manifest and protocol schemas.
3. Provide Browser Mode fallback guidance and reference client.
4. Add 33ID identity connector.
5. Add AWENET connector only after its protocol and permission boundaries are verified.
6. Integrate one pilot AWE website.
7. Run security and compatibility tests.
8. Roll out to additional websites through opt-in adapters.

## Phase 5 — Project-by-project adoption

Recommended initial pilot order (subject to code audit): 33ID contract fixtures → AWE Core reference implementation → one static AWE website → Proschool web integration → AWENET connector → AWEOS and CellKernel platform adapters → remaining applications.

This is a suggested sequence, not a claim that these implementations exist.

## Phase 6 — Verification and scoring

Run the 33ID conformance rubric for each project. Record commit SHAs and evidence. Projects remain Unassessed until actually reviewed. Track blockers as issues and re-audit after material changes.

## Non-destructive migration rules

- Do not delete, rename, archive or merge project repositories as part of ecosystem integration.
- Do not replace existing implementations before a tested adapter or migration path exists.
- Preserve current features and user data.
- Use feature flags and backward-compatible interfaces.
- Keep project-specific release authority with its maintainers.
- Roll back an integration if it breaks an existing supported workflow.

## Definition of ecosystem unity

AWE is considered operationally unified only when users can move between participating products with consistent identity and permissions, shared contracts pass automated compatibility tests, Core fallback works, and each integration has verified evidence. A shared name or documentation alone is not sufficient.
