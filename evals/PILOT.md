# Eval pilot preparation: small-diff code review

Status: **run once, on 2027-01-01** (six sessions, $0.11). Both conditions found the
bug; the skill changed the form of the review. Record and limits:
`evals/runs/2027-01-01-small-diff-quick-review.md`. Every further paid run
needs a budget and an explicit go-ahead from the owner.

## Running the pilot

Needs Linux with `bwrap`, git and mistral-vibe 3.2.10 installed with `uv tool`.
`RUN_DIR` must be a new directory outside the repository.

```bash
# Offline: builds both trees, checks them, runs six stub sessions (about 20 s, free).
python3 evals/pilot.py RUN_DIR

# Paid: the same offline check first, then six sessions, baseline first.
# MISTRAL_API_KEY must already be exported; do not put it on the command line.
python3 evals/pilot.py RUN_DIR --real \
  --suite-max-price 1 --suite-max-tokens 1000000 --suite-minutes 30
```

The default model is `mistral-large-4-0` with `--thinking high`, at the prices built
into Vibe 3.2.10. Any other model needs `--prices IN OUT CACHED`: Vibe treats an
unknown price as 0, and `--max-price` stops nothing at price 0.

What the runner does:

- **Trees.** Both come from `git archive` of one commit and hold only `.vibe/plugins`
  and `src/formatCount.ts` with the diff applied. `hooks.toml` files are left out of
  both; `code-review` is left out of the baseline. `evals/` stays out because it
  states the expected answer.
- **Sandbox.** Each session runs in `bwrap` with an empty home, so user config,
  `~/.agents`, the keyring and D-Bus are not reachable. The source tree is read-only.
  Offline sessions have no network.
- **Permissions.** Of the tools that touch files or processes, only `read_file` and
  `skill` may run. Vibe still lists `bash`, `write_file`, `edit` and `run_typescript` to
  the model. The offline check calls them, also from inside `run_typescript`, and
  requires a policy denial each time. `run_typescript` itself can still compute, and
  `search_tool_functions` can still list tools. A session in which any other tool
  succeeded, or any non-builtin hook ran, stops the pilot.
- **`--trust` is required.** Without it Vibe ignores the project's `.vibe/` with only
  a warning, and both conditions would silently be the same.
- **Request comparison.** The stub records what the model would be sent. After session
  IDs and package hashes are normalised, the only allowed difference is the
  `test-automation:code-review` catalog line. Anything else stops the pilot.
- **Activation** is read from the session journal: a `skill.read` call that succeeded,
  or a direct read of a `SKILL.md`. A denied or failed load does not count.
- **Budgets.** Each session gets an even share of what is left of the price, token
  and time budgets. Vibe checks price and tokens after each model call, so a
  session can overshoot by one call.
- **Stops** on the first session that does not finish, on an effective-config
  mismatch, or if the API key turns up in any output file.
- **Scoring.** Responses are copied to `scoring/blind/` under random labels. Fill in
  `scoring/scores.json` before opening `DO-NOT-OPEN-mapping.json`. Score activation fit
  after unblinding, from `skills_loaded`.

There is no plan file to edit and no cleanup command: the defects that got the first
prototype removed cannot recur in that form. Delete run directories by hand.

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

- Runner, checked offline 2027-01-01 against commit `6597a90`: the request difference is
  the one expected line; activation is detected in the candidate and absent in the
  baseline when the stub asks for the skill in both; the token, price and time caps end
  sessions as `token_limit`, `price_limit` and `deadline`. A second concurrent run, an
  existing `RUN_DIR`, a `RUN_DIR` inside the repository, and `--real` without budgets or
  a key are refused. The six-session loop and the blind sheet were exercised with the
  stub in place of the API.

## Still unproven and known limits

- The bug in the fixture is easy to spot: the baseline found it in all three trials, so
  the pilot mostly measures output format and activation. Three trials per condition
  can show a large effect, not a small one.
- Random labels do not hide the condition: the skill's output format gives it away.
- In the baseline, the description of `code-review-advanced` still refers to the
  missing `code-review`. Shared files are kept identical on purpose.
- Hooks are off, so `always-on-skills` does not inject its rules as it does in normal use.
- The other 13 cases still need fixtures and a per-case baseline design.
