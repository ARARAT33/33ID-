# AWEOS and CellKernel Integration Boundary

## Goal

Define a clean boundary between operating-system/kernel work and applications or network services.

## Principles

- Kernel-facing interfaces must be small, documented and versioned.
- User-space applications should not depend on private kernel internals.
- Privileged operations require explicit authorization.
- Device and resource access must be mediated and auditable.
- Failure in an optional service should not crash unrelated system components.
- Updates and recovery paths must be documented.
- Cross-platform abstractions should not hide security-critical platform differences.

## Interface specification

Before declaring an OS/kernel integration stable, document supported architectures, system calls or IPC mechanisms, ABI/API compatibility, permissions, error behavior, resource limits and test coverage.

## Project autonomy

AWEOS and AWE_OS_Cellkernel remain independent projects. This document does not prescribe a merger or claim that their current code already follows these rules.
