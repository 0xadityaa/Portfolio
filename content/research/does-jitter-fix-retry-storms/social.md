## Card
Hero "5.7% to 50.9%" in clay (#D97757) with the line "2,400 clients, 1,000 RPM limit: plain backoff vs full jitter", and beneath it a second line in #FAF9F5 "sustained overload: 85.3% of calls wasted", on a #30302E background, 1200x675, no title text. Reuse the bars in public/images/blog/retry-overload-calls-per-success.svg as the lower half.

## Launch thread
Your 429 handler needs pacing, not just jitter. In a simulation of 2,400 clients against a 1,000 RPM limit, full jitter lifted success from 5.7% to 50.9%, then wasted 85.3% of calls once the overload was sustained.

[image: the card]
---
Plain backoff makes every client sleep the same 1, 2, 4, 8 seconds, so the herd returns in eight walls of about 2,300 calls against a capacity of 16.7 a second. Full jitter spreads the same retries into a decaying smear: 14.5 calls per success against 137.7.
---
At a sustained 1.5x overload, retry-at-once, plain backoff, 25% jitter and full jitter all held goodput at the limit and wasted 84% to 87% of their calls. Jitter reorders who gets rejected, it does not shrink the queue.
---
What cut the waste was a shared client-side token bucket at 0.9 of the limit (1.4 calls per success), then shedding any call that would wait over 30 s: 1.0 calls per success, p99 down from 118.8 s to 39.0 s, and 33.8% of requests refused.

## Link reply
The simulator, the three scenarios and every assumed parameter: <BLOG_URL> and https://github.com/0xadityaa/Portfolio/tree/main/content/research/does-jitter-fix-retry-storms

## Long post (for when X Premium is active)
Your retry jitter fixes a thundering herd and does nothing for sustained overload. In a simulation, 2,400 clients that wake up at once against a 1,000 requests a minute limit got 5.7% answered with plain backoff and 50.9% with full jitter.

Then I kept the limit and made the traffic permanent: 25 requests a second against a limit of 16.7. Full jitter wasted 85.3% of its calls and plain backoff wasted 83.6%.

→ Herd: retry-at-once 1.0%, plain backoff 5.7%, the SDK's 25% jitter shape 33.0%, full jitter 50.9%
→ Overload: a shared token bucket cut calls per success from 6.8 to 1.4, and shedding took it to 1.0
→ Shedding cut p99 from 118.8 s to 39.0 s and refused 33.8% of requests
→ Brownout: a circuit breaker cut wasted calls from 68.0% to 3.3% and cost 44% of goodput

The client count, traffic and every threshold are my assumptions, so rerun the simulator with your own traffic; if you run a fleet, check what share of your calls are retries during an overload.

## X Article
Title: Jitter Fixes Herds, Not Overload
Host post: If your 429 handler is exponential backoff plus jitter, it fixes one retry problem and ignores the other.
In my simulation, jitter took 2,400 clients from 5.7% to 50.9% success and then wasted 85.3% of calls under sustained overload. Here is what fixed that.

## Follow-ups
1. (+7 days) The objection is that jitter already spreads the load. It does for a herd. Under sustained 1.5x overload, jitter moved calls per success from 6.1 to 6.8, the wrong way, and only pacing brought it to 1.4.
2. (+14 days) Rule for your retry stack: pace your own calls at about 90% of the published limit with one shared bucket, use full jitter on what still fails, and shed any call that would wait longer than your call timeout.

## Substack Note
2,400 clients that wake up at once and call an API limited to 1,000 requests a minute: in my simulation, 5.7% get an answer inside two minutes with plain exponential backoff and 50.9% with full jitter. One line of code separates them.

Then I kept the limit and made the traffic permanent, 25 requests a second against 16.7. The same line did nothing: full jitter wasted 85.3% of its calls and plain backoff wasted 83.6%. What cut the waste was pacing my own calls with a shared token bucket (1.4 calls per success) and shedding any call that would wait over 30 s (1.0, with p99 down from 118.8 s to 39.0 s).

A circuit breaker solves a third problem, a sick provider, and in my 80% brownout it cut wasted calls from 68.0% to 3.3% at a cost of 44% of goodput. The client count, traffic and every threshold are my assumptions.

<BLOG_URL>
