# Retrieval metrics & gold datasets

Use in Phases 1 and 3 of `evaluating-retrieval-quality`.

## 1. Metrics — definitions and when each matters

| Metric | What it answers | Watch out for |
| --- | --- | --- |
| **Recall@k** | Of all relevant chunks for this query, what fraction appeared in the top k? | Ignores order — a relevant chunk at position k counts the same as position 1 |
| **Precision@k** | Of the k chunks returned, what fraction were relevant? | Punishes long result lists; usually the wrong primary metric for RAG, where the generator can tolerate some noise |
| **Hit rate@k** | Did at least one relevant chunk appear in the top k? (binary per query) | Coarse; good for a first gate, blind to ranking quality |
| **MRR** (Mean Reciprocal Rank) | How early does the **first** relevant chunk appear? (1/rank, averaged) | Only cares about the first relevant chunk; ignores the rest of the list |
| **nDCG@k** | Ranking quality with graded relevance and position discount | Needs graded (not binary) relevance labels; more expensive to label |

Choose per question: "are we missing documents at all?" → recall@k. "Is the best chunk near the top where the generator will actually see it?" → MRR/nDCG. Report the choice with the numbers.

## 2. Gold dataset construction

- **Queries**: real user queries where possible (logs, support tickets, search analytics); synthetic queries marked as synthetic. 50–100 to start; grow from every production miss.
- **Labels**: for each query, the chunk IDs a domain human judges relevant. **Human-approved** — never label with the current system's own output (that freezes today's misses as the spec; same rule as golden expectations in `testing-llm-features`).
- **Granularity decision**: chunk-level labels (this skill's default — the retriever returns chunks) vs document-level (coarser, cheaper to label, hides chunking defects). Record which one the dataset uses; mixing them invalidates comparisons.
- **Hard negatives**: chunks that are topically close but not relevant — without them, recall numbers flatter a weak index.
- **Versioning**: the dataset is a versioned artifact (corpus version + label version). Record both with every run; a metric compared across different dataset versions is not a comparison.
- **Sanitization**: queries derived from real users may contain personal data — sanitize per `handling-sensitive-test-data` before committing.

## 3. Scoring runs

- Per query: relevant set, retrieved top-k list, per-metric value. Store per-query results, not only aggregates — the failures are the product.
- Report distributions (median, p90 of per-query recall) alongside means; one average hides the query classes that broke.
- Record with every run: index version, embedding model ID, chunking config, corpus version, dataset version, topK, reranker on/off.

## 4. Common pitfalls

- Labeling with model output (freezes misses as truth).
- Document-level labels used to judge chunk-level retrieval (hides chunking defects).
- One aggregate number with no per-query breakdown (hides the query classes that regressed).
- Comparing runs across dataset or corpus versions.
- Gating on a metric inside its noise band (see `index-change-regression.md`).
