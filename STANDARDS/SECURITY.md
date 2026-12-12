# Security Baseline

This is a minimum design baseline, not a substitute for a project-specific threat model or security review.

## Identity and access

- Separate identity, authentication and authorization.
- Apply least privilege and deny by default.
- Scope credentials to the smallest resource and duration possible.
- Support revocation and rotation.
- Do not trust client-supplied identity claims without validation.

## Secrets

Never commit passwords, API keys, private keys, access tokens or recovery codes. Use supported secret stores or local environment configuration. Provide safe example configuration with placeholders only.

## Data protection

Encrypt sensitive network traffic. Protect sensitive stored data according to its risk. Minimize collection and retention. Document what data is collected, why, where it is stored and how it is deleted.

## Input and execution safety

Validate untrusted input. Use parameterized database operations. Apply safe file path handling, upload limits, output encoding and sandboxing for untrusted code. Do not execute untrusted content with host privileges.

## Peer-to-peer and resource sharing

Sharing CPU, GPU, memory, storage or bandwidth requires explicit opt-in, quotas, visibility into current use, a stop/revoke mechanism and protections against remote arbitrary execution.

## Vulnerability handling

Publish a private reporting route where possible. Triage severity, affected versions, mitigation and disclosure timing. Do not publish exploit details before users can reasonably protect themselves.

## Security review checklist

- Threat model and trust boundaries documented.
- Authentication and authorization tested.
- Secrets absent from source and logs.
- Inputs and uploads validated.
- Dependencies and build artifacts reviewed.
- Permissions minimized.
- Recovery, revocation and incident response documented.
