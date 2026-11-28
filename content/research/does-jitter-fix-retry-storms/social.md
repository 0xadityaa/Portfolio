## Thread

2,400 clients hit a 1,000 RPM API at once. Plain backoff got 5.7% of them an answer. Full jitter got 50.9%.

Then I held the limit and made the overload permanent. Jitter did nothing there. A simulation against the real rate-limit shape ↓
[image: /images/blog/retry-herd-calls-per-second.svg]
---
Without jitter, every client sleeps the same 1, 2, 4, 8 seconds, so the herd comes back in eight walls of about 2,300 calls each against a capacity of 16.7 a second.

Full jitter spreads the same retries into a smear. Calls per success: 137.7 vs 14.5.
---
Under sustained 1.5x overload, retry-at-once, backoff, 25% jitter and full jitter all hold goodput at the limit (16.5/s) and waste 84% to 87% of their calls.

Jitter reorders who gets rejected. It doesn't shrink the queue.
---
What worked: a shared client-side token bucket at 0.9 of the limit, then shedding any call that would wait over 30 s.

→ calls per success 6.8 → 1.0
→ wasted calls 85.3% → 0.0%
→ p99 118.8 s → 39.0 s
→ 33.8% of requests refused
---
A breaker fixes a different failure. In an 80% provider brownout it cut wasted calls from 68.0% to 3.3% and cost 44% of goodput.

Pace first, jitter the rest, shed at your timeout.

Full post: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/does-jitter-fix-retry-storms

## Singles

With the SDK default of 3 attempts, a herd of 2,400 simultaneous requests got 2.8% through with full jitter and 2.1% with plain backoff. Three tries can't spread a herd.
---
A circuit breaker that counts 429s as failures refused 93% of my overload traffic and dropped goodput from 16.5/s to 1.7/s. A 429 means you're too fast, not that they're down.
---
Full jitter cut calls per success in a herd from 137.7 to 14.5. Under sustained overload, the same jitter left it at 6.8, against 6.1 for plain backoff.
---
If rejected calls debit your rate limit, as OpenAI's docs say they do, full jitter in a 2,400-client herd falls from 50.9% success to 2.3%. A pacer in front of it stays at 73.6%.
---
A paced queue with no shed bound wasted 30.4% of its calls on requests whose deadline had almost run out. A 30 s wait cap took that to 0.0% and p99 from 118.8 s to 39.0 s.

## Link post

Jitter took a 2,400-client herd from 5.7% to 50.9% success against a 1,000 RPM limit. Under sustained overload it changed nothing: 85% of calls still wasted. Pacing, shedding and a breaker each fix a different failure.

<BLOG_URL>
[image: /images/blog/retry-overload-calls-per-success.svg]

## Question

When your LLM client gets a 429, does it back off with jitter, honor Retry-After, or pace itself under the limit first?

## Substack Note

2,400 clients hit an API limited to 1,000 requests a minute at the same moment. With plain exponential backoff, 5.7% got an answer inside two minutes. With full jitter, 50.9% did.

I simulated it with the limit and the token-bucket shape from Anthropic's docs and the formulas from the AWS jitter post. Then I changed the traffic to 25 requests a second against a 16.7 limit, forever. Jitter changed nothing: full jitter wasted 85.3% of its calls, plain backoff 83.6%.

What helped was pacing my own calls at 90% of the limit and shedding anything that would wait over 30 seconds. Wasted calls went to 0%. A circuit breaker is a third tool for a third failure: in an 80% brownout it cut waste from 68% to 3.3% and cost 44% of goodput.

The tables, figures and simulator are in the post:

<BLOG_URL>
