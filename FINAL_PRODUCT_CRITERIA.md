# Final product criteria — what "done" actually means

A real final product is not declared; it is demonstrated. Each item needs
observed evidence (command output, CI run, boot log), recorded in
TEST_RESULTS.md / AUTONOMOUS_ACTIVITY_LOG.md.

## AWENET
- [ ] cargo check/test green in CI on the full stacked branch
- [ ] Three real nodes: store shards, kill source, reconstruct remote-only
- [ ] Encrypted messaging E2E in runtime; device approval enforced
- [ ] Resource limits wired into admission; owner controls verified
- [ ] NAT traversal demonstrated or honestly scoped out of v1

## AWE_OS_Cellkernel
- [ ] cargo build/test green; QEMU/OVMF boot log with plan+copy+EBS markers
- [ ] Control transfer to kernel entry demonstrated in emulator
- [ ] Page tables/CR3 + Ring 3 isolation test; syscalls; scheduler
- [ ] ACPI/PCI/VirtIO discovery from real firmware tables

## AWEOS
- [ ] ISO/image build in CI; QEMU BIOS+UEFI boot to desktop/login
- [ ] Install flow demonstrated in VM; first-boot identity generated
- [ ] Device approval flow; AWENET client connected to a real node

## 33ID
- [ ] Checkers green in every repo CI; manifests current (not OUTDATED)
- [ ] Versioned contracts + SDK; integration tests across projects

## Release gate (all)
- [ ] Branch stacks pushed, PRs reviewed, merged only with Ararat approval
- [ ] Security audit items closed or explicitly accepted
- [ ] No fake/simulated feature presented as real anywhere
