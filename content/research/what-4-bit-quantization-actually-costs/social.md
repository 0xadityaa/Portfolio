## Card
Hero "37.0 GiB" in #D97757 next to "131.4 GiB" in #FAF9F5 on #30302E, no title text, with the two small captions "Llama 3.1 70B at int4, groups of 128" and "at fp16", and a dashed line at 48 GB. Reuse public/images/blog/weight-memory-vs-cards.svg if it fits.

## Launch thread
If you want a 70B model on one 48 GB card, 4-bit is what makes it fit: 37.0 GiB of weights against 131.4 at fp16. It leaves room for about 18k tokens of context for a single user, and the quality bill depends on one setting.

[image: card]
---
I rounded Qwen2.5-0.5B to 4 bits with no calibration and no tricks. With one scale for each whole matrix, perplexity went from 17.17 to 10,816,108. With one scale per 128 weights, it landed at 20.49, a 19.4% cost. The setting is group size.
---
Memory saved is 64% to 72% on 8B to 70B models, not 75%, because each group of 128 weights also stores a 16-bit scale and a zero point. That makes int4 4.16 bits per weight, with the embeddings and output head kept in fp16.
---
The big weights are not where the damage lives. The top 1% by magnitude carried 2.19% of the error at groups of 128. The 1% of input channels with the largest activations carried 38.4%. That is the gap GPTQ and AWQ go after.
---
Pick the largest model that fits your card at int4 with real KV room, take int8 if it fits (+0.1% perplexity here), never accept per-tensor 4-bit, then run your own prompts through both and compare.

## Link reply
The memory table for four models, the group-size experiment and what I did not test: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/what-4-bit-quantization-actually-costs

## Long post (for when X Premium is active)
A 70B model at int4 fits a 48 GB card, but whether 4 bits is nearly free or ruinous depends on group size.

I computed weight memory from four real config.json files, then rounded every weight in Qwen2.5-0.5B's transformer blocks to the nearest 4-bit step with no calibration and measured perplexity.

What I found:
→ Llama 3.1 70B: 131.4 GiB at fp16, 37.0 GiB at int4 with groups of 128, 5.7 GiB left on a 48 GB card, about 18k tokens of KV cache for one user
→ Int4 shrinks 8B to 70B weights by 64% to 72%, not 75%
→ Perplexity 17.17 baseline: 10,816,108 with one scale per matrix, 31.76 per channel, 20.49 per 128 weights (+19.4%). Int8 cost 0.1%
→ 1% of input channels carry about 38% of the error that reaches the output

I guessed the top 1% of weights by size would carry 5% to 15% of the error. They carried 1% to 2%.

Limits: I never ran GPTQ or AWQ, so their numbers come from the papers. Perplexity here is one run on 8,184 tokens, and the card table is arithmetic, not a serving test. To check yours, run your own prompts through the full and the quantized model and compare answers pair by pair.

## X Article
Title: What 4-Bit Quantization Really Costs
Host post: If you size a model to your GPU, one 4-bit setting decides whether you get a model or noise.
Here is the memory table for four models, the group-size experiment and what the top 1% of channels do.

## Follow-ups
1. (+7 days) "4-bit is basically free on big models." The papers agree: GPTQ's 175B result sits within 0.03 perplexity of fp16. It is the small model that pays: mine lost 19%, and GPTQ's 125M loses 3.5 points where the 175B loses 0.03. It also says little about long context or your own data.
2. (+14 days) The rule: a 70B at int4 fits a 48 GB card, but with only 5.7 GiB left it holds about 18k tokens for one user. A 32B at int4 fits 24 GB with about 10k. Size the model to the card first, then test quality on your own task.

## Substack Note
I rounded a small model to 4 bits, with no calibration and no tricks, and its perplexity went from 17 to 10,816,108. Then I changed one setting and the same four bits cost 19%. The setting is how many weights share a scale.

The memory side is simpler. A 70B model needs 131.4 GiB at fp16 and 37.0 GiB at int4 with groups of 128, so it fits a 48 GB card with room for about 18k tokens of context for one user. Weights shrink 64% to 72%, not 75%, because every group stores its own scale.

If you squeeze a model onto a card, check the group size, and test your own prompts against the full-precision version. The post has the memory table, the experiment and what I did not run: <BLOG_URL>
