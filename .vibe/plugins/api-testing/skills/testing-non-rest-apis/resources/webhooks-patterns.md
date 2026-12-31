# Webhook & async-event test patterns

Use for webhook-driven APIs in `testing-non-rest-apis`. The mindset shift: **you test the receiver, not the sender**. The sender (Stripe, GitHub, your own event bus) delivers when it delivers; your code's obligation is to verify, handle, and persist correctly under real delivery semantics.

## 1. What to test on the receiver side

- **Signature verification**: valid signature accepted, invalid/tampered payload rejected, wrong secret rejected. Assert the rejection path (status + no side effect), not only the happy path.
- **Replay protection**: timestamp tolerance — an old-but-validly-signed delivery outside the tolerance window must be rejected (this is what stops replay attacks).
- **Duplicate delivery** (at-least-once is the norm): the same event delivered twice must produce **one** side effect. Assert row counts / idempotency-key behavior, and name the enforcement mechanism (unique constraint, idempotency key, dedup store).
- **Out-of-order delivery**: event B processed before event A must not corrupt state — assert the documented behavior (reject, queue, or handle via sequence numbers).
- **Payload contract**: validate the payload against its schema on receipt — route shape checks to `testing-api-contracts`; undocumented fields are findings.

## 2. Test mechanics

- **Direct POST in tests**: construct the delivery (headers + raw body) and POST it to the receiver endpoint — no tunnel needed in CI. Sign it with the test secret using the provider's documented algorithm (HMAC-SHA256 over `timestamp.body` is the common shape; follow the provider's doc, e.g. GitHub's validating-webhook-deliveries guide linked in the skill References).
- **Raw body matters**: signature verification usually covers the **raw** request body — frameworks that pre-parse JSON can break verification. If the project verifies signatures, test with the raw body exactly as received.
- **Local dev vs CI**: tunnels (ngrok etc.) are for manual exploration only; CI tests POST directly. Say which mode a result comes from.
- **Side effects over status**: a 200 response means nothing if the event was not persisted/processed. Assert the side effect (row created, message queued, email sent via a spy) — and assert **no** side effect on rejected deliveries.

## 3. Safe replay of captured deliveries

- Captured real deliveries can contain personal data and secrets: **redact before storing or replaying** (tokens, emails, ids) — same discipline as exploration capture redaction.
- Prefer synthetic events built from the documented schema over replayed production payloads; replay only when reproducing a specific defect, with redaction applied.

## 4. Cases that catch real defects

| Case | Defect it catches |
| --- | --- |
| Invalid signature | auth bypass on the receiver |
| Old timestamp, valid signature | missing replay protection |
| Same event twice | non-idempotent handler → duplicate side effects |
| Events out of order | state corruption (e.g., "shipped" before "paid") |
| Payload missing a required field | handler crash or silent partial processing |
| Retry after handler failure | poison messages looping forever without a dead-letter path |

## 5. Infrastructure

- Real broker/queue behind the receiver → `writing-integration-tests` patterns (containers, isolation strategy).
- Dead-letter behavior: a repeatedly failing event must land in the documented dead-letter path — assert it exists, or report its absence as a finding.

## Good vs bad

```ts
// bad: POST an unsigned JSON body, assert 200, done — proves nothing about verification or processing
// good: properly signed raw-body delivery, signature/replay/duplicate cases asserted, side effects asserted, redaction applied to any captured payload
```
