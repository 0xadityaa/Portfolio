## Card
Hero "$1.72 vs $7.20" on a 1200x675 PNG: two bars for a 100-step agent run with caching on, "caching alone" short in #FAF9F5 and "clearing old tool results on top" long in #D97757, on #30302E, no title text. Footnote "cost model, cache always warm". Reuse public/images/blog/agent-caching-vs-clearing.svg as the fallback.

## Launch thread
If you clear old tool results from your agent's context while prompt caching is on, you pay for it: $7.20 for a 100-step run against $1.72 for caching alone. Each step edits the middle of the history, so the cache rewrites everything after the edit. Cost model, cache always warm.

[image: the card]
---
Why the bill is big in the first place: every step resends the whole history. Doubling an agent's steps multiplied input by 3.4 (25 to 50) and 3.7 (50 to 100). Ten times the steps cost 55 times the input, 0.18M tokens at 10 steps against 10.1M at 100.
---
Caching removes no tokens, it changes their price. A cache read costs 0.05x fresh input and a write 1.25x. The 100-step bill fell from $20.43 to $1.72, and the 10-step bill from $0.39 to $0.10.
---
Compacting every 25 steps cost $1.21 with caching on, the cheapest of the five. Clearing results older than 10 steps cost $7.20. Compaction rewrites the history once in a while. A sliding clear rewrites it every step.
---
Turn caching on first and check your usage fields for cache reads. If you clear, clear in big batches. Caching is the money tool, and clearing and compaction are window and quality tools.

## Link reply
All five strategies, priced at 10 to 100 steps, with the monthly bill at three volumes: <BLOG_URL> and the model at https://github.com/0xadityaa/Portfolio/tree/main/content/research/double-an-agents-steps-and-its-input-nearly-quadruples

## Long post (for when X Premium is active)
Double your agent's steps and its input tokens nearly quadruple. I priced a 100-step agent loop on Sonnet 5.5 in a cost model to see which fix bends the curve.

Ten times the steps cost 55 times the input: 0.18 million tokens at 10 steps, 10.1 million at 100.

What I found:
→ caching cut the 100-step bill from $20.43 to $1.72, with the cache assumed always warm
→ clearing old tool results or compacting every 25 steps cut input from 10.1M to about 3.6M tokens
→ a sliding clear with caching on cost $7.20 against $1.72 for caching alone
→ compacting every 25 steps with caching on cost $1.21

The model has no quality term: I assumed a 4,000-token summary loses nothing the agent needs. Look at the cache read fields in your own usage data and see whether your history is as stable as the model assumes.

## X Article
Title: Why Clearing Context Breaks Prompt Caching
Host post: Your agent resends its whole history every step, and the fixes you reach for can cancel each other.
I priced five strategies over 100 steps. Caching cut the bill from $20.43 to $1.72, and clearing on top of it cost $7.20.

## Follow-ups
1. (+7 days) "Just clear old results to save tokens." It does cut 100-step input from 10.1M to about 3.7M tokens. With caching on, a sliding clear cost $7.20 against $1.72 for doing nothing, because every step edits the middle of the history.
2. (+14 days) The rule: caching first, then compaction for long runs, and clear tool results only in big batches. A 50k-trigger clear with caching cost $1.60. Check your usage fields for cache reads before you change anything else.

## Substack Note
Double an agent's steps and its input tokens nearly quadruple: 3.4 times from 25 to 50 steps and 3.7 times from 50 to 100. In my cost model, ten times the steps cost 55 times the input, 0.18 million tokens at 10 steps against 10.1 million at 100.

Caching cut the 100-step bill on Sonnet 5.5 from $20.43 to $1.72, assuming the cache stays warm. It removes no tokens, it just prices them at 0.05x. The trap is clearing old tool results on top of it: a sliding clear with caching on cost $7.20, because every step edits the middle of the history and the cache rewrites everything after the edit. Compacting every 25 steps cost $1.21.

The model has no quality term, so treat clearing and compaction as window tools and caching as the money tool.

<BLOG_URL>
