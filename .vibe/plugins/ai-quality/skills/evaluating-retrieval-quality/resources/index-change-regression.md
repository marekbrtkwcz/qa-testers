# Index-change regression gates

Use in Phase 4 of `evaluating-retrieval-quality`. Same gate discipline as `testing-llm-features` Phase 4, applied to the retrieval layer.

## 1. Trigger table — what can regress recall

| Change | Why it can regress retrieval |
| --- | --- |
| Chunking strategy / size / overlap | Relevant passages split across chunks or diluted below the relevance threshold |
| Embedding model swap | Different vector space — every stored vector must be re-embedded; Recall can move in either direction |
| Index type / HNSW parameters | Approximate search trades recall for latency |
| `topK` change | Fewer candidates → lower recall@k by construction; more → more noise for the generator |
| Reranker on/off or model change | Reorders results; can fix or break first-position relevance (MRR) |
| Metadata filters | Over-filtering silently removes relevant chunks |
| Corpus change (documents added/removed/updated) | Changes both the index and the gold labels' validity |

Every one of these is a **trigger path** for the eval in CI — the same idea as `scoping-change-relevance` tagging prompt/model/retrieval changes for the generation suite.

## 2. Baseline protocol

- Commit the baseline as an artifact: per-query results + config versions + dataset version. The comparison must be reviewable in a diff.
- Re-run on the **same corpus version and same dataset version**; otherwise the comparison measures the data, not the change.
- **Noise band**: run the eval three times on the unchanged index and observe how much per-query and aggregate scores move. Anything inside that band is not a signal.

## 3. Gate verdicts

| Condition | Verdict |
| --- | --- |
| A query that passed on the baseline now fails (recall@k drops below its label-complete threshold) | **BLOCK** — name the query IDs |
| Aggregate metric drops beyond the noise band | **WARN** — investigate before merging |
| New gold queries fail | **INFO** — they were added because they fail; triage the labels first |
| Retrieval latency/cost regresses beyond budget | **WARN** |
| Flaky query (passes and fails across the three noise-band runs) | Fix the query, the labels, or the determinism — do not average it away |

## 4. What to record per run

Index version, embedding model ID (dated snapshot, never a floating alias — same rule as `llm-evals` determinism), chunking config hash, corpus version, dataset version, topK, reranker config, timestamp, and the artifact path of the full per-query results.

## 5. After the gate

- BLOCK → name the failing query IDs and the changed config; the fix belongs to the index owner, not the prompt.
- Feed confirmed retrieval misses back into the gold dataset as permanent regression queries (added **before** the fix, so they go red first — the `llm-evals` rule).
- Hand generation-side consequences to `testing-llm-features` (refresh its frozen retrieval snapshots from the fixed index) and faithfulness questions to `reviewing-ai-output-groundedness` — see `rag-handoffs.md`.
