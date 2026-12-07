## Card
Hero number "40x cheaper per call, 4.4x dearer per useful answer", shown as two bars on a 1200x675 PNG: a short bar for Haiku 5.5 price per request against a long Opus 5.5 bar, then the same pair reversed for cost per useful answer at $5 a wrong answer. Palette #30302E background, #FAF9F5 ink, #D97757 on the 4.4x bar, no title text. Reuse the line chart public/images/blog/cost-per-useful-answer.svg as the fallback.

## Launch thread
If one wrong answer costs you more than $0.114, the cheap model is the expensive one. Haiku 5.5 is 40x cheaper per call and 4.4x dearer per useful answer once a wrong answer costs $5. That is a cost model on assumed success rates.

[image: the card]
---
The unit that decides it is cost per useful answer: spend plus the cost of every wrong answer, divided by the right ones. With a free wrong answer Haiku is 33x cheaper. At $5 it is 4.4x pricier.
---
The break-even is $0.114 per wrong answer, on an assumed 80% right for Haiku and 95% for Opus. I measured neither, so the script sweeps them. The quality gap moves the line more than the price gap does.
---
A cascade, where Haiku answers and a Haiku-priced check decides whether to escalate to Opus, was cheapest from $0.025 to $5 a wrong answer. That holds only while the check passes about 10% of wrong answers.
---
At $1 a wrong answer, a check that passes more than 28% of wrong answers loses to Opus alone. Build the check first, and price one wrong answer before you compare token prices.

## Link reply
The full model, the break-even table and the leaky-check limits: <BLOG_URL> and the code at https://github.com/0xadityaa/Portfolio/tree/main/content/research/the-cheap-model-is-not-always-cheaper

## Long post (for when X Premium is active)
Haiku 5.5 costs 40 times less than Opus 5.5 per request, and in my cost model it was still the more expensive way to get a useful answer.

At $5 a wrong answer, Haiku costs 4.4x more per useful answer. At $0 it is 33x cheaper. The break-even sits at $0.114 per wrong answer.

What I found:
→ a request costs $0.00055 on Haiku and $0.022 on Opus (3,000 tokens in, 500 out)
→ the right unit is spend plus failure cost, divided by right answers
→ a cascade with a check passing 10% of wrong answers was cheapest from $0.025 to $5 a failure
→ at $1 a failure, a check passing more than 28% of wrong answers loses to Opus alone

The success rates are my assumptions, 80% for Haiku and 95% for Opus, and I ran no model on any task. Put your own two rates and your own cost of a wrong answer into the script, and see which side of $0.114 you are on.

## X Article
Title: A 40x Discount That Costs You More
Host post: You pick models off the price list, but you pay for useful answers.
At $5 a wrong answer, a model 40x cheaper per call cost 4.4x more per useful answer. Here is the break-even and the check that decides a cascade.

## Follow-ups
1. (+7 days) "Your success rates are made up." They are assumed, and the script sweeps them. Shrink the gap to one point (Haiku at 94%) and it takes a $2.02 wrong answer to flip the choice. The shape holds; the dollar figures do not transfer.
2. (+14 days) The rule: write down what one wrong answer costs before you pick a model on price. Under a couple of cents with a user who can retry, take the cheap model. Over ten cents with silent failures, compare cost per useful answer.

## Substack Note
At $5 a wrong answer, Haiku 5.5 costs 4.4 times more per useful answer than Opus 5.5, even though it is 40 times cheaper per request ($0.00055 against $0.022 for 3,000 tokens in and 500 out).

You are buying useful answers, not requests. The real unit is spend plus the cost of the wrong answers, divided by the answers that were right. On my assumed success rates, Haiku right 80% of the time and Opus 95%, a wrong answer costing more than 11 cents makes Opus the cheaper choice.

A cheap-first cascade with a reliable check beat both models from $0.025 to $5 a wrong answer. A check that passes more than 28% of wrong answers lost to Opus alone at $1 a failure. My own guess had been about half.

If a wrong answer is free and the user just asks again, buy the cheap model and move on. The script is in the repo, so put your own rates in.

<BLOG_URL>
