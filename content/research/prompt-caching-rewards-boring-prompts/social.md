## Card
Hero "+14.1%" in #D97757 next to "-87.7%" in #FAF9F5 on #30302E, no title text, with the two small captions "1 request an hour, 5-minute cache" and "steady traffic". Reuse public/images/blog/cache-cost-vs-traffic.svg if it fits.

## Launch thread
Your 5-minute prompt cache costs 14.1% more than no cache if the prompt gets one request an hour. At steady traffic the same cache cuts the input bill 87.7%. Two things decide which side you are on.

[image: card]
---
First, traffic. A cache write on Claude Sonnet 5.5 pays for itself after one read on a 5-minute TTL and two on a 1-hour TTL. The 5-minute cache only beats no cache above 2.8 requests an hour. The 1-hour cache gets there at 0.72.
---
Second, order. A timestamp and user name at the top of my system prompt left 35.7% of it cacheable. At the bottom, 98.4%. Shuffle the tool list on each request and it falls to 2.7%, the same content with no cache.
---
As a monthly bill, input only: one request an hour costs $9.36 with no cache, $10.68 on the 5-minute cache and $7.24 on the 1-hour one. One a minute costs $561.60, $73.31 and $69.12.
---
Put everything that changes per request after everything that does not, serialize tools in a fixed order, then read the cached-token count on a real response. Zero means your prefix is not stable.

## Link reply
The break-even math, the traffic simulation and the prompt-order test: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/prompt-caching-rewards-boring-prompts

## Long post (for when X Premium is active)
A prompt cache can cost more than no cache, and where your timestamp sits can cost you most of the discount.

I wrote a break-even calculator, a traffic simulation and a prompt-order test, with Claude Sonnet 5.5 prices copied on 2026-11-14 and a prompt of 6,000 static tokens plus 500 per request. None of it makes live API calls.

What I found:
→ A cache write pays for itself after one read (5-minute TTL) or two (1-hour TTL)
→ At steady traffic the input bill drops 87.7%. At one request an hour, the 5-minute cache costs 14.1% more than none
→ The 5-minute cache beats no cache above 2.8 requests an hour, the 1-hour cache above 0.72
→ A timestamp and name at the top of the system prompt left 35.7% cacheable. At the bottom, 98.4%

The hit rate followed 1 - e^(-rate x TTL) within noise, so you can estimate your own from your request rate. Split traffic across a thousand users with their own prefixes and ten requests a minute becomes 0.6 an hour each, which is the losing row.

Limits: input tokens only, so output costs dilute the saving on a whole bill, and I did not measure time to first token. To check yours, count requests per hour per prefix and read the cached-token field on a real response.

## X Article
Title: When Prompt Caching Costs More
Host post: If your prompt gets fewer than 3 requests an hour, a 5-minute prompt cache can cost more than none.
Here is the break-even math, the traffic simulation and the one-line prompt change that took cacheable share from 35.7% to 98.4%.

## Follow-ups
1. (+7 days) "My provider caches automatically, so this does not apply." The order rule still does: a cache matches an exact prefix, so an early timestamp misses everything after it. In my test that left 35.7% cacheable, against 98.4% with it at the bottom.
2. (+14 days) The rule I use: below about one request an hour per prefix, do not expect savings. Above about three, either TTL pays, and on Claude Sonnet 5.5 the 1-hour one is cheaper in this model. At one an hour the 5-minute cache cost 14.1% more than none.

## Substack Note
Prompt caching is sold as a discount. In my cost model it cut the input bill by 87.7% at steady traffic. At one request an hour, the same 5-minute cache made the bill 14.1% bigger, because the write fee came due every time the cache went cold.

Two things decide which side you land on. The 5-minute cache only beats no cache above 2.8 requests an hour. And where the timestamp sits matters: at the top of my system prompt, 35.7% was cacheable. At the bottom, 98.4%.

If you pay for LLM input, count requests per hour per prompt prefix and read the cached-token field on a real response. The post has the break-even table, the simulation and where the model stops being trustworthy: <BLOG_URL>
