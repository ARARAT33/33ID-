# AWE Ecosystem Threat Model — Initial Checklist

This is a starter checklist, not a completed security audit.

## Assets
Identity credentials, personal data, source code, device resources, shared compute/storage/bandwidth, network metadata, service availability and signing/release keys.

## Trust boundaries
User device ↔ application; application ↔ API; peer ↔ peer; user space ↔ kernel; project ↔ third-party provider; build system ↔ release artifact.

## Threat categories
Credential theft, privilege escalation, malicious peers, arbitrary code execution, resource exhaustion, data leakage, supply-chain compromise, insecure updates, spoofed identity, replay, unauthorized sharing and denial of service.

## Required mitigations
Least privilege, explicit consent, scoped/revocable credentials, secure transport, input validation, sandboxing, quotas, signed releases where feasible, dependency review, safe update/recovery, audit logging with redaction and incident response.

## Project-specific work
Each project must identify assets, trust boundaries, attacker capabilities, attack paths, mitigations, residual risks and tests. Do not claim this checklist proves a system secure.
