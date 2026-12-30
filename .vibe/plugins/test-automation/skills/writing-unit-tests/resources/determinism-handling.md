# Determinism Handling

The source-to-handling table for Phase 4 of `SKILL.md`: a unit test must produce the same result on every machine,
in any order, forever. Handle each source explicitly:

| Source                        | Handling                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Current time and dates        | Inject a clock or freeze time; never assert against "now"                                                          |
| Randomness and generated IDs  | Inject the generator or seed it                                                                                    |
| Timeouts, delays, retries     | Use the runner's fake timers; never `sleep` for a real duration                                                    |
| Async results                 | Await or return every promise; assert on rejections explicitly, never with a bare try/catch that can silently pass |
| Concurrency and ordering      | Assert on the set of outcomes when order is not part of the contract                                               |
| Locale, timezone, encoding    | Pin them, or assert on structured values instead of formatted strings                                              |
| Environment variables, config | Set them per test and restore them afterwards                                                                      |
| Shared fixtures               | Rebuild state per test; never depend on data another test created                                                  |

If a test cannot be made deterministic at the unit level, that is the signal it belongs in integration coverage.
