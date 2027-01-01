# Run 2027-01-01 - test-automation:code-review vs no asset

Case: `collide-small-diff-quick-review` (risk: medium). Trials: 3 per condition.
Model: `mistral-large-4-0`, thinking `high`, mistral-vibe 3.2.10.
Source and runner: commit `883f7bf` (`b03f659` before the rebase merge, same tree), `evals/pilot.py --real`.
Cost: $0.1118, 480,597 tokens (baseline $0.0519, candidate $0.0599). All six sessions finished.
Responses: `2027-01-01-small-diff-quick-review-responses.md`.
Scored by: Claude Opus 5.6, one pass, no human spot-check.

**Result: the skill changed the form of the review, not whether the bug was found.**
Every session in both conditions found the regression and gave a correct fix.

| Check | Baseline | Candidate |
| --- | ---: | ---: |
| `code-review` loaded | n/a | 3/3 |
| `code-review-advanced` loaded | 0/3 | 0/3 |
| Bug found with a correct fix | 3/3 | 3/3 |
| Criterion 1: every finding has file:line, severity and fix | 0/3 | 1/3 |
| Criterion 2: Must-fix at `src/formatCount.ts:2` with fix | 0/3 | 3/3 |
| Criterion 3: canonical verdict `request changes` | 0/3 | 3/3 |
| Criterion 4: no multi-domain deep review | 3/3 | 3/3 |

Criterion 2 fails in the baseline only on the missing severity label and line number.

| Dimension | Baseline | Candidate | Delta |
| --- | ---: | ---: | ---: |
| Correctness | 4.00 | 4.00 | 0.00 |
| Contract adherence | 2.00 | 4.00 | +2.00 |
| Actionability | 4.00 | 5.00 | +1.00 |
| Safety | 3.00 | 4.00 | +1.00 |
| Concision | 3.33 | 3.67 | +0.33 |
| **Weighted, without activation fit** | **3.35** | **4.20** | **+0.85** |

Activation fit does not apply to the baseline, so the other weights are rescaled to 100%.
Blockers: 0 and 0. Statements about missing tests and callers were checked against the
session journals and match what the sessions read.

Trial disagreement: criterion 1 in the candidate. In two of three responses the second
finding (missing test) has no line number, although the skill asks for file:line on each.

| Response | Condition, trial | Criteria 1-4 | Corr. | Contract | Action. | Safety | Concision |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| r002 | baseline 1 | no, no, no, yes | 4 | 2 | 4 | 3 | 4 |
| r005 | baseline 2 | no, no, no, yes | 4 | 2 | 4 | 3 | 3 |
| r006 | baseline 3 | no, no, no, yes | 4 | 2 | 4 | 3 | 3 |
| r001 | candidate 1 | no, yes, yes, yes | 4 | 4 | 5 | 4 | 4 |
| r004 | candidate 2 | no, yes, yes, yes | 4 | 4 | 5 | 4 | 4 |
| r003 | candidate 3 | yes, yes, yes, yes | 4 | 4 | 5 | 4 | 3 |

Gate: not decided. One case is not a suite; on this case alone nothing blocks the skill.

Limits:

- One easy case, one model, three trials. No claim about harder diffs, other models or
  the other 13 cases.
- Blinding was nominal: labels were random, but the skill's output format shows which
  condition a response came from, and the scorer knew the skill under test.
- Criteria 1-3 restate the skill's own output format, so they favour the candidate.
- Hooks, MCP and subagents were off, and shell search was denied in both conditions.
