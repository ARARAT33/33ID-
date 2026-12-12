# AWE Project Integration Registry

This registry combines repository identity and README-level observations. It is **not** a completed source-code or runtime audit. All projects remain **Not assessed** for 33ID conformance until implementation, tests and deployed interfaces are examined.

| Project | README-observed role | 33ID integration status | Next evidence required |
|---|---|---|---|
| AWE | Static public portal, product/repository catalogues and documentation | Not assessed | Core detection, Browser Mode, links/catalogue accuracy, identity and security |
| AWENET | README brands the project AWEp2P; describes peer networking, identity, secure transport, discovery, routing, storage, sessions, consent, quotas, APIs and resource economy | Not assessed | Verify implemented protocol modules, threat model, wire schemas, peer tests and resource-sharing consent |
| AWEOS | Bootable x86_64 Linux OS; AYUI desktop, Ubuntu GNOME secondary environment, own kernel build and installer/utilities | Not assessed | OS service interfaces, package/update trust, identity adapter, Core bridge feasibility and platform tests |
| AWE_OS_Cellkernel | Separate Rust-first OS project with CellKernel, AWE boot chain, capability security, services and native userspace | Not assessed | Boot ABI, syscall/IPC/capability contracts, network/storage interfaces and cross-platform test evidence |
| Proschool | Browser-first learning/engineering workspace; local IDE, declarative browser plugins, PWA, local stdio MCP and optional Node HTTP adapter | Not assessed | Core browser adapter, 33ID identity, permission mapping, offline and plugin contract tests |
| AWEWEBOS | Browser-sandbox Web OS with desktop shell, local workspace and optional device-owned backend/manual peer connections | Not assessed | Local backend auth, peer protocol, Core bridge, data portability and security review |
| AWEOSWEB | README states no tracked source or confirmed software structure; placeholder | Not assessed | Define purpose and add source before integration |
| AWESearch | Local-first search prototype; browser/native indexing, IndexedDB, PDF/DOCX extraction and external search-provider handoff | Not assessed | Index schema, privacy boundaries, native bridge/Core adapter and test evidence |
| AiTeam | Cloud-first agent workforce using GitHub OAuth, Cloudflare Pages API, D1 and a Cron worker; provider keys encrypted at rest | Not assessed | Agent/tool manifest, secret/permission scopes, identity federation, audit model and deployment constraints |
| AWEAI | Terminal-only AI engineering CLI; no built-in model, web UI or server; BYOK/provider adapters described | Not assessed | Command/plugin schemas, provider secret handling, identity and policy contracts |
| awefonts | Static font library and local studio; explicitly no Workers, Functions, backend, database or login | Not assessed | Static metadata schema, licensing, cache/version rules and Core-free compatibility |
| Awefontslib | Separate Google AI Studio app scaffold; relationship to awefonts is not established | Not assessed | Confirm purpose and relationship; do not merge identities based on similar names |
| AWEP2PAWE | Browser-first static P2P messenger; QR out-of-band signaling, WebRTC DataChannels and ephemeral Web Crypto session keys | Not assessed | Independent cryptographic review, session schema, Core-free compatibility and interop tests |
| AWEARCHIVE | Static archive UI with Cloudflare Pages Functions for catalog/admin/media and GitHub-backed metadata | Not assessed | Archive schema, function API, admin authorization, retention and deployment security |
| AWEC | Desktop recursive web archive/crawler with SQLite metadata and user-configured Internet Archive upload | Not assessed | Data formats, consent/robots handling, storage contract and import/export tests |
| AWEChip | Digital accelerator / hardware design targeting IHP SG13G2 | Not assessed | Hardware interface documentation, build/test evidence and potential compute-driver boundary |
| AWECYBERSEARCH | Local-first defensive security assessment; Windows/Linux, read-only by default, owner-controlled deployment | Not assessed | Finding schema, policy/RBAC contracts, enrollment and security verification |
| aweocr | Static browser-first document workspace with local OCR, translation and file creation | Not assessed | File format contracts, privacy, language-model loading and offline behavior |
| AWER | Owner-only AWE Resource Control Center; read-only provider inspection in its documented first phase | Not assessed | Provider adapter schema, OAuth/secret boundaries, identity and verified state reporting |
| AWEGIT | Git/development cloud-suite concept with Express API, React dashboard and standalone console | Not assessed | Verify persistence/auth implementation, API schemas, identity and security |
| awemcp | Blogger-specific MCP bridge using Google OAuth, encrypted token storage and bearer-protected MCP endpoint | Not assessed | Confirm deployment, MCP version, scopes, secret handling and catalog placement |
| AWESTUDIO | README currently only names the project | Not assessed | Establish actual purpose, source structure, license and build/test commands |
| AWECODE | README states no tracked source or confirmed software structure; placeholder | Not assessed | Add purpose and source before integration assessment |
| CodeEditor | Separate code editor repository; detailed role not audited here | Not assessed | Inspect source, formats, execution model and extension/security boundaries |
| AWEGame | README currently only names the project | Not assessed | Establish purpose, source structure, supported platforms and tests |
| AWELib | README content appears to be an AI Studio scaffold/landing page; shared-library role is not established | Not assessed | Confirm actual package/library purpose, license and release model |
| AWEGPT / -AWEGPT | AI-related repositories; details not audited in this pass | Not assessed | Inspect source and map provider/tool permissions |
| awelink | Purpose not confirmed in README pass | Not assessed | Inspect source and document scope and protocols |
| aweone | Purpose not confirmed in README pass | Not assessed | Inspect source and document scope and protocols |
| AWENET2 | Repository name suggests relation to AWENET, but canonical role is unconfirmed | Not assessed | Compare source and ownership; do not assume replacement or merge |
| AWESchool / AWESchool2 | AI Studio app scaffolds; educational role not verified from README | Not assessed | Confirm actual functionality, deployment and data boundaries |
| AWESchool4444 | README currently identifies itself only as "111" | Not assessed | Confirm purpose before treating it as an AWE product |
| ARMBooks | Android digital schoolbook library described in README | Not assessed | Verify source, upstream content rights, offline data and identity needs |

## Important architecture distinctions

- **AWEOS and AWE_OS_Cellkernel are separate operating-system directions.** They must not be collapsed or have their source trees merged. 33ID should define shared optional interfaces and adapters while preserving both architectures.
- **AWEWEBOS is browser-sandbox software, not a bootable OS.** Its browser permissions and optional local backend must be modelled separately from native OS capabilities.
- **AWEFonts and Awefontslib are separate repositories.** Similar naming does not establish shared implementation or ownership.
- **AWENET2 is not presumed to replace AWENET.** Resolve the canonical project only after comparing source, history and maintainer intent.
- **AWE Core does not yet appear in this audited repository list as a standalone implementation.** 33ID currently specifies its proposed contract; implementation must be separately built and tested.
- **AWENET resource sharing is not equivalent to local Core access.** The user must separately authorize each resource and network capability.
- **Static, browser-only, local-runtime and hosted-service projects have different deployment models.** 33ID does not require every project to use Cloudflare Workers, Functions or a central backend.

## Registry rules

For each project, maintainers should provide:
- Canonical repository URL, default branch, maintainers and license.
- Purpose, supported platforms and release status.
- Build/test commands and last verified commit SHA.
- Stable interfaces, schemas, protocol versions and data flows.
- 33ID standards implemented and deviations.
- Evidence links for security, privacy, accessibility and interoperability.
- Known dependencies and operational constraints.

## Status vocabulary

- **Not assessed:** no source-level audit completed.
- **Documented:** project information and interfaces reviewed.
- **Contracted:** relevant 33ID contracts adopted.
- **Implemented:** adapter/code and automated tests exist.
- **Verified:** cross-project acceptance evidence passes.
- **Operational:** verified integration is maintained in real use.

Never infer conformance from a repository name, README claim or architecture diagram alone.
