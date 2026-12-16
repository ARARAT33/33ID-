# Blockers

Last updated: 2026-12-16 17:40 +04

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
4. **AWENET remote main gutted** — d55081f deleted the tree; restoration
   (04158ff) is local. Merge to main requires explicit approval + PR.
