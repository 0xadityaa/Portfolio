## Card
Hero number "0.225 cutoff", with the comparison "keeps 90% of right answers, drops 50% of wrong ones" as two bars in #D97757 against #FAF9F5 on #30302E, no title text. Reuse the curve in public/images/blog/abstain-keeps-right.svg as the background idea.

## Launch thread
If your bot can say "I don't know", the switch is already in your logs: the probability of its own answer. Below 0.225, a 1.5B model dropped half its wrong answers and kept 90% of its right ones. 112 TriviaQA questions, graded by hand.

[image: card]
---
Why it works: a right answer got a higher probability than a wrong one 84% of the time (AUROC 0.84, interval 0.74 to 0.93). Ranking by answer length alone gets 0.64, so it is not just short answers.
---
It is not a real percentage. Average stated probability was 0.39 and the real hit rate was 0.27. Answers rated 0.9 or more were right 9 times in 11. Under 0.1, right 2 times in 26. Rank and cut with it, do not quote it.
---
At 0.225 the model answers 61% of questions and is right 39.7% of the time when it answers, against 26.8% with no abstaining. I picked the cutoff after seeing the answers, so I repeated the pick 500 times on random halves: 89.5% of right answers kept.
---
Log the probability of every answer, then pick the cutoff on graded examples you did not tune on.

## Link reply
The measurements, the grading corrections and the cutoff table: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/does-it-know-its-wrong

## Long post (for when X Premium is active)
A small model's probability for its own answer works as an "I don't know" switch.

On 112 closed-book TriviaQA questions, Qwen2.5-1.5B gave an answer a probability of 0.9 or more and was right 9 times in 11. Under 0.1, it was right 2 times in 26.

What the logs showed:
→ A right answer outranked a wrong one 84% of the time (AUROC 0.84, interval 0.74 to 0.93)
→ Ranking by answer length alone scored 0.64
→ Refusing to answer below 0.225 kept 90% of the right answers and removed half of the wrong ones
→ Average stated probability was 0.39 against a real hit rate of 0.27, so it ranks well and quotes badly

I chose the 0.225 cutoff after seeing the answers, so I repeated the choice 500 times on random halves. On the held-out half it kept 89.5% of right answers and still let 48.8% of wrong ones through. The 0.5B model scored 0.78, but answer length alone scores 0.79 on it, and 112 questions cannot separate them. To test it yourself, take 100 questions you have answers for, sort by confidence, and count the wrong answers in the top third.

## X Article
Title: A Model's Confidence Is an Abstain Switch
Host post: If your bot answers every question, you pay for its wrong answers.
Its own token probabilities can cut half of them for a 10% loss of right ones. Here is the cutoff and how I graded it.

## Follow-ups
1. (+7 days) "But 112 questions is thin." It is: the interval on the 90% kept is 77 to 100%. So I picked the cutoff on one random half and scored the other, 500 times: 89.5% of right answers kept, 48.8% of wrong ones let through.
2. (+14 days) The rule: log the probability of every answer, rank by it, and never show it to a user as a percentage. Mine averaged 0.39 and the model was right 0.27 of the time.

## Substack Note
If your model can answer or say "I don't know", you already have the signal. I recorded the probability of every answer Qwen2.5-1.5B gave to 112 closed-book trivia questions. Answers rated 0.9 or more were right 9 times in 11. Answers under 0.1 were right 2 times in 26. That ranking held up: a right answer got a higher probability than a wrong one 84% of the time, against 0.64 for answer length alone.

The cutoff is the useful part. Refusing to answer below 0.225 kept 90% of the right answers and removed half of the wrong ones. The probability is not a real percentage, though: it averaged 0.39 while the model was right 27% of the time. Rank and cut with it, do not quote it. The post has the grading corrections, the cutoff table and a quick test for your own model: <BLOG_URL>
