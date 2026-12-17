# 33ID Account Contract — Developer SDK Guide v1

How a program enrolls in the one-account aggregation contract, how the
account holder invites/bundles/countersigns/approves, and how any
consumer verifies the result. This is the developer-facing companion to
the normative contract in `ACCOUNT-AGGREGATION-CONTRACT.md` (semantics,
signed payloads, fail-closed rules); when the two disagree, the contract
and the reference checkers win. Everything here is local-first: no
account server, no paid backend, 33ID is never in the runtime path —
producers emit signed records, consumers re-verify them.

**Honest status, always.** Linking proves key possession + consent to
link (`linked-local-only`, `approved: 0`, `authenticated: false`). The
only approval is the account holder's own embedded `holderConsent`
(`holder-approved-local-only`). Neither is third-party/governance
approval, identity verification, or a signed-in session. Never render
them as such.

## 1. Roles and keys

| Role | Key | Signs |
|---|---|---|
| Account holder | account root Ed25519 key (never leaves its holder) | invite, manifest countersignature, holder consent |
| Enrolling program | its own program identity key | announcement, link consent (in its bundle) |
| Consumer | none | nothing — re-verifies everything |

Identity derivation (all roles): `33id:ed25519:` +
base64url(SHA-256(raw 32-byte Ed25519 public key)). Fixed
project/subjectKind pairs, canonical enrollment order:
`AWENET`/`awenet-peer`, `AWEOS`/`aweos-device`,
`AWE_OS_Cellkernel`/`cellkernel-node`, `33ID-`/`33id-governance`.
One enrollment per project, 1–4 per manifest; programs that never
consented are absent and reported as missing — never fabricate them.

Reference tooling never sees a private key: library functions take a
`sign(payloadString) => base64urlSignature` callback so each program
signs inside its own key store; CLIs print the exact payload bytes for
an external signer and attach the returned signature.

## 2. Which flow do you need?

- **Your program is the holder and enrolls only itself** → build a
  single-enrollment manifest directly (§3).
- **Another program must join the same account** → the exchange:
  invite → bundle → countersign (§4). Two single-program manifests can
  **not** be merged by copying enrollments: every link consent binds
  account + manifest nonce + window, so a copied enrollment fails
  verification under any other manifest (anti-claiming, by design).
- **The holder wants the linked set treated as approved locally** →
  embed a holder consent (§5). Optional; without it `approved` is 0.

## 3. Self-enrollment (single program)

1. Announce your program identity (signed peer-identity announcement,
   `PEER-IDENTITY-CONTRACT.md`; status `local-unapproved`, TTL ≤ 7 days).
   The announcement must cover the whole manifest window: issued no
   later than the manifest opens, expiring no earlier than it closes.
2. Sign the link consent with your **enrollment key** over the UTF-8,
   `\n`-joined payload: `33id-account-link-v1`, accountId, project,
   identityId, manifest nonce, issuedAtEpoch, expiresAtEpoch.
3. Sign the manifest with the **account root key** over
   `33id-account-aggregation-v1`, accountId, status, nonce,
   issuedAtEpoch, expiresAtEpoch, then one `|`-joined line per
   enrollment in canonical order (project, subjectKind, identityId,
   publicKey, announcement nonce, capabilities `,`-joined, announcement
   expiresAtEpoch, device-approval request binding or `-`, grant
   binding or `-`, linkSignature). Exact construction:
   `accountLinkPayload` / `accountAggregationPayload` in
   `tools/account-aggregation-check.mjs` — reuse them or replicate
   byte-for-byte and prove it against the vectors (§7).
4. Set `status: "linked-local-only"`, the canonical unsigned `note`
   (exactly `ACCOUNT_NOTE`; free text fails closed), a fresh single-use
   32-byte nonce, TTL ≤ 7 days. `deviceApproval` (request/grant) is
   valid only on an AWEOS enrollment and never upgrades the account.
5. Self-check before emitting (§6); emit only a checker-valid manifest.

Working producers to copy: AWENET `core::account_aggregation`, AWEOS
`awe-device-identity account-manifest`, Cellkernel
`scripts/cellkernel-identity.py account-manifest`, and this repo's
`tools/governance-identity.mjs account-manifest --state-dir DIR`
(33ID- enrolls as `33id-governance`; key possession only).

## 4. Cross-program enrollment: invite → bundle → countersign

Schemas: `SCHEMAS/account-enrollment-invite.schema.json`,
`SCHEMAS/account-enrollment-bundle.schema.json`. Library:
`tools/account-enrollment-exchange.mjs`.

### 4.1 Invite (holder side)

```js
import { createEnrollmentInvite } from "./tools/account-enrollment-exchange.mjs";
const invite = createEnrollmentInvite({
  accountId, accountPublicKey,       // holder's account root identity
  project: "AWEOS",                  // invited project (subjectKind derived)
  nonce,                             // 32 random bytes, base64url, SINGLE-USE
  issuedAtEpoch, expiresAtEpoch,     // becomes the manifest window, TTL ≤ 7d
  sign: (payload) => rootSign(payload), // account root signer, in your store
});
```

The invite payload (`33id-enrollment-invite-v1`, accountId, project,
subjectKind, nonce, issuedAtEpoch, expiresAtEpoch) is signed by the
root key. **Nonce rule:** never issue two invites with the same nonce
for any project — the nonce becomes the manifest nonce, and reuse would
let a bundle replay into a manifest the enrollment key never saw. An
invite enrolls and approves nothing by itself.

### 4.2 Bundle (invited program side)

First verify the invite in full (`validateEnrollmentInvite`, CLI
`check-invite`); refuse — signing nothing — for an unsigned, forged,
expired, wrong-project, or status-upgraded invite. Then:

```js
import { createEnrollmentBundle } from "./tools/account-enrollment-exchange.mjs";
const bundle = createEnrollmentBundle({
  invite,
  announcement,        // your full signed announcement, covering the window
  deviceApproval,      // optional, AWEOS enrollments only
  sign: (payload) => enrollmentKeySign(payload), // YOUR program key
  nowEpoch,
});
```

The bundle embeds your enrollment object verbatim (announcement + link
consent over the §3 payload for the invite account/nonce/window),
bound to the invite by accountId/project/subjectKind/inviteNonce/
window. If your announcement does not cover the invite window,
re-announce and ask the holder for a fresh invite (new nonce) — do not
stretch windows. Your private key never leaves your program; only the
bundle travels.

### 4.3 Assemble / countersign (holder side)

```js
import { consentEnrollment, assembleAccountManifest }
  from "./tools/account-enrollment-exchange.mjs";
// Re-consent your own enrollment(s) for the invite account/nonce/window:
const holderEnrollments = [consentEnrollment(
  { invite, announcement: myAnnouncement, sign: myKeySign })];
const manifest = assembleAccountManifest({
  invite, bundle, holderEnrollments,
  signAccount: (payload) => rootSign(payload), nowEpoch,
});
```

Assembly re-validates invite + bundle (binding, announcement,
consent, expiry) **before** countersigning, rejects duplicate projects
(including a holder enrollment for the invited project), sorts into
canonical order, signs the aggregation payload with the root key, and
emits only if the full checker (§6) passes. A tampered, missing, or
expired second enrollment therefore can never be countersigned into a
valid manifest. Result still reports `approved: 0`.

CLI equivalent (external signer; the tool never holds the root key):

```sh
node tools/account-enrollment-exchange.mjs check-invite invite.json
node tools/account-enrollment-exchange.mjs check-bundle invite.json bundle.json
node tools/account-enrollment-exchange.mjs assemble-payload \
  invite.json bundle.json holder-enrollments.json   # bytes the root key signs
node tools/account-enrollment-exchange.mjs assemble \
  invite.json bundle.json holder-enrollments.json --signature <base64url>
```

Adding a third/fourth program repeats the exchange with a fresh invite
nonce; the holder re-consents its existing enrollments for the new
window each time. All four programs enrolled this way is the checked-in
`SCHEMAS/test-vectors/account-aggregation-four-program-vector.json`.

## 5. Holder consent (the one approval path)

After assembling a checker-valid manifest, the holder may approve
exactly its enrollments for local use. Library/CLI:
`tools/account-holder-consent.mjs`.

```js
import { approveManifest } from "./tools/account-holder-consent.mjs";
const approved = approveManifest(manifest, {
  sign: (payload) => rootSign(payload), // account ROOT key only
  nowEpoch, ttlSec: 3600,               // short; never outlives the manifest
});
```

Rules (all fail-closed): scope `approve-enrollments-local-only`,
status `holder-approved-local-only` (any upgrade is invalid);
`manifestDigest` = base64url(SHA-256(`33id-account-aggregation-manifest-v1`
+ canonical aggregation payload + manifest signature, `\n`-joined)) so
a consent transplanted to another manifest — even of the same account —
or any post-consent enrollment swap fails; `approvedProjects` exactly
the enrolled projects in canonical order (all-or-nothing; missing
projects stay unapproved); own single-use nonce; issued no earlier
than the manifest, expiring no later; TTL ≤ 7 days. The producer
refuses to approve an invalid/expired manifest, to stack a second
consent, or to outlive the manifest. Revocation is by expiry or by not
presenting the consent (no revocation service in v1 — keep TTLs short).
An expired/forged consent makes the whole manifest check fail; strip
it and the plain manifest is again `approved: 0`.

CLI (external root signer): `payload` prints the exact bytes to sign
plus the unsigned consent record; set `holderConsent.signature`, then
`attach` emits only a checker-valid approved manifest; `check` prints
the honest summary. This repo's producer:
`node tools/governance-identity.mjs approve --state-dir DIR --manifest manifest.json`
(refuses manifests not issued by the local account root).

## 6. Checker usage (consumers)

```sh
node tools/account-aggregation-check.mjs manifest.json [--now-epoch N]
# rc=0 + summary JSON on success; rc=1 with every defect listed otherwise
node tools/account-enrollment-exchange.mjs check-invite invite.json [--now-epoch N]
node tools/account-enrollment-exchange.mjs check-bundle invite.json bundle.json
node tools/account-holder-consent.mjs check manifest.json [--now-epoch N]
```

Library equivalents: `validateAccountAggregation(manifest, {nowEpoch})`
returns an array of error strings (empty = valid; never throws on
hostile input), `summarizeAccountAggregation(manifest)` for the honest
summary of a **valid** manifest, `validateEnrollmentInvite` /
`validateEnrollmentBundle`, `validateHolderConsent`. Parse input with
strict JSON (duplicate keys rejected — see `tools/strict-json.mjs`);
all base64url fields must be canonical (padding bits zero); objects
are closed at every level (unknown fields such as an `approvedCount`
claim are rejected); epoch seconds must lie in `0..253402300799`.

Reading the summary: `enrolledProjects` / `missingProjects` account
for all four projects; `approved` is 0 without a checker-valid
holderConsent and the enrolled count with one; `holderApproval` names
the local-only status; `authenticated` is always `false`. Show missing
projects as not enrolled, show an approved state only for a valid
unexpired consent labelled `holder-approved-local-only`, and never
present `linked-local-only` as approval or a signed-in session.

Serving a manifest: `GET /api/account/aggregation` returns the manifest
object verbatim (no envelope, no summary fields a relay could upgrade)
or 404 when none exists (honest absence). Consumers re-verify; a
summary from a relay is never trusted.

### Common rejections and what they mean

| Error contains | Cause / fix |
|---|---|
| `account root did not issue this invite` | invite not signed by the named account root — refuse, sign nothing |
| `status must be "linked-local-only"` | status upgrade claim (`approved`, `authenticated`, …) anywhere |
| `does not match the invite` | bundle answers a different account/project/nonce/window (replay) |
| `invite window outlives the announcement` | announcement under-covers the window — re-announce, fresh invite |
| `summary-only` | enrollment/bundle without the full signed announcement |
| `did not consent to link` | link consent missing or signed by another key (claiming) |
| `duplicate enrollment` / `canonical project order` | one per project, in `AWENET, AWEOS, AWE_OS_Cellkernel, 33ID-` order |
| `unknown project` | outside the four-project scope |
| `only valid on an AWEOS` | `deviceApproval` on a non-AWEOS enrollment |
| `all-or-nothing` | holder consent approving a subset/extra projects |
| `manifestDigest mismatch` | consent transplanted or manifest changed after consent |
| `holderConsent.scope must be` | consent scope upgraded beyond local-only |
| `has expired` / `not yet valid` | window closed/not open at evaluation time; re-issue, don't stretch |

## 7. Conformance vectors

Prove your implementation against the checked-in signed vectors before
shipping; every implementation must produce the same accept/reject
outcome for every case, evaluated at each file's `nowEpoch` (private
keys were throwaway and discarded):

- `SCHEMAS/test-vectors/account-contract-vectors.json` — the SDK set:
  one full invite → bundle → countersigned three-program manifest →
  holder-approved flow (Cellkernel honestly missing, approved 0 → 3),
  plus 15 genuinely signed invalid cases (forged invite, status/scope
  upgrades, TTL, replayed/under-covering/summary-only bundle,
  enrollment without consent, duplicate/out-of-order/unknown
  enrollments, deviceApproval on AWENET, partial/transplanted consent,
  expiry), each naming the expected checker error substring. Runner:
  `node tools/account-contract-vectors.mjs` (also an always-run
  `account-contract-vectors` job in `tools/conformance-all.mjs`).
- `account-aggregation-vectors.json` (AWENET+AWEOS with device
  request+grant), `account-aggregation-aweos-vector.json` (real AWEOS
  producer), `account-enrollment-exchange-vectors.json` (real AWENET +
  AWEOS exchange), `account-aggregation-four-program-vector.json`
  (4/4 enrolled), `account-holder-consent-vector.json` (4/4
  holder-approved) — provenance in each file's `description`.

## 8. New-producer checklist

1. Own Ed25519 program key in your own store (0600 or platform
   equivalent); fail closed on a corrupt/half-present key — never
   silently remint an identity or account root.
2. Signed announcements covering the manifest window; canonical
   base64url; strict-JSON parsing; closed objects; canonical notes.
3. Verify invites before consenting; fresh single-use nonces
   everywhere (manifest, announcement, consent — all distinct).
4. Sign only via your key store (signer callback / external signer);
   never accept or transmit another program's or the root's private key.
5. Emit only checker-valid records; serve the manifest verbatim or 404.
6. Render missing as missing, linked as linked-local-only, approved
   only with a valid holderConsent; `authenticated` stays false.
7. Pass §7 vectors and `node --test tools/*.test.mjs` in this repo;
   add your producer's real output as a new vector with provenance.
