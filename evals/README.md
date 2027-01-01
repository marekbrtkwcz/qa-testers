# Skill eval suites

Central convention for this collection (chosen per the case-file schema in
`testing-agent-skills`): one JSONL case file per suite at
`evals/<name>.cases.jsonl`, one JSON object per line, so cases can be added in a
diff-friendly way and filtered with ordinary tools.

`node scripts/validate.mjs` enforces the format: every line must parse as JSON, case `id`s must be non-empty and unique, `asset` / `expect_active` / `expect_inactive` must reference real skills, and `evals/*.py` is syntax-checked with `python3` (`ast.parse`, no bytecode written; skipped when python3 is not on PATH, the same optional-tool pattern as the k6 checks). Offline `test_*.py` unit tests are also discovered and run with `unittest` when Python is available.

## Suites

- `activation-collisions.cases.jsonl` — 14 collision cases between near-neighbour
  skills (writing-unit-tests vs unslop-tests, creating-hooks vs creating-plugins,
  unslop-answers vs unslop-tests, test-driven-development vs unslop-tests,
  code-review vs code-review-advanced, writing-unit-tests vs writing-unit-tests-quick,
  test-driven-development vs test-driven-development-quick,
  testing-api-contracts vs api-playwright-test-developer, plus four security-cluster
  cases added 2026-12-31 after a quality review of the security assets:
  testing-llm-guardrails vs testing-application-security / testing-llm-features,
  testing-application-security vs testing-api-contracts / code-review-advanced,
  testing-llm-guardrails vs evaluating-retrieval-quality, and
  code-review-advanced vs testing-application-security for diff-review requests).
  The first 10 were prepared 2026-12-31 from a static description-overlap analysis
  of all 56 model-invocable skills; the two pairs that claimed the same trigger
  vocabulary without naming each other got disambiguation sentences in their
  descriptions the same day. The security-cluster four target behavioural routing
  that static description overlap cannot see — the validator reports zero trigger
  advisories for this cluster.

## Status: one of 14 cases executed (4 of 14 with fixtures)

`collide-small-diff-quick-review` ran on 2027-01-01; the record is
`evals/runs/2027-01-01-small-diff-quick-review.md`. Three additional cases now have
concrete non-trivial fixtures in `evals/fixtures/` (`security-diff-review.diff`,
`openapi-orders-v1.yaml` + `openapi-orders-v2.yaml`, and `sloppy-discount.test.ts`),
prepared for future runs. The remaining 13 cases are not yet executed. Running a suite
requires fresh host sessions — skill
selection happens at session start, so it cannot be driven from inside a running
session. For each case: run the prompt with the asset absent (baseline) and
present (candidate), at least 3 trials per case, score blind against the
criteria, and record model, version, scores and trial outputs in
`evals/runs/`.
The full protocol is in `.vibe/plugins/ai-quality/skills/testing-agent-skills/SKILL.md`
(phases 2-5) with the case format in its `resources/case-file-schema.md`.

Preparation assets for `collide-small-diff-quick-review` are documented in
`evals/PILOT.md`: a fixture, corrected goal and verdict, the source-tree
`evals/plugin_snapshot.py` utility, and the `evals/pilot.py` runner. By default the
runner only checks the setup against an offline stub (`evals/pilot_stub.py`); paid
sessions need `--real` and explicit budgets.

Prompts are written in Polish, matching how this collection's user actually
types; each case's `notes` carries an English gloss. Because unslop-tests and
unslop-answers are always-on in this workspace, collision cases check the order
the skills apply in rather than exclusive activation.
