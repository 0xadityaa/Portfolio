## Card
Hero "26%" in #D97757 on #30302E, no title text, with the caption "of 100-example evals scored the truly better prompt lower" and a second small line in #FAF9F5: "true gain: +3 points". Reuse public/images/blog/eval-ci-band-n100.svg if it fits.

## Launch thread
If your 100-example eval says the new prompt is 3 points better, you cannot tell that from luck. In 5,000 simulated runs where it truly was 3 points better, it scored higher 68% of the time, tied 6%, and scored lower 26%.

[image: card]
---
Only 7% of those runs cleared a 95% confidence interval above zero. The interval at 100 examples is 21 points wide, so your +3 is a dot inside a band from minus 8 to plus 13. At 1,000 examples an unpaired eval still caught the win only 40% of the time.
---
The cheap fix is to run both systems on the same examples and compare question by question. Most questions are easy or hard for both, and pairing cancels that. On the same data, detection went from 2.2% to 11.1%, and the interval shrank about 30% at 0.5 correlation.
---
How many examples to catch a 3-point gap 80% of the time: about 2,700 per system unpaired, about 1,350 paired. For 2 points it is 6,252 unpaired. Halve the gap and you roughly quadruple the examples you need.
---
When your eval ticks up two or three points, check your test set size against that table before you merge. If it is much smaller than the row for your gap, read the failures instead.

## Link reply
The simulation, the full sample-size table and where it stops applying: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/your-eval-set-is-too-small-to-tell

## Long post (for when X Premium is active)
A 100-example eval cannot tell a real 3-point gain from noise.

I simulated System A at 80% accuracy and System B at 83%, with seeded NumPy draws, 5,000 runs per sample size from 25 to 1,000 examples.

What I found:
→ At 100 examples, B scored higher 68% of the time, tied 6%, and scored lower 26%
→ Only 7% of runs cleared a 95% confidence interval above zero, and the interval was 21 points wide
→ Even at 1,000 examples, an unpaired eval caught the win 40% of the time
→ Pairing the systems on the same examples raised detection from 2.2% to 11.1% at 100 examples
→ For 80% power on a 3-point gap: about 2,700 examples per system unpaired, about 1,350 paired at 0.5 correlation

The paired correlation is an assumption, 0.5, the same one Evan Miller's Anthropic paper uses. Yours is computable from your own results table, and a higher one helps more.

Limits: binary pass/fail only, independent examples, and no LLM judge noise, so these sizes are optimistic floors. If you have 40 outputs you have not read yet, read them first. Then check your test set against the table.

## X Article
Title: How Big Does Your Eval Need To Be
Host post: If your eval suite has 100 examples, a real 3-point gain loses to a worse prompt 26% of the time.
Here is the simulation, the sample-size table and the same-examples trick that halves what you need.

## Follow-ups
1. (+7 days) "I run both prompts on every example already." Then analyze it as pairs: McNemar's test only counts the questions where the two systems disagree. On the same 100-example data, two totals called a win 2.2% of the time, and pairs called it 11.1%.
2. (+14 days) The table I keep next to my evals: 2 points needs 6,252 examples per system unpaired, 3 points 2,712, 5 points 933, 10 points 202. Paired at 0.5 correlation, a 3-point gap needs 1,352. Cut the gap in half and the examples roughly quadruple.

## Substack Note
You tweak a prompt, run your 100-example eval, and accuracy goes from 80% to 83%. I wanted to know whether that tells you anything, so I simulated it: the new prompt truly 3 points better, 5,000 runs.

At 100 examples it scored higher 68% of the time, tied 6%, and scored lower 26%. Only 7% of runs cleared a 95% confidence interval above zero. To catch a 3-point gap reliably you need about 2,700 examples per system, or about 1,350 if you run both systems on the same examples.

If you compare prompts or models, run them on identical examples and analyze the pairs. The post has the simulation, the sample-size table and where it stops applying: <BLOG_URL>
