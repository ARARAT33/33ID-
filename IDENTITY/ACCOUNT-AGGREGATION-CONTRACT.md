# 33ID One-Account Aggregation Contract v1

Developer guide: `ACCOUNT-SDK.md` (how a program enrolls, the
invite/bundle/countersign/consent flow with library + CLI usage,
checker usage, common rejections, conformance vectors). This document
remains the normative contract.

**Status:** Versioned contract (v1) with reference checker and signed
conformance fixture, added 2026-12-17 (local branch, not yet
pushed/merged). AWENET is the first producer (2026-12-17, AWENET
commit `9f32b8b`): `core::account_aggregation` builds the manifest
with real Ed25519 keys, enrolling its peer identity under an account
root with AWEOS/Cellkernel/33ID- honestly missing, and its emitted
manifest passes this checker (`approved: 0`). AWEOS is the second
producer (2026-12-17, AWEOS local commit `dea4165`):
`awe-device-identity account-manifest` enrolls the real local device
identity under a locally persisted account root key (0600, created
on first use, corrupt/half-present root fails closed and is never
silently reminted), with AWENET/Cellkernel/33ID- honestly missing;
its emitted manifest passes this checker (`approved: 0`) and is
pinned as `SCHEMAS/test-vectors/account-aggregation-aweos-vector.json`.
Cross-program enrollment exchange v1 (below) closes the
one-program-per-manifest gap: AWENET + AWEOS are enrolled in **one**
manifest in `SCHEMAS/test-vectors/account-enrollment-exchange-vectors.json`
(invite signed with AWENET core producer logic, AWEOS announcement
emitted verbatim by the real AWEOS producer and its device key's
bundle consent, account-root countersignature; checker
`approved: 0`, Cellkernel/33ID- honestly missing). Producer-side
adoption landed 2026-12-17 (wave 5, local commits, not yet
pushed/merged): AWENET core invite/bundle/countersign
(`core::account_aggregation`, AWENET `0d5b341`) exposed as
`POST /api/account/enrollment/invite|bundle|assemble` with a
desktop one-account panel flow (AWENET `cb75c32`); AWEOS
`awe-device-identity enrollment-invite|enrollment-bundle` (AWEOS
`4327311`, shell/openssl verification — duplicate/unknown JSON keys
and canonical-base64url padding remain checker-side rejections);
and this repository's own governance producer
`tools/governance-identity.mjs` (local operator governance +
account-root keys, 0600, operator-chosen state dir;
init/announce/account-manifest/invite/bundle/assemble), so `33ID-`
can enroll as `33id-governance` — key possession only, granting no
governance authority. A live AWEOS-announce → 33ID-invite →
AWEOS-bundle → 33ID-assemble run produced a checker-valid manifest
enrolling AWEOS + 33ID- in one manifest (`approved: 0`, AWENET and
Cellkernel honestly missing), and the AWENET core example harness
produces a checker-valid AWENET + AWEOS manifest the same way.
Cellkernel is the fourth producer (2026-12-17, Cellkernel local
commit `419615d`): host-side `scripts/cellkernel-identity.py`
(init/show/announce/account-manifest/invite/bundle/assemble, real
Ed25519 node + account-root keys 0600 in an operator state dir,
fail-closed, stdlib-only) enrolls `AWE_OS_Cellkernel`/
`cellkernel-node`; the kernel itself gains no 33ID runtime
dependency. With all four producers present, one manifest now
enrolls **all four programs**:
`SCHEMAS/test-vectors/account-aggregation-four-program-vector.json`
(governance invite → real Cellkernel bundle + AWENET/AWEOS/33ID-
holder enrollments → account-root countersign; checker rc=0,
`missingProjects: []`, `approved: 0`; see the vector description
for exact provenance, including which consents were harness-signed).
Holder consent / approval v1 (below) adds the one approval path:
the account holder (root key) signs an explicit
`approve-enrollments-local-only` statement bound by digest to one
exact manifest, embedded as `holderConsent`; only then may a
checker-valid manifest report `approved > 0`
(`holder-approved-local-only`, fixture
`SCHEMAS/test-vectors/account-holder-consent-vector.json`,
approved 4, authenticated still false). Producer-side consent
adoption landed 2026-12-17 (wave 8, local commits, not yet
pushed/merged): AWENET `approve_account_manifest` +
`POST /api/account/holder-consent` (AWENET `8d2a6e0`, fully
re-verifies its own manifest before signing) and AWEOS
`awe-device-identity account-manifest --holder-consent
[--consent-ttl-sec N]` (AWEOS `0d4de86`, root-signed consent
embedded at emission); real producer output from both passes this
checker with `approved` reflecting only the valid consent
(AWENET/AWEOS single-enrollment manifests: approved 1,
authenticated false), and transplanted consent fails closed. The
dashboard renders per-program state (not enrolled / enrolled — not
holder-approved / holder-approved-local-only) from the checker
summary only.
No live account service exists yet — this contract pins
the record and the verification rules so producers and consumers can
be built against it without inventing incompatible shapes. 33ID
remains the standards/checker center, never a runtime dependency:
producers expose the manifest, consumers re-verify it themselves.

## Purpose

One account, all programs. A single **account root identity** (same
derivation as every 33ID identity: `33id:ed25519:` +
base64url(SHA-256(raw Ed25519 public key))) is linked to one
**enrollment** per program — `AWENET`/`awenet-peer`,
`AWEOS`/`aweos-device`, `AWE_OS_Cellkernel`/`cellkernel-node`,
`33ID-`/`33id-governance` (the peer-identity contract's fixed pairs).
Each enrollment embeds that program identity's full signed
peer-identity announcement (`PEER-IDENTITY-CONTRACT.md`); an AWEOS
device enrollment may additionally embed its device-approval
request/grant records (`DEVICE-APPROVAL-CONTRACT.md`). Programs not
yet enrolled are honestly absent and reported as missing — never
rendered as enrolled, approved, or signed in.

## Semantics (fail-closed)

- Status is always **`linked-local-only`**. Aggregation proves key
  possession and mutual consent to link only. It is **not** approval
  and **not** account authentication; any other status (`approved`,
  `authenticated`, even `approved-local-only`) is invalid. A
  device-approval grant inside an enrollment stays
  `approved-local-only`, a separate local record that never upgrades
  the account. Honest accounting: a valid manifest **without** a
  holder consent (below) always reports `approved: 0`,
  `authenticated: false`; with a checker-valid holder consent it
  reports `approved` = the enrolled-project count and
  `holder-approved-local-only`, and `authenticated` stays `false`.
- **Two-sided signing, so nobody can claim someone else's identity:**
  the account root key signs the exact enrollment list, AND each
  enrollment key signs a link consent naming the account. Copying
  another account's enrollments under a new root fails consent
  verification; listing an identity whose key never consented fails
  the same way. Unsigned manifests and unsigned enrollments fail
  closed.
- 1–4 enrollments, **one per project**, in canonical project order
  (`AWENET`, `AWEOS`, `AWE_OS_Cellkernel`, `33ID-`). Unknown projects
  (outside the four-project mission scope), duplicate enrollments,
  and out-of-order lists are rejected. The same key enrolled in
  *different* projects is the intended interop case and is allowed.
- Every embedded record is re-verified in full (announcement
  signature/derivation/TTL/`local-unapproved`; device-approval
  request/grant signatures, binding, `pending-local` /
  `approved-local-only`) and must match the enrollment's
  `project`/`subjectKind`/`identityId`/`publicKey` exactly.
  Summary-only enrollments (identity fields without the signed
  announcement) are non-conforming. `deviceApproval` is valid only
  on an AWEOS enrollment.
- TTL ≤ 7 days; expiry (or a future `issuedAt`) unlinks everything.
  The manifest must not outlive any embedded announcement, request,
  or grant, and cannot link a future-dated announcement. Nonces are
  single-use across the manifest (manifest nonce + announcement
  nonces). Closed object at every level: unknown fields (e.g. an
  `approvedCount` claim) are rejected; the optional unsigned `note`
  must be exactly the canonical linked-local-only disclaimer. All
  base64url fields must be canonical (padding bits zero); epoch
  seconds must lie in `0..253402300799` and out-of-range values are
  rejected, never crash a checker.

## Record and canonical signed payloads

Schema: `SCHEMAS/account-aggregation.schema.json`
(`kind: 33id-account-aggregation`).

Link consent (UTF-8, `\n`-joined, Ed25519 by the **enrollment** key):
`33id-account-link-v1`, accountId, project, identityId, manifest
nonce, issuedAtEpoch, expiresAtEpoch.

Account signature (UTF-8, `\n`-joined, Ed25519 by the **account root**
key): `33id-account-aggregation-v1`, accountId, status, nonce,
issuedAtEpoch, expiresAtEpoch, then one `|`-joined line per
enrollment in canonical order: project, subjectKind, identityId,
publicKey, announcement nonce, announcement capabilities (`,`-joined),
announcement expiresAtEpoch, device-approval request binding
(`challenge:scope:expiresAtEpoch` or `-`), grant binding (same shape
or `-`), linkSignature. Binding the announcement nonce/capabilities
and the approval challenge/scope means a relay cannot swap in a
different announcement or grant after signing.

## Cross-program enrollment exchange v1

Each producer above enrolls only its own program, because no program
holds another program's enrollment key, and the account root key must
never leave its holder. Two single-program manifests therefore can
**not** be merged by copying enrollments: every link consent binds
its own account, manifest nonce, and validity window, so a copied
enrollment fails consent verification under any other manifest (the
anti-claiming property working as intended). Adding a second program
is a re-consent exchange in three steps; the manifest format and
checker above are unchanged.

1. **Invite** (`kind: 33id-account-enrollment-invite`, schema
   `SCHEMAS/account-enrollment-invite.schema.json`): the account
   holder signs an invite naming the account, the invited
   project/subjectKind, and the exact nonce + validity window the
   finished manifest will carry. Invite payload (UTF-8, `\n`-joined,
   Ed25519 by the **account root** key): `33id-enrollment-invite-v1`,
   accountId, project, subjectKind, nonce, issuedAtEpoch,
   expiresAtEpoch. The nonce becomes the manifest nonce and is
   **single-use**: the holder must never issue two invites with the
   same nonce (for any project), or a bundle could be replayed into
   a manifest the enrollment key never saw. An invite enrolls
   nothing by itself and claims nothing: status is always
   `linked-local-only`.
2. **Bundle** (`kind: 33id-account-enrollment-bundle`, schema
   `SCHEMAS/account-enrollment-bundle.schema.json`): the invited
   program first verifies the invite in full (root signature,
   derivation, project/subject pairing, TTL ≤ 7 days, not expired,
   closed object, canonical note) and refuses — signing nothing —
   for an unsigned, forged, expired, or wrong-project invite. It
   then returns its full enrollment object (signed announcement plus
   link consent over the v1 `33id-account-link-v1` payload for the
   invite account/nonce/window, signed by **its own** enrollment
   key), bound to the invite by
   accountId/project/subjectKind/inviteNonce/window. The announcement
   must cover the whole invite window — issued no later than the
   invite opens, expiring no earlier than it closes — because the
   finished manifest may neither link a future announcement nor
   outlive one; otherwise the program re-announces and the holder
   issues a fresh invite (new nonce). `deviceApproval` remains valid
   only on an AWEOS enrollment.
3. **Assemble/countersign**: the holder re-validates invite + bundle
   (binding, announcement re-verification, consent signature,
   expiry — tampered, missing, or expired second enrollments fail
   closed here, before any countersignature), adds its own
   enrollment(s) re-consented for the same account/nonce/window,
   sorts into canonical project order (duplicate project, including
   a holder enrollment for the invited project, is rejected), signs
   the v1 account-aggregation payload with the root key, and emits
   the manifest only if the full checker above passes it. Programs
   that never consented stay honestly missing; the result still
   reports `approved: 0`, `authenticated: false`.

Reference implementation: `tools/account-enrollment-exchange.mjs`
(library signer callbacks so each program signs inside its own key
store — the tool never sees a private key — plus CLI `check-invite`,
`check-bundle`, `assemble-payload` printing the exact bytes the root
key must sign, and `assemble --signature` attaching an externally
produced countersignature and emitting only a checker-valid
manifest). `SCHEMAS/test-vectors/account-enrollment-exchange-vectors.json`
pins a real AWENET + AWEOS exchange (provenance in its description;
throwaway keys discarded), and
`tools/account-enrollment-exchange.test.mjs` covers the fixture plus
expired invite/bundle, tampered/missing second enrollment, bundle
answering a different invite, forged invite/status, wrong-project
and under-covering announcements, duplicate assembly, and a
non-root countersignature. Repeating the exchange per additional
program (fresh invite nonce each time, holder re-consenting its
existing enrollments for the new window) is how a third and fourth
program join; no step ever upgrades `linked-local-only`.

## Holder consent / approval v1

Linking alone never approves anything (above). The one approval
path is an explicit statement by the **account holder** — the
account root key itself — approving exactly the enrollments of
exactly one manifest, embedded in that manifest as the optional
`holderConsent` record (`kind: 33id-account-holder-consent`, schema
in `SCHEMAS/account-aggregation.schema.json`). Manifests without it
are unchanged v1 manifests and report `approved: 0`; older checkers
reject the unknown field fail-closed rather than silently ignoring
an approval they cannot verify.

- **Scope/status are fixed:** `scope:
  approve-enrollments-local-only`, `status:
  holder-approved-local-only`. Any other scope/status (`approved`,
  `approved-local-only`, a remote/governance claim) is invalid.
  This is the holder approving **their own** enrollments for local
  use — the step that lets a program/dashboard treat the linked
  enrollments as the holder's approved set. It is **not**
  third-party or governance approval (nobody else vouches for the
  account; anyone holding a root key can approve their own
  manifest, which is precisely why it must never be presented as
  external trust), **not** identity verification, and **not**
  authentication (`authenticated: false` always). Status of the
  manifest itself stays `linked-local-only`.
- **Manifest binding:** `manifestDigest` is base64url(SHA-256(
  `33id-account-aggregation-manifest-v1` + the canonical
  account-aggregation payload + the manifest `signature`,
  `\n`-joined); the consent record and unsigned note are excluded
  (including them would be circular). `manifestNonce` must equal
  the manifest nonce and `accountId`/`accountPublicKey` must equal
  the manifest account, so a consent transplanted onto another
  manifest — even another manifest of the same account — or any
  post-consent enrollment swap fails digest verification.
- **All-or-nothing:** `approvedProjects` must be exactly the
  enrolled projects in canonical order. Partial approval, approving
  a missing project, or extra projects fail closed; `approved`
  therefore counts enrolled-and-holder-approved projects, and
  missing projects remain not enrolled and not approved.
- **Window:** the consent carries its own single-use nonce (distinct
  from the manifest and announcement nonces) and validity window:
  issued no earlier than the manifest, expiring no later than the
  manifest (approval never outlives what it approves), TTL ≤ 7
  days. An expired or not-yet-valid consent makes the whole
  manifest check fail closed — consumers must not render an
  approved state from it (strip the consent and the plain manifest
  is again `approved: 0`). Revocation is by expiry or by not
  presenting the consent; there is no remote approval service and
  no revocation list in v1, so short consent TTLs are the control.
- **Signed payload** (UTF-8, `\n`-joined, Ed25519 by the **account
  root** key): `33id-account-holder-consent-v1`, accountId, scope,
  status, manifestNonce, manifestDigest, approvedProjects
  (`,`-joined), nonce, issuedAtEpoch, expiresAtEpoch. The unsigned
  notes are canonical disclaimers (consent note, and the manifest
  note switches to the holder-approved wording — the plain note's
  "no party has approved" would be false); free text fails closed.
  Closed object: unknown fields (e.g. `approvedBy`) are rejected.

Producer tooling: `tools/account-holder-consent.mjs` (library
`buildHolderConsent`/`attachHolderConsent`/`approveManifest` with a
signer callback so the root key never leaves its holder, plus CLI
`payload` printing the exact bytes to sign, `attach` emitting only
a checker-valid approved manifest, and `check`). It refuses to
approve an invalid/expired manifest, to stack a second consent, or
to issue a consent outliving the manifest. This repository's
governance producer exposes it as
`tools/governance-identity.mjs approve --manifest manifest.json`,
refusing any manifest not issued by the local account root; other
programs adopt the same record with their own root-key store.
`SCHEMAS/test-vectors/account-holder-consent-vector.json` pins a
genuinely signed four-program manifest + consent (throwaway keys
discarded; approved 4 at `nowEpoch`), and
`tools/account-holder-consent.test.mjs` covers the fixture plus
forged/non-root signature, expired/future consent, transplant and
post-consent tampering, scope/status upgrade, partial approval,
window/nonce violations, producer refusals, the governance
producer, and the CLI payload→sign→attach round trip. The dashboard
renders `approved > 0` / holder-approved coverage only from a
checker-valid consent; a forged or expired consent refuses the
build.

## Endpoint contract (producer/consumer)

A program or dashboard backend that holds a manifest exposes it
verbatim so consumers can re-verify instead of trusting a summary:

```
GET /api/account/aggregation
→ 200, body is exactly one account-aggregation manifest v1 object
→ 404 when no manifest exists (honest absence; never a fabricated
  empty or partial account)
```

Rules: the response is the manifest itself — no envelope, no
`approvedCount`, no summary fields a relay could upgrade; an
embedded `holderConsent` travels inside the manifest and is
re-verified with it. Consumers
MUST run the full validation below (or an equivalent fail-closed
implementation) before displaying linkage, MUST show missing
projects as not enrolled, MUST NOT present `linked-local-only`
as approval, authentication, or a signed-in session, and MUST show
an approved state only for a checker-valid, unexpired
`holderConsent`, labelled `holder-approved-local-only` (never as
third-party approval or authentication). There is no
central account server in this contract: each holder serves its own
manifest locally (local-first, no paid backend), and 33ID is not in
the runtime path.

## Conformance

`tools/account-aggregation-check.mjs <manifest.json> [--now-epoch N]`
validates structure, project/subject pairing, duplicate/unknown
enrollments, TTL/expiry, identity derivation, both signature sides,
and all embedded records with no dependencies (Node ≥ 20), parsing
strictly (duplicate keys rejected). On success it prints the honest
summary JSON (`enrolledProjects`, `missingProjects`, `approved`
— 0 without a holder consent, the enrolled count with a valid one —
`holderApproval`, `authenticated: false`). `SCHEMAS/test-vectors/account-aggregation-vectors.json`
holds a genuinely signed manifest from three throwaway keys (account
root, AWENET peer, AWEOS device with request+grant; private keys
discarded) evaluated at its `nowEpoch`, with Cellkernel and 33ID-
honestly missing. `tools/account-aggregation-check.test.mjs` covers
the fixture plus fail-closed cases: unknown project, duplicate and
out-of-order enrollments, unsigned manifest/consent, forged
approval status, post-signing tampering, claiming another account's
enrollment, summary-only enrollment, identity mismatch,
deviceApproval on a non-AWEOS enrollment, unknown claims, free-text
note, manifest outliving its announcement, and a fresh-key
four-project round trip. Passing the checker proves that the
named keys consented to be linked in an unexpired manifest; with a
valid `holderConsent` it additionally proves the account holder
approved exactly those enrollments locally — never that any third
party approved the account or that anyone authenticated. The exchange fixture manifest
passes the same checker unchanged: cross-program enrollment needed a
new consent path, not a new manifest format or weaker verification.
