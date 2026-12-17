# Next actions (queue, highest first)

Last updated: 2026-12-17 14:43 +04 — next: AWENET /api/users|sites|network-control UI, Cellkernel bios-stage1 empty-log investigation, AWEOS DND panel marker, 33ID dashboard next facet; Ararat approvals pending (linux/ boot, Cellkernel consent 4/4, AWENET roster), final push sync

1. When Ararat confirms GitHub write access: push all four branch stacks,
   open PRs (AWENET restoration first), collect CI verdicts. Never merge
   without explicit approval.
2. Cellkernel: mixed masked/IDT enable full-flow + CF8 done 05:07
   (7ba6f21, 653/653); enable x disposition matrix complete. Next:
   mixed-composition failure-path coverage (mint failure / wrong-
   vector proof mid-entry) or enable-without-clear composition;
   QEMU absent.
3. AWEOS: accounts-daemon explicit enable + validator done 05:07
   (a3642cc, validator 126/126, test-shell rc=0). Next:
   PipeWire/WirePlumber user services (systemctl --global enable)
   or UPower explicit enable + validator proof; also move
   NetworkManager negative cases after gdm3 link restore.
4. 33ID-: dashboard aggregation all-programs table + coverage meter
   done 05:38 (34a6a81, 243/243). Next: render real AWENET producer
   manifest via --aggregation; peer-identity conformance after push.
5. AWENET: site-origin hex id case forms done 05:07 (7ddd5e2,
   site_origin 3/3, bin 82/82); prefix/sibling audit clean. Next:
   remote-only recovery beyond loopback.
6. Cellkernel: post-EBS copy+stack-switch+jump only with signed
   image + OVMF proof. (RSDP, GPT, virtio caps done.)
7. AWEOS: GNOME validator variant; CI image + QEMU boot evidence
   (needs push). (Makefile atomic/clean guards done 18:10 cycle.)
8. 33ID-: peer-identity consuming in AWENET/AWEOS; dashboard/
   registry UI per final-product directive. Registry audited
   refresh done 18:19 (da0204c; heads advance each cycle).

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

## 2026-12-17 backend lane follow-ups
- AWENET: verifier settlement path for real payout; time-integral
  storage gauge; cherry-pick 230275e onto own branch if needed.
- AWEOS: wire awe-settings into awe-system-status aggregator + UI.
- 33ID-: AWENET/AWEOS producer emitting account-aggregation manifest
  from real keys, verified by account-aggregation-check.
- Cellkernel: console/serial frontend or userspace shell cell calling
  shell::execute with real snapshot; real syscall dispatch.

## Wave-2 next (2026-12-17)
1. Cellkernel: build bootable image, run under ~/workspace/qemu-local QEMU, serial capture = first boot evidence; wire console UART RX.
2. AWENET: aggregation endpoint + root persistence DONE 05:30 (c0f2ee9, e2e checker rc=0); next contribution settlement verifier.
3. AWEOS: Windows-simple desktop surfaces (start menu/files/settings UI) on real backends.
4. 33ID: AWEOS/Cellkernel account producers; dashboard account section live data.

## Wave-3 next (2026-12-17 05:49)
1. Cellkernel: provision test trust root + signed KERNEL.EWI in ESP;
   exercise segment copy/stack switch/control transfer under OVMF.
2. AWENET: enrolled remote verifier co-signing -> network_enrolled
   receipts; receipt export + standalone verify CLI.
3. AWEOS: GUI window rendering for file/settings surfaces in overlay;
   settings write path once backend gains validated write mode.
4. 33ID: cross-program enrollment exchange (AWENET+AWEOS one manifest)
   or Cellkernel producer as third; dashboard live manifests.
5. Final push sync of all branch stacks to GitHub PRs at end
   (approval cards; never merge without Ararat).

## Wave-4 note (2026-12-17 06:0x)
- AWENET receipt verify endpoint + CLI + UI export/verify done
  (d586fad). Next: enrolled remote verifier co-signing.
- 33ID dashboard multi-manifest done (28c7c9d); enrollment-exchange
  in progress by parallel run — do not duplicate.

## Wave-5 note (2026-12-17 06:11)
- AWEOS settings validated write done (2ee3362): backend set mode +
  UI --set. Next: GUI settings window toggles via set_setting;
  fix awepkg test-shell cp-ownership failure (pre-existing on
  35d382e, environmental).
- Parallel: AWENET 9d6d34d, Cellkernel fc3a8ea committed.

## Wave-5 note (2026-12-17 06:27)
- Enrollment exchange producer adoption done in AWENET/AWEOS/33ID-.
  Next: Cellkernel cellkernel-node announcement+bundle producer;
  AWENET live-node smoke of enrollment endpoints; Rust
  device-approval verification for countersign; AWEOS assemble
  surface or documented handoff. Final push sync still pending
  approval; never merge without Ararat.

## Wave-6 note (2026-12-17 06:30)
- Cellkernel serial console at boot done (e0d90f5, 678/678, QEMU
  smoke 5/5 incl. interactive). Next: instantiate process/cell
  manager at boot (real ps/cells) or keyboard input path.
- AWEOS settings GUI toggles done (1a21107, framework 38/38).
  Next: text entry for HOSTNAME/DEFAULT_USER in settings window.

## Wave-6 slice 4/4 note (2026-12-17 06:42)
- All four enrollment producers exist; 4/4 manifest checker-valid
  (vector pinned). Next: generic holder-consent surface per producer
  so 4/4 assembly needs no harness-signed consents; run AWENET
  producer inside 4/4 flow when its tree is clean; Cellkernel
  kernel-runtime identity surface. Final push sync pending approval;
  never merge without Ararat.

- WAVE-7 candidates: Cellkernel per-process CR3 + fault-kill + first ABI Write syscall; AWENET rotating prekeys/group E2E or NAT; AWEOS linux/ checkout+ISO+QEMU boot after Ararat confirmation; 33ID holder-consent surfaces + AWENET producer in 4/4 flow on clean tree.

## Wave-6 note (2026-12-17 06:40)
- AWEOS settings text entry done (662f769, framework 39/39).
  Next: file opener / start-menu search reusing WindowKey::Char.

## Wave-7 note (2026-12-17 06:51)
- AWEOS Start menu done (f3b41e0, aweui 18/18, framework 39/39):
  ToggleLauncher IPC + typed search + Enter launch on real scan.
  Next: file opener from file-manager window, panel Start button
  click target, or holder-consent surfaces (33ID/AWENET).

## Wave-7 note (2026-12-17 07:06)
- AWEOS file opener done (f3e0dee, framework 41/41): bounded
  read-only text preview, binary reported, symlink refused,
  Back/Esc to folder, F5 re-reads. Next: panel Start button
  click target, text-editor save path on preview, or
  holder-consent surfaces (33ID/AWENET). Parallel heads:
  AWENET e6e06fa messenger E2E, Cellkernel 7028121 Ring3.
  Final push sync pending approval; never merge without Ararat.

## Wave-7 note (2026-12-17 07:21)
- AWEOS desktop panel done (892e467, aweui 19/19): panel was
  never rendered; now Start/Sys buttons + real clock, clicks =
  IPC toggle actions. Next: Start-menu row click-to-launch,
  editor save path, holder-consent surfaces. Final push sync
  pending approval; never merge without Ararat.

## Wave-7 note (2026-12-17 07:43)
- AWENET holder-consent producer+endpoint+UI done (8d2a6e0, core
  8/8, node 1/1, UI 4/4, 33ID checker approved=1). Next: AWEOS and
  Cellkernel holder-consent surfaces; 4/4 approved flow with real
  producers only; final push sync pending approval; never merge
  without Ararat.

## Wave-7 note (2026-12-17 07:55)
- AWENET live-node account smoke done (63083ac, 1/1): real spawned
  node serves aggregation/invite/holder-consent, fail-closed on
  stacked consent + unknown project. Next: Cellkernel holder-consent
  surface on clean tree; 4/4 approved flow, real producers only;
  final push sync pending approval; never merge without Ararat.

## Wave-9 note (2026-12-17 08:26)
- Done: Cellkernel spawn+argv+2-process scheduling (ee44267,
  703/703, QEMU 5/5); AWENET group E2E + prekeys (532a2ca, core
  795+1, node 94/94, smoke 9/9, UI 51/51); AWEOS pointer-to-client
  + popups (afe1b3b, framework 62/62, aweui 20/20, Xvfb smoke).
- Blocked: 33ID 4/4 approved flow — child lane stopped by system
  execution-risk flag, needs Ararat's plain confirmation to edit
  Cellkernel cellkernel-identity.py consent surface + dashboard.
- Next: Cellkernel slot allocator/reuse/wait + blocked Yield;
  AWENET integrate parallel group-E2E implementations (532a2ca vs
  worktree 66a5125), epoch rotation on membership change, prekey
  replenishment; AWEOS cursor rendering + reactive popup, boot
  still awaiting linux/ approval; final push sync pending Ararat
  approval per chunk; never merge without Ararat.

## Wave-9 note (2026-12-17 08:36)
- AWEOS software cursor done (66bb613, aweui 21/21): named/hidden/
  client-surface cursors rendered, shell arrow over chrome.
  Next: reactive popup re-constrain on parent move/resize;
  Cellkernel slot reuse/wait; AWENET prekey replenishment;
  4/4 approved flow still needs Ararat confirmation; final push
  sync pending approval, never merge without Ararat.

## Wave-9 note (2026-12-17 08:51)
- AWENET prekey replenishment done (a94e5b1, node 96/96, UI 52/52,
  live loopback 20->25): replenish endpoint + auto top-up at <=5 +
  UI button/LOW warning, no signed rotation. Next: Cellkernel slot
  reuse/wait; AWEOS reactive popup re-constrain; 4/4 approved flow
  needs Ararat confirmation; final push sync pending approval.

## Wave-10 note (2026-12-17 09:00)
- 33ID account SDK + vectors done (90158fa, tools 285/285, vectors
  runner 20/20): IDENTITY/ACCOUNT-SDK.md + signed
  account-contract-vectors.json (3-program flow approved 0->3, 15
  signed negative cases) + conformance-all job. Next: producers adopt
  SDK checklist (real-output vectors per program); 4/4 approved flow
  still needs Ararat confirmation (Cellkernel consent surface);
  final push sync pending approval; never merge without Ararat.

## Cycle note (2026-12-17 09:27)
- AWENET topology panel now real-endpoint (977654e, UI 60/60, live
  loopback verified). Next UI gaps with existing routes:
  /api/resources/limits, /api/identity/peers (+export/sync),
  /api/policy. Cellkernel ramfs in progress (parallel, dirty).
  4/4 approved flow needs Ararat confirmation; final push sync
  pending approval; never merge without Ararat.

## Cycle note (2026-12-17 09:39)
- Cellkernel shell ls/cat on real ramfs done (5767bb9, kernel
  717/717); syscalls listing refreshed. Next: shell spawn-by-path
  command, AWENET limits/peers UI surfaces. AWEOS dirty (parallel
  i18n slice). Final push sync pending approval; never merge
  without Ararat.

## Wave-11 note (2026-12-17 09:42)
- Next: Cellkernel writable ramfs or stat/readdir + capability
  gating; AWENET canonical founder roster sync + cert expiry;
  AWEOS live Xvfb hy/150%/high-contrast screenshot, D-Bus
  notifications; AWENET/AWEOS/Cellkernel adopt release blocks +
  CHANGELOGs (AWENET testnet, others dev), maturity audit
  records for non-null scores. AWEOS linux/ checkout/build/boot
  and Cellkernel consent producer await Ararat confirmation.
  Final push sync pending approval; never merge without Ararat.

## Cycle note (2026-12-17 09:57)
- AWENET limits + identity-peers UI done (447947b, fbb27d1, UI
  69/69, live loopback). Remaining UI gap with existing route:
  /api/policy (read-only surface). Cellkernel writable ramfs in
  progress (parallel, dirty). 4/4 approved flow + AWEOS linux/
  boot need Ararat confirmation; final push sync pending approval;
  never merge without Ararat.

## Cycle note (2026-12-17 10:11)
- AWENET /api/policy UI done (5e99aeb, UI 74/74, live loopback);
  last existing-route UI gap closed. Finding: stream id 200 shared
  by storage + ONECOIN consensus (duplicate in allowed_streams);
  UI dedupes/labels, renumber needs protocol decision. Next:
  AWENET founder roster sync + cert expiry; AWEOS Xvfb hy
  screenshot, D-Bus notifications; Cellkernel writable ramfs
  (parallel, dirty). 4/4 approved flow + AWEOS linux/ boot need
  Ararat confirmation; final push sync pending approval;
  never merge without Ararat.

## Cycle note (2026-12-17 10:31)
- Cellkernel Seek(18) done (5eaf428, 725/725, QEMU smoke 5/5);
  AWENET identity peers export/import UI done (82d6cbe, UI 77/77,
  live loopback). Next: Cellkernel mkdir/capability gating or
  shell write surface; AWENET founder roster sync (approval),
  stream-200 decision; AWEOS Xvfb hy/D-Bus, linux/ boot + 4/4
  approved flow await Ararat; final push sync pending approval.

## Cycle note (2026-12-17 10:32)
- Cellkernel Mkdir(19) done (6628c5e, 726/726, QEMU smoke 5/5).
  Next: Cellkernel Rmdir (empty-only) or capability gating;
  AWENET founder roster sync (approval), stream-200 decision;
  AWEOS Xvfb hy/D-Bus, linux/ boot + 4/4 approved flow await
  Ararat; final push sync pending approval; never merge.

## Cycle note (2026-12-17 11:01)
- Done: Cellkernel Rmdir(20) (73c79ac, 729/729, QEMU 5/5); AWEOS
  system monitor /proc backend+window+CLI (6a38233, framework
  79/79, test-shell rc=0); 33ID dashboard --manifests sibling
  release blocks (ea9b0dc, 302/302).
- Next: Cellkernel shell mkdir command (same request pattern);
  AWENET founder roster sync (approval), stream-200 decision;
  AWEOS Xvfb hy screenshot/D-Bus; linux/ boot + 4/4 approved flow
  await Ararat; final push sync pending approval; never merge.

## Wave-13 security audit refresh (2026-12-17)
- SECURITY_AUDIT.md refreshed with evidence (302/302, conformance 15 pass/6 NOT RUN); scores remain null/Not graded. Next tied actions: AWENET curve25519-dalek migration, messenger E2E evidence/doc fix, audited-commit refresh at push sync, conformance-all with real inputs.

## Wave-14 (2026-12-17)
- Done: Cellkernel cap policy manifest (740/740, smoke 5/5); AWENET dalek
  5.1 migration (core 813/813); AWEOS notification action buttons + hy
  Xvfb screenshot (94/94, 30/30); 33ID producer integration suite (316/316).
- Next: cap-policy manifest integrity; cargo audit CI; toast actions;
  AWENET-invite integration leg. Pending Ararat: linux/ boot, Cellkernel
  consent, AWENET roster, final push sync (approval cards; note AWEOS
  evidence PNG binary cannot ride push_files route).

## Cycle note (2026-12-17 11:50)
- Done: Cellkernel Rename(21) 44a0309 (737/737, QEMU 5/5);
  AWENET verifier-renew UI 6a03331 (UI 85/85 re-run by parent).
- Divergent branches to stack at push sync: Cellkernel
  rename vs cap-policy ead23a4; AWENET renew-ui vs dalek ba46088.
- Next: cap-policy manifest integrity; cargo audit CI; toast
  actions; AWENET-invite leg. Pending Ararat: linux/ boot,
  Cellkernel consent, AWENET roster, final push sync; never merge.

## Cycle note (2026-12-17 12:06)
- Done: AWENET dalek+renew stack bba9170; AWEOS toast 8efd59e;
  33ID AWENET-invite leg 3d3a783; Cellkernel cap-policy integrity
  parallel-landed 2942c25 (verify its tests next cycle).
- Next: verify Cellkernel 2942c25 tests+QEMU; AWENET cargo audit CI
  + rand upgrade; AWEOS toast Xvfb evidence; 33ID freshness check
  widening for awe-node binary. Pending Ararat: linux/ boot,
  Cellkernel consent, AWENET roster, final push sync; never merge.

## Cycle note (2026-12-17 12:36)
- Done: AWENET storage-health UI 4ef558c (91/91); Cellkernel shell
  touch/rm 018fb20 (748/748, QEMU 5/5); AWEOS launcher desktop-entry
  c9d5878 (98/98+47/47); 33ID excludedArtifacts 4a49458 (322/322).
- Next: Cellkernel shell cp or echo-write; AWEOS audit gap 3 panel
  clock local time or gap 4 file-manager ops; AWENET next unsurfaced
  endpoint (e.g. /api/resources/admit UI or admin users read-only);
  33ID mark binaries resolved only after binary-capable push route.
  Pending Ararat: linux/ boot, Cellkernel consent, AWENET roster,
  final push sync; never merge without Ararat.

## Cycle note (2026-12-17 13:27)
- Done: AWENET verifier-net UI 8b47854; Cellkernel cp 6d8fb1a +
  BIOS staging guard fa51c85 (~29KiB headroom, chunked stage1
  loader needed when exceeded); AWEOS panel clock 96d52d4; 33ID
  freshness filter e53a491.
- Next: verify parallel AWENET 1c7f172 testnet transfer; Cellkernel
  echo> redirect or cp syscall for CPL3; AWEOS gap 3 indicators
  (battery/network/sound) + fix dishonest widget defaults; AWENET
  /api/storefront/network UI. Pending Ararat: linux/ boot,
  Cellkernel consent, AWENET roster, final push sync; never merge.

## Cycle note (2026-12-17 13:42)
- Done: AWENET storefront-network UI 15e5716; Cellkernel echo
  redirect dcbd420; AWEOS panel indicators 564d27e; 33ID language
  filter 5dd6798.
- Next: Cellkernel `>>` append or CPL3 copy syscall; AWENET cross-node
  order path design (backend absent) or next unsurfaced endpoint;
  AWEOS brightness/tray/indicator toggles; 33ID registry evidence
  lists are all empty (data gap). Pending Ararat: linux/ boot,
  Cellkernel consent, AWENET roster, final push sync; never merge.

## Cycle note (2026-12-17 14:01)
- Done: Cellkernel `>>` append 4759c08; AWENET prekey-bundle UI
  03c0782; AWEOS indicator popups 89e368c; 33ID registry evidence
  75dd086.
- Next: AWENET parallel transfer-delivery dirty slice - let its
  owner commit, then verify; Cellkernel CPL3 copy/append syscall
  or shell mv; AWEOS Wi-Fi/Bluetooth toggles + tray (audit gap 3);
  33ID evidence for remaining 43 only with real proof. Pending
  Ararat: linux/ boot, Cellkernel consent, AWENET roster, final
  push sync; never merge without Ararat.

## 2026-12-17 14:24 cycle note
- Cellkernel: investigate bios-stage1 empty serial log (2 runs;
  UEFI flake separate) - own slice, do not claim 5/5 until fixed.
- AWENET: live-node verify of transfer-verify panel; curve25519
  migration still queued. AWEOS: Wi-Fi/Bluetooth toggles, tray.
  33ID: browser check of dashboard filters.

## 2026-12-17 15:05 cycle note
- Done: AWENET users UI 4d2b25c; Cellkernel bios-stage1 fix
  a76f8a8 (QEMU 5/5 restored); AWEOS DND marker 877792a5;
  33ID branch facet 59dd96f.
- Next: AWENET live verify / curve25519 migration; Cellkernel
  shell mv / CPL3 copy, stage2 (8B MBR headroom); AWEOS
  Wi-Fi/Bluetooth toggles + tray; 33ID browser check filters.
  Pending Ararat: linux/ boot, consent 4/4, founder roster,
  final push sync; never merge without Ararat.
