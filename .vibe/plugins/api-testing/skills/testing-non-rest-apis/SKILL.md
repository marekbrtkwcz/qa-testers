---
name: testing-non-rest-apis
description: 'Tests APIs that are not REST-shaped — GraphQL, gRPC, WebSockets, and webhooks — with the clients and patterns each protocol actually requires (query languages, protobuf stubs, persistent connections, async event verification). Use when an API is GraphQL, gRPC, WebSocket-based, or webhook-driven, when a request mentions subscriptions, streaming, or event verification, or when REST-shaped test patterns are being forced onto a non-REST API. For REST APIs use api-playwright-test-developer, for spec and schema contract checks (including GraphQL SDL) use testing-api-contracts, for real-dependency behavior use writing-integration-tests, and to audit existing tests use unslop-tests.'
argument-hint: 'Protocol (GraphQL/gRPC/WebSocket/webhook), endpoint or service definition (SDL, proto file, AsyncAPI), auth, and the client library the project already uses'
user-invocable: true
disable-model-invocation: false
---

# Testing Non-REST APIs

Use this skill when the API under test is **not REST-shaped**: GraphQL, gRPC, WebSockets, or webhook-driven event flows. REST patterns — resource URLs, HTTP status codes as the outcome, JSON request/response via `APIRequestContext` — do not transfer, and forcing them produces tests that assert the wrong channel.

This skill routes and sequences the work; the per-protocol patterns live in four resources (Resource Map below). Contract and shape checks stay in `testing-api-contracts` — it already names GraphQL SDL as a contract artifact, and proto compatibility checks belong to the same discipline.

## When to Use

Route by API shape before writing anything:

| The API is | Use |
| --- | --- |
| REST / HTTP JSON | `api-playwright-test-developer` |
| GraphQL | **this skill** (+ `testing-api-contracts` for SDL shape checks) |
| gRPC (unary or streaming) | **this skill** (+ proto compatibility checks adjacent to `testing-api-contracts`) |
| WebSocket / streaming | **this skill** |
| Webhook-driven / async events | **this skill** |
| Any of these, but the question is shape/compatibility | `testing-api-contracts` |
| Behavior across a real dependency (broker, database) | `writing-integration-tests` patterns apply here too |
| Existing tests that may prove nothing | `unslop-tests` |

Trigger phrases: "GraphQL", "gRPC", "protobuf", "WebSocket", "subscription", "streaming", "webhook", "event-driven", "socket.io", "the API returns 200 but with errors".

## Operating Principles

- **Use the protocol's real client.** gRPC needs generated protobuf stubs (`@grpc/grpc-js` and friends); WebSockets need a real WS client (`ws`, `socket.io-client`, or the native `WebSocket`); `APIRequestContext` is HTTP-only and physically cannot carry gRPC or a persistent socket. Detect the client the project already uses before choosing one.
- **Assert the protocol's own error channel.** GraphQL returns HTTP 200 with an `errors` array; gRPC carries status codes in trailers; WebSockets have close codes; webhook receivers fail on signature verification. An HTTP-status-only assertion is blind in all four.
- **Synchronize on the event, never on time.** Async protocols need "wait for this specific message/event, with a bounded timeout" — never a sleep.
- **Delivery semantics are part of the contract.** At-least-once delivery, duplicates, out-of-order events, and reconnects are normal, not exceptional — test them deliberately.
- **Connection lifecycle belongs in fixtures.** Connect/authenticate in setup, close in teardown after `await use(...)`; every connection and subscription has a named owner.
- **Prove the test can fail** with a protocol-appropriate deliberate break (bad signature, dropped message, reordered events, wrong status code) — quote the red and the restored green.

## Workflow

### Phase 0: Identify the protocol and the existing client

Detect what the project already uses (package.json, existing clients, generated stubs). Do not introduce a second client library when one exists. If none exists, propose one and say why.

### Phase 1: Locate the contract artifact

GraphQL SDL, `.proto` files, AsyncAPI document, or the webhook payload documentation. Route shape/compatibility checks to `testing-api-contracts`; this skill owns functional behavior. If no artifact exists, say so — derived contracts are marked as derived.

### Phase 2: Design cases per protocol

Use the matching resource: `./resources/graphql-patterns.md`, `./resources/grpc-patterns.md`, `./resources/websockets-patterns.md`, `./resources/webhooks-patterns.md`. Each lists the cases that catch real defects for that protocol (error channels, authz, streaming shapes, delivery semantics).

### Phase 3: Write the tests

- Real client for the protocol; connection/subscription lifecycle in fixtures with teardown owners.
- Assertions on the protocol's error channel and on real outcomes (data received, side effects persisted), not on HTTP status alone.
- Unique data per test; synthetic payloads only; secrets via env, never committed.
- Browser-side consumers of these APIs (a UI subscribing to a socket) belong to `writing-e2e-tests`; this skill tests the API edge itself.

### Phase 4: Run and prove

Quote the run command and real counts. Run the deliberate-break check appropriate to the protocol: invalid signature, dropped or duplicated message, reordered events, wrong gRPC status, GraphQL error in a 200 response. Restore and confirm green; quote both. Route intermittent failures (reconnect races, message timing) to `stabilizing-flaky-tests`.

### Phase 5: Report

Protocol, client library, contract artifact, cases covered and skipped with reasons, run evidence, deliberate-break evidence, and what remains unverified (other brokers, other client versions, production payload volumes).

## Resource Map

- `./resources/graphql-patterns.md` - clients, errors-in-200, variables vs interpolation, field-level authz, N+1 detection, subscriptions pointer
- `./resources/grpc-patterns.md` - proto as contract, the four call shapes, status codes and deadlines, metadata/auth, reflection
- `./resources/websockets-patterns.md` - real WS clients, connection lifecycle fixtures, message-driven synchronization, reconnect and close-code testing, flake causes
- `./resources/webhooks-patterns.md` - testing the receiver, signature verification and replay protection, duplicate/out-of-order delivery, payload contracts, safe replay of captured deliveries

## Related Skills

- `api-playwright-test-developer` - REST/HTTP JSON APIs; the patterns here deliberately do not apply there
- `testing-api-contracts` - shape and compatibility checks, including GraphQL SDL; proto compatibility is the adjacent discipline
- `writing-integration-tests` - real brokers, databases, and container patterns for the infrastructure these APIs need
- `mocking-network-and-time` - stubbing third-party services these APIs call
- `stabilizing-flaky-tests` - reconnect races and message-timing flakes triaged to root cause
- `unslop-tests` - auditing existing protocol tests for proves-nothing patterns

## Definition of Done

This skill is complete when:

- the protocol and the client library are named, and the client is the project's real one (or its absence is stated)
- the contract artifact is located and shape checks are routed to `testing-api-contracts`
- assertions target the protocol's own error channel, not HTTP status alone
- async behavior is synchronized on events with bounded timeouts, never sleeps
- connection/subscription lifecycle has fixture teardown with named owners
- the run command and real counts are quoted, plus deliberate-break evidence for the protocol
- delivery semantics (duplicates, ordering, reconnects) are either tested or listed as not covered

## References

- GraphQL: https://graphql.org/learn/
- gRPC: https://grpc.io/docs/
- WebSockets (MDN): https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API
- Webhook signature validation (worked example): https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries
