# Network and Peer-to-Peer Interoperability

## Design goal

AWENET, CellNet and other network-related projects should be able to exchange peer, resource and service information through documented contracts while retaining independent implementations.

## Requirements for a future common protocol

A protocol specification must define:
- Peer identity and trust establishment.
- Discovery mechanism and privacy implications.
- Transport negotiation and encryption.
- Message framing, schema and protocol version.
- Authorization and consent for each shared resource.
- Resource advertisement, quotas and revocation.
- Timeouts, retry, backpressure and offline behavior.
- Abuse prevention, rate limits and reputation risks.
- NAT traversal assumptions and relay behavior, if applicable.

## Resource-sharing safety

A peer must never receive arbitrary execution rights merely because it is connected. Resource sharing must be opt-in, limited, observable and revocable. A peer should be able to disconnect without corrupting local data.

## Decentralization

Avoid making one mandatory central server a prerequisite for basic peer communication where feasible. Optional discovery, coordination or relay services must be replaceable and clearly identified.

## Status

This document defines requirements only. Existing AWENET and CellNet implementations must be audited separately before claiming conformance.
