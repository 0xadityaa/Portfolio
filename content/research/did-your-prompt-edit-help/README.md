# Prompt edits and flipped cases on AG News

The artifact behind the post "Did Your Prompt Edit Help?". Qwen2.5-0.5B-Instruct classifies 300 AG News test articles under a baseline prompt and four edits. The answer is read from the next-token logits of the four label words (World, Sports, Business, Technology); nothing is generated. Each edit is compared with the baseline case by case: fixed (baseline wrong, edit right), broken (the reverse), McNemar exact test, and power by resampling the real flips.

## Run it

1. Set up. The virtualenv lives outside the repo. Python 3.12 and these versions (the ones the committed output was produced with):

```sh
python3 -m venv /private/tmp/claude-501/regress/venv
/private/tmp/claude-501/regress/venv/bin/pip install torch==2.7.1 transformers==4.52.4 pandas==2.2.3 pyarrow==19.0.1 numpy==2.3.1 scipy==1.15.3
```

2. Fetch data and weights.
   - AG News, `fancyzhx/ag_news`, [dataset card](https://huggingface.co/datasets/fancyzhx/ag_news). The Hub lists the licence as `unknown`, so no data is committed. The run used MD5 `3d8861195d2a365e37ee9b22c4de95f8` (test) and `cb98f5dd496713c1818aa88e8f9e3dd6` (train; only the test file is read here):

```sh
mkdir -p /private/tmp/claude-501/regress/data && cd /private/tmp/claude-501/regress/data
for s in train test; do curl -sL -o ag_$s.parquet https://huggingface.co/datasets/fancyzhx/ag_news/resolve/main/data/$s-00000-of-00001.parquet; done
```

   - Weights: [`Qwen/Qwen2.5-0.5B-Instruct`](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct), about 1 GB, downloaded on first use.

3. Run it, from this folder:

```sh
export AG_DIR=/private/tmp/claude-501/regress/data PY=/private/tmp/claude-501/regress/venv/bin/python
$PY -I run.py --probe 30                              # time per case first, then size the run
$PY -I run.py --out raw.jsonl --n 300                 # five arms x 300 cases
$PY -I run.py --out rerun.jsonl --n 300 --arms base   # same prompt again, for the determinism check
$PY -I analyze.py raw.jsonl > output.txt              # also writes results.json
$PY -I flipcheck.py raw.jsonl base defs               # the CI-style diff; exit code 1 on a significant drop
python3 make_figures.py                               # draws public/images/blog/prompt-edit-flips.svg and prompt-edit-power.svg
```

`run.py` appends per arm and skips arms already complete, so an interrupted run resumes. `analyze.py`, `flipcheck.py` and `make_figures.py` need no model or network and finish in seconds; re-running them on the committed `raw.jsonl` reproduces `output.txt`, `results.json`, `flipcheck.txt` and the figures (the resampling is seeded).

4. How long it takes. The timing probe read 1.2 s per case at load 31, which predicted about 30 minutes for 1,500 cases. The run took 0.52 to 0.71 s per case, 15 minutes in total, plus 3 minutes for the rerun.

## Files

- `EXPECTATION.txt`: what I expected and the three edits declared before scoring.
- [`run.py`](run.py): prompts, scoring, `--probe`. Arms: `base`, `defs`, `persona`, `terse`, `whitespace` (a control).
- `raw.jsonl`: per arm and case: AG News test row index, gold, prediction, label mass, tokens, margin between the top two labels.
- [`analyze.py`](analyze.py), `output.txt`, `results.json`: accuracy, flip matrices, bootstrap intervals, McNemar p, flips by label, margin of flipped cases, overlap between edits, 100-case resamples, power by resampling, the planning table.
- [`flipcheck.py`](flipcheck.py), `flipcheck.txt`: the per-case diff with every broken case, written to run in CI.
- `rerun.jsonl`, `rerun.log`, `rerun-check.txt`: the baseline scored twice; 0 of 300 predictions differ.
- [`make_figures.py`](make_figures.py): draws the two figures from `results.json`.
- `run.log`, `load.log`: seconds per case and load readings.
- `social.md`: social cuts for Typefully.

## What it does

1. Samples 300 test articles, 75 per label (`random_state=0`), cuts each at 300 characters on a word boundary, shuffles with seed 0.
2. Builds each prompt as a system turn (the instruction) and a user turn (`Article: ...`) in Qwen's chat template. The system part runs once per arm and its key/value cache is reused; the script asserts that splitting the prompt does not change the tokenisation.
3. Picks the label whose first token has the highest logit. Label mass and the top-two margin are logged.
4. Compares arms on the same articles. McNemar exact is a two-sided binomial test of fixed out of fixed plus broken against 1/2. Power is the share of 4,000 resampled test sets (cases drawn with replacement from the 300, at the measured fixed, broken and unchanged rates) where that test gives p < 0.05. The planning table uses N = 7.85 x flip rate / net^2.

## Limits

One 0.5B model, one task, 300 articles, zero shots, fp32 on CPU, label-logit scoring. Three edits chosen by me and declared before scoring, plus a control; no correction for multiple comparisons. The power curve treats the measured 13 fixed and 6 broken as the truth, which they are not (bootstrap interval on the definitions net: -0.3 to +5.3 points). Treating the whitespace control's measured net as a true effect would be wrong, so it is left out of the power table.

## Load

The machine was shared. `uptime` readings (full lines in `load.log`):

- Before: 2026-11-28 16:16, load averages 17.50 18.04 38.81 (below 20, so no wait was needed).
- During: the load printed in `run.log` ranged from 25.2 to 71.7.
- After: 2026-11-28 16:32, load averages 25.19 36.91 38.32. The rerun started at 17.00 25.11 32.64.
