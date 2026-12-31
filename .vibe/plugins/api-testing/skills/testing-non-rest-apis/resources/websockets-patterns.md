# WebSocket test patterns

Use for WebSocket / streaming APIs in `testing-non-rest-apis`. The defining differences from HTTP tests: a **persistent connection** with a lifecycle, **message-driven** synchronization, and **connection-level** failure modes (close codes, reconnects).

## 1. Client and lifecycle

- Use a real WS client: `ws`, `socket.io-client`, or the native `WebSocket` (Node 22+). Detect the project's existing client first; Socket.IO is its own protocol layer over WS — test through the client the app actually uses.
- Connection lifecycle in fixtures: connect (+ authenticate) in setup, close in teardown after `await use(...)`. Every connection and every subscription has a named owner; leaked sockets are the classic suite-slowing bug.

## 2. Auth on connect

- Token placement varies: subprotocol, header (browser limits this), or query param. Test the project's actual mechanism.
- Assert the connect-time rejection path: invalid/expired token → connection refused or close code — assert the **close code/reason**, not a generic error.
- Query-param tokens leak into logs — if the project uses them, that is a finding to report (`testing-application-security` adjacent), not a pattern to copy.

## 3. Message-driven synchronization (never sleep)

```ts
// bad: fixed sleep hoping the message arrived
await socket.send(JSON.stringify({ type: 'subscribe' }));
await new Promise((r) => setTimeout(r, 500));

// good: wait for the specific message with a bounded timeout
function nextMessage(socket, predicate, timeoutMs = 5000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for message')), timeoutMs);
    const onMessage = (data) => {
      const msg = JSON.parse(data.toString());
      if (predicate(msg)) { clearTimeout(timer); socket.off('message', onMessage); resolve(msg); }
    };
    socket.on('message', onMessage);
  });
}
```

Always bound the wait: an unbounded listener turns a defect into a hung CI job.

## 4. Cases that catch real defects

- **Ordering**: send A then B, assert receipt order matches the protocol's guarantee (or document that none exists).
- **Reconnect**: kill the connection server-side (or close the socket), assert the client's reconnect behavior and **resynchronization** (missed messages replayed or state re-fetched) — a reconnect without resync silently loses data.
- **Close codes**: server-initiated close (policy violation, auth expiry) → assert code + reason; client cleanup on close.
- **Heartbeat**: ping/pong timeout behavior — dead connection detected within the stated interval.
- **Duplicate/out-of-order delivery**: if the protocol allows it, test that the consumer handles it (idempotent handling, sequence numbers).
- **Backpressure basics**: a slow consumer with a fast producer — assert the documented behavior (drop, buffer bound, disconnect) rather than letting the test hang.

## 5. Flake causes specific to sockets

- Timing assumptions (fixed sleeps) — replace with message waits (above).
- Message loss between subscribe and first event — subscribe before triggering the action.
- Reconnect storms in CI — bound reconnect attempts in tests.
- Leftover connections from previous tests — teardown ownership (section 1).

Route persistent flakiness to `stabilizing-flaky-tests`; quote the deliberate-break evidence (e.g., server closes with policy code → client asserts the code) in the report.

## Good vs bad

```ts
// bad: sleep-based sync, no teardown, status-code thinking
// good: fixture-owned connection, bounded message waits, close-code and reconnect cases, teardown verified
```
