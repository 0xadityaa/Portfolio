## Card
Hero "16 GiB" in #D97757 next to "15.0 GiB" in #FAF9F5 on #30302E, no title text, with the two small captions "one 128k-token user, KV cache" and "Llama 3.1 8B weights, fp16". Reuse public/images/blog/kv-cache-vs-weights.svg if it fits.

## Launch thread
If you self-host an LLM, long context will cap your users before the model does. One 128k-token prompt on Llama 3.1 8B takes 16 GiB of GPU memory, and the model itself is 15.0 GiB. An 80 GB H100 fits 119 users at 4k tokens and 3 at 128k.

[image: card]
---
The memory is the KV cache, the keys and values every layer keeps for every token already read. Llama 3.1 8B needs 128 KiB per token. You pay for the weights once. You pay for the cache per user, times how much each one pasted.
---
The formula: 2 x layers x KV heads x head dim x bytes per value. To check it, I plugged in OPT-13B and got 800 KiB per token, the same figure the PagedAttention paper reports. All the inputs are in each model's config.json.
---
Going from 4k to 128k tokens cuts concurrency 34x to 41x on the same GPU, model and server code. Grouped-query attention is why it is not worse: it shrinks the cache 4x on Llama 3.1 8B and 8x on the 70B. Without it, one 128k user would need 64 GiB.
---
Size for the KV cache first and add the weights second. Take bytes per token from config.json, multiply by your max context and peak concurrent users, and cap max context before you rent the GPU.

## Link reply
The config arithmetic for six open models, the 80 GB user counts and where it stops applying: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/your-context-window-is-a-memory-bill

## Long post (for when X Premium is active)
On a self-hosted LLM, one long prompt can use more GPU memory than the model.

I wrote a script that reads real Hugging Face config.json files for six open models and does the VRAM arithmetic. It is config math, not a run on a real GPU.

What I found:
→ Llama 3.1 8B needs 128 KiB of KV cache per token, so one 128k-token user takes 16 GiB, against 15.0 GiB of weights
→ On an 80 GB card (74.5 GiB), 119 users fit at 4k tokens and 3 fit at 128k
→ Grouped-query attention shrinks the cache 4x on the 8B and 8x on the 70B. Without it, one 128k user would need 64 GiB
→ An fp8 KV cache halves it: 8 GiB per user and 7 concurrent 128k users instead of 3

The formula checks against a published number: OPT-13B comes out at 800 KiB per token, matching the PagedAttention paper.

Limits: I ignored activations and framework buffers, so real concurrency is a little lower. Serving engines like vLLM recover memory my table does not, and models with multi-head latent attention break the formula. To size yours, take bytes per token from config.json, multiply by max context and peak users, then add the weights.

## X Article
Title: Context Length Is a GPU Memory Bill
Host post: If you self-host an LLM, size the GPU for the KV cache before the weights.
One 128k-token prompt takes 16 GiB on Llama 3.1 8B, which is more than the model. Here is the formula and the user counts for six models.

## Follow-ups
1. (+7 days) "vLLM and paged attention fix this." They recover wasted memory: older serving stacks used only 20.4% to 38.2% of their KV memory for real token states. But paging cannot shrink the cache itself. An fp8 KV cache can, to 8 GiB per user, and that takes 3 concurrent 128k users to 7.
2. (+14 days) The sizing rule: bytes per token from config.json, times max context, times peak concurrent users, then add the weights. For Llama 3.1 8B that is 128 KiB per token, 16 GiB at 128k, and 3 users on an 80 GB card.

## Substack Note
I wanted to know how many users one GPU really serves when they paste long prompts. So I wrote a script that reads real Hugging Face configs and does the memory arithmetic. No GPU run, just config math.

For Llama 3.1 8B, the KV cache costs 128 KiB per token. One user pasting 128k tokens takes 16 GiB, and the model weighs 15.0 GiB. On an 80 GB H100, that is 119 users at 4k tokens and 3 at 128k. Grouped-query attention is the reason it is not worse: without it, one user would need 64 GiB.

If you self-host, size for the cache first and the weights second, and cap max context before you rent the card. The post has the formula, six models and the limits of config arithmetic: <BLOG_URL>
