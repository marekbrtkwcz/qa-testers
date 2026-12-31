---
name: evaluating-retrieval-quality
description: 'Evaluates the retrieval layer of a RAG system as a system in its own right: recall@k and precision@k of retrieved chunks, ranking quality (MRR, nDCG), gold query-to-chunk datasets, and regression gates when chunking, embedding model, topK, reranker, or filters change. Use when retrieval quality needs measuring independently of generation, when an index or chunking change might regress recall, or when RAG answers are wrong and the fault layer is unknown. Generation-side evals with frozen retrieval belong to testing-llm-features, human faithfulness review to reviewing-ai-output-groundedness, real index infrastructure to writing-integration-tests, and metric trending to analyzing-quality-metrics or tracking-quality-trends.'
argument-hint: 'The RAG system, its index and embedding model, chunking config, a set of real user queries, and any relevance labels that already exist'
user-invocable: true
disable-model-invocation: false
---

# Evaluating Retrieval Quality

Use this skill when the question is **whether the retriever finds the right chunks** — independently of what the model does with them afterwards.

The `llm-evals` rule set states the boundary explicitly: generation evals freeze retrieval into snapshots and never query a live index; *the live index is tested separately, as a retrieval eval*. This skill is that separate eval. It complements `testing-llm-features` (generation quality with frozen retrieval) and `reviewing-ai-output-groundedness` (human, claim-level faithfulness review) rather than duplicating either.

The characteristic failure this skill prevents: teams spend weeks tuning prompts to fix an indexing bug, because nobody measured the retriever on its own. Both neighboring skills warn about exactly this.

## When to Use

Route by question before measuring:

| The question | Use |
| --- | --- |
| Does the model answer well given the retrieved chunks? | `testing-llm-features` (frozen-retrieval generation evals) |
| Are the answers factually grounded, claim by claim? | `reviewing-ai-output-groundedness` (human review + attestation) |
| Does the retriever find the right chunks, and in what order? | **this skill** |
| Did a chunking / embedding / topK / reranker change regress recall? | **this skill** (regression gate) |
| Is the vector DB / index infrastructure healthy and isolated? | `writing-integration-tests` |
| Should retrieval metrics be trended across releases? | `analyzing-quality-metrics` |
| Do existing eval cases prove anything? | `unslop-tests` |

Trigger phrases: "recall@k", "the retriever misses", "retrieval quality", "chunking change", "embedding model upgrade", "reranker", "RAG returns wrong documents", "gold dataset for retrieval".

## Operating Principles

- **Score retrieval independently of generation.** The core principle both neighboring skills state: a wrong answer can come from a retrieval miss or a generation misread, and the fixes are different teams and different weeks.
- **Live index, recorded versions.** Unlike generation evals, this skill queries the real index — and therefore records index version, embedding model ID, chunking config, corpus version, and topK with every run. An unrecorded configuration makes results unattributable.
- **Gold labels are human-approved.** Query→relevant-chunk labels come from domain humans, never from the current system's output (that would freeze today's misses as the spec — the same rule as golden cases in `testing-llm-features`).
- **Cheapest metric that can fail, per question.** Recall@k for "did we find it", ranking metrics for "did we find it early enough"; do not compute nDCG when the question is binary.
- **Noise band before gates.** Run the eval three times on an unchanged index; gate only outside the observed band (same discipline as `testing-llm-features` Phase 4).
- **Per-query failures, not one aggregate.** "Recall@10 dropped 4%" hides which queries broke; name them.

## Workflow

### Phase 0: Name the question

One per run: "does the index find the right chunks for real user queries?", "did the chunking change regress recall?", "which query classes fail?". State it before building anything.

### Phase 1: Build or locate the gold dataset

Work through `./resources/retrieval-metrics.md` (dataset section): real user queries, human-approved relevant chunk IDs, hard negatives, chunk-level vs document-level granularity decided and recorded, dataset versioned, sanitized (`handling-sensitive-test-data`). Start with 50–100 queries and grow it from every production miss — the same compounding rule as regression cases in `testing-llm-features`.

### Phase 2: Run the retriever live

Query the real index with the real embedding model and current chunking/topK/reranker config. Record every version with the run. This is the step generation evals deliberately avoid — here it is the subject.

### Phase 3: Score with retrieval metrics

Work through `./resources/retrieval-metrics.md`: pick the metric per question (recall@k, precision@k, MRR, nDCG@k, hit rate), compute per query, and report distributions — never one average.

### Phase 4: Gate index changes

Work through `./resources/index-change-regression.md`: the trigger table (chunking, embedding model, topK, reranker, filters, corpus), the committed-baseline comparison, the noise band, and the BLOCK/WARN/INFO verdicts.

### Phase 5: Interpret and hand off

Work through `./resources/rag-handoffs.md`: the layer map and the diagnosis table. Retrieval miss → fix the index here; retrieved-but-misread → `testing-llm-features`; retrieved-and-correct-but-contradicted → `reviewing-ai-output-groundedness`; slow or costly index → `writing-integration-tests`.

### Phase 6: Report

Per-query failures with IDs, metric distributions, config versions recorded, coverage gaps (query classes with no gold labels), and what the eval does not tell you (generation quality, faithfulness, production latency).

## Resource Map

- `./resources/retrieval-metrics.md` - Phase 1/3: metric definitions (recall@k, precision@k, MRR, nDCG@k, hit rate), when each matters, gold dataset construction and versioning
- `./resources/index-change-regression.md` - Phase 4: trigger table for index changes, baseline protocol, noise band, gate verdicts, what to record per run
- `./resources/rag-handoffs.md` - Phase 5: the RAG layer map, diagnosis table routing each symptom to the owning skill, worked example

## Related Skills

- `testing-llm-features` - generation-side evals with frozen retrieval; findings from this skill become its retrieval fixtures
- `reviewing-ai-output-groundedness` - human claim-level faithfulness review when answers are wrong despite good retrieval
- `writing-integration-tests` - real vector DB / index infrastructure, containers, isolation
- `analyzing-quality-metrics` / `tracking-quality-trends` - trending recall and ranking metrics across releases
- `unslop-tests` - auditing eval cases that cannot fail
- `handling-sensitive-test-data` - gold datasets derived from real queries need sanitizing

Rule set (qa-core rules, loaded as knowledge): `llm-evals` — its determinism rules apply to the generation side; this skill owns the live-index side it delegates.

## Definition of Done

This skill is complete when:

- the question is named and the layer is confirmed as retrieval, not generation
- the gold dataset exists with human-approved labels, a recorded granularity decision, a version, and sanitization applied
- every run records index version, embedding model ID, chunking config, corpus version, and topK
- metrics are reported per query and as distributions, with the metric choice justified per question
- any gate compares against a committed baseline with a quoted noise band from three unchanged runs
- per-query failures are named, and each is routed to the owning layer via the handoff table
- the report states what the eval does not tell you (generation quality, faithfulness, latency)

## References

- Evaluation measures (information retrieval): https://en.wikipedia.org/wiki/Evaluation_measures_(information_retrieval)
- MS MARCO passage ranking dataset: https://microsoft.github.io/msmarco/
- BEIR benchmark (zero-shot retrieval evaluation): https://arxiv.org/abs/2104.08663
