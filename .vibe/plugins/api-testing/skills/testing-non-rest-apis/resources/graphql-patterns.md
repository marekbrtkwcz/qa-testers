# GraphQL test patterns

Use for GraphQL APIs in `testing-non-rest-apis`. Shape and compatibility checks against the SDL belong to `testing-api-contracts` (it names GraphQL SDL as a contract artifact); this file covers functional behavior.

## 1. Client and request shape

- Use the project's existing client (graphql-request, Apollo Client, urql, or plain `fetch` POST to `/graphql`). Detect before choosing.
- Send **documents as constants with variables**, never string-interpolated queries:

```ts
// bad: interpolation — injection risk, no variable validation, breaks query caching
const query = `query { user(id: "${userInput}") { id email } }`;

// good: document + variables
const USER_QUERY = `query User($id: ID!) { user(id: $id) { id email role } }`;
const response = await client.request(USER_QUERY, { id: userId });
```

## 2. The error channel is not HTTP status

GraphQL frequently returns **HTTP 200 with an `errors` array**. A status-only assertion passes while the operation failed:

```ts
// bad: proves nothing about the operation
const response = await fetch('/graphql', { method: 'POST', body: JSON.stringify({ query }) });
expect(response.status).toBe(200);

// good: assert both channels
const result = await client.request(USER_QUERY, { id });
expect(result.errors).toBeUndefined();       // transport-level and resolver errors surface here
expect(result.data.user.email).toBe(email);   // the behavior under test
```

Test the error path deliberately: request a field the role may not see, or an invalid input, and assert the **error shape** (path, message, extensions.code) — not just that "something failed".

## 3. Cases that catch real GraphQL defects

- **Field-level authorization**: query a field the current role must not read; assert the protocol's answer (error, or `null` with an error entry — whichever the schema specifies), per role.
- **Nullability contracts**: request a non-null field that resolver failed → error must appear; request a nullable field → `null` without error is valid. Mixing these up is the classic GraphQL test bug.
- **N+1 detection**: run a list query and count resolver/DB calls (query logging or a dataloader spy); assert the count stays bounded as list size grows.
- **Input validation**: invalid enum value, missing required variable, wrong variable type → assert the error channel and that no resolver side effect happened.
- **Mutations**: assert the returned payload AND the persisted side effect (re-query or check the DB via `writing-integration-tests` patterns); a mutation that returns success but persists nothing is a defect.
- **Persisted queries / GET vs POST**: if the API supports them, test both transports; cached persisted queries behave differently under auth changes.

## 4. Subscriptions

GraphQL subscriptions run over WebSocket (or SSE) — connection lifecycle, message-driven synchronization, and reconnect testing are in `./websockets-patterns.md`. Here: assert the subscription **payload shape** against the SDL and that unauthorized subscriptions are rejected at connect time.

## 5. Contract handoff

- SDL shape, breaking-change detection between schema versions, fixture validation → `testing-api-contracts`.
- Real database behavior behind resolvers (N+1 at volume, transaction semantics) → `writing-integration-tests` patterns.

## Good vs bad

```ts
// bad: status-only, interpolation, no error-channel assertion
// good: document + variables, errors asserted, behavior asserted, authz case included
```
