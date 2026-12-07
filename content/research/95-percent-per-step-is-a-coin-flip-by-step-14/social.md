## Card
Hero "49%" in #D97757 on #30302E, no title text, with the caption "95% per step, 14 steps, run finishes cleanly" and a second small line in #FAF9F5: "0.95^14". Reuse public/images/blog/success-vs-steps-compounding.svg if it fits.

## Launch thread
If your agent chains 14 tool calls that each work 95% of the time, the run finishes cleanly 49% of the time. Reliability compounds as 0.95^14, and an agent that passes every per-call test can still fail half its runs.

[image: card]
---
The coin-flip point is ln 0.5 / ln p steps: 6.6 steps at 90% per step, 13.5 at 95%, 69 at 99%. Even a 99% agent is down to two-in-three odds by step 40.
---
Retries only help when failures are transient. In my simulation, two retries lifted a 20-step run at 95% per step from 35.5% to 99.8%. Make half the failures persistent and it falls back to 60.4%.
---
Checkpoints every 5 steps finished 100.0% of the transient runs, against 88.8% for restarting from step 1. A 99% agent with no retries finished 81.7%. Checkpointing the 95% agent beat raising it to 99%.
---
If your agent sends emails or charges cards, blind retries fire the action twice: 41.1% of 20-step runs at 95% per step had at least one duplicate. Idempotency keys dropped it to zero. Put the guard in the tool, not the prompt.

## Link reply
The simulation of five recovery strategies and where it stops matching real agents: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/95-percent-per-step-is-a-coin-flip-by-step-14

## Long post (for when X Premium is active)
A 95% reliable agent fails about half of its 14-step runs, and prompt tuning is the expensive way to fix it.

Reliability compounds: 0.95^14 is 49%. I wrote a seeded simulation, 20,000 tasks per setting, to see which recovery strategy buys the most. No real LLM was used.

What I found:
→ 50% success arrives at step 7 for 90% per step, step 14 for 95%, step 69 for 99%
→ Two retries lifted a 20-step run at 95% per step from 35.5% to 99.8% when failures were transient, and only to 60.4% when half were persistent
→ Checkpoints every 5 steps finished 100.0% of transient runs. A 99% agent with no retries finished 81.7%
→ With half the failures as post-action timeouts, 41.1% of runs fired a side effect twice. Idempotency keys cut that to zero

The strongest objection is that real steps are not independent coin flips: models often notice a bad output and self-correct, which flattens the curve. Silent failures are the other gap, since retries and checkpoints only catch failures you detect.

To check yours, compute p^n with the per-step accuracy you see in production. If it is under 90%, stop editing the prompt and add checkpoints.

## X Article
Title: Why 95% Per Step Fails Half
Host post: If your agent chains 14 tool calls at 95% each, it finishes cleanly 49% of the time.
Here is the compounding math, five recovery strategies simulated, and why checkpoints beat prompt tuning.

## Follow-ups
1. (+7 days) "Models self-correct, so the curve is flatter." Often true, and METR shows recovery improving, but its 80% reliability horizons are still 4 to 6 times shorter than its 50% ones. Recovery works when a test fails loudly and helps much less when the mistake is silent.
2. (+14 days) The rule: if your agent sends emails or charges cards, retrying on timeout is not safe until the tool takes an idempotency key. In my 20-step simulation at 95% per step, 41.1% of runs did something twice without one. With keys, zero.

## Substack Note
You test every tool call your agent makes and each one works 95% of the time, so you ship it. Chain 14 of them and the run finishes cleanly 49% of the time. That is 0.95 to the power 14.

I simulated five ways to survive failures. Two retries lifted a 20-step run from 35.5% to 99.8%, but only when failures were transient. Checkpoints every 5 steps finished 100.0% of those runs, and a 99% agent with no retries finished 81.7%.

If your agent can send an email or charge a card, retries need idempotency keys: without them 41.1% of my simulated 20-step runs did something twice. The post has the simulation, the numbers and where it stops matching real agents: <BLOG_URL>
