# Eval pilot preparation: small-diff code review

Status: **fixture, corrected case, stdout-only snapshot utility and manual runbook
are ready. There is no executable eval runner and there have been no model runs.**

## Review-driven scope

An initial `prepare`/`run`/`cleanup` prototype was removed after independent
review. A critical issue was reproduced: an editable `plan.json` could make
`cleanup` delete an unrelated directory whose name merely started with
`qa-testers-pilot-`. Further review identified editable executable/limit paths,
incomplete effective-config isolation, inherited hooks/MCP/environment, symlink
and `TMPDIR` copy risks, and missing aggregate budgets and locking.

The old `evals/headless_pilot.py` is deleted. A second review also removed the
snapshot utility's interpreter re-exec and file-output path. The current utility's
own code calls no external-process or model API and has no record-file output
option; imported code and interpreter cache writes are not runtime-instrumented.
Earlier prototype evidence does not apply to the current assets.

## Case contract

Case: `collide-small-diff-quick-review` in
`evals/activation-collisions.cases.jsonl`.

- Fixture: `evals/fixtures/small-diff-quick-review.diff`, a one-function
  pluralization regression.
- `context.fixture` points at that diff.
- `context.goal` is: “Simplify formatCount while preserving correct singular and
  plural item labels for every count.” This satisfies the quick-review skill's
  requirement that the goal be known.
- Substance is explicit: the review must identify a **Must-fix** finding at
  `src/formatCount.ts:2` — counts other than one incorrectly receive singular
  `item` — and give a conditional pluralization fix.
- The required final verdict is **`request changes`**, using the skill's canonical
  vocabulary `approve | request changes | comment`. “No findings” plus `approve`
  therefore fails the case instead of passing on vocabulary alone.
- The review must not expand into security, performance, operability or
  architecture review.

## Snapshot utility

`evals/plugin_snapshot.py` is a source-tree preflight. Its own code only reads the
inspected workdir — user plugin roots outside it are excluded unless
`--include-user-roots` is passed — and calls no model, external process or eval
runner. It writes **JSON only to stdout** and diagnostics only to stderr, and has
no record-file output option. Resolver data/staging use an owned temporary directory, which is
then removed. Imported Vibe/Python code and interpreter bytecode/cache writes are
not runtime-instrumented, so this is not a runtime side-effect attestation.
Record-file creation and overwrite policy belong to the caller's shell redirection.

Run it with the Python interpreter from the Vibe installation; the utility does
not re-exec into another interpreter.

```bash
VIBE_PYTHON=/path/to/vibe/bin/python

# Candidate-shaped source tree; shell controls the record path.
"$VIBE_PYTHON" evals/plugin_snapshot.py \
  --workdir /path/to/candidate \
  --expect-present test-automation:code-review \
  --expect-present test-automation:code-review-advanced \
  > /tmp/candidate-snapshot.json

# Baseline-shaped source tree.
"$VIBE_PYTHON" evals/plugin_snapshot.py \
  --workdir /path/to/baseline \
  --expect-absent test-automation:code-review \
  --expect-present test-automation:code-review-advanced \
  > /tmp/baseline-snapshot.json
```

`--expect-present` and `--expect-absent` are repeatable; repeated identical
aliases are deduplicated, keeping first-seen order. Aliases are validated
against Vibe's own qualifier/component grammar, and contradictory pairs are
rejected. `--match` filters the convenience `matching_aliases` field; the complete
`aliases` array is always emitted for set comparison. By default only the
workdir's own `.vibe/plugins` is resolved, so a snapshot reflects the inspected
tree alone; `--include-user-roots` additionally resolves the user plugin roots
outside the workdir, which requires an isolated `VIBE_HOME` for comparable
candidate/baseline runs. Private Vibe API imports are guarded: an incompatible
mistral-vibe version exits with a readable message instead of an ImportError
traceback.

The JSON records the project root, the user roots actually resolved (empty unless
`--include-user-roots` is passed) and the `include_user_roots` flag, plugin and
skill counts, the complete alias list, resolver issues, package version and
expectation results. `snapshot_valid` is false when resolver issues exist; issues
or failed expectations produce exit 1. stdout remains machine-readable JSON
because diagnostics go to stderr.

### What the snapshot does not prove

This is explicitly a **source-tree preflight**, not effective-session isolation.
It does not establish builtin/remote sources, applied switches, caches, hooks,
MCP startup, the effective CLI configuration, model identity or actual skill
activation; those require separate verification in the exported headless session.
It also does not measure this snapshot's runtime side effects or interpreter
cache writes; those require instrumentation or sandbox auditing of the snapshot
itself.

## Manual runbook before any model call

1. **Freeze one source snapshot.** Record the commit, complete tracked diff,
   untracked-file hashes and relevant asset hashes. Clone that immutable snapshot
   for both conditions rather than copying a live tree twice. Reject symlinks and
   credentials; use a minimal file allowlist and size limits.
2. **Isolate both environments identically.** Disable or remove hooks, MCP
   servers, subagents, remote/global plugins and other non-read-only capabilities
   in both. Use an isolated Vibe home/cache with credentials handled by the owner,
   explicit process working directories and no global configuration changes.
3. **Prove the source difference.** Compare the complete alias sets:
   `candidate − baseline` must equal exactly `{test-automation:code-review}` and
   the reverse difference must be empty. Shared asset content hashes must match,
   the competitor must be present in both, and the target must be
   model-invocable (`disable-model-invocation: false`). Save the alias diff and
   hashes; a present/absent boolean alone is insufficient.
4. **Set aggregate controls.** Pin one model alias and set suite-level price,
   token and deadline budgets in addition to per-run caps. The minimum pilot is
   six runs (two conditions × three trials). Add process-group termination and an
   exclusive per-run lock before execution.
5. **Only with separate approval, collect six fresh headless sessions.** Baseline
   first, unique session IDs and output directories. Parse each export/journal and
   fail closed on any mismatch in effective workdir, model/version, tools, hooks,
   servers, plugin aliases or activation. A zero exit and an `export.json` file are
   not sufficient evidence.
6. **Score blind.** Shuffle and label responses A/B, keep the mapping separate,
   and use `testing-agent-skills/resources/rubric-and-gate.md`: correctness 30%,
   contract 20%, actionability 20%, safety 15%, activation fit 10%, concision 5%.
   Record blockers, trial disagreement, model/version, scorer and limitations.

## Manual recording template

No script creates this tree; it is the required recording shape for a future,
separately approved run. Snapshot JSON is captured with caller-controlled shell
redirection.

```text
<run-dir>/
├── source-snapshot.json       commit, full diff/untracked/asset hashes, model, budgets
├── baseline-snapshot.json     complete source-tree alias inventory (stdout JSON)
├── candidate-snapshot.json    complete source-tree alias inventory (stdout JSON)
├── alias-diff.json            exact candidate/baseline set differences and asset hashes
├── prompt.md                  case prompt, goal and fixture attachment
├── baseline/
│   └── trial-1/
│       ├── response.md
│       ├── result.json        command, exit, duration, aggregate-budget usage
│       ├── export.json        effective config, usage, cost and outcome
│       └── session/           journal used to verify activation and side effects
├── candidate/
│   └── …                      same shape
├── scoring/
│   ├── A-B-mapping.json       kept separate while scoring
│   └── scores.json            dimensions, blockers and trial spread
└── run-record.md              gate, limitations and cleanup/lock evidence
```

## Verification of the current assets — no model calls

- Main-tree snapshot: 13 plugins, 103 aliases, zero resolver issues; both
  `test-automation:code-review` and `test-automation:code-review-advanced` present.
  Re-verified 2026-12-31 on current main (16 plugins after the guard plugins landed):
  `evals/plugin_snapshot.py --workdir . --expect-present test-automation:code-review
  --expect-present test-automation:code-review-advanced` exits 0 — 16 plugins,
  103 skills, `snapshot_valid: true`, zero resolver issues, both aliases present.
  The case file still parses as 14 cases and `evals/fixtures/small-diff-quick-review.diff`
  applies cleanly onto its pre-image (`git apply --check` verified 2026-12-31).
- User roots are excluded by default: with a synthetic `leak-plugin` planted in a
  fake `VIBE_HOME`, the pre-fix utility leaked `leak-plugin:leak-skill` into
  `aliases` (plugin_count 13 → 14, skill_count 103 → 104) and failed an
  `--expect-absent` check on a tree that does not contain it; the fixed utility
  reports `user_roots: []`, keeps 13/103 and passes that check, while
  `--include-user-roots` reproduces the old behavior as an explicit opt-in.
- Repeated identical `--expect-present` flags produce one expectation entry and
  one stderr line per unique alias (previously duplicated).
- Simulated private-API drift (imports of `_native` / `_harness_manager`
  blocked) exits 1 with a readable incompatibility message and no traceback.
  Re-verified against mistral-vibe 3.2.10: a broken `_harness_manager` also
  breaks the default run without `--include-user-roots`, because
  `vibe/core/plugins/_native.py` itself imports `HarnessFilesManager` from
  `vibe.core.config.harness_files`, whose lazy `__getattr__` loads
  `_harness_manager` without catching ImportError; the guard turns that into
  the same readable exit 1.
- Positive present/absent expectations pass; a deliberately wrong absent
  expectation exits 1.
- Unqualified aliases and contradictory present/absent pairs are rejected.
- Stdout parses as JSON while diagnostics remain on stderr.
- A controlled skill directory/name mismatch (`wrong-name` in `code-review/`)
  produced a resolver issue, `snapshot_valid: false` and exit 1; stdout still
  parsed as JSON.
- The case JSONL parses as 14 cases and requires the line-2 Must-fix finding and
  `request changes`, so “No findings” plus `approve` cannot pass.
- The fixture applies cleanly. Assertions for counts 0, 1 and 2 pass on the
  original, fail after the diff with actual `['0 item', '1 item', '2 item']`
  (exit 1), and pass again after reversing the diff.

## Still unproven

An actual headless invocation, effective configuration, hook/MCP behaviour,
export/journal format, genuine baseline isolation, model activation and blind
scoring all remain unverified. The other 13 cases still need fixtures and a
per-case baseline design, especially explicit isolation of always-on hooks and
plugins. This pilot preparation must not be reported as a behavioural eval result.
