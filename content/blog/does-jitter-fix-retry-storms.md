---
title: Does Jitter Fix Retry Storms?
socialTitle: >-
  Jitter took a retry herd from 5.7% to 50.9% success, then wasted 85% of calls
  in overload
publishedAt: '2027-01-18T14:00:00Z'
summary: >-
  Full jitter lifts a 2,400-client herd from 5.7% to 50.9% success, yet under
  sustained overload 85% of calls still fail. Pacing and shedding fix that.
tags:
  - ai
  - reliability
  - distributed-systems
  - apis
---

In a simulation of 2,400 clients that wake up at once and call an API limited to 1,000 requests a minute, **5.7%** get an answer inside two minutes with plain exponential backoff. With full jitter, **50.9%** do. One line of code separates them.

Then I kept the limit and changed the simulated traffic: 25 requests a second, forever, against a limit of 16.7. The same line of code did nothing. Full jitter wasted 85.3% of its calls, and plain backoff wasted 83.6%.

**Jitter fixes a synchronized herd and does nothing for sustained overload. Only pacing your own calls and shedding the excess cut the waste there, and a circuit breaker solves a third problem, a sick provider, by refusing requests that would have succeeded.**

[Why Long Agent Loops Fail](/blog/95-percent-per-step-is-a-coin-flip-by-step-14) treated a retry as free. Retries aren't free when they share a rate limit. I wrote a [discrete-event simulator](https://github.com/0xadityaa/Portfolio/blob/main/content/research/does-jitter-fix-retry-storms/simulate.py) with no model calls, ran seven client policies through three failure scenarios, and measured goodput, p99 latency and wasted calls.

## The short version

- I sent 2,400 simultaneous requests at a 1,000 RPM limit. Retry-at-once succeeded for 1.0%, plain backoff 5.7%, the SDK's 25% jitter shape 33.0%, full jitter 50.9%.
- Under 1.5 times overload, every unpaced policy held goodput at the limit (16.5 a second) and wasted **84% to 87%** of its calls. Jitter moved calls per success from 6.1 to 6.8, the wrong way.
- A client-side token bucket cut that to 1.4 calls per success. Adding load shedding cut it to 1.0 and p99 from 118.8 s to 39.0 s, and refused 33.8% of requests.
- In an 80% provider brownout, a circuit breaker cut wasted calls from 68.0% to 3.3% and calls in flight from 241 to 42. It also cost **44%** of goodput.

## What I simulated

The limit comes from [Anthropic's rate-limit docs](https://platform.claude.com/docs/en/api/rate-limits): 1,000 requests per minute for Claude Sonnet 5 on the Start tier, enforced as a token bucket that refills continuously. The docs don't publish the bucket's capacity, so I assumed about one second of refill (17 tokens).

The retry formulas come from the [AWS Architecture Blog post on exponential backoff and jitter](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/), checked against AWS's [own simulator](https://github.com/aws-samples/aws-arch-backoff-simulator/blob/master/src/backoff_simulator.py). Capped exponential backoff sleeps for

$$
\text{sleep} = \min(\text{cap},\ \text{base} \cdot 2^{n})
$$

and full jitter sleeps for a random time between zero and that:

$$
\text{sleep} = \text{random}(0,\ \min(\text{cap},\ \text{base} \cdot 2^{n}))
$$

My base is 1 s and my cap 30 s, with 8 attempts per request, a 120 s deadline and a 30 s call timeout. Every assumed value is tagged `ASSUMED` in the script and listed in the [README](https://github.com/0xadityaa/Portfolio/blob/main/content/research/does-jitter-fix-retry-storms/README.md). This is a simulation, not production data: the client count, traffic and every threshold are my assumptions.

The scenarios: a herd of 2,400 requests at t=0; overload at 25 requests a second for 300 s; and a brownout at 8 requests a second, half the limit, where 80% of calls that get through fail for 120 s. Each cell is 20 seeds, with 95% intervals on success rates within 1.1 points (about 2 for the two brownout breaker rows).

## Does jitter fix a herd?

Yes. Plain backoff makes every client sleep the same 1, 2, 4, 8 seconds, so the herd returns in eight walls of about 2,300 calls each, against a capacity of 16.7 a second. Full jitter turns the walls into a decaying smear. It's 2,400 roommates at the microwave in the same minute versus drifting in over an hour.

![Calls per second against the API from 2,400 clients that start together: plain backoff makes eight walls of about 2,300 calls, while full jitter spreads the same retries into a decaying curve.](/images/blog/retry-herd-calls-per-second.svg "Simulated, seed 0, 1,000 RPM limit. Plain backoff sent 18,724 calls in total and full jitter 17,731. Values from [`series.json`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/does-jitter-fix-retry-storms/series.json).")

My 8-attempt cap bounds total calls, so the gain shows up in calls per success: 137.7 for plain backoff, 22.7 for 25% jitter, 14.5 for full jitter. The 25% shape is what the [Anthropic Python SDK](https://github.com/anthropics/anthropic-sdk-python/blob/f1edcd7d751a4cd6d72cf8b6454930d8aab2c97c/src/anthropic/_base_client.py) ships, a random factor between 0.75 and 1 on each delay. It gets a third of the herd through. Full jitter gets half.

Two things cap the win. The SDK default is 3 attempts, and with 3 every unpaced policy lands between 0.8% and 2.8%, jitter included: three tries can't spread 2,400 clients over a minute. And the limit can serve only 2,017 of the 2,400 in the window, so full jitter reaches 50.9% of a possible 84%. Anthropic's docs say to [start bulk jobs at a low rate](https://platform.claude.com/docs/en/api/rate-limits#ramp-limits) and spread requests evenly. A pacer that does that got 73.5%.

## Does it fix sustained overload?

No. When arrivals exceed the limit for good, a random wait only reorders who gets rejected. Jitter is a better queue number, not a bigger room.

![Calls per successful request under 1.5 times overload: retry at once 7.5, plain backoff 6.1, 25 percent jitter 6.2, full jitter 6.8, a token bucket 1.4, a token bucket with shedding 1.0.](/images/blog/retry-overload-calls-per-success.svg "Simulated: 25 requests a second against 16.7, 300 s, 20 seeds. The breaker row equals full jitter because it never opens on 429s. Full table in [`output.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/does-jitter-fix-retry-storms/output.txt).")

Goodput is the same 16.53 a second for retry-at-once, plain backoff, 25% jitter and full jitter, because the limiter hands out tokens at a fixed rate whatever the clients do. Wasted calls are 86.7%, 83.6%, 84.0% and 85.3%.

Pacing moved it. One shared client-side token bucket set to 0.9 of the limit (my assumption) sends only calls the API can take: 1.4 calls per success, for 12% less goodput (14.56 against 16.53). But 30.4% of its calls were still wasted, because a paced queue with no bound sends calls whose deadline has nearly run out, and they time out. So I added shedding: refuse a call that would wait more than 30 s for a token. Wasted calls fell to 0.0%, p99 of the successes from 118.8 s to 39.0 s, and 33.8% of requests were refused. The 30 s bound (the call timeout) is my choice, and it sets that 33.8%.

## What does a breaker add?

Nothing for rate limits, which is correct. A 429 means you are too fast, not that the provider is down, so my breaker counts only 5xx and timeouts and never opens under overload. When I let it count 429s, it refused 93% of overload requests and goodput fell from 16.53 to 1.74.

Its job is the brownout. With 80% of calls failing for two minutes, full jitter ended at 90.7% success with 68.0% wasted calls, a p99 of 106.8 s and 241 calls in flight at the peak. The breaker (opens at 50% failures over 20 calls, stays open 30 s, then sends one probe) ended at 3.3% wasted, p99 9.6 s and 42 in flight. It also refused 48% of requests, and goodput fell from 7.14 to 4.03 a second. A breaker can't tell which call would have been the lucky 20%. It's the right trade when a hung call costs more than a refused one, and a bad one for a batch job that can wait out the storm.

## All three scenarios side by side

Goodput in requests per second, with the p99 latency of the successes in seconds in brackets. Retry-at-once's 9.0 s in the herd is a survivor effect: 1.0% got through.

| Policy | Herd | Overload | Brownout |
| --- | --- | --- | --- |
| Retry at once | 0.19 (9.0) | 16.53 (9.7) | 6.55 (83.1) |
| Backoff | 1.13 (96.9) | 16.53 (96.7) | 7.34 (97.2) |
| 25% jitter | 6.61 (92.0) | 16.53 (88.0) | 7.52 (117.1) |
| Full jitter | 10.18 (79.5) | 16.53 (66.4) | 7.14 (106.8) |
| Token bucket | 14.70 (118.7) | 14.56 (118.8) | 7.56 (112.7) |
| Breaker | 10.17 (79.3) | 16.53 (66.6) | 4.03 (9.6) |
| Bucket, shed, breaker | 3.89 (34.8) | 14.88 (39.0) | 4.05 (9.5) |

Wasted calls, as a share of calls sent to the API:

| Policy | Herd | Overload | Brownout |
| --- | --- | --- | --- |
| Retry at once | 99.9% | 86.7% | 70.4% |
| Backoff | 99.3% | 83.6% | 63.1% |
| 25% jitter | 95.6% | 84.0% | 65.0% |
| Full jitter | 93.1% | 85.3% | 68.0% |
| Token bucket | 2.9% | 30.4% | 37.9% |
| Breaker | 93.1% | 85.3% | 3.3% |
| Bucket, shed, breaker | 0.0% | 0.0% | 3.5% |

The full stack looks worst in the herd because it shed 80.5% of requests on purpose. Each tool wins one scenario: jitter the herd, the bucket and shedding the overload, the breaker the brownout.

## Do rejected calls count against the limit?

Anthropic's docs don't say. [OpenAI's rate-limit guide](https://developers.openai.com/api/docs/guides/rate-limits) does: "unsuccessful requests contribute to your per-minute limit". My main run lets rejections cost nothing, so I reran everything with each rejection debiting a token. The unpaced policies collapse: overload success falls to between 0.6% and 2.1%, and full jitter in the herd drops from 50.9% to 2.3%. The paced rows don't move, because they never send more than the limit allows.

## Where I'd stop trusting this post

**A retry budget could beat my breaker, and I didn't build one.** Google's SRE book describes a per-client budget that retries only while retries are under 10% of requests, which it says takes a worst-case traffic growth of nearly 3x down to [1.1x](https://sre.google/sre-book/handling-overload/). AWS's [Builders' Library](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) says breakers add hard-to-test modal behavior, and limits retries with a local token bucket instead. A budget would keep the lucky 20% that my breaker refused.

**The server is mine.** Only the limit and the bucket's shape come from docs. The capacity, timings, brownout shape and every threshold are my picks. The rejection-cost result shows one assumption can reverse a ranking.

**The pacer assumes one shared gateway.** A fleet of independent processes would need a gateway or a per-instance share of the limit.

**I changed three settings after a one-seed pilot.** The breaker first counted 429s and let a refused call use up an attempt, which gave 3.7% success under overload; the final breaker matches full jitter's 73.0%. The goodput window first counted successes that landed after it, which pushed some policies above the limit (no pre-change number is recorded). The shed bound started at 10 s and refused 93% of the herd, so I moved it to 30 s.

**Three of my guesses were wrong.** I guessed full jitter would waste 40% to 60% of calls under overload (85.3%), that a breaker would cost 10% to 30% of brownout goodput (44%), and that 25% jitter would land nearer plain backoff than full jitter (it landed nearer full). [`EXPECTATION.txt`](https://github.com/0xadityaa/Portfolio/blob/main/content/research/does-jitter-fix-retry-storms/EXPECTATION.txt) has them, written before the first full run.

## The takeaway

Before you tune backoff, pace your own calls at about 90% of the published limit with one shared bucket in front of every agent loop. Use full jitter on whatever still fails, with enough attempts to cover your herd, because 3 won't. Shed any call that would wait longer than your call timeout. Add a breaker only where a refused request costs less than a hung one, and count only 5xx and timeouts.

If someone shows me a production fleet that holds wasted calls under 20% in sustained overload with jitter alone, I'll happily eat my words.
