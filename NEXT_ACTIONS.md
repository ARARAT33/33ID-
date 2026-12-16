# Next actions (queue, highest first)

Last updated: 2026-12-16 16:58 +04

1. When Ararat confirms GitHub write access: push all four branch stacks,
   open PRs (AWENET restoration first), collect CI verdicts. Never merge
   without explicit approval.
2. Cellkernel: allocate initial kernel stack in loader-owned memory and
   pass to plan_verified_transfer; execute copy_steps only after EBS
   gating is designed (copy-step derivation done @ bb8f7e0, uncompiled).
3. AWEOS: ship openssl in rootfs or port device identity to Rust;
   first-boot identity generation hook (fail-closed, local-unapproved).
4. 33ID-: wire manifest-check + four-project-check into CI workflow;
   cross-project conformance job spec for each repo.
5. AWENET: repair accounting honesty (known-peer != available shard),
   atomic manifest/ledger writes, OfflineQueue/delivery caps, HTTP
   server timeout/Content-Length/body bounds, PeerDefense/ReplayGuard
   eviction-reset fixes; three-node remote-only test (needs CI/push).
6. Cellkernel: virtio PCI capability-list parsing, RSDP length-aware
   read, GPT overlap/zero-GUID checks; post-EBS copy+stack-switch+jump
   only with signed image + OVMF proof.
7. AWEOS: verify-linux-readonly vacuous-pass fix, Makefile atomic
   finalize/clean guards, GNOME validator variant; CI image + QEMU
   boot evidence (needs push).
8. 33ID-: peer-identity adoption in AWENET/AWEOS; strict-json in
   conformance-inspect/maturity-score; refresh own 33id.json.

## Scheduled-run protocol (every ~15 min)
- Read CURRENT_STATUS.md, BLOCKERS.md, NEXT_ACTIONS.md and the goal
  checkpoint before acting. Check `git status` in all four clones; if a
  tree is dirty from another run, log that and stop (no overlap).
- Do ONE engineering slice from the queue (rotate repositories), on a
  stacked local branch, with tests actually run where tooling exists.
- Append timestamped evidence to AUTONOMOUS_ACTIVITY_LOG.md (commands,
  results, commit hash, local vs remote), update CURRENT_STATUS.md,
  COMPLETED_TASKS.md, BLOCKERS.md, NEXT_ACTIONS.md, and commit the log
  files in 33ID-.
- Report to Ararat in Armenian with evidence: changed files, commit hash,
  test command + observed output, build result, remaining blockers.
- Never fabricate activity, test passes, or push success. Idle is idle.
