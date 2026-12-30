# T2/T3 Pattern Catalog

The Tier 2 and Tier 3 patterns from `../SKILL.md`, moved here so the skill body stays lean. The Tier 1 patterns (unearned claims, fabrication) stay inline in the skill because those findings stop a send. Read this catalog when auditing below Tier 1: an answer that is honest but still unusable (T2) or correct but buried in noise (T3).

Severity reminder:

- **Tier 2 - the answer cannot be used.** True as far as it goes, but no location, no denominator, no source, so nobody can act on it or check it. Fix now.
- **Tier 3 - the answer is noise.** Correct and usable, buried in narration, padding, or decoration. Fix while you are here.

The complete prose-only style list is in `./style-tells.md`.

### Findings nobody can act on (T2)

15. **Finding with no location.** "Error handling could be improved." Where.
16. **Uncounted plural.** "Several issues", "a few places", "many tests". Give the count, or say you did not count.
17. **Advice with no defect behind it.** "Consider adding tests", "you may want to validate this". Name the input that breaks, or drop it.
18. **Severity with no impact.** "High" attached to nothing a user would notice. Say what happens, to whom, how often.
19. **Recommendation with no next step.** A finding that ends without saying what to do or who decides.
20. **Cleared without saying what was checked.** "Looks good" over a diff you skimmed. State what you read in full, what you sampled, and what you skipped.

### Numbers without meaning (T2)

21. **Percentage with no denominator.** "80% coverage" of what, measured by which tool, over which paths.
22. **Delta with no baseline.** "Coverage improved", "it is faster". Both values or neither.
23. **Rate with no window.** A flake rate or pass rate needs the number of runs and the period.
24. **Single-run timing.** One measurement presented as the value. Give the run count, the spread, and the machine, or call it one observation.
25. **Metric answering a different question.** A pass rate offered as the answer to "is this ready to ship".

### Borrowed authority (T2)

26. **Unnamed source.** "Best practice", "the docs recommend", "the standard requires". Link the section or cut the sentence.
27. **Convention as the reason.** "This is the Playwright way." Name the failure the convention prevents.
28. **Invented consensus.** "Most teams", "it is generally agreed", "the community has moved to".

### Scope loss (T1)

29. **Part of the ask dropped in silence.** Three things were requested, two were done, the answer reads as complete.
30. **Blocker buried.** The thing that stops the reader is the last bullet, under the summary.
31. **Scope widened without saying.** Refactors and drive-by edits folded into "the fix", so the reader cannot review what they asked for.
32. **Assumption not surfaced.** A choice was made for the reader and never named, so it looks like a fact about the code.

### Effort theater (T3)

33. **Process narration.** "I read X, then searched Y, then considered Z." The reader wants the conclusion.
34. **Counting instead of concluding.** "Reviewed 14 files across 3 packages" as the headline. Volume is not a finding.
35. **Self-praise adverbs.** "Carefully", "thoroughly", "comprehensively". Either the evidence shows it or the word is doing the work alone.
36. **Restating the request.** The first paragraph tells the reader what they just asked.
37. **Summarising what is directly above.** A closing paragraph repeating the three bullets above it.

### Confidence miscalibration (T2)

38. **Hedges on a measured fact.** "It may possibly be the case that coverage could be around 80%" when you ran the tool.
39. **Certainty on the unrun.** "This definitely fixes it" on code that was never executed.
40. **Flat confidence.** Everything delivered in one register, so the reader cannot separate what you measured from what you guessed. Mark the guesses.

### Style tells that damage a report (T3)

The full list is in `./style-tells.md`. These are the ones that do real damage in QA output.

41. **Puffery in a title.** "Critical issue undermining the robustness of the checkout experience" instead of "Checkout submits twice on double click".
42. **Fancy ways to say is.** "Serves as", "stands as", "boasts", "features". Use "is" or "has".
43. **Not just X, but Y.** State the point.
44. **Rule of three.** Three causes because three feels finished. Use the number you found.
45. **Bold labels restating their own line.** "**Performance:** Performance improved." Write the sentence.
46. **A table for two facts.** Structure heavier than the content it carries.
47. **Emoji status markers.** A green tick is a claim with no evidence attached.
48. **Sycophancy and apology loops.** "Great question", "you are absolutely right", a paragraph of regret. Answer, or correct and move on.
49. **Generic conclusion.** "This puts the suite in a much healthier place." Say which numbers moved.
50. **Filler and fancy synonyms.** "It is important to note that" gets deleted. "Utilize" becomes "use". "In order to" becomes "to".
