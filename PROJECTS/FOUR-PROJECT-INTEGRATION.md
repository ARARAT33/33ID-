# Four-project integration (exclusive mission scope)

Machine-readable source of truth: [`four-project-registry.json`](four-project-registry.json),
validated by `node tools/four-project-check.mjs` (tests:
`node --test tools/four-project-check.test.mjs`).

## Architecture and boundaries

| Project | Role | Runtime dependency on 33ID |
|---|---|---|
| 33ID- | Standards, identity interfaces, registry, governance | — |
| AWENET | Decentralized networking, resource sharing | None — standards/manifest only |
| AWEOS | Linux-based OS and user environment | None — ships `33id.json`; auth not yet implemented |
| AWE_OS_Cellkernel | Independent kernel | None — manifest/governance only |

Rules enforced by the checker: exactly these four projects; canonical
`https://github.com/ARARAT33/<name>` URLs; full audited-commit SHAs;
`runtimeDependencies: []` for every project; no score without evidence;
the AWENET gutted-main alert cannot be dropped while the audited commit is
the tree-deleting `d55081f`. AWEOS and Cellkernel are distinct projects:
their source trees are never merged, and Cellkernel is not AWEOS's kernel.

Each project carries a root `33id.json` conforming to
`SCHEMAS/project-manifest.schema.json`, with honest
implemented/simulated/planned/missing capabilities. Manifest presence is
documentation, never authentication, connectivity, or boot evidence.

## Checkpoint — 2026-12-16

All work below is on local branches, unpushed, pending GitHub App
repository-access verification. Nothing was merged.

- **AWENET** `feat/storage-pending-bounds-20261216` @ `57db13b` (stacked on
  restoration `04158ff` + ACK gate `cf4d478`): PendingShards correlation for
  download transfers, bounded pending maps (anti-flush, duplicate keeps
  first), 7 new tests, `33id.json`. Uncompiled locally (no Rust toolchain);
  CI must verify. Remote main still contains only the status doc.
- **AWEOS** `feat/33id-integration-diagnostics-20261216` @ `b68cce1`:
  fail-closed diagnostics replacing unconditional "All Systems Normal",
  `33id.json` installed into rootfs, regression test wired into
  `make test-shell` (full shell suite passing). Boot/install not verified.
- **Cellkernel** `feat/kernel-hardening-33id-20261216` @ `d81edab`: W^X and
  no-GLOBAL/HUGE enforcement in `valid_user_mapping`, 3 regression tests,
  `33id.json`. Rust tests/QEMU pending CI.
- **33ID-** `feat/four-project-integration-20261216`: this registry,
  dependency map, task queue, and checker (10/10 node tests passing with
  the ecosystem registry tests).

## Task queue (next first)

1. Verify GitHub App access; push the four branches; open PRs. Merge only
   with explicit approval — AWENET restoration first.
2. CI verdicts: AWENET fmt/check/tests, Cellkernel cargo test/clippy,
   AWEOS image + QEMU boot evidence.
3. AWENET three-node remote-only reconstruction test; CSPRNG request ID for
   `/api/storage/push`.
4. Cellkernel ELF planner into UEFI entry behind signed-image verifier;
   ExitBootServices transfer contract with OVMF evidence.
5. AWEOS 33ID device-identity client interface design (no fake login);
   AWENET client interface.
6. Cross-project conformance checks executed in each project's CI.
