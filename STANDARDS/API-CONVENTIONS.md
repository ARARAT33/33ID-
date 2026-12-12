# API Conventions

## General

- Prefer documented, technology-neutral interfaces.
- Use HTTPS for network APIs in production.
- Define a stable base path and explicit API version for externally consumed breaking contracts (for example, `/v1/`).
- Use standard HTTP methods and status codes where HTTP is used.
- Validate all inputs at trust boundaries.
- Set request size, time and rate limits appropriate to the operation.
- Never expose stack traces, secrets or internal infrastructure details to clients.

## Resource and field naming

Use consistent, documented naming within each API. Prefer plural resource collections and stable resource identifiers. JSON field naming should be consistent within a given API; document any legacy exceptions.

## Errors

Use a common error envelope where possible:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A human-readable explanation",
    "request_id": "opaque-correlation-id",
    "details": []
  }
}
```
Do not return credentials, tokens, private paths or sensitive internal diagnostics in error details.

## Pagination

Large collections must support bounded pagination. Document the pagination model, maximum page size, ordering guarantees and behavior when records change during traversal.

## Idempotency

Operations that may be retried and create or charge resources should define idempotency behavior. Clients must not assume a retry is safe unless the API contract says so.

## Authentication and authorization

Authentication establishes the caller's identity. Authorization checks the caller's permissions for the requested action and resource. They are separate requirements.

## Observability

Support correlation/request IDs and structured logs. Logs must redact secrets and sensitive personal data.

## Contract lifecycle

Document ownership, version, stability, rate limits, permissions, error codes and deprecation policy for every public interface.
