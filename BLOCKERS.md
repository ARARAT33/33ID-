# Blockers

Last updated: 2026-12-16 16:15 +04

1. **GitHub contents-write 403** — `github push-files` fails with
   `403 Resource not accessible by integration` (observed twice,
   ~16:07 and 16:10). Branch creation works; file-content push does not.
   Needs Ararat: GitHub App installation must include AWEOS,
   AWE_OS_Cellkernel, AWENET, 33ID- with write access. Until then: local
   commits only, no PRs, no CI verdicts. Scheduled runs must NOT retry
   content push repeatedly (approval spam); retry once after Ararat
   confirms the permission change in chat.
2. **No Rust toolchain locally** — cargo/rustc/qemu absent; apt install
   timed out in an earlier session. AWENET/Cellkernel Rust changes are
   uncompiled; compile/test/boot evidence requires GitHub CI after push.
3. **AWENET binary files** — restoration includes icon.ico, icon.png,
   bin/windows-x86_64/awe-node.exe; text snapshot push cannot carry them.
   Awaiting Ararat's choice: push restoration without them, or wait for
   another authorized route. AWEOS awepkg.sh exec-bit fix is mode-only and
   likewise not carried by snapshot push.
4. **AWENET remote main gutted** — d55081f deleted the tree; restoration
   (04158ff) is local. Merge to main requires explicit approval + PR.
