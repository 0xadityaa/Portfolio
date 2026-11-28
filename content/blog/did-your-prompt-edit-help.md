---
title: Did Your Prompt Edit Help?
publishedAt: '2027-02-01'
summary: >-
  A 2-point prompt win was 13 cases fixed and 6 broken out of 300 (p = 0.17). Calling it real takes about 1,000 cases, and a whitespace edit alone flipped 5.
tags:
  - ai
  - evals
  - prompting
draft: true
---

I added one sentence of category definitions to a prompt and accuracy went from 67.0% to 69.3% on 300 news articles. Seven more cases right. Ship it?

Look underneath the total. The edit fixed 13 cases and broke 6, and five of the 6 it broke were ordinary World stories (Iraq, Lebanon, Israel, Afghanistan, a coup crackdown) that the model now filed under Business. If your eval reports one accuracy number, those 6 are invisible.

This is a sequel to [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell), which simulated how noisy a 3-point gain is. This time I used real outputs and counted the flips.

**A prompt edit that adds two points is a handful of cases moving each way, 300 cases cannot tell that from luck (McNemar p = 0.17), and it takes about 1,000 cases to call it. Diff the suite case by case, because the broken list is the part the average hides.**

## The short version

- Adding category definitions took Qwen2.5-0.5B from 67.0% to 69.3% on 300 AG News articles: 13 cases fixed, 6 broken, net +7, McNemar p = 0.17. Adding a persona was +2.0 points with 8 fixed and 2 broken (p = 0.11).
- Those two edits flipped 3% and 6% of cases. Only 2 cases flipped under both, so two equal wins were two different sets of cases.
- An edit that changed only whitespace flipped 5 cases (1.7%) and scored +1.0 point. A stub prompt lost 17.7 points, 6 fixed against 59 broken, and 100 cases are enough to catch that (98%).
- With these flips, a 300-case test detects the two +2 edits 28% and 37% of the time. About 1,000 cases gets 80% and 93%.

## How did I count the flips?

I ran [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) on CPU, 4 threads, on [AG News](https://huggingface.co/datasets/fancyzhx/ag_news): a headline and blurb, four labels (World, Sports, Business, Technology). I took 300 test articles, 75 per label, cut to 300 characters. As in [Is Few-Shot Worth the Tokens?](/blog/is-few-shot-worth-the-tokens), nothing is generated. At the answer position I read the logits of the four label words and take the highest. Zero examples, the model's own chat template, and a baseline instruction at 67.0%, neither ceiling nor floor.

The machine was shared, so I timed 30 cases first: 1.2 seconds each at a load average of 31. Five arms of 300 fit in about 30 minutes by that estimate. The run took 15, at 0.52 to 0.71 seconds a case ([`load.log`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/load.log) has the load readings).

I wrote down three edits before scoring ([`EXPECTATION.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/EXPECTATION.txt)) so I couldn't pick the winners afterwards: add a one-line definition per category, prefix a news-editor persona, and cut the instruction to a stub. I added a control, the baseline text with doubled spaces and a trailing newline. All prompts are in [`run.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/run.py).

Every arm scores the same articles, so each article gets a verdict under each prompt. Call a case **fixed** if the baseline got it wrong and the edit gets it right, and **broken** the other way round. Results from [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/output.txt):

| Edit | Accuracy | Fixed | Broken | Net | Flips | McNemar p |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline | 67.0% | | | | | |
| Definitions | 69.3% | 13 | 6 | +7 | 6.3% | 0.17 |
| Persona | 69.0% | 8 | 2 | +6 | 3.3% | 0.11 |
| Whitespace only | 68.0% | 4 | 1 | +3 | 1.7% | 0.38 |
| Stub prompt | 49.3% | 6 | 59 | -53 | 21.7% | below 0.001 |

[McNemar's test](https://en.wikipedia.org/wiki/McNemar%27s_test) ignores the cases both prompts got right or both got wrong. It asks whether fixed and broken split evenly, an exact binomial test on the flips. With $$b$$ broken and $$c$$ fixed, the statistic is:

$$
z = \frac{c - b}{\sqrt{b + c}}
$$

Quinn McNemar [published it in 1947](https://doi.org/10.1007/BF02295996). For definitions, $$z = 7 / \sqrt{19} = 1.6$$. You need about 2 to call it.

![Cases fixed and broken against the baseline prompt on 300 articles. Adding definitions fixed 13 and broke 6, net plus 7. Adding a persona fixed 8 and broke 2. Extra whitespace fixed 4 and broke 1. Cutting the prompt to a stub fixed 6 and broke 59.](/images/blog/prompt-edit-flips.svg "Fixed and broken cases per edit against the baseline, 300 AG News articles, Qwen2.5-0.5B-Instruct. From [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/output.txt), drawn by [`make_figures.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/make_figures.py).")

## What does a +2-point edit move?

Not the cases I expected. I had written down that mild edits would flip 10% to 20% of cases. They flipped 3% and 6%. That makes the net a large share of the flips (37% for definitions, 60% for the persona), so this isn't the picture where noise swamps a real gain. The trouble is smaller: 19 flips is too few to tell 13 against 6 from a fair coin, and the bootstrap interval on the net runs from -0.3 to +5.3 points.

The flips follow the class boundaries. The baseline calls too much Business: it gets 97% of Business articles right and only 32% of Technology. Definitions fix 11 Technology cases and break none. They also break 5 of 75 World articles, the Lebanon and Israel kind, and fix 1. A +2.3 average is Technology up 11, World down 4. Here is the part you can't get from the total, and [`flipcheck.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/flipcheck.py) prints it for any two versions, with every broken case. Its output is in [`flipcheck.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/flipcheck.txt).

The cases that flip are the ones the model was barely deciding. The median gap between the top two label logits is 0.40 on the 19 definition flips and 2.38 on the 281 that held. Picture coins balanced on their edges: any push tips some, and which ones depends on the push. Only 2 cases flipped under both definitions and the persona. Two edits with the same score gain are two different test results.

## Can a change nobody can see flip cases?

Yes. Doubling the spaces after the full stops and adding a trailing newline changed the model's answer on 7 articles and the correctness of 5. One article, a story about French Muslim leaders appealing for two journalists held in Iraq, was right under the baseline and wrong under the whitespace edit, the definitions and the stub prompt. The control scored +1.0 point, on the same scale as the two edits I'd call improvements.

This isn't sampling noise. I re-ran the baseline arm from scratch, and all 300 predictions matched ([`rerun-check.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/rerun-check.txt)): fp32, batch size 1, one machine. Same prompt, same output. The flips come from the text. In [Is Temperature Zero Deterministic?](/blog/is-temperature-zero-deterministic) the noise comes from batching and precision instead, and a regression suite on a hosted API has both sources. [Sclar et al.](https://arxiv.org/abs/2310.11324) report that formatting changes alone move accuracy by up to 76 points on LLaMA-2-13B (their abstract).

## What about the edit that actually hurt?

The stub prompt lost 17.7 points: 59 broken, 6 fixed, and the model now says Business for nearly everything it used to split correctly (24 World, 23 Technology and 12 Sports articles moved to Business). A 100-case test catches that 98% of the time.

Big regressions are cheap to see and small wins are expensive, and one test covers both.

## How many cases does it take?

Because $$z = (c - b)/\sqrt{b + c}$$, and both counts scale with the number of cases $$N$$, the statistic grows as $$\sqrt{N}$$. For 80% power at a 5% significance level, you need $$z$$ about 2.8, which gives:

$$
N \approx \frac{7.85 \times \text{flip rate}}{\text{net change}^2}
$$

Both rates are fractions of cases, and $$7.85 = (1.96 + 0.84)^2$$. For definitions (6.3% flips, +2.3 net) that is 914 cases. For the persona, 655.

I checked it with a simulation on the real flips. I resampled the 300 cases up to each size, kept the measured share of fixed, broken and unchanged cases, and counted how often the exact test rejected ([`analyze.py`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/analyze.py)). At 300 cases the test calls definitions real 28% of the time, even if the measured effect is the true one. At 1,000 it's 80%.

![Chance that a McNemar test calls an edit real against the number of test cases. Definitions reach 80 percent at about 1,000 cases and 28 percent at 300. The persona reaches 93 percent at 1,000. The stub prompt is caught 98 percent of the time at 100.](/images/blog/prompt-edit-power.svg "Share of 4,000 resampled test sets per size where exact McNemar rejects at 5%, using each edit's measured fixed and broken rates. From [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/did-your-prompt-edit-help/output.txt).")

With only 19 flips behind the curve, trust the shape more than the exact points. The planning table below uses the formula with the rates as inputs:

| Net change | 5% flips | 10% flips | 20% flips |
| --- | --- | --- | --- |
| 1 point | 3,925 | 7,850 | 15,700 |
| 2 points | 982 | 1,963 | 3,925 |
| 3 points | 437 | 873 | 1,745 |
| 5 points | 157 | 314 | 628 |

Halve the gain and you need four times the cases, the same scaling as in [Is Your Eval Too Small?](/blog/your-eval-set-is-too-small-to-tell). The difference is that the flip rate now sits in the numerator, which is why pairing is worth so much: it removes every case both prompts agree on. In the 100-case resamples, definitions showed a positive net 76% of the time, zero 11% and negative 13%, and reached p below 0.05 in 6%. A 100-case eval gave the right sign three times in four and the right verdict one time in sixteen.

## Where I'd stop trusting this post

**One 0.5B model, one task.** A bigger model may flip fewer cases, or more, per edit, and this task rewards a prompt that moves a class boundary. [Miller](https://arxiv.org/abs/2411.00640) works the error-bar maths for frontier models on standard benchmarks, which I didn't.

**Three edits I picked, and a stub that is a strawman.** I declared them first, but they are my guesses at what people try. I applied no multiple-comparison correction, and with one of three winners at p = 0.11 nothing here would survive it anyway.

**Plug-in power rests on few flips.** The curve treats 13 against 6 as truth. The bootstrap interval says the real net could be zero. The planning table is the safer read.

**Logit scoring is not generation.** I read one position, so I can't see formatting failures, refusals or rambling. And the cases aren't independent in a real suite: ten questions from one document flip together.

## The takeaway

Diff every prompt change case by case before you look at the average, and read the broken list. Then size the call: cases needed is about 8 times the flip rate divided by the net change squared. At a few percent of flips and a 2-point gain, that is 650 to 1,000 cases. Under that, ship the edit for a reason you can name, not for a score. For a regression bigger than 10 points, 100 cases is enough.

If someone shows me a 300-case suite that reliably calls a 2-point prompt gain on a model this size, I'll happily eat my words. Until then I'm reading the flips.
