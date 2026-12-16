# Architecture — four projects, one standards center

| Project | Role | Runtime deps |
|---|---|---|
| 33ID- | Identity standards, manifests, registry, governance, checkers | none |
| AWENET | Decentralized communication + resource sharing | none on 33ID |
| AWEOS | Linux-based OS + user environment | none on 33ID/AWENET yet |
| AWE_OS_Cellkernel | Independent kernel | none |

Boundaries: AWEOS ≠ Cellkernel (trees never merged; Cellkernel is not
AWEOS's kernel). 33ID is governance at build/audit time, never a runtime
service the others need online. Each project builds independently.
Machine-readable truth: PROJECT_REGISTRY.json (copy of
PROJECTS/four-project-registry.json), per-repo root 33id.json validated by
tools/manifest-check.mjs and inspected across checkouts by
tools/conformance-inspect.mjs. Dependency edges are standards/planned-client
only; the four-project checker forbids runtime edges.
