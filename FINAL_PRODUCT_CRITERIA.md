# Final product criteria — what "done" actually means

A real final product is not declared; it is demonstrated. Each item needs
observed evidence (command output, CI run, boot log), recorded in
TEST_RESULTS.md / AUTONOMOUS_ACTIVITY_LOG.md.

Evidence refresh: 2026-12-17 ~11:48 +04 (Wave-15). Sources actually read
for this refresh: this file, CURRENT_STATUS.md, NEXT_ACTIONS.md,
BLOCKERS.md, AUTONOMOUS_ACTIVITY_LOG.md tail, and the sibling repo HEADs
below. Statuses: **MET** (criterion as written, with the stated scope),
**PARTIAL** (real local evidence, criterion not fully satisfied),
**UNMET**, **BLOCKED** (waiting on Ararat approval or environment).
Local evidence is never presented as CI, WAN, release, or approval.
Scores stay `null` / Not graded for all four projects — no complete
maturity audit record exists (PROJECT_REGISTRY.json, SECURITY_AUDIT.md
refresh at 161873a).

## Observed local HEADs at refresh (all stacks local, unpushed)

- AWENET `feat/curve25519-dalek-5-migration-20261217` @ ba46088
- AWEOS (checkout dir `AWEOS-sparse`)
  `feat/notification-action-buttons-20261217` @ c4f9ee8
- AWE_OS_Cellkernel `feat/ramfs-rename-syscall-20261217` @ 44a0309
  (note: Wave-14 cap-policy commit ead23a4 is on parallel branch
  `feat/cap-policy-manifest-20261217`, NOT an ancestor of this HEAD;
  Rename(21) at 44a0309 has no test count recorded in the log yet —
  last recorded count on this stack is 734/734 at 391bf20)
- 33ID- `feat/producer-integration-suite-20261217` @ b1b39c4
  (`node --test tools/*.test.mjs` re-run for this refresh: 316/316 pass,
  0 fail, 0 skipped)

## AWENET
- [ ] cargo check/test green in CI on the full stacked branch —
  **UNMET (CI)**. Local evidence only: core lib 813/813 at ba46088
  (curve25519-dalek 5.1 migration, RUSTSEC-2026-0620), node/UI suites
  green at earlier stack points (d1ab562: node 99 + cosign + 9 smoke,
  UI 77/77). Stack is unpushed; no CI verdict exists. `cargo audit`
  not installed locally.
- [x] Three real nodes: store shards, kill source, reconstruct
  remote-only — **MET, loopback scope** (7f8c46d, ancestor of HEAD):
  3 real awe-node binaries, PUT 4KiB (12 shards, confirmed_remote 24),
  node1 killed + local objects wiped, GET reconstructed exact bytes
  from >=5 peer-fetched shards, 1 passed x3 runs. No WAN claim.
- [ ] Encrypted messaging E2E in runtime; device approval enforced —
  **PARTIAL**. E2E runtime evidence is real: DM seal/open + runtime/UI
  with no plaintext fallback (ed936e6/e6e06fa, two-node smoke e2e:true),
  group sender-key E2E + prekeys (532a2ca), unified group E2E with
  e2e:false refused (dc45a1b), epoch rotation on membership change
  (fb7b485, three-node smoke). Device-approval enforcement inside the
  AWENET runtime is not evidenced (33ID checker/vectors exist; that is
  not runtime enforcement).
- [ ] Resource limits wired into admission; owner controls verified —
  **PARTIAL**. Limits/policy surfaces wired to real endpoints
  (447947b limits panel, 5e99aeb policy panel, live loopback incl.
  400-on-invalid with caps unchanged); owner-only group membership
  changes verified (fb7b485). A single end-to-end admission proof
  under owner-set caps is not recorded.
- [ ] NAT traversal demonstrated or honestly scoped out of v1 —
  **UNMET / environment-blocked**. STUN discovery, NAT classification,
  guarded punch state machine (bd84ee7) and hole-punch wired into
  connect() with honest `blocked_by_environment` status (60104d4)
  exist, but UDP is denied in this environment (EPERM): no observed
  UDP/WAN/NAT success, and v1 scoping-out has not been decided.

Also pending Ararat approval: canonical founder roster sync (blocked
before implementation in Wave-12; cert expiry/renewal landed at
d1ab562, roster sync untouched). Contribution/ONECOIN accounting is
testnet-labelled, self-signed receipts are not payout; no spendable
balance is claimed.

## AWE_OS_Cellkernel
- [ ] cargo build/test green; QEMU/OVMF boot log with plan+copy+EBS
  markers — **PARTIAL**. Local: kernel lib 734/734 at 391bf20 on this
  stack (44a0309 Rename on top, count not yet recorded), QEMU boot
  smoke 5/5 repeatedly (direct/BIOS/ISO/UEFI-fail-closed/serial
  console), first boot evidence 0d5bbff. No CI verdict (unpushed).
  Production trust root is empty and fail-closed by design; UEFI boot
  evidence uses an ephemeral test trust root only (fc3a8ea).
- [x] Control transfer to kernel entry demonstrated in emulator —
  **MET, emulator + test-trust scope** (fc3a8ea: signed KERNEL.EWI via
  OVMF, tamper rejected, kernel RUNNING + heartbeats; direct/BIOS/ISO
  paths reach RUNNING at 0d5bbff). Not a production-trust boot.
- [x] Page tables/CR3 + Ring 3 isolation test; syscalls; scheduler —
  **MET, QEMU scope**. First CPL3 execution 7028121; per-process CR3
  with supervisor-only kernel branch; spawn+argv with two CPL3
  processes scheduled interleaved, distinct CR3 (ee44267, 703/703);
  syscall ABI grown through ramfs Open/Read/Close/SpawnPath (fd3ad77),
  Seek(18), Mkdir(19), Rmdir(20), capability gating (391bf20),
  Rename(21) at HEAD 44a0309. Limits: small fixed process/file slots,
  /tmp ramfs only, no persistence; QEMU/TCG only, no hardware claim.
- [ ] ACPI/PCI/VirtIO discovery from real firmware tables —
  **PARTIAL**. Extensive host-tested validation exists (ACPI RSDP/SDT
  bounds, OVMF RSDP alignment fix, PCI CF8 backend, VirtIO PCI
  capability/BAR/MSI-X admission invariants), but discovery driven by
  real firmware tables at boot with a working VirtIO device path is
  not evidenced end-to-end.

Also pending Ararat approval: Cellkernel holder-consent producer
surface, so the 4/4 approved one-account flow still cannot complete
with real producers only (enrolled 4/4 checker-valid, approved 0).

## AWEOS
- [ ] ISO/image build in CI; QEMU BIOS+UEFI boot to desktop/login —
  **BLOCKED**. `linux/` checkout/build/boot is pending Ararat's
  explicit approval (BLOCKERS.md, Wave-6); no ISO build, no boot
  evidence, none claimed. Desktop UI evidence is host-side only
  (c4f9ee8 notification action buttons, framework 94/94, aweui 30/30,
  Armenian Xvfb screenshot — a binary the push route cannot carry).
- [ ] Install flow demonstrated in VM; first-boot identity generated —
  **PARTIAL**. First-boot identity hook exists and is shell-tested
  (identity/approval/firstboot scripts PASS, b383996 hardening);
  an install flow demonstrated in a VM has not happened (same
  `linux/` blocker).
- [ ] Device approval flow; AWENET client connected to a real node —
  **PARTIAL**. Device-identity/approval scripts hardened and tested
  locally (b383996), holder-consent surface exists (0d4de86);
  `awe-awenet-status` reports honest client/peer-registry state, but
  no AWENET client connected to a real node is evidenced (registry
  dependency map still records planned-client, no client code).

## 33ID
- [ ] Checkers green in every repo CI; manifests current (not
  OUTDATED) — **UNMET**. Local: `node --test tools/*.test.mjs`
  316/316 re-observed for this refresh; conformance-all 15 pass /
  0 fail / 6 NOT RUN (Wave-13). Other repos' CI has not run on these
  stacks (unpushed), and manifests lag HEAD (e.g. this repo's
  33id.json auditedCommit c88b678 vs HEAD b1b39c4) — OUTDATED by the
  project's own definition.
- [ ] Versioned contracts + SDK; integration tests across projects —
  **PARTIAL**. Account SDK guide + signed contract vectors (90158fa),
  cross-producer integration suite (d2d45a9, 14 tests: real manifests
  x4, invite->bundle->countersign->approve legs, tamper fail-closed,
  dashboard from real manifests), release blocks declared honestly
  (AWENET 0.1.0/testnet, AWEOS 0.1.0/dev, Cellkernel 0.2.1/dev,
  33ID- 0.1.0/dev — all unreleased, no releasedAt). No published
  versioned SDK release exists; 4/4 approved flow still blocked on
  the Cellkernel consent surface (above).

## Release gate (all)
- [ ] Branch stacks pushed, PRs reviewed, merged only with Ararat
  approval — **UNMET / BLOCKED**. Final push sync of all four stacks
  is pending Ararat approval (per-chunk approval cards; binary files
  such as AWENET icon/awe-node.exe and the AWEOS Xvfb PNG cannot ride
  the push_files route). Older PRs (33ID- #5, Cellkernel #107,
  AWEOS #92) remain open and behind; nothing here is merged.
- [ ] Security audit items closed or explicitly accepted — **UNMET**.
  SECURITY_AUDIT.md refreshed with 9 findings at 161873a; the
  curve25519-dalek item was closed locally at ba46088. Remaining
  items (incl. no production trust root, no remote approval anywhere,
  AWENET roster sync) are neither closed nor explicitly accepted.
- [ ] No fake/simulated feature presented as real anywhere —
  **PARTIAL (ongoing gate)**. Current labelling is honest where
  checked: testnet/dev/unreleased release blocks, scores null /
  Not graded, loopback/QEMU/test-trust scopes stated, unavailable
  states instead of invented data. This gate can only be finally
  judged at release; it is not marked met in advance.
