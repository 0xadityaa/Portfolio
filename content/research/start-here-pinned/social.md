## Card
1. MCP Tax: "23,895 tokens": Ten MCP servers before you type a word (92% of a 2,000-token prompt; chrome-devtools alone is 6,751 tokens).
2. Agent Loop Decay: "48.8% at step 14": A 95%-per-step tool loop becomes a coin flip by step 14 (0.95^14); checkpoints every 5 steps hit 100.0% on transient faults.
3. Prompt Caching Break-Even: "2.8 req/hr": Steady traffic cuts input spend 87.7%, but at 1 req/hr a 5-min cache costs 14.1% more; an early timestamp drops cacheable share from 98.4% to 35.7%.
4. 4-Bit Quantization: "17 -> 10.8M ppl": Naive per-matrix int4 breaks Qwen2.5-0.5B; group size 128 keeps the cost to 19%, with 1% of channels carrying 38% of output error.

## Long post
If you ship agents or pay an LLM token bill, bookmark this before scaling your stack.

Every week I benchmark one part of the AI stack from scratch and publish the runnable script, raw logs, and break-even math alongside the write-up. No benchmark claims without the repo to reproduce them.

Four measurements that changed what I ship:

1. MCP tool schemas eat your context window before you type. Booting 10 popular MCP servers adds 23,895 tokens to every turn, 92% of a 2,000-token prompt. At 20k calls a day on Sonnet 5.5, that menu alone is $28,674 a month uncached.

2. Per-step reliability lies in multi-step agents. Chain 14 tool calls that each work 95% of the time and the run finishes cleanly 48.8% of the time (0.95^14). Checkpoints every 5 steps finished 100.0% of transient 20-step runs and beat tuning the model to 99%.

3. Prompt caching loses money on low-traffic prefixes. Below 2.8 requests an hour on a 5-minute cache, write fees outrun read savings (+14.1% bill at 1 req/hr vs -87.7% at steady load). One timestamp at the top of a system prompt cut cacheable share from 98.4% to 35.7%.

4. Naive 4-bit quantization breaks small models. Per-matrix rounding took Qwen2.5-0.5B from perplexity 17.17 to 10,816,108, while group size 128 held it at 20.49 (+19%). Just 1% of input channels carried 38.4% of the error.

Links to the posts, RSS feed, runnable code, and weekly deep-dive issues are in the reply below.

## Link reply
All essays and RSS: https://www.0xadityaa.dev/blog
Runnable scripts and raw data: https://github.com/0xadityaa/blogs
Weekly newsletter issues: https://substack.com/@0xadityaa
