# Identifier Namespace Registry

This registry prevents different projects from assigning conflicting meanings to identifiers.

| Identifier family | Intended entity | Namespace owner | Syntax/status |
|---|---|---|---|
| User principal | Human account | TBD | TBD |
| Organization | Group/company/community | TBD | TBD |
| Device | Device or installation | TBD | TBD |
| Service | Application/service instance | TBD | TBD |
| Peer | Network participant | TBD | TBD |
| Resource | Shareable object/resource | TBD | TBD |

## Rules
Identifiers must be opaque, non-secret and scoped to a defined namespace. Display names are mutable and must not be treated as identifiers. An identifier alone never grants permission. Do not encode personal data. Reserve and document a namespace before production use.

All syntax and ownership fields remain TBD until accepted through an ADR.
