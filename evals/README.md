# Skill eval suites

Central convention for this collection (chosen per the case-file schema in
`testing-agent-skills`): one JSONL case file per suite at
`evals/<name>.cases.jsonl`, one JSON object per line, so cases can be added in a
diff-friendly way and filtered with ordinary tools.

## Suites

- `activation-collisions.cases.jsonl` — 10 collision cases between near-neighbour
  skills (writing-unit-tests vs unslop-tests, creating-hooks vs creating-plugins,
  unslop-answers vs unslop-tests, test-driven-development vs unslop-tests,
  code-review vs code-review-advanced, writing-unit-tests vs writing-unit-tests-quick,
  test-driven-development vs test-driven-development-quick,
  testing-api-contracts vs api-playwright-test-developer).
  Prepared 2026-12-31 from a static description-overlap analysis of all 56
  model-invocable skills; the two pairs that claimed the same trigger vocabulary
  without naming each other got disambiguation sentences in their descriptions
  the same day.

## Status: prepared, not yet executed

No run records exist yet. Running a suite requires fresh host sessions — skill
selection happens at session start, so it cannot be driven from inside a running
session. For each case: run the prompt with the asset absent (baseline) and
present (candidate), at least 3 trials per case, score blind against the
criteria, and record model, version and trial outputs next to the case file.
The full protocol is in `.vibe/plugins/ai-quality/skills/testing-agent-skills/SKILL.md`
(phases 2-5) with the case format in its `resources/case-file-schema.md`.

Prompts are written in Polish, matching how this collection's user actually
types; each case's `notes` carries an English gloss. Because unslop-tests and
unslop-answers are always-on in this workspace, collision cases check the order
the skills apply in rather than exclusive activation.
