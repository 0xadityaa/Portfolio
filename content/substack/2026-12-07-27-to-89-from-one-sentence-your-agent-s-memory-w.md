# 27% to 89% from one sentence: your agent's memory was fine

Builder context: I run evals on agent memory and publish the raw numbers, including the experiments that failed.
This issue covers one result where retrieval stayed identical and temporal accuracy went from 27.3% to 88.9%.

## The result

Live LoCoMo, 400 questions, Sonnet. Retrieval was 72.0% in both arms and context was about 473 tokens per question. I stamped each retrieved memory with its real calendar date and added one sentence on how to resolve relative time.

- Overall: 59.3% (237/400) to 76.5% (306/400)
- Temporal: 27.3% (27/99) to 88.9% (88/99)
- Paired: 78 fixed, 9 broken, p = 7.47e-15

The model already had the evidence. "Last Tuesday" with no anchor is a riddle, not a fact.

## Dates alone did nothing

On Llama-3.3-70B (400 questions, 84 temporal): undated 64.3% (54/84), dates without a rule 64.3% (54/84), dates plus the resolution sentence 71.4% (60/84). The sentence is the fix. The date is its input.

## The price of the alternative

Multi-hop, full-evidence ceiling, n=78:

- limit=10: 25.6% at 481 tokens per question
- limit=30: 29.5% at 1,088 tokens per question
- rewriteQuery: 23.1%
- decompose: 26.9%

That is 2.3x the tokens for +3.9 points. On the full 1,536-question depth curve, recall climbs from 78.2% to 85.7% as limit goes from 10 to 40, but QA only moves from 79.4% to 83.8% while tokens go from 540 to 1,392.

## Limits

- One model, one 400-question slice, 99 temporal questions.
- On Llama-3.3-70B over the full temporal set (n=321) the same fix was +11 points: 66.4% (213/321) to 77.6% (249/321), 54 fixed, 18 broken, p = 2.57e-5.
- It does not fix multi-hop questions that need several evidence turns. Everything I tried there stayed under 30%.

## What failed

- A naive "later one is current" rule dropped accuracy from 72.2% (52/72) to 69.4% (50/72). Reverted.
- Write-time cosine >= 0.92 dedup retired 312 memories, 62 of them true evidence. Adding a >= 0.5 shared content-word check cut it to 94 retired, 3 evidence.
- Read-time numeric supersession dropped 646 memories, 85 evidence, across 79 of 1,536 questions. With the same guard: 135 dropped, 5 evidence, 5 questions.

Every rule that deletes or overrides memory needs a same-topic guard.

## Write path

LongMemEval knowledge-update, n=78: arrival-time dating 70.5% (55/78) versus original capturedAt 79.5% (62/78), 7 fixed and 0 broken, p = 0.0156. Newest-first arrival got 78.2% (61/78). Stamp the date the event happened, not the date you ingested it.

## Monday checklist

1. Split your eval by question type.
2. Hold retrieval fixed, change only the prompt.
3. Stamp real event dates.
4. Add one sentence on resolving relative time, and test with and without.
5. Price retrieval knobs in tokens per question.
6. Guard every dedup or recency rule and run a paired test.

Raw results and paired counts: https://github.com/0xadityaa/blogs/blob/main/content/research/why-agent-memory-fails-after-retrieval/results.md
