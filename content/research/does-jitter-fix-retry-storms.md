# Does Jitter Fix Retry Storms?

- Topic issue: none (series post #21, backlog order 15)
- Format: essay (about 1,600 prose words, two figures, two tables)
- Thesis: Jitter fixes a synchronized herd but does nothing for sustained overload; pacing your own calls and shedding the excess cut the waste there, and a circuit breaker solves a different problem (a sick provider) by refusing requests that would have succeeded.
- Reader: an engineer calling an LLM API from agents or batch jobs who has set `max_retries` and has not worked out what those retries do to the rate limit.

## What this adds

Prior art, all checked 2026-11-28:

- [Exponential Backoff And Jitter](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/) (AWS Architecture Blog): full, equal and decorrelated jitter on an optimistic-concurrency workload, with one client succeeding per round. It has no rate limit and no breaker.
- [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) (AWS Builders' Library): retry at one layer, limit retries with a local token bucket, and why breakers add modal behaviour.
- [Handling Overload](https://sre.google/sre-book/handling-overload/) (Google SRE book): per-request and per-client retry budgets, client-side throttling.
- The earlier post [Why Long Agent Loops Fail](../blog/95-percent-per-step-is-a-coin-flip-by-step-14.md), where retries cost nothing and failures were independent.

What it adds: the same retry policies run against the published shape of an LLM API limit (a token bucket, 429s, optional Retry-After), under three scenarios, with goodput, p99 and wasted calls side by side, and the split that jitter helps a herd and not a sustained overload.

## Artifact

`content/research/does-jitter-fix-retry-storms/`: `simulate.py`, `output.txt`, `results.json`, `series.json`, `make_figs.py`, `EXPECTATION.txt`, `README.md`, `social.md`. Two figures in `public/images/blog/`.

**Expectation, written before the first full run.** In `EXPECTATION.txt`. In short: retry-at-once collapses in a herd; full jitter cuts total calls; the pacer wastes under 5%; under overload full jitter wastes 40% to 60% of calls; the breaker cuts brownout waste by more than half at a 10% to 30% goodput cost; 25% jitter lands nearer plain backoff; if rejections cost tokens, retry-only collapses.

**Command.**

```bash
cd content/research/does-jitter-fix-retry-storms
python3 simulate.py 20 > output.txt
python3 make_figs.py ../../../public/images/blog
```

**Environment.** Python 3.12.8, macOS (Darwin 25.5.0), standard library only, one thread. 20 seeds per cell; herd 2,400 requests per run, overload about 7,500, brownout about 2,400. Load before 26.53 (16:20), after 64.90 (16:25); no timing is measured, so the load does not touch the results.

**Raw output.** `output.txt`. The main run, overload block, as quoted in the post:

```text
| full jitter | 16.53 ±0.01 | 73.0 ±0.3 | 66.4 ±0.6 | 85.3 ±0.1 | 6.8 ±0.1 | 82 ±1 |
| token bucket | 14.56 ±0.14 | 58.5 ±1.1 | 118.8 ±0.1 | 30.4 ±1.0 | 1.4 ±0.0 | 64 ±1 |
| full stack | 14.88 ±0.00 | 66.2 ±0.3 | 39.0 ±0.1 | 0.0 ±0.0 | 1.0 ±0.0 | 63 ±1 |
```

**Did the expectation hold?**

| Expectation | Result | Held? |
| --- | --- | --- |
| Retry-only under 50% success, over 80% wasted in the herd | 1.0% success, 99.9% wasted | Yes |
| Full jitter cuts total calls by more than half against plain backoff | Total calls 17,731 vs 18,724 (8-attempt cap); calls per success 14.5 vs 137.7 | No for total calls, yes for calls per success |
| Pacer wastes under 5% in the herd | 2.9% | Yes |
| Unpaced goodput near the limit under overload; pacer near 15/s | 16.53 and 14.56 | Yes |
| Full jitter wastes 40% to 60% under overload | 85.3% | No |
| Shed bound of 10 s gives p99 under 20 s | Not run: 10 s refused 93% of the herd in the pilot; final bound 30 s gives 39.0 s | Changed |
| Breaker cuts brownout waste by more than half | 68.0% to 3.3% | Yes |
| Breaker costs 10% to 30% of brownout goodput | 44% (7.14 to 4.03) | No |
| 25% jitter lands nearer plain backoff in the herd | 33.0%, nearer full jitter (50.9%) than backoff (5.7%) | No |
| Rejection cost 1 collapses retry-only under overload | 0.7% success | Yes (and so does every other unpaced policy) |

## Claims and sources

| Claim | Source | Tier | Checked |
| --- | --- | --- | --- |
| Limits are RPM, ITPM and OTPM per model; Sonnet 5 Start tier 1,000 RPM | https://platform.claude.com/docs/en/api/rate-limits | 1 | 2026-11-28 |
| The API uses a token bucket, continuously replenished | same page | 1 | 2026-11-28 |
| A 429 may carry `retry-after`; not every 429 does | same page, response headers | 1 | 2026-11-28 |
| A sharp increase in usage can cause 429s (ramp limits); start bulk jobs low and spread evenly | same page, ramp limits | 1 | 2026-11-28 |
| Cache reads do not count toward ITPM | same page, cache-aware ITPM | 1 | 2026-11-28 |
| 529 `overloaded_error`: the API is temporarily overloaded | https://platform.claude.com/docs/en/api/errors | 1 | 2026-11-28 |
| Unsuccessful requests contribute to the per-minute limit; use jitter; treat Retry-After as a minimum | https://developers.openai.com/api/docs/guides/rate-limits | 1 | 2026-11-28 |
| Capped exponential backoff and full jitter definitions | https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/ and its simulator, `backoff_simulator.py` | 1 | 2026-11-28 |
| In the AWS 100-client case jitter cut calls by more than half and beat un-jittered backoff on time | same AWS post | 1 | 2026-11-28 |
| Anthropic Python SDK: 2 retries by default, base 0.5 s, cap 8 s, jitter factor `1 - 0.25 * random()`, honors `retry-after` | https://github.com/anthropics/anthropic-sdk-python/blob/f1edcd7d751a4cd6d72cf8b6454930d8aab2c97c/src/anthropic/_constants.py and `_base_client.py` | 1 | 2026-11-28 |
| Circuit breaker: trips at a failure threshold, then calls fail without being made; half-open trial call | https://martinfowler.com/bliki/CircuitBreaker.html | 1 | 2026-11-28 |
| Per-request budget of 3 attempts; per-client 10% retry ratio cuts worst-case growth from nearly 3x to 1.1x | https://sre.google/sre-book/handling-overload/ | 1 | 2026-11-28 |
| Counter: circuit breakers introduce modal behaviour, are hard to test and can add recovery time; limit retries with a local token bucket | https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/ | 1 | 2026-11-28 |
| All simulation numbers | `output.txt`, 20 seeds | artifact | 2026-11-28 |

Primary sources: every row but the artifact row.

## Counter-argument

Breakers are the wrong tool, and a retry budget does the job without refusing requests: the Builders' Library says breakers add modal behaviour that is hard to test and prefers a local token bucket on retries, and the SRE book's 10% retry ratio keeps traffic growth near 1.1x. Steelman, as in the post: a budget would keep the lucky 20% of brownout calls that the breaker refuses. I did not build a budget arm, so the post says so first in its limits and names it as the next experiment.

## Self-check against style.md

1. Thesis in the first 150 words: the bold paragraph after the opening two.
2. Artifact: the simulator, `output.txt`, two figures, two tables.
3. Numbers with their papers: the limit, the token bucket, Retry-After, OpenAI's rejected-request rule, the AWS formulas and the SDK constants all link to their pages; assumed values are tagged in the script and README. No cost claims, so no three-volume table.
4. Links as the evidence trail: 16 links in about 1,600 prose words.
5. Limits: "Where I'd stop trusting this post", strongest objection (retry budget) first, linked to SRE and AWS.
6. Ending that adds: a five-part rule, plus what would change my mind.

## Outline

Opening: the herd numbers, then the overload flip. Bold thesis. Short version. What I simulated (sources, the two formulas, scenarios). Does jitter fix a herd (figure 1; SDK jitter shape; attempts cap). Does it fix sustained overload (figure 2; pacing, shedding). What does a breaker add (brownout). Side-by-side tables. Do rejected calls count. Limits. Takeaway.

## Open questions

None for drafting. Aditya may want to say whether production LLM calls at work hit this (no claim is made in the post).

## Left out

- Equal and decorrelated jitter (the AWS post covers them).
- A retry budget arm (the SRE 10% ratio).
- Hedged requests, and a server-side adaptive limiter.
- Retry at one layer versus every layer (the AWS 243x example for five layers of three retries).
- Streaming, where a failure can arrive after a 200.
