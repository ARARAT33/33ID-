# Cross-Project Event Conventions

Events communicate that something happened; commands request that something happen. Do not confuse the two.

A shared event envelope should identify event type, schema version, event ID, occurrence time, producer and payload. Include correlation/causation identifiers when useful. Avoid including secrets or unnecessary personal data.

## Delivery semantics
Every event contract must state whether delivery is at-most-once, at-least-once or another guarantee. Consumers should handle duplicates where delivery may repeat. Ordering guarantees must be explicit; do not assume global ordering.

## Evolution
Version event schemas. Consumers should tolerate unknown optional fields where feasible. Breaking changes require a migration plan and deprecation policy.

## Reliability
Document retention, replay, acknowledgement, retry, dead-letter and backpressure behavior for each event transport. These conventions do not mandate a single broker or transport.
