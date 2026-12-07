## Card
Hero "75 / 200" in #D97757 next to "0 / 200" in #FAF9F5 on #30302E, no title text, with the two small captions "bf16, batched" and "fp32, batched". Reuse public/images/blog/greedy-flips-fp32-vs-bf16.svg if it fits.

## Launch thread
If your tests assume temperature 0 gives the same text twice, batching can break them. Same prompts, greedy decoding, bf16: 75 of 200 outputs changed once they ran inside a batch of 8. In fp32, 0 of 200 did.

[image: card]
---
Why bf16 flips: it keeps 8 significant bits, so logits between 16 and 32 move in steps of 0.125. Of the 75 flips, 43 started at an exact tie between the top two tokens, 30 one step apart, 2 two steps apart. A rounding nudge picks the winner.
---
On one machine it is repeatable: 20 greedy runs gave one distinct output on all three prompts. The damage needs a different batch shape, and a hosted API changes yours with its load.
---
Is temperature 0 at least the more accurate setting? On 50 questions, greedy scored 74.0% and T=0.7 scored 70.7%. The gap has an interval of -8.3 to +1.6, so it could be zero. Greedy was wrong on 13, and sampling got 16.7% of those right.
---
Do not assert exact string equality on LLM output in tests. Run your prompts alone, then inside a batch, and diff the text.

## Link reply
Sydney 100 times at temperature 0, and the full bf16 and fp32 batching result: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-temperature-zero-deterministic

## Long post (for when X Premium is active)
Temperature 0 is not deterministic once your prompt shares a batch.

I ran Qwen2.5-0.5B-Instruct on a CPU, 200 prompts, 64 tokens of greedy text each, once alone and once inside a left-padded batch of 8. In fp32, 0 of 200 changed. In bf16, 75 of 200 changed (37.5%).

What I found:
→ Same prompt, same machine, greedy run 20 times: one distinct output on all three prompts
→ Identical rows in a batch gave bit-identical logits, so repeatability breaks with padded, mixed batches
→ In 43 of the 75 flips the top two tokens were exactly tied, and the rest were one or two steps of 0.125 apart
→ Greedy scored 74.0% on 50 questions and T=0.7 scored 70.7%, a gap with an interval of -8.3 to +1.6

Thinking Machines saw the same effect on Qwen3-235B: 80 unique completions from 1,000 samples at temperature 0, and 1,000 identical ones with batch-invariant kernels. I can't say whether padding or batch shape does the damage, and this is one small model on one CPU. To test yours, run your prompt set alone, then inside a batch, and diff the text.

## X Article
Title: Why Temperature 0 Still Changes Your Output
Host post: If your eval moves between runs with the same prompts and temperature 0, suspect the batch before the model.
In bf16 it changed 75 of 200 outputs. Here is the mechanism and the ten-line test.

## Follow-ups
1. (+7 days) "My provider uses fp32 or does something smarter." Possible. Thinking Machines got 1,000 identical completions from Qwen3-235B only with batch-invariant kernels. Without them, 1,000 samples at temperature 0 gave 80 unique completions.
2. (+14 days) The rule: treat temperature=0 as low variance, not a contract. Compare outputs with a tolerance or a judge, or store the response and replay it. In my run, 37.5% of bf16 outputs changed when batched.

## Substack Note
I asked a small model for the capital of Australia at temperature 0, a hundred times. It said Sydney a hundred times. At temperature 0.7 it said Canberra 54 times. So I checked whether temperature 0 is at least repeatable.

On its own, yes: 20 greedy runs gave one distinct output on all three prompts. Batched with other prompts, it depends on precision. In fp32, 0 of 200 outputs changed. In bf16, 75 of 200 changed, and in 43 of those the top two tokens were exactly tied, so a rounding error picked the winner.

If your evals, regression tests or caches assume temperature 0 returns identical text, run your prompts alone, then inside a batch, and diff them. The post has the mechanism, the 50-question accuracy sweep and where it stops applying: <BLOG_URL>
