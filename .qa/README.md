# .qa — QA report artifacts

Long-form artifacts referenced from chat messages (full finding lists, traceability matrices, raw run outputs) live here, as required by the `communicating-quality-findings` invariant: decisions in the message, the long artifact in a file. Only this README is committed; everything else under `.qa/` is gitignored so report artifacts never carry personal or environment-specific data into the repository.

Exception: `.qa/authorized-targets.json` (also gitignored) is the authorization list for the `security-scope-guard` hook — external targets an agent may probe during security testing, each with an `expires` date. It is **user-maintained**: the hook denies agent writes to this file and tells the agent to ask you; add or renew entries yourself (see `.vibe/plugins/security-scope-guard/README.md`).
