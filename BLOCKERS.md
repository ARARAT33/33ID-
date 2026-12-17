# Blockers

Last updated: 2026-12-17 05:07 +04 (unchanged blockers)

1. **Push throughput** — push_files works but each chunk needs
   approval and takes minutes; chunks must stay <=90k (argv limit).
   AWENET restoration is 246 files / ~84k lines: many chunks.
2. **No QEMU** — cargo 1.100.1 stable+nightly installed and used
   (AWENET 744, Cellkernel 853 tests pass); boot evidence still
   impossible locally.
3. **AWENET binary files** — restoration includes icon.ico, icon.png,
   bin/windows-x86_64/awe-node.exe; text snapshot push cannot carry them.
   Awaiting Ararat's choice: push restoration without them, or wait for
   another authorized route. AWEOS awepkg.sh exec-bit fix is mode-only and
   likewise not carried by snapshot push.
4. **AWENET remote main restored** — PR #165 merged by Ararat
   2026-12-16 22:19 +04, main fb3d061 (per main-session record).
   3 binary files + workflow files excluded from that push route
   remain only in local history; local commits after c120a87 sync
   point still unpushed.
5. **AWEUI test link** — cargo check passes and module tests pass
   standalone, but the aweui test binary cannot link in this VM:
   system libinput (smithay) absent. Needs dev libs in CI image.

- 2026-12-17 WAVE-6: AWEOS linux/ checkout/build blocked pending Ararat confirmation after execution-risk check on fetched tree (fetch killed mid-download; partial tmp_pack may remain in AWEOS-sparse .git/objects/pack; verify sparse pattern on resume). No AWEOS boot evidence yet.
