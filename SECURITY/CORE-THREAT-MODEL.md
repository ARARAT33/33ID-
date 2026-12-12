# AWE Core Security and Privacy Threat Model

**Status:** Proposed baseline

## Assets

User files, identity keys, account sessions, local compute, storage, network bandwidth, peer connections, application state, update integrity and permission decisions.

## Trust boundaries

- AWE website ↔ browser sandbox.
- Browser ↔ local AWE Core bridge.
- AWE Core ↔ operating system.
- AWE Core ↔ AWENET peers.
- AWE application ↔ 33ID identity and authorization services.
- Update publisher ↔ installed Core binary.

## Main threats and required mitigations

| Threat | Minimum mitigation |
|---|---|
| Malicious or compromised AWE site | Exact origin allowlist, per-capability consent, revocation |
| Cross-site request forgery to localhost | Origin validation, anti-CSRF token, nonce and session binding |
| Replay or forged Core response | Short-lived unpredictable challenge, signed/validated response where appropriate |
| Local privilege escalation | Least privilege, sandboxing, no arbitrary shell/filesystem API |
| Unauthorized resource sharing | Explicit opt-in, quotas, visible status, pause and revoke |
| Data exfiltration | User-selected files, data minimization, clear transfer confirmation |
| Malicious update | Signed releases, signature verification, rollback protection |
| Compromised peer | Mutual authentication, transport encryption, quotas and isolation |
| Secret leakage in logs | Redaction, minimal retention, no tokens or private keys in logs |
| Dependency compromise | Lockfiles, provenance, vulnerability scanning and reproducible release process |

## Consent requirements

Consent must be specific, informed, revocable and recorded locally. Consent to use one capability does not imply consent to another. Consent to connect AWENET does not imply consent to share CPU, GPU, storage or bandwidth.

## Privacy requirements

- No device fingerprinting for Core detection.
- No stable hardware identifiers in public manifests.
- No background file scanning or uploads without a separate user action.
- No telemetry by default unless the project documents a genuine need and provides an opt-out.
- Retention and deletion behavior must be documented.
- Local identity secrets remain under user control and are never sent to websites.

## Release gate

A release cannot be labelled security-conformant while a known critical vulnerability remains unresolved, a permission bypass exists, or the update signature cannot be verified. All exceptions require a public/private security decision appropriate to the sensitivity and a time-bounded mitigation.
