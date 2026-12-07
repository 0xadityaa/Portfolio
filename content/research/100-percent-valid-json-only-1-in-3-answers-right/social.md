## Card
Hero pair "120/120 valid JSON" in ink against "35/120 all five fields right" in clay, with the line "same replies, constrained decoding". Reuse the idea of `public/images/blog/valid-json-vs-right-answers.svg`. 1200x675, palette #30302E / #FAF9F5 / #D97757, no title text.

## Launch thread
If your extraction dashboard tracks parse errors, it is measuring the wrong thing. I ran 120 customer messages through a small model with constrained decoding: 120 of 120 valid JSON, 0 schema violations, 35 with all five fields right (29.2%).
---
Three examples in the prompt, no mask, also reached 100% valid and 30.8% right. Constrained decoding plus examples: 32.5%. Structure took valid output from 57.5% to 100% in every setup and did not move accuracy off about 1 in 3.
---
Instruction only was worse in a dull way: all 120 replies came wrapped in a code fence, so none parsed. Strip the fences and 57.5% fit the schema. The rest added a key nobody asked for, like reason or message.
---
The weak field was priority. The model said "high" for 114 to 120 of 120 messages in every setup, and "high" is a legal value. Always answering "medium" would score 40%. The four setups scored 30.0% to 33.3%.
---
Report two numbers: valid and right. For every enum field, compare accuracy with the best constant guess before you trust it. That is one line of arithmetic, and it flags priority without running a model.

## Link reply
The full write-up with the four-setup table and what three examples cost in tokens: <BLOG_URL> and the code and every raw reply: https://github.com/0xadityaa/Portfolio/tree/main/content/research/100-percent-valid-json-only-1-in-3-answers-right

## Long post (for when X Premium is active)
Constrained decoding on a 0.5B model: 120 customer messages in, 120 valid JSON objects out, and only 35 with all five fields right.

Zero parse failures, zero schema violations, 29.2% right. I compared four setups on the same messages:

→ instruction only: 0 of 120 raw replies parse (all fenced), 26.7% right
→ three examples: 120 of 120 valid, 30.8% right, 531 more prompt tokens per request
→ constrained decoding: 120 of 120 valid, 29.2% right
→ both: 120 of 120 valid, 32.5% right

The weak field was priority. The model said "high" for 114 to 120 of 120 messages, and always answering "medium" would have scored 40%. A schema check can't see this, because every wrong answer is well formed.

Caveat: the messages are templated and the model is 0.5B, so a larger model or a written rubric may lift priority. Before you trust any enum field, compare its accuracy with the best constant guess.

## X Article
Title: Valid JSON Is Not Right JSON
Host post: Your extraction dashboard shows zero parse errors. On 120 messages my pipeline had 120 valid objects and 35 right ones.
The article has the four-setup comparison and the one-line check that catches the gap.

## Follow-ups
1. (+7 days) The objection was that a bigger model fixes this. Maybe, and I did not test one. What I did measure: a mask and three examples each took valid output to 100%, and none lifted priority above 33.3%, below the 40% of always answering "medium".
2. (+14 days) The rule I apply to any extraction pipeline: track valid and right as two numbers, and check every enum field against the best constant guess. It is one line of arithmetic.

## Substack Note
120 messages, 120 valid JSON objects, and only 35 with all five fields right.

I ran Qwen2.5-0.5B-Instruct through constrained decoding on a five-field extraction task. The schema guaranteed the shape: no parse failures, no stray keys, every enum value legal. It could not guarantee the content. The model answered "high" for 118 of 120 messages, so priority scored 30.8% (wrong 69% of the time), below the 40% an always-"medium" guess would get.

Three examples in the prompt reached 100% valid too, without any mask, and added 531 input tokens per request. The mask on top of the examples moved accuracy by half a point.

Instruction alone failed in a boring way: every reply was wrapped in a code fence, and after stripping it only 57.5% fit the schema.

Valid and right are two different numbers. Full write-up, with code and raw output: <BLOG_URL>
