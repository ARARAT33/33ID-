# Master roadmap — four-project mission (maximum autonomous mode)

Scope: ONLY AWEOS, AWE_OS_Cellkernel, AWENET, 33ID-. Allocation: AWENET 30%,
Cellkernel 30%, 33ID 20%, AWEOS 20%. Statuses are never conflated:
planned ≠ implemented ≠ tested ≠ committed ≠ pushed ≠ deployed.

## 33ID (standards/platform, no runtime dependency)
- [x] Four-project registry + dependency map + checker (c7030e6, local)
- [x] Manifest schema + conformance checker + own 33id.json (2ef733c, local)
- [x] Cross-project conformance inspector inspecting real checkouts
- [ ] CI workflow running all checkers; per-repo conformance jobs
- [ ] Versioned identity/device-approval contracts + SDK release process
- [ ] Compatibility matrix automation, maturity scoring with evidence gates

## AWENET (real decentralized network; simulation ≠ network)
- [x] Restoration of gutted main tree (04158ff, local; merge needs approval)
- [x] ACK operation gate, PendingShards correlation, bounded pending maps,
      CSPRNG push request ID, placement accounting (local, uncompiled)
- [ ] CI compile/fmt/test verdict (blocked: GitHub contents-write 403)
- [ ] Three-node remote-only reconstruction proof
- [ ] Resource reporting/limits, reconnection hardening, NAT traversal,
      encrypted messaging E2E, device approval, stable SDK

## AWE_OS_Cellkernel (independent kernel)
- [x] W^X/no-GLOBAL/no-HUGE user mapping policy (local, uncompiled)
- [x] UEFI transfer-plan validation + bounded segment-copy steps (local)
- [ ] Initial stack allocation, segment copy execution, EBS transfer
      contract with OVMF evidence (blocked: no cargo/qemu, push 403)
- [ ] Live page tables/CR3, Ring 3, syscalls, scheduler, drivers, VFS

## AWEOS (Linux-based OS; distinct from Cellkernel)
- [x] Fail-closed diagnostics; local Ed25519 device identity
      (local-unapproved); shell suite passing
- [ ] First-boot identity hook, openssl in rootfs, device approval flow
- [ ] CI image + QEMU boot evidence (blocked: push 403)
- [ ] AWENET client interface, desktop/UX, updates, recovery

## Cross-project
- [x] Root 33id.json in all four repos, schema-valid, honesty-gated
- [ ] Integration tests proving identity/manifest interfaces end to end
- [ ] Push branch stacks + PRs when write access is granted; never merge
      without explicit approval
