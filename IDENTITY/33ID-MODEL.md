# 33ID Identity Model

## Purpose

33ID defines a common identity vocabulary for AWE projects. This document does **not** assert that a central identity service or production identity implementation already exists.

## Principal types

The ecosystem may need identifiers for:
- Human users.
- Organizations and groups.
- Devices and installations.
- Applications and services.
- Peers and network nodes.
- Resources and assets.

Each type must have a documented namespace and lifecycle.

## Identifier properties

An ecosystem identifier should be:
- Stable for the lifetime of the entity.
- Opaque and non-secret.
- Unique within a clearly defined namespace.
- Safe to exchange across projects.
- Separate from mutable display names, email addresses and usernames.

## Identity is not permission

Knowing a 33ID identifier does not grant access. Every protected operation must perform authorization against the relevant resource and policy.

## Privacy

Do not place names, birth dates, phone numbers, email addresses or other personal information directly into identifiers. Avoid global cross-service tracking by default. Use pairwise or scoped identifiers where unlinkability is important.

## Lifecycle

Define creation, verification, rotation (if supported), suspension, recovery, deletion and audit behavior before implementation. The lifecycle must account for compromised devices and lost credentials.

## Open decisions

The exact identifier syntax, cryptographic credential format, federation model and recovery design remain TBD until reviewed through an ADR and security analysis.
