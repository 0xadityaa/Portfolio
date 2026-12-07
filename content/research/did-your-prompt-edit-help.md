# Did Your Prompt Edit Help?

- Topic issue: none (series post #22, backlog order 13: M3 L5 prompt regressions, M4 L5 failures become tests)
- Format: essay
- Thesis: a prompt edit that adds about two points is a handful of cases moving each way; 300 cases cannot tell it from luck (McNemar p = 0.17), about 1,000 can, and only a case-by-case diff shows what broke
- Reader: an engineer who edits prompts, watches one accuracy number, and has never listed the cases an edit broke

## What this adds

- Miller, [Adding Error Bars to Evals](https://arxiv.org/abs/2411.00640): error bars and paired comparisons for evals (not re-read for this post; see the claims table).
- McNemar, [Note on the sampling error of the difference between correlated proportions](https://doi.org/10.1007/BF02295996) (1947): the paired test on flips.
- Sclar et al., [Quantifying Language Models' Sensitivity to Spurious Features in Prompt Design](https://arxiv.org/abs/2310.11324): formatting changes alone move accuracy by up to 76 points.
- Series post [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell): simulated a 3-point gain and paired analysis.

What this adds: the same question on real outputs. It counts the fixed and broken cases for three declared prompt edits and a whitespace control, shows where the flips sit (class boundary, low-margin cases), measures power by resampling the measured flips, and ships a per-case diff script.

## Artifact

`content/research/did-your-prompt-edit-help/`: `run.py`, `analyze.py`, `flipcheck.py`, `make_figures.py`, raw output, README with commands, versions, runtime and load.

**Expectation (written before scoring, `EXPECTATION.txt`) against the result:**

| Expectation | Result |
| --- | --- |
| Baseline between 55% and 75% | Held: 67.0% (201/300) |
| Each edit within -6 to +6 points; at least one looks like a 2 to 4 point win | Held for definitions (+2.3) and persona (+2.0); wrong for the stub prompt (-17.7) |
| 10% to 20% of cases flip per edit | Wrong for the mild edits: 6.3% and 3.3%. Held for the stub only (21.7%) |
| p above 0.05 for most edits at N = 300 | Held: 0.17, 0.11, 0.38 (stub below 0.001) |
| A 3-point net with about 40 flips needs 1,000 to 2,000 cases | The measured rates need 914 and 655 by formula; 80% and 93% power at 1,000 by simulation |
| Whitespace control flips 1% to 4% | Held: 5 flips, 1.7% |

**Environment.** Python 3.12, torch 2.7.1, transformers 4.52.4, pandas 2.2.3, numpy 2.3.1, scipy 1.15.3, fp32, 4 threads, shared machine (load 17.5 before, up to 71.7 during).

**Raw output:** `output.txt`, `results.json`, `flipcheck.txt`, `rerun-check.txt`, `raw.jsonl`, `rerun.jsonl`.

## Claims and sources

| Claim | Source | Tier | Checked |
| --- | --- | --- | --- |
| Qwen2.5-0.5B-Instruct model card | https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct | 1 | 2026-11-28 |
| AG News `fancyzhx/ag_news`, licence listed unknown | https://huggingface.co/datasets/fancyzhx/ag_news | 1 | 2026-11-28 |
| McNemar's test uses the discordant pairs; published 1947 | https://doi.org/10.1007/BF02295996 and https://en.wikipedia.org/wiki/McNemar%27s_test | 1 and 3 | 2026-11-28 |
| Formatting changes shift accuracy by up to 76 points on LLaMA-2-13B (abstract) | https://arxiv.org/abs/2310.11324 | 1 | 2026-11-28 |
| Error-bar maths for evals | https://arxiv.org/abs/2411.00640 (not re-read for this post; linked as the place the maths lives) | 1 | 2026-11-28 |
| All accuracy, flip, p, power, margin and overlap numbers | `output.txt`, `results.json`, `flipcheck.txt`, `rerun-check.txt` | artifact | 2026-11-28 |
| Counter: a few flips on a 0.5B model say little about frontier models, and a significance test on one small run overstates what a pass/fail suite needs | the post's limits section; Miller's paper for frontier-scale error bars | 1 | 2026-11-28 |

Dietterich's 1998 paper on McNemar for comparing classifiers was not readable (publisher 403), so the post does not cite it.

## From Aditya

Nothing used. First-person statements describe the artifact.

## Outline

1. Opening: +2.3 points is 13 fixed and 6 broken. Bold thesis. Short version.
2. How the flips were counted (model, task, scoring, declared edits, results table, McNemar and the z statistic). Figure 1: fixed and broken per edit.
3. What a +2-point edit moves (class boundary, low margin, little overlap between edits).
4. A change nobody can see (whitespace control, rerun determinism).
5. The edit that hurt (stub prompt).
6. How many cases (formula, resampled power, planning table, 100-case resamples). Figure 2: power curve.
7. Limits, takeaway.

## Where each required thing is

1. Thesis in the first 150 words: the bold paragraph after the opening.
2. Artifact: `content/research/did-your-prompt-edit-help/`, linked file by file.
3. Numbers with sources: artifact numbers link their files; external facts link their pages.
4. Links: 18 links including three earlier posts.
5. Limits: "Where I'd stop trusting this post".
6. Ending that adds: "The takeaway" gives the sizing rule and what would change my mind.

## Open questions

None for drafting.

## Left out

Whether a bigger model (Qwen2.5-1.5B) flips fewer cases per edit; a generation-based scorer; multiple-comparison correction across many candidate edits.
