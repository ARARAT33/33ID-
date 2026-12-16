# Security audit (living, evidence-based)

- AWENET: durable ACKs bound to operation/peer/content, one-use; pending
  maps bounded anti-flush; push request IDs CSPRNG; placement accounting
  separates confirmed vs unconfirmed. Known: curve25519-dalek
  RUSTSEC-2026-0620 + stale Cargo.lock (CI audit red, from status doc);
  messenger E2E not wired (plaintext inside hop-encrypted transport).
- Cellkernel: W^X + no-GLOBAL/HUGE user leaves; transfer plan rejects
  physical/reserved overlap, entry mismatch, non-ELF; signed-image verifier
  precedes planning; no production trust root introduced.
- AWEOS: diagnostics fail-closed (no unconditional success); device private
  key 0600/0700, verify rejects forged approved status and loose perms;
  no login/auth claimed.
- 33ID: checkers reject paid services, required backends, scores/identity
  claims without evidence, runtime coupling.
- All: no secrets in repos/logs; no paid infra; local-first.
