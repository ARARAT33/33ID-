# AWE Project Integration Registry

This registry combines repository identity and README-level observations. It is **not** a source-code or runtime audit. All projects remain **Not assessed** for 33ID conformance until implementation, tests and deployed interfaces are examined.

| Project | README-observed role | 33ID integration status | Next evidence required |
|---|---|---|---|
| AWE | Static public portal, product/repository catalogues and documentation | Not assessed | Core detection, Browser Mode, links/catalogue accuracy, identity and security |
| AWENET | README brands the project AWEp2P; describes peer networking, identity, secure transport, discovery, routing, storage, sessions, consent, quotas, APIs and resource economy | Not assessed | Verify implemented protocol modules, threat model, wire schemas, peer tests and resource-sharing consent |
| AWEOS | Bootable x86_64 Linux OS; AYUI desktop, Ubuntu GNOME secondary environment, own kernel build and installer/utilities | Not assessed | OS service interfaces, package/update trust, identity adapter, Core bridge feasibility and platform tests |
| AWE_OS_Cellkernel | Separate Rust-first OS project with CellKernel, AWE boot chain, capability security, services and native userspace | Not assessed | Boot ABI, syscall/IPC/capability contracts, network/storage interfaces and cross-platform test evidence |
| Proschool | Browser-first learning/engineering workspace; local IDE, declarative browser plugins, PWA, local stdio MCP and optional Node HTTP adapter | Not assessed | Core browser adapter, 33ID identity, permission mapping, offline and plugin contract tests |
| AWEWEBOS | Browser-sandbox Web OS with desktop shell, local workspace and optional device-owned backend/manual peer connections | Not assessed | Local backend auth, peer protocol, Core bridge, data portability and security review |
| AWEOSWEB | Separate web-facing OS repository; detailed role not confirmed in this README pass | Not assessed | Read README/source and confirm relationship to AWEOS and AWEWEBOS |
| AWESearch | Local-first search prototype; browser/native indexing, IndexedDB, PDF/DOCX extraction and external search-provider handoff | Not assessed | Index schema, privacy boundaries, native bridge/Core adapter and test evidence |
| AiTeam | Cloud-first agent workforce using GitHub OAuth, Cloudflare Pages API, D1 and a Cron worker; provider keys encrypted at rest | Not assessed | Agent/tool manifest, secret/permission scopes, identity federation, audit model and deployment constraints |
| awefonts | Static font library and local studio; explicitly no Workers, Functions, backend, database or login | Not assessed | Static metadata schema, licensing, cache/version rules and Core-free compatibility |
| Awefontslib | Separate Google AI Studio app scaffold; not established as the same product as awefonts | Not assessed | Confirm purpose and relationship; do not merge identities based on similar names |
| AWESTUDIO | README currently only names the project | Not assessed | Establish actual purpose, source structure, license and build/test commands |
| AWECODE | README states no tracked source or confirmed software structure; placeholder | Not assessed | Add purpose and source before integration assessment |
| CodeEditor | Separate code editor repository; detailed role not audited here | Not assessed | Inspect source, formats, execution model and extension/security boundaries |
| AWEGame | README currently only names the project | Not assessed | Establish purpose, source structure, supported platforms and tests |
| AWELib | AI Studio scaffold/landing content observed; shared-library role not verified | Not assessed | Confirm actual package/library purpose, license and release model |
| AWEGPT / -AWEGPT | Private AI-related repositories; details not audited | Not assessed | Inspect privately accessible README/source and map provider/tool permissions |
| AWEGIT | Git/development cloud-suite concept with Express API, React dashboard and standalone console | Not assessed | Verify persistence/auth implementation, API schemas, identity and security |
| awemcp | Blogger MCP bridge using Google OAuth, encrypted token storage and bearer-protected MCP endpoint | Not assessed | Confirm deployment, MCP version, scopes, secret handling and whether it belongs in AWE app catalog only |
| awelink | Purpose not confirmed in README pass | Not assessed | Inspect source and document scope and protocols |
| aweone | Purpose not confirmed in README pass | Not assessed | Inspect source and document scope and protocols |
| AWENET2 | Repository name suggests relation to AWENET, but canonical role is unconfirmed | Not assessed | Compare source and ownership; do not assume replacement or merge |
| AWEOSdemo | Demonstration repository; detailed scope not audited | Not assessed | Confirm demo-only boundaries and relation to production AWEOS |

## Important architecture distinctions

- **AWEOS and AWE_OS_Cellkernel are separate operating-system directions.** They must not be collapsed or have their source trees merged. 33ID should define shared optional interfaces and adapters while preserving both architectures.
- **AWEWEBOS is browser-sandbox software, not a bootable OS.** Its browser permissions and optional local backend must be modelled separately from native OS capabilities.
- **AWEFonts and Awefontslib are separate repositories.** Similar naming does not establish shared implementation or ownership.
- **AWENET2 is not presumed to replace AWENET.** Resolve the canonical project only after comparing source, history and maintainer intent.
- **AWE Core does not yet appear in this audited repository list as a standalone implementation.** 33ID currently specifies its proposed contract; implementation must be separately built and tested.
- **AWENET resource sharing is not equivalent to local Core access.** The user must separately authorize each resource and network capability.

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
