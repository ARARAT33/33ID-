# Security audit (living, evidence-based)

Refresh: 2026-12-17 (wave-13), base commit `b5f7b16` on
`feat/dashboard-sibling-manifests-20261217`. This is a local evidence
refresh, not an independent/external audit and not a maturity audit
record. Scores stay `null` / grade "Not graded" for all four projects:
no complete audit record meeting `tools/maturity-score.mjs` criteria
was supplied or exists in this repo, so no score is invented here.

## Evidence actually run / observed in this refresh

- `node --test tools/*.test.mjs` → 302 tests, 302 pass, 0 fail.
- `node tools/conformance-all.mjs` → exit 0; 15 passed, 0 failed,
  6 NOT RUN (device-approval, peer-identity, peer-identity-set,
  peer-identity-peers, peer-gossip, maturity-score — each needs a
  supplied input file; NOT RUN is never counted as passed).
  Included passes: registry, four-project (no runtime coupling),
  registry-cross-check (no claim ahead of audit), manifest,
  release-check, dashboard-freshness, schemas strict-JSON,
  peer-gossip/device-approval/peer-identity/account-contract
  checked-in vectors, tools tests, identity-core (9/9), awe-core-web
  (7/7).
- Sibling manifests read read-only at local HEADs observed then:
  AWENET `82d6cbe` (release testnet 0.1.0, identity not-implemented,
  score null), AWEOS `6a38233` in `AWEOS-sparse` (dev 0.1.0, identity
  not-implemented, score null), AWE_OS_Cellkernel `73c79ac`
  (dev 0.2.1, identity partial — host-side producer only, score
  null), 33ID- `b5f7b16` (dev 0.1.0, identity partial, score null).
  All four declare `paidServices:false`, `backendRequired:false`.
  Parallel waves may advance these HEADs after this refresh.
- Tracked-file scan in 33ID-: no tracked `*.pem`/`*.key`/`id_rsa*`/
  `.env`/`credentials*`/`secret*` names, and no
  `BEGIN ... PRIVATE KEY` text found. This is a name/text scan only,
  not a full secret-scanning tool run.
- Dashboard: `grep` for `innerHTML|eval(|document.write|fetch(` in
  `dashboard/index.html` and `tools/build-dashboard.mjs` found only
  comments stating rendering uses `textContent` (never innerHTML).

## Findings

| # | Severity | Status | Finding and evidence |
|---|---|---|---|
| 1 | High | open | AWENET dependency advisory: `curve25519-dalek 4.1.3` still pinned in AWENET `Cargo.lock` (observed this refresh); AWENET docs (`docs/AI-DEVELOPMENT-LOG-2026-12-16.md`, `docs/PRODUCT-READINESS-GATES.md`) record RUSTSEC-2026-0620, patched line >=5.1.0, plus stale lockfile (`cargo test --locked` fails). Fix needs dependency/API migration in AWENET, not a 33ID- change. |
| 2 | Medium | open | AWENET messenger route E2E: AWENET `docs/ROADMAP.md` still states `/api/messenger/send` sends plaintext message JSON inside node-to-node transport encryption and core E2E envelope is not wired into that route. Any newer E2E work must update that doc with evidence before this closes. |
| 3 | Medium | open | No production trust root / remote approval anywhere: Cellkernel `PROJECT_STATUS.md` states production trust store empty and UEFI path fails closed without `KERNEL.EWI`; 33ID contracts cap status at `local-unapproved` / `approved-local-only` / `holder-approved-local-only` (`tools/peer-identity-check.mjs`, `tools/device-approval-check.mjs`, `tools/account-aggregation-check.mjs`). Honest fail-closed behavior, but no production signed-boot or third-party approval claim is supportable yet. |
| 4 | Medium | accepted | Local-only identity semantics: account aggregation proves key possession + two-sided link consent; holder consent (`tools/account-holder-consent.mjs`, never sees a private key, signer callback / external payload) is the only path to approved > 0 and only as holder-approved-local-only. Accepted by design; risk is misreading it as authentication — checkers reject approval/authentication claims and unsigned/forged/expired/duplicate/unknown-field records. |
| 5 | Low | open | Manifest/registry lag: 33ID- `33id.json` still cites `auditedCommit c88b678...` and "80/80" tool tests while 302/302 were observed at `b5f7b16`; sibling manifests likewise audit 2026-12-16 commits behind local HEADs. Cross-check permits lagging, never claiming ahead, so this is staleness, not a false claim — refresh audited commits at final push sync. |
| 6 | Low | open | Conformance inputs not exercised on real records this refresh: 6 conformance-all jobs NOT RUN (see above); checked-in vectors pass but explicitly do not substitute for real supplied announcements/grants/gossip/audit records. |
| 7 | Low | accepted | Strict-JSON parser hardening verified by probe: `__proto__` keys become ordinary own keys (no prototype pollution), duplicate keys rejected, 100k-deep nesting returns an error instead of crashing the checker (`tools/strict-json.mjs`). No defect found; no code change made in this refresh. |
| 8 | Info | closed | Release honesty: `tools/release-check.mjs` fail-closed rules pass for this repo (dev, unreleased, no fake date); stable would require >=1.0.0, releasedAt, and matching dated changelog entry; testnet must carry its honesty label. No project claims stable. |
| 9 | Info | closed | No paid/backend coupling: all four manifests declare no paid services and no required backend; four-project check passes with standards-only, non-runtime dependency edges (`PROJECT_REGISTRY.json`). |

## Limits

- Local, self-performed refresh only; no external auditor, no CI
  verdicts collected (work is local/unpushed), no live-network, WAN,
  or hardware testing, and sibling code was read, not re-audited
  line-by-line or re-tested in this slice.
- Previous one-paragraph claims about AWENET ACKs/placement,
  Cellkernel W^X/transfer-plan, and AWEOS key permissions were not
  re-verified in this refresh and are therefore not restated as
  current findings; they remain in git history of this file.
- Next: AWENET dalek migration + lockfile refresh; messenger E2E
  evidence or doc correction; audited-commit refresh at push sync;
  run conformance-all with real supplied inputs; only then consider
  a full maturity audit record (scores remain null until then).
