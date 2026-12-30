# Contributing

This is a Vibe-only project. There is no build step, no `src/`, no `bundles.yaml`, and no npm scripts to run: edit the hand-maintained files under `.vibe/plugins/` and `.vibe/config.toml` directly.

## Workflow

1. Read `AGENTS.md` for the project rules before making changes.
2. Edit files under `.vibe/plugins/` (skills, agents, hooks, rules, guides) or `.vibe/config.toml`.
3. Run `node scripts/validate.mjs` from the project root to check structure, references, hook registration, and hook smoke tests.
4. Commit with git. CI runs the same validator on every push and pull request.

## Naming convention for skills

- Imperative name (e.g. `fix-tests`): a user-invocable command with `disable-model-invocation: true`. It delegates to its gerund counterpart when one exists; a command with no gerund counterpart is standalone and should say so in its body.
- Gerund name (e.g. `fixing-tests`): the model-invocable source skill. It holds the shared `resources/` and the actual instructions.
