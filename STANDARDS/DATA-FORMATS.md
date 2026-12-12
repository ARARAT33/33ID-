# Data and Serialization Standards

## Canonical baseline

- UTF-8 for text interchange.
- JSON for general interoperable structured data unless a justified format is more suitable.
- Explicit schemas for data exchanged across project boundaries.
- ISO 8601 / RFC 3339 timestamps with timezone information.
- UTC for machine timestamps unless the domain explicitly requires local civil time.
- Explicit units for measurements; never rely on ambiguous numeric values.
- Stable machine-readable enum values; human labels may be localized.

## Schema evolution

Adding optional fields is generally safer than changing or removing existing fields. Consumers should ignore unknown optional fields where feasible. Producers must not change the meaning or type of an existing field without a versioned migration.

## Identifiers

Identifiers must be opaque, stable, non-secret and documented. Do not encode private personal information in IDs. Never treat an identifier as proof of authorization.

## Validation

Validate type, length, encoding, allowed values and cross-field constraints. Reject malformed or ambiguous data at trust boundaries. Define maximum payload sizes.

## Binary and large objects

Use a documented content type, size limit, checksum strategy and access policy. Metadata and content should have clear ownership and retention rules.
