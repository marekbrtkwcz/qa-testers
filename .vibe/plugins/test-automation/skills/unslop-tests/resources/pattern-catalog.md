# Pattern Catalog

The 40 tells the `unslop-tests` skill scans for, grouped by area. Each entry names the tell, its severity tier (T1/T2/T3, see `SKILL.md`), shows the shape of the problem, and states the fix. Pattern numbers are stable: other resources refer to them by number (e.g. pattern 20).

Examples use neutral `test` / `expect` pseudocode. `./resources/framework-spellings.md` has how each tell is spelled in Vitest, Jest, Playwright, and Mocha.

### Assertions that prove nothing

1. **Tautological assertion** (T1). The expected value is computed the way the code computes it, so the test cannot disagree with the code. `expect(total(items)).toBe(items.reduce((s, i) => s + i.price, 0))`. Use a literal from an independent source: the spec, a worked example, a number a human calculated. If you cannot write the literal without running the code, you do not yet know what the function should return.
2. **Assertion that cannot fail** (T1). `expect(result).toBeDefined()`, `toBeTruthy()`, `not.toBeNull()`, `expect(list.length).toBeGreaterThanOrEqual(0)`, `expect(true).toBe(true)`. These pass for almost any return value. Assert the value.
3. **Type check standing in for a behavior check** (T1). `expect(typeof id).toBe('string')`, `expect(Array.isArray(rows)).toBe(true)`. The type system already promises this. Assert what the string is and what is in the array.
4. **Snapshot as the only assertion** (T1). A large snapshot committed without being read passes forever, then turns red across twenty files on one unrelated change. Assert the field that carries the behavior. Keep snapshots for output whose exact shape is the contract, and keep them small enough that a reviewer reads the diff.
5. **"It throws" without saying which error** (T2). `expect(fn).toThrow()` also passes when `fn` throws because the function name is misspelled. Assert the error type and the load-bearing part of the message.
6. **try/catch that can pass silently** (T1). An assertion inside `catch` with nothing forcing the `try` to throw. The day the call stops throwing, the test goes green. Assert on the rejection directly, or declare the expected assertion count.
7. **Unawaited async** (T1). A missing `await` on the act or on a promise-returning assertion. The test function returns, the runner reports a pass, and the assertion runs after nobody is listening.
8. **Coverage theater** (T1). The code is called, nothing meaningful is asserted, a percentage moves. Delete it or give it something to prove.
9. **Assertion on an unchecked step** (T2). A setup call whose failure is ignored, so the real failure surfaces three lines later as a confusing message about undefined.

### Scope and structure

10. **God test** (T2). One test logs in, searches, checks out, and opens the receipt. The first failure hides everything after it, and the name cannot say what broke. Split by behavior, or keep one long path deliberately and say why.
11. **Multi-assert sprawl** (T3). Five unrelated behaviors in one test, so a failure says nothing specific. If the name needs "and", split the test.
12. **Loop-hidden cases** (T3). `for (const c of cases) expect(fn(c.in)).toBe(c.out)`. The failure never says which input broke. Use the runner's parameterized API so each row reports as its own test.
13. **Conditional in a test** (T2). `if (result.items.length) expect(...)`. A branch that can skip the assertion is a test that can pass by accident. Assert the precondition, then assert the behavior.
14. **Testing the library** (T3). Asserting that the HTTP client parses JSON or that the date library adds days. Test your use of it, not it.
15. **Test that depends on another test** (T2). State created by an earlier test, or an order the runner does not guarantee. Run the file in reverse or in isolation to find these.

### Determinism

16. **Hardcoded wait** (T2). `waitForTimeout(2000)`, `sleep(500)`, a bare `setTimeout` in a test body. Too slow when the machine is fast, flaky when CI is loaded. Wait for the condition, not the clock.
17. **Real clock** (T2). `new Date()` inside the expectation, or `Date.now()` compared against another `Date.now()`. Freeze time or inject a clock. Anything asserting on "today" breaks at midnight in some timezone.
18. **Unseeded randomness** (T2). `Math.random()`, a data faker with no seed, a generated UUID inside the assertion. Seed it or inject the generator, and record the seed in the failure output.
19. **Format-dependent assertion** (T2). Asserting a locale-formatted number, a currency string, or a timezone-rendered date. Pin the locale and timezone, or assert on the structured value instead of the rendered string.
20. **Retry as the fix** (T1). `retries: 3`, a per-test retry, a raised timeout on something that flakes. Containment, not a fix. The race is still in the product and the suite now reports it as a pass. Reproduce, diagnose, fix the cause.

### Test doubles

21. **Mock-only test** (T1). Every collaborator is stubbed, so the only thing proven is that the stubs were called. Check it directly: if you deleted the unit under test and asserted on the mocks, would it still pass?
22. **Mocking what you own** (T2). Substituting internal collaborators freezes the current design and makes every refactor a test rewrite. Mock at real boundaries only: clock, network, storage, other people's services.
23. **Stub that lies** (T2). The stub returns a shape the real dependency never produces, so the test passes against a fiction. Pin the shape with a contract test against the real thing, or generate the stub from the real schema.
24. **Assertion on the call instead of the outcome** (T2). `expect(save).toHaveBeenCalledWith(order)` as the whole test. It proves a call happened, not that anything is now true. Assert what a caller can observe.

### Naming and readability

25. **Name that describes the code** (T3). `calls getUserById`, `works correctly`, `should handle edge cases`, `test 1`, `happy path`. State the behavior and the condition: `returns null when the user is soft-deleted`. A reader should know what broke from the failure line alone.
26. **Comment restating the assertion** (T3). `// check that the total is 100` above `expect(total).toBe(100)`. Delete it. Keep a comment only when it says why 100 is the right number.
27. **Ceremonial comment blocks** (T3). `// Arrange`, `// Act`, `// Assert` labelling three one-line sections. Blank lines already show the structure. Keep the labels only where a section is long enough to need them.
28. **Unnamed load-bearing value** (T3). `expect(items).toHaveLength(7)` says nothing about why seven is right. Name it, or derive it visibly from the input.
29. **Setup nobody reads** (T3). A twenty-field fixture where two fields matter. Use a factory with overrides so each test states only what it cares about.

### Data

30. **Real credentials or personal data in fixtures** (T1). A real email, token, customer name, or account number. Committed once means present in history forever. Use obviously synthetic values.
31. **Shared mutable fixture** (T2). One object built at module scope and mutated by several tests. Rebuild per test.
32. **Data assumed to exist** (T2). A hardcoded id from a seeded database or a manually created account. The test passes on one machine. Create what it needs, or make the fixture explicit and owned.

### Containment and suppression

33. **Skip with no owner** (T1). A `skip`, a commented-out test, or a deleted assertion with no issue link and no name attached. Coverage quietly removed.
34. **`only` left in** (T1). One focused test silently disables the rest of the file, and CI reports green.
35. **Suppressed type or lint error in a test** (T2). An ignore comment over the line that would have caught the wrong argument. The suppression is usually pointing at the bug.

### Browser and end-to-end tells

36. **Brittle locator** (T2). A long CSS or XPath chain, `nth(0)`, generated class names, or text that a copy edit will change. Use a role, label, or test id.
37. **`slow()` or a raised timeout as a flake fix** (T1). Same as pattern 20, wearing different clothes.
38. **Screenshot or trace as the assertion** (T3). Capturing artifacts is not asserting. Nobody looks at a passing run's screenshots.
39. **Asserting only on the URL** (T3). `expect(page.url()).toContain('/checkout')` proves navigation, not that checkout works. Assert something on the page.
40. **Logging in through the UI in every test** (T3). Slow, and it makes the login form a dependency of every unrelated failure. Set up the session once, outside the test.
