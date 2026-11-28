# Is a cascade worth it?

Artifact for the post [Is a Cascade Worth It?](https://www.0xadityaa.dev/blog/is-a-cascade-worth-it). A replay of a two-model cascade (Qwen2.5-0.5B answers, Qwen2.5-1.5B takes over below a confidence threshold) on the 112 closed-book TriviaQA answers from the calibration post. No model is run: the answers, token probabilities and hand-corrected grades already exist.

## What is here

| File | What it is |
| --- | --- |
| [`EXPECTATION.txt`](EXPECTATION.txt) | The predictions, written before `cascade.py` ran |
| [`cascade.py`](cascade.py) | Builds the per-question table, costs each call in parameter-flops, sweeps the routers and bootstraps every interval |
| [`make_figs.py`](make_figs.py) | Draws the two SVG figures from `results/cascade.json` |
| [`results/pairs.csv`](results/pairs.csv) | One row per question: both models' hand grades, the 0.5B's confidence and answer length, token counts, per-call gigaflops |
| [`results/cascade.txt`](results/cascade.txt), [`results/cascade.json`](results/cascade.json) | Every number in the post |
| `results/uptime_before_run.txt`, `results/uptime_after_run.txt` | Load averages around the run |

## Inputs

The calibration post's results folder, `content/research/does-it-know-its-wrong/results/` (`gen_qwen2.5-0.5b.jsonl`, `gen_qwen2.5-1.5b.jsonl`, `graded_qwen2.5-0.5b.jsonl`, `graded_qwen2.5-1.5b.jsonl`). It is on `main` once that post merges; before that it is on the branch `post/does-it-know-its-wrong`. The 112 questions are a seeded random sample of TriviaQA validation; see that artifact's README for how they were drawn and graded.

## Setup

Python 3.12 with numpy and the Hugging Face tokenizer only (no model weights are loaded).

```sh
python3 -m venv /tmp/cascade/venv
/tmp/cascade/venv/bin/pip install numpy==2.2.6 transformers==4.52.4 torch==2.7.1
```

The tokenizer (`Qwen/Qwen2.5-0.5B-Instruct`, shared by both models) downloads from Hugging Face on first use. It is used only to count prompt tokens for the chat template and system message the original run used.

## Run

```sh
cd content/research/is-a-cascade-worth-it
PY=/tmp/cascade/venv/bin/python
$PY -I cascade.py ../does-it-know-its-wrong/results results
$PY -I make_figs.py results ../../../public/images/blog
```

Add `OMP_NUM_THREADS=4` on a shared machine. It takes about 10 seconds: the bootstrap is 2,000 resamples of 112 rows.

## Method notes

- **Cascade.** For each question, if the 0.5B's confidence (the product of its answer-token probabilities) is below the threshold, the 1.5B's answer replaces the 0.5B's. Both models always run on escalated questions, so the 0.5B's cost is always paid.
- **Compute.** `2 x (non-embedding params x (prompt + generated tokens) + output-head params x generated tokens)` per call, from each model's config (0.5B: 357.9M body, 136.1M head; 1.5B: 1,310.3M body, 233.4M head; both match the model cards' 0.36B and 1.31B non-embedding). Attention over the 60-token context and batch padding are ignored. Always-1.5B is 1.00. The 0.5B's call is 0.289 on these questions. Mean prompt 51.0 tokens; mean answer 5.75 tokens (0.5B) and 4.06 (1.5B). No dollars.
- **Straight line.** The no-cascade baseline: send a random share `g` of questions straight to the 1.5B and the rest to the 0.5B. Compute is `c_s (1 - g) + g`, accuracy is the matching mix of the two always-accuracies.
- **Random escalation.** Escalate a random share of questions after the 0.5B has run. Used to ask whether a signal picks better than chance at the same escalation rate.
- **Routers.** The 0.5B's confidence (escalate the lowest) and the 0.5B's answer length in tokens (escalate the longest). Ties are split fractionally, which is the expected value of breaking them at random.
- **Intervals.** Percentile bootstrap over questions, 2,000 resamples, seed 7, every statistic recomputed per resample. Accuracy against the always-models is paired on the same resample.
- **Grades.** Hand-corrected, as in the calibration post. Section 7 of `cascade.txt` repeats the comparison with the automatic rule grade.
- **Picked points flatter.** The "best cascade under 1.00" and "best gap" lines choose the best point on the same questions they report.

## How long it takes, and the load

About 10 seconds of CPU. Load average before and after, from the two `uptime_*` files: 17.04 and 11.00 (1, 5 and 15 minute averages: 17.04 42.38 64.54 before, 11.00 19.55 44.82 after). Timing isn't part of the result, so the load doesn't move any number.
