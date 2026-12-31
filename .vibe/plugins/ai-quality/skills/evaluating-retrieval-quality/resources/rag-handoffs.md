# RAG handoffs — who owns which layer

Use in Phase 5 of `evaluating-retrieval-quality`. RAG quality is a stack; each layer has an owning skill in this collection, and misrouting a symptom is how teams spend weeks tuning prompts to fix an index.

## 1. The layer map

| Layer | Question | Owning skill |
| --- | --- | --- |
| Retrieval (live index) | Are the right chunks found, in the right order? | **this skill** (`evaluating-retrieval-quality`) |
| Generation (frozen retrieval) | Does the model answer well given those chunks? | `testing-llm-features` |
| Faithfulness (human) | Are the claims actually supported by the sources? | `reviewing-ai-output-groundedness` |
| Infrastructure | Is the vector DB / index healthy, isolated, fast enough? | `writing-integration-tests` |
| Trending | Are these metrics moving across releases? | `analyzing-quality-metrics` |
| Eval hygiene | Do the eval cases themselves prove anything? | `unslop-tests` |

The `llm-evals` rule set draws the same boundary from the generation side: freeze retrieval into snapshots for generation evals; test the live index separately — that separate test is this skill.

## 2. Diagnosis table — symptom → layer → route

| Symptom | Layer | Route to |
| --- | --- | --- |
| The right document was never retrieved | Retrieval | **this skill** — fix index/chunking/embedding/topK |
| Document retrieved but misread or ignored | Generation | `testing-llm-features` — prompt/model eval with frozen retrieval |
| Document retrieved and correct, output contradicts it | Generation (worst kind) | `testing-llm-features` + `reviewing-ai-output-groundedness` |
| Answer fluent but ungrounded; citations do not support claims | Faithfulness | `reviewing-ai-output-groundedness` (claim-level human review) |
| No document exists for the query | Coverage gap | Report as a finding — the feature should say "the documents do not say" rather than invent (`reviewing-ai-output-groundedness` principle) |
| Index slow, expensive, or unavailable in CI | Infrastructure | `writing-integration-tests` (containers, isolation, parity) |
| Recall metric drifting release over release | Trending | `analyzing-quality-metrics` |

## 3. Worked example

"Users report the refund-policy answers are wrong since last week."

1. **This skill**: run the gold dataset against the live index → recall@5 for refund queries dropped 0.9 → 0.4 after last week's chunking change (trigger table: chunking size changed). BLOCK with query IDs. Fix: revert chunking or re-tune; re-run gate green.
2. **Hand off**: refresh the frozen retrieval snapshots in `testing-llm-features` from the fixed index, re-run the generation eval to confirm answers recovered.
3. **If answers were still wrong with good retrieval**: route to `reviewing-ai-output-groundedness` for claim-level review — retrieval was never the fault.
4. **Trend**: record the recall series in `analyzing-quality-metrics` so the next chunking change is caught by the gate, not by users.

## 4. Anti-patterns

- Prompt-tuning to fix a retrieval miss (both neighbor skills warn about this explicitly).
- Reviewing answers against the whole corpus instead of the chunks actually retrieved — measures the wrong system (`reviewing-ai-output-groundedness` failure mode).
- One aggregate RAG score mixing retrieval and generation — unattributable and unactionable.
- Freezing retrieval in the retrieval eval itself — then you are measuring a snapshot, not the index.
