# gRPC test patterns

Use for gRPC APIs in `testing-non-rest-apis`. gRPC is not HTTP/JSON: `APIRequestContext` cannot carry it. Tests use generated protobuf stubs over a real channel.

## 1. Proto is the contract

- The `.proto` file defines messages, services, and status semantics. Compatibility checks between proto versions (field removal, type change, reserved fields) are the adjacent discipline to `testing-api-contracts` — tools like `buf breaking` classify them; route those checks there, keep functional behavior here.
- Generate stubs from the proto the project actually uses; do not hand-write message shapes that can drift from the proto.

## 2. Client and channel

- Use the project's generated stubs (`@grpc/grpc-js` in TS/Node, or the language's equivalent). Detect before choosing.
- Channel lifecycle belongs in fixtures: create the channel/client in setup, `close()` in teardown after `await use(...)`; every channel has a named owner.
- Auth travels in **metadata** (e.g., `authorization` header via `Metadata`), not in the message body — test that metadata propagation works and that missing/expired credentials produce `UNAUTHENTICATED`, not a generic failure.

## 3. The four call shapes — each needs its own test pattern

| Shape | Pattern | Cases that catch defects |
| --- | --- | --- |
| Unary | single request → single response | status code, message content, deadline exceeded |
| Server streaming | one request → stream of responses | first/last message, stream completion, error mid-stream, cancellation |
| Client streaming | stream of requests → single response | aggregation correctness, early termination, flow control under many messages |
| Bidirectional streaming | stream both ways | interleaving, ordering, backpressure, close semantics |

For every streaming shape, test **completion and termination**, not only the first message: a stream that never ends, or ends early, is the defect streaming tests exist to catch.

## 4. Assert the gRPC status channel

- Status codes travel in trailers (`grpc.status`): `OK`, `INVALID_ARGUMENT`, `NOT_FOUND`, `UNAUTHENTICATED`, `PERMISSION_DENIED`, `DEADLINE_EXCEEDED`, `UNAVAILABLE`. Assert the code **and** the message/details, not "an error occurred".
- HTTP-status thinking does not apply: there is no 404; there is `NOT_FOUND`.

```ts
// bad: expecting an HTTP-style failure
await expect(call).rejects.toThrow('404');

// good: assert the gRPC status code and details
try {
  await client.getOrder({ id: 'missing' });
  throw new Error('expected NOT_FOUND');
} catch (err) {
  expect(err.code).toBe(grpc.status.NOT_FOUND);
  expect(err.details).toContain('order');
}
```

## 5. Deadlines and cancellation

- Set explicit deadlines in tests and assert `DEADLINE_EXCEEDED` behavior for a slow method (use a stubbed slow server or a test-only delay).
- Cancellation: cancel a streaming call mid-stream and assert the server observed the cancellation (cleanup happened, no leaked goroutines/handles).

## 6. Infrastructure

- Real server for integration-level tests: containerized service or in-process test server (`writing-integration-tests` patterns for containers and isolation).
- TLS: test with the same TLS mode as production; plaintext in tests while prod uses TLS hides handshake/auth defects.
- Server reflection: if enabled, use it for discovery in dev; assert it is **disabled** in production-like configs if the security posture requires it (`testing-application-security` adjacent).

## Good vs bad

```ts
// bad: HTTP thinking, no status channel, no stream termination check
// good: stub from the real proto, status code + details asserted, stream completion asserted, deadline case included
```
