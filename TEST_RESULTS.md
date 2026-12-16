# Test results (only observed output)

2026-12-16:
- 33ID: node --test (registry, four-project, manifest-check) 15/15 pass;
  conformance-inspect tests 5/5 pass; inspector on four checkouts:
  OUTDATED x4 (valid manifests, auditedCommit behind HEAD), exit 0.
- AWEOS: make test-shell full suite PASS (cycles 1-2, incl. diagnostics
  and device-identity fixture tests).
- Cellkernel: python3 -m unittest discover tests -> 4 tests OK.
  Rust unit tests added across cycles: NOT executed (no cargo).
- AWENET: git diff --check clean, manifest-check OK, jsonschema VALID.
  Rust NOT compiled (no cargo); CI verdict pending push.
- Builds/boot: no kernel/OS build or QEMU boot run in this environment;
  none claimed.

## 2026-12-16 16:48 +04 batch
- 33ID-: node --test tools/*.test.mjs 51/51; identity-core 8/8;
  awe-core-web 7/7; manifest/four-project/registry checks OK.
- AWEOS: make test-shell EXIT=0 (21 suites PASS).
- Cellkernel: python unittests 4 OK; Rust tests added, NOT executed
  (no cargo). AWENET: not touched this run (dirty at pre-check).

## 2026-12-16 16:58 +04 batch
- 33ID-: node --test tools/*.test.mjs 78/78; identity-core 8/8;
  awe-core-web 7/7; manifest/registry/four-project checks OK;
  jsonschema VALID; negative CLI checks (dup key/missing file) FAIL
  exit 1 as intended.
- AWEOS: make test-shell PASS exit 0 (24 scripts); manifest-check OK.
  No image build/boot.
- Cellkernel: python unittests 4 OK; manifest-check OK; 7 Rust tests
  added, NOT executed (no cargo/qemu).
- AWENET: diff --check clean; manifest-check OK; jsonschema VALID;
  13 Rust tests added, NOT executed (no cargo).
