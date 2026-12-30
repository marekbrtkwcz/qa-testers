# Case Design Lenses

The lens table for Phase 2 of `SKILL.md`: list the behaviors to cover before writing code. Each lens maps to a
standard test design technique.

| Lens                | Technique                | What to cover                                                                        |
| ------------------- | ------------------------ | ------------------------------------------------------------------------------------ |
| Happy path          | -                        | The main expected behavior with typical input                                        |
| Input classes       | Equivalence partitioning | One representative per meaningfully different input group                            |
| Boundaries          | Boundary value analysis  | Empty, zero, one, min, max, off-by-one, just outside the range                       |
| Rule combinations   | Decision table           | Each meaningful combination of the flags or conditions that drive branching          |
| Invalid input       | Negative testing         | Wrong type, malformed value, missing required field                                  |
| Error paths         | Negative testing         | Thrown errors, rejected results, failure return values                               |
| State transitions   | State transition testing | Behavior that depends on prior state or call sequence, including invalid transitions |
| Contract guarantees | -                        | Idempotence, immutability of inputs, ordering, defaults                              |
| Known-risky spots   | Error guessing           | Places this unit or its neighbors have broken before                                 |

Prefer a representative case per class over exhaustive permutations. Coverage of behavior beats coverage of lines.
When several inputs combine, cover the pairs that matter rather than the full cross-product.

## When examples are the wrong tool

Some behaviors are defined by a rule that holds across the whole input space, not by a handful of cases. Where the project already has a property-based library, a single property earns more than twenty examples:

- **round trips** - `decode(encode(x))` equals `x` for any `x`
- **invariants** - the total never goes negative; the output is always sorted; every input item appears exactly once
- **idempotence** - applying it twice changes nothing after the first time
- **equivalence** - the fast path and the obvious slow path agree

Two conditions before reaching for one: the property must come from an independent source of truth, not from re-describing the implementation, and failures must be reproducible - record the seed and pin the failing case as a normal example test once it is found. Do not introduce a new library for this without asking.
