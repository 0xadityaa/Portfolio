## Card
Hero number "11.3 points" in clay (#D97757) for six distractor paragraphs, set against "9.5 at most" for moving the answer to the middle, on a #30302E background with #FAF9F5 text, 1200x675, no title text. Reuse the bars in public/images/blog/middle-of-the-context-dip.svg (51.4 first, 45.9 middle, 55.4 last, 62.2 alone) as the lower half.

## Launch thread
If you pack retrieved chunks into a prompt, cutting them may beat reordering them: six extra paragraphs cost a 0.5B model 11.3 points of accuracy, and moving the answer to the middle cost at most 9.5.

[image: the card]
---
Same 74 SQuAD questions, seven paragraphs each, with the answer paragraph at slot 1, 4 or 7 and the six distractors fixed in order. Correct: 51.4% first, 45.9% in the middle, 55.4% last, and 62.2% with the answer paragraph alone.
---
The middle was the lowest slot on every metric I recorded. On F1 it sits 10.4 points under the start and 10.5 under the end, and on gold-answer log-probability the permutation p is below 0.001.
---
Only 20 of the 74 questions changed outcome with position, since 28 were right everywhere and 26 wrong everywhere. Test your own prompt by asking each question three times with the evidence first, middle and last, then compare per question.

## Link reply
The full write-up with intervals, the 14.8-point detection limit and the code: <BLOG_URL> and https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-the-middle-really-lost

## Long post (for when X Premium is active)
Six irrelevant paragraphs cost a 0.5B model 11.3 points of accuracy. Moving the answer to the middle of the prompt cost at most 9.5.

I put one SQuAD answer paragraph at slot 1, 4 or 7 of seven paragraphs (1,087 to 1,593 tokens) for 74 questions, with the same six distractors in the same order each time.

→ Answer last: 55.4% correct
→ Answer first: 51.4%
→ Answer in the middle: 45.9%
→ Answer paragraph alone: 62.2%

So the clutter cost more than the worst position did, and the middle was the lowest slot on accuracy, F1 and gold-answer log-probability.

On the accuracy metric I fixed before the run, middle minus end is -9.5 points with an interval of -18.1 to -1.3, while middle minus start crosses zero and this sample only detects gaps of about 15 points. To check your own model, ask 100 graded questions three times with the evidence first, middle and last, and compare per question.

## X Article
Title: Cut the Context Before You Reorder It
Host post: If you stuff retrieved chunks into a prompt, you are paying 11.3 points of accuracy for the clutter before position even enters.
I measured both on 74 questions, and here is the full curve with the intervals.

## Follow-ups
1. (+7 days) If 74 questions is too few to trust a middle dip, the clutter number is the sturdier one: six distractors cost 11.3 points, with an interval of -20.8 to -2.2 that stays below zero.
2. (+14 days) Before you try any ordering trick on retrieved chunks, test the prompt with the bottom half of the chunks removed, and keep your best chunk off the middle slot.

## Substack Note
Six irrelevant paragraphs cost Qwen2.5-0.5B 11.3 points of accuracy on 74 SQuAD questions, measured against the answer paragraph alone (62.2%). Moving the answer from last place to the middle cost 9.5 points at most: 55.4% last, 51.4% first, 45.9% in the middle, with the same question and the same six distractors in the same order.

On the accuracy metric I fixed before the run, middle minus end is -9.5 points (interval -18.1 to -1.3), but middle minus start is -5.4 (-15.8 to +5.3) and the permutation test gives p = 0.18, so I call the dip borderline. F1 and gold-answer log-probability show a clearer dip, though they reuse the same answers.

The practical order is to cut the context first and reorder second. The post covers what 74 questions can and cannot detect.

<BLOG_URL>
