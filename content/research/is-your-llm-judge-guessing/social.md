## Card
Hero "825 / 825" in clay with two boxes beneath, "order 1: A" and "order 2 (swapped): A", and the line "small LLM judge, MT-Bench pairs". Reuse the idea of `public/images/blog/judge-picks-first-slot.svg`. 1200x675, palette #30302E / #FAF9F5 / #D97757, no title text.

## Launch thread
If a small LLM judge grades your outputs, it may be picking a slot, not an answer: Qwen2.5-0.5B chose A on 825 of 825 MT-Bench pairs, then chose A on 825 of 825 again with the two answers swapped.
---
A constant verdict agrees with human votes exactly as often as humans pick the first answer: 51.4% (95% interval 48.5 to 54.5). I scored it from the logits of "A" and "B", so nothing was generated.
---
The margin still moves. Subtract the order-2 margin from the order-1 margin and agreement with humans rises to 63.2% (59.5 to 66.8). A rule that picks the longer answer gets 73.2%. Two humans agree 82.6%.
---
A 1.5B judge moves the bias instead of removing it: slot B in 71% of verdicts, the same slot in both orders on 60 of 100 pairs. In one order it agreed with humans 48.5% of the time, in the other 64.2%, and with both averaged 73.1%.
---
Run every pair in both orders and count how often the judge picks one slot. Put "pick the longer answer" next to it. If your judge cannot beat len(), it is guessing with extra steps.

## Link reply
The full write-up, with the agreement table and a one-pass fix: <BLOG_URL> and the code and raw margins: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-your-llm-judge-guessing

## Long post (for when X Premium is active)
A small LLM judge on MT-Bench: Qwen2.5-0.5B picked answer A on 825 of 825 pairs, and A again on all 825 with the answers swapped.

If your evals use a cheap judge, that is your verdict: the slot. I scored 825 pairs against human votes and compared the options:

→ one order: 51.4% agreement, the share of humans who picked the first answer
→ both orders subtracted: 63.2% (59.5 to 66.8)
→ "pick the longer answer": 73.2%
→ two humans against each other: 82.6%

A 1.5B judge moved the bias to slot B (71% of verdicts) and its margin tracked answer length at a correlation of 0.77.

Caveat: two small models, one prompt, and 100 pairs for the 1.5B result, so a frontier judge may behave differently. Run your own judge both ways on a few hundred pairs and count how often it keeps the same slot.

## X Article
Title: Your LLM Judge May Be Picking Slots
Host post: You grade outputs with an LLM judge and trust the scores. A 0.5B judge picked slot A on 825 of 825 pairs, in both orders.
The article shows the two-order fix and the length rule that still beat it.

## Follow-ups
1. (+7 days) The objection was that a bigger judge fixes this. At 1.5B the bias moved to slot B (71% of verdicts) and the same slot came back in both orders on 60 of 100 pairs. I did not test anything above 1.5B.
2. (+14 days) The rule I apply to any LLM judge: run both orders, count how often it picks one slot, and compare against "pick the longer answer", which scored 73.2% against human votes.

## Substack Note
825 of 825. That is how many MT-Bench pairs a 0.5B Qwen judge answered "A" on, and when I swapped the two answers it said "A" on all 825 again.

A constant verdict agrees with human votes 51.4% of the time, the share of humans who picked the first answer. But the margin behind the letter still moves. Subtract the order-2 margin from the order-1 margin and agreement rises to 63.2%. A rule that picks the longer answer scores 73.2%, and two humans agree 82.6%.

The 1.5B model flips the bias to the second slot (71% of verdicts) and agrees 48.5% in one order, 64.2% in the other, and 73.1% with both averaged. I scored everything from the logits of "A" and "B", with no generation, on a shared CPU.

Check how often your judge picks one slot before you trust a single score.

<BLOG_URL>
