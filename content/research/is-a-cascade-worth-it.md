# Is a Cascade Worth It?

- Topic issue: none (series post, backlog item NEW-B; takes the Jan 18 slot because the machine is too loaded for the planned speed-timing post)
- Format: essay (about 1,500 prose words, two figures, two tables)
- Thesis: On Qwen2.5-0.5B then 1.5B, a cascade that escalates on the 0.5B's confidence does no better than escalating at random, and the best one that costs less than always calling the 1.5B scores 3.6 points lower, because the 0.5B costs 29% of a 1.5B call and its low confidence marks questions that are hard for the 1.5B too.
- Reader: an engineer considering a small model in front of a big one, who has token probabilities available.

## What this adds

Prior art: [Chen, Zaharia and Zou, FrugalGPT](https://arxiv.org/abs/2305.05176) (LLM cascades with a learned scorer; abstract read only); [Is the Cheap Model Cheaper?](https://github.com/0xadityaa/Portfolio/blob/post/the-cheap-model-is-not-always-cheaper/content/blog/the-cheap-model-is-not-always-cheaper.md) (a cascade priced with an assumed check); [Does It Know It's Wrong?](https://github.com/0xadityaa/Portfolio/blob/post/does-it-know-its-wrong/content/blog/does-it-know-its-wrong.md) (the confidence signal). This post replaces the assumed check with a measured one, counts the first tier's own cost in parameter-flops, and compares the router with escalating at random and with an answer-length router.

## Artifact

A replay, not a run: [`content/research/is-a-cascade-worth-it/`](https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-a-cascade-worth-it) reads the calibration post's answers, token probabilities and hand-corrected grades for the same 112 TriviaQA questions and simulates the cascade at every threshold. Costs come from the models' configs and real token counts. Intervals are 2,000 paired bootstrap resamples over questions.

### Expectation (written before the run, [`EXPECTATION.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/EXPECTATION.txt))

1. The 0.5B costs 28 to 32% of the 1.5B, so break-even escalation is about 70%.
2. Staying within 3 points of always-1.5B needs at least 60% escalation; compute saved is at most a third.
3. Confidence beats random routing by 1 to 4 points at the same escalation rate.
4. A length router does about as well, within 3 points, with intervals including zero.
5. No threshold keeps the 1.5B's accuracy within 1 point while escalating under 50%.

### What happened

| Expectation | Result | Held? |
| --- | --- | --- |
| 28 to 32%, break-even about 70% | 28.9%, break-even 71.1% | Yes |
| Within 3 points needs 60%+ escalation, saves at most a third | Within 3 points needs 83% escalation and costs 1.12, more than always-1.5B; the best cascade under 1.00 loses 3.6 points and saves 4% | Direction yes, but worse: no saving |
| Confidence beats random by 1 to 4 points | -1.4 to +1.3 across eight rates, every interval crossing zero | No |
| Length router within 3 points of confidence | -2.8 to +0.8 (confidence minus length), intervals include zero except 20% (0.0 to +2.3); at 60%, -1.8 (-5.4 to +1.8) | Yes |
| No threshold within 1 point under 50% escalation | Confirmed: within 1 point needs 96% escalation | Yes |

### Environment and raw output

Python 3.12.8, numpy 2.3.1 (the README pins 2.2.6 for a fresh venv), transformers 4.52.4 (tokenizer only), 4 threads, about 10 seconds. Load average before the run 17.04, after 11.00 ([`uptime_before_run.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/uptime_before_run.txt), [`uptime_after_run.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/uptime_after_run.txt)). Raw output: [`cascade.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/cascade.txt).

## Claims and sources

| Claim | Source | Tier | Checked |
| --- | --- | --- | --- |
| Qwen2.5-0.5B-Instruct has 0.49B parameters, 0.36B non-embedding | https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct | 1 | 2026-11-28 |
| Qwen2.5-1.5B-Instruct has 1.54B parameters, 1.31B non-embedding | https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct | 1 | 2026-11-28 |
| Dimensions used for the cost model (hidden, layers, heads, vocabulary) | `config.json` of each model on the Hub; computed bodies 357.9M and 1,310.3M match the cards | 1 | 2026-11-28 |
| TriviaQA | https://arxiv.org/abs/1705.03551 | 1 | 2026-11-28 |
| Cascades can match GPT-4 at much lower cost (abstract summary, not tested here) | https://arxiv.org/abs/2305.05176 | 1 | 2026-11-28 |
| Counter: larger models are well calibrated on multiple choice and true/false questions (abstract) | https://arxiv.org/abs/2207.05221 | 1 | 2026-11-28 |
| Calibration results, grades and the 0.5B's length baseline | [`does-it-know-its-wrong`](https://github.com/0xadityaa/Portfolio/tree/main/content/research/does-it-know-its-wrong) artifact | own | 2026-11-28 |
| Every measured number | [`cascade.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/is-a-cascade-worth-it/results/cascade.txt) | artifact | 2026-11-28 |
| About two flops per parameter per token | Standard approximation, stated in the post as my cost model; no source read | assumption | |

## From Aditya

Nothing needed. First person in the post covers only what the replay did.

## Outline

Open on the 10% saved and 5.4 points lost, and the straight-line baseline. Link the calibration and cheap-model posts. Bold thesis. Short version. How I replayed it (flops formula, parameter counts). What the 0.5B costs (break-even formula, receptionist analogy). Where the cascade lands (figure 1, threshold table). Does confidence beat chance (matched rates, length router, figure 2, rule-grader check). Why low confidence doesn't mean ask the big one (band table, AUROCs, oracle). Limits. Takeaway.

Figures: `cascade-vs-split.svg` (accuracy against compute; clay is the confidence cascade); `routing-vs-chance.svg` (gain over random escalation with intervals; clay is confidence).

### Where each of the six required things is

1. Thesis in the first 150 words: the bold paragraph after the opening.
2. Artifact: the replay folder, two figures, two tables.
3. Numbers with their sources: parameter counts linked to the model cards, dataset and papers linked; compute is flops, and no dollar claim is made.
4. Links as the evidence trail: models, dataset, papers, earlier posts and every script and result file.
5. Limits: "Where I'd stop trusting this post" (sample size and larger first tiers, one pair and one signal, flops not latency or price, best points picked in sample).
6. Ending that adds: the rule (compare the skipped share with the small model's relative cost, then test against random escalation), what would change the conclusion, and what to measure next.

## Open questions

None.

## Left out

- A router that reads the question (embedding or a classifier) instead of the small model's answer; named as the next measurement.
- A learned scorer as in FrugalGPT.
- Wall-clock latency: this machine's load made earlier timings unusable.
- A 3B first tier or a different pair, which would test the size-ratio claim.
