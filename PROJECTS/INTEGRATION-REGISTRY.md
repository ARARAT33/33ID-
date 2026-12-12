# AWE Project Integration Registry

This registry is a coordination index, not a completed technical audit. A project being listed does not mean it is integrated or conformant. All integration states remain **Not assessed** until verified against source code, tests and deployed interfaces.

| Project | Known / tentative area | 33ID integration status | Evidence required |
|---|---|---|---|
| AWE | Main AWE website | Not assessed | Website architecture, Core detection, Browser Mode, identity and security |
| AWENET | Network and resource-sharing | Not assessed | Protocols, peer discovery, resource consent, quotas and security tests |
| AWEOS | Operating-system project | Not assessed | Platform interfaces, identity integration, permissions and compatibility |
| AWE_OS_Cellkernel | Kernel / low-level platform | Not assessed | Supported targets, ABI/API boundaries, isolation and threat model |
| Proschool | Learning and work platform | Not assessed | Browser/Core modes, identity, app APIs, offline and extension contracts |
| AWEWEBOS | Web / operating environment | Not assessed | Runtime architecture, Core integration and public interfaces |
| AWEOSWEB | Web-facing OS project | Not assessed | Relationship to AWEOS/AWEWEBOS, runtime and shared contracts |
| AWESearch | Search application | Not assessed | Index/data contracts, privacy, app identity and Core capabilities |
| AiTeam | AI agent/workforce platform | Not assessed | Agent manifest, tool permissions, identity, audit and provider boundaries |
| AWEFonts / Awefontslib | Font library and delivery | Not assessed | Metadata schema, API, licensing, caching and distribution |
| AWESTUDIO | Development / studio application | Not assessed | Project format, extension interfaces, identity and Core integration |
| AWECODE / CodeEditor | Code and editor tools | Not assessed | Workspace format, execution sandbox, extensions and interoperability |
| AWEGame | Game project | Not assessed | Game/content/plugin interfaces and compatibility |
| AWELib | Library / shared resources | Not assessed | Package metadata, versioning, signatures and dependency policy |
| AWEGPT / -AWEGPT | AI-related projects | Not assessed | Confirm scope, provider boundaries, permissions and shared agent contracts |
| AWEGIT | Git / development platform | Not assessed | Repository model, authentication, API and interoperability |
| awemcp | MCP-related project | Not assessed | Protocol support, tool permissions, transport and security |
| awelink | Link / connectivity project | Not assessed | Confirm scope, protocol and relationship to AWENET/33ID |
| aweone | AWE project | Not assessed | Purpose, ownership, interfaces and dependencies |
| AWENET2 | AWENET-related repository | Not assessed | Relationship to canonical AWENET; do not assume replacement or merge |
| AWEOSdemo | AWEOS demonstration | Not assessed | Demo scope and relationship to production AWEOS |

## Registry rules

For each project, maintainers should provide:
- Canonical repository URL, name, default branch and maintainers.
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

Never infer a project's purpose or compliance from its repository name alone. Where the area is tentative, confirm it with the project README and maintainers before changing the registry.
