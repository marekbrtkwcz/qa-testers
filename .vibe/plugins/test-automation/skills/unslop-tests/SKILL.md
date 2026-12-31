---
name: unslop-tests
always-on-invariant: "A test that cannot fail proves nothing. No tautological assertions, no mock-only tests, no hardcoded waits, no retries used as a fix. Every new or edited test must be seen failing against the broken behaviour before it counts as passing."
description: 'Cuts AI tells from test code: tests that pass without proving anything, tautological assertions, mock-only tests, hardcoded waits, coverage theater, vague names, swallowed errors, retries used as fixes. Use whenever test code is written, changed, or reviewed, including tests produced as a side effect of a feature task, and applies even when a test is pasted inline with only "good to ship?" and no request for review. Also use when the request mentions "are these tests any good", "this test always passes", or "clean up these tests". Must always apply to test code. When the request is to write, backfill, or extend tests rather than audit them, use writing-unit-tests.'
argument-hint: 'Test files, paths, or a diff to audit (defaults to the working diff against the base branch)'
user-invocable: true
disable-model-invocation: false
---

# Unslop Tests

Cut AI tells from test code.

A generated test suite reads well, runs green, and often proves nothing. That combination is the whole problem: the suite looks like coverage, gets reviewed like coverage, and fails to notice the bug it was written for. This skill names the tells so they can be caught by sight, then proves the important ones by running code.

## Process

1. Read the test code in scope.
2. Scan for the patterns in `./resources/pattern-catalog.md`. Tag each finding with its tier.
3. Fix. Preserve what the test was trying to prove; if it was trying to prove nothing, say so instead of polishing it.
4. Prove every Tier 1 finding by running code. Break the behavior, watch the test, paste the output.
5. Self-audit: "which of these tests would still pass if I deleted the feature?" Fix what survives.

## Scope

Use the files or diff the caller gives you. Otherwise use the working diff against the base branch, default `main`, including uncommitted changes.

When auditing a whole suite rather than a diff, say how much of it you actually read. A sampled audit reported as a full one is its own kind of slop.

## Severity tiers

Not all tells are equal. Rank every finding.

- **Tier 1 - the test is a lie.** It passes while the behavior is broken, or it hides a real defect. Blocks the change. Must be proven by execution, not by reading.
- **Tier 2 - the test will fail for the wrong reason.** It passes today and breaks on an unrelated refactor, a slow CI machine, or a different timezone. Fix now or file it.
- **Tier 3 - the test is unreadable.** It works, but its failure output tells nobody what broke. Fix while you are in the file.

Report tiers in that order. A page of naming nits above one silently passing test buries the thing that matters.

## Patterns to detect and fix

The 40 tells to scan for, grouped by area with tier and fix, are in `./resources/pattern-catalog.md` - read it when auditing for specific tells.

## What good test code looks like

Removing tells is half the job. A test stripped of every pattern above can still be pointless. The tests worth keeping share these traits.

- **One reason to fail, and the name says which.** The failure line is the bug report.
- **The expected value came from outside the implementation.** A spec, a worked example, a number someone computed by hand. Never from running the code and pasting what came out.
- **It has been seen red.** Not assumed red. Broken on purpose, watched fail, restored.
- **The boundaries are the ones that actually break.** Chosen because the rule changes there, not because zero and one are traditional.
- **The setup states only what matters.** A reader can tell which input drives the behavior.
- **It survives a rename.** Restructure the internals without changing behavior and the test still passes.
- **When it fails on CI, the output is enough to act on.** No "expected true, received false".

## Prove the Tier 1 findings

A test-quality writeup that sounds right is worthless. It reads as convincing whether or not it is true. So do not hand back the reading. For every Tier 1 finding, get as far down this ladder as is cheap and say where you stopped.

1. You said the test is weak. Worthless on its own.
2. You pointed at the line. A real `file:line`.
3. You showed by reading that the assertion cannot tell pass from fail.
4. You broke the behavior the test claims to cover, ran the test, and it stayed green. Paste the command and the output.
5. You fixed the test, broke the behavior again, and watched it go red. Then restored the code and watched it go green.

Rung 4 is the whole point and it is usually one edit and one command. Any Tier 1 finding you did not get to rung 4, mark unproven and do not report it as settled. Do not round up.

`./resources/mutation-check.md` has the per-runner commands, how to choose which behavior to break, and what to do when the whole file is too slow to iterate on.

Two more checks worth running on anything you changed:

- **Isolation check.** Run the file alone, then in a random order, then with concurrency off and on. Each configuration accuses a different cause.
- **Refactor check.** Rename internals without changing behavior. The test must still pass.

## Report format

Lead with what is broken, not with what you read.

- **Tier 1, proven.** Each one: the tell, `file:line`, what you broke, the command, the output showing it stayed green, and the fix.
- **Tier 1, unproven.** Same, with the reason you could not run it.
- **Tier 2 and Tier 3.** Grouped, one line each, `file:line` and the tell by name.
- **Cleared.** Patterns you checked that this suite does not have. Short.
- **Coverage of this audit.** Which files you read, and which you sampled or skipped.
- **Design findings.** Untestable seams, boundaries in the wrong place, a unit that needed six mocks. Raise them as findings; fixing production code is its own change, not part of a test cleanup.

`./resources/audit-report-template.md` has the shape filled in.

## Common Rationalizations

| Rationalization | Reality |
| --- | --- |
| "This assertion is obviously weak, no need to run anything" | Reading is rung 3. Rung 4 is usually one edit and one command: break the behavior, run the test, paste the green. Otherwise the finding is reported as unproven. |
| "The snapshot diff is just noise, update it" | Accepting an unread snapshot is how a regression becomes the new baseline. Read the diff; if no reviewer can, replace it with assertions on the fields that carry the behavior. |
| "I'll loosen the assertion so the cleaned-up test passes" | If the honest test goes red, it found a defect. Report it as Tier 1; the code is what changes, not the expectation. |
| "This test is pointless, I'll just delete it" | Deletion removes whatever coverage it did have. Delete only after naming what it covered and whether another test covers it, and say so in the report. |
| "I read a few files, the rest look the same" | A sampled audit reported as full hides exactly the files you skipped. State which files were read in full and which were sampled. |
| "Adding a retry will stop it flaking while I clean up" | That turns a flake into a passing defect. Run the isolation check, find the cause, and report it if you cannot fix it now. |

## Red Flags

- A Tier 1 finding with no `file:line`, or with no pasted command and output and not marked unproven.
- A fixed test that was never shown red against broken behavior.
- A snapshot file updated in the diff with no statement that its contents were read.
- An expected value changed to the observed output during "cleanup".
- A test deleted, skipped, or given `retries`, `slow()`, or a raised timeout without a line in the report.
- Production files changed in a test-cleanup diff.
- The report opens with naming or comment nits while a Tier 1 finding sits further down.
- "Audited the suite" with no list of files read.

## Resource Map

- `./resources/pattern-catalog.md` - the full 40-pattern tell catalog with tiers and fixes; read when auditing for specific tells
- `./resources/test-slop-before-after.md` - worked before/after pairs for every Tier 1 pattern
- `./resources/mutation-check.md` - how to run the break-it check per runner, and how to pick what to break
- `./resources/framework-spellings.md` - how each tell is written in Vitest, Jest, Playwright, and Mocha, with the fix
- `./resources/audit-report-template.md` - the report shape

## Related Skills

- `writing-unit-tests` - the authoring workflow. Use it to write the tests, use this skill to judge them afterwards
- `writing-unit-tests-quick` - the compact authoring path for routine tests
- `test-driven-development` - when the test should come first, which removes several of these patterns by construction
- `designing-test-data` - when the fixtures and boundary values need real design
- `code-review-advanced` - the broader review; this skill is its test lens
- `static-code-analysis-typescript` - when the production code, not the test, is the real problem

## Definition of Done

This skill is complete when:

- the report lists the files read in full and the files sampled or skipped
- every finding carries a tier, a pattern name, and a real `file:line`
- every Tier 1 finding has the command and pasted output showing the test green against broken behavior, or is marked unproven with a reason
- every fixed test has two quoted runs: red against the broken behavior, green after restoring it
- every touched file has quoted runs alone, in random order, and with concurrency toggled
- the diff adds no retry, raised timeout, `slow()`, or skip as a flake fix
- every deleted test is listed with the coverage it held and what now covers it, if anything
- the diff changes no production file; testability problems appear under Design findings
- the report's first section is Tier 1
