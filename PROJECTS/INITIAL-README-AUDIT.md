# Initial Repository README Audit

**Audit type:** README-level reconnaissance only  
**Date:** 2026-12-13  
**Scope:** Public repository README files accessible during the 33ID integration pass  
**Not included:** Full source review, test execution, live endpoint checks, dependency audit, security penetration testing or deployment verification.

## Confirmed README-level observations

- **AWENET:** README identifies the project as AWEp2P and describes a broad peer-to-peer networking/resource layer including identity, secure transport, discovery, routing, distributed storage, sessions, consent, quotas and developer APIs. Each claimed module still requires source/test verification.
- **AWEOS:** README describes a bootable x86_64 Linux operating system, with AYUI as the default desktop and Ubuntu GNOME as a secondary environment.
- **AWE_OS_Cellkernel:** README describes a separate Rust-first OS project with a dedicated boot chain, CellKernel, capability-oriented security and native userspace. It explicitly distinguishes implementation foundations from production-ready completion.
- **Proschool:** README describes a browser-first learning/engineering workspace with local IDE/playground, declarative browser plugins, PWA, local stdio MCP and an optional Node.js HTTP function adapter. It states that arbitrary OS shell/file access is not available from the browser.
- **AWE:** README describes a static public portal and explicitly warns that product descriptions are not proof of production readiness.
- **AWEWEBOS:** README describes a browser-sandbox Web OS, local workspace and optional device-owned backend with manually configured peers; it states there is no central index or automatic worldwide discovery.
- **AWESearch:** README describes local indexing, browser/native folder selection, IndexedDB, bounded PDF/DOCX extraction and web-provider handoff. It documents limitations such as OCR and background watchers.
- **AiTeam:** README describes a cloud-first agent workforce using Cloudflare Pages API functions, D1 and a Cron worker, with encrypted model credentials and quota-aware orchestration. This is architecturally different from local-first AWE Core.
- **awefonts:** README explicitly describes a static font project without Workers, Functions, backend, database, login or API keys.
- **Awefontslib:** README is a separate AI Studio app scaffold; its relationship to awefonts is not established.
- **AWECODE:** README says the repository has no tracked source files or confirmed software structure and should be treated as a placeholder.
- **AWESTUDIO and AWEGame:** README files currently contain only project names in this pass; functionality cannot be inferred.
- **AWELib:** README content appears to be an AI Studio scaffold/landing page; a shared library role is not established.
- **AWEGIT:** README describes an Express API, React dashboard and standalone console. It mentions an in-memory data store and mock fallback; production persistence and security require code audit.
- **awemcp:** README describes a Blogger-specific MCP bridge with Google OAuth, encrypted token storage and a bearer-protected MCP endpoint. It is not assumed to be the general AWE Core runtime.

## Architectural conclusions

1. Do not merge AWEOS and CellKernel into one OS implementation. Standardize shared interfaces only where technically appropriate.
2. Do not treat AWEWEBOS as a native OS; it is browser-sandbox software with an optional local backend.
3. Do not conflate AWEFonts with Awefontslib.
4. Do not assume AWENET2 replaces AWENET without repository history and maintainer confirmation.
5. Do not require cloud Workers or Functions for every AWE product. Core integration must preserve static/browser-only operation where the product supports it.
6. Do not claim AWE Core exists or is deployed based on this 33ID specification. A standalone implementation and reference website adapter remain necessary.
7. Do not grant AWENET CPU, GPU, storage or bandwidth sharing merely because Core is connected.

## Required next audit

For each registered repository, inspect source tree, build configuration, tests, workflows, API routes, data stores, permission checks, release artifacts and deployment URLs. Record the exact commit SHA and evidence. Then assign conformance score and maturity level using `GOVERNANCE/CONFORMANCE-AND-SCORING.md`.

## Limitations

This audit is intentionally conservative. A README can describe intended architecture or existing code, but it does not prove runtime behavior. All projects remain **Not assessed** for formal 33ID conformance until source-level evidence is collected.
