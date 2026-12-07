## Card
Two big numbers side by side on a #30302E background with #FAF9F5 text, 1200x675, no title text: "+3" in #FAF9F5 labelled "whitespace-only edit, p = 0.38" and "+7" in clay (#D97757) labelled "definitions edit, p = 0.17", with the line "cases gained out of 300" under both. Reuse the fixed and broken bars from public/images/blog/prompt-edit-flips.svg as a small strip at the bottom.

## Launch thread
Add a trailing newline to your prompt and re-run your eval. Mine moved +3 cases of 300 (p = 0.38). My real edit, a sentence of category definitions, moved +7 (p = 0.17), and at 300 cases I can't tell the two apart.

[image: the card]
---
The real edit fixed 13 cases and broke 6. Five of the 6 were ordinary World stories (Iraq, Lebanon, Israel) that the model now filed under Business, and a single accuracy number hides all six.
---
Only 2 cases flipped under both the definitions edit and a persona edit, so two similar scores were two different sets of cases. The flips are the questions the model was barely deciding: the median gap between its top two labels is 0.40 on flips and 2.38 on cases that held.
---
Power: a 300-case suite detects the definitions and persona edits 28% and 37% of the time. About 1,000 cases gets 80% and 93%. A stub prompt that lost 17.7 points is caught at 100 cases (98%), so big regressions are cheap to see and small gains are expensive.

## Link reply
The flip counts, the control and the sample-size table for your own suite: <BLOG_URL> and https://github.com/0xadityaa/Portfolio/tree/main/content/research/did-your-prompt-edit-help

## Long post (for when X Premium is active)
A prompt edit that changed only whitespace netted +3 cases out of 300 (p = 0.38). The edit I meant, one sentence of category definitions, netted +7 (p = 0.17) and a persona edit +6 (p = 0.11), so at 300 cases I can't tell either real edit from a no-op.

I ran Qwen2.5-0.5B on 300 AG News articles and counted flips against the baseline prompt, which scored 67.0%.

→ Whitespace only: 4 fixed, 1 broken, net +3
→ Definitions: 13 fixed, 6 broken, net +7, and 5 of the 6 were World stories filed under Business
→ Persona: 8 fixed, 2 broken, net +6
→ Only 2 cases flipped under both real edits, so two similar scores were two different sets of cases

A 300-case suite detects these edits 28% and 37% of the time. About 1,000 cases gets 80% and 93%.

This is one small model on logit scoring, so the exact counts will differ for yours; diff your own suite case by case before and after a prompt change, and read the broken list first.

## X Article
Title: Your Prompt Edit Is Probably Noise
Host post: You changed a prompt, the eval went up two points, and you shipped it.
A whitespace-only change moved my 300-case eval by +3 and my real edit by +7. Here is how to count flips and size the test.

## Follow-ups
1. (+7 days) Is it just run-to-run noise? I re-ran the baseline from scratch and all 300 predictions matched. The flips come from the prompt text, so a rewrite and a no-op can both move cases.
2. (+14 days) Rule for prompt evals: cases needed is about 8 times the flip rate divided by the net change squared. At a few percent of flips and a 2-point change, that is 650 to 1,000 cases.

## Substack Note
A prompt edit that changed only whitespace, doubled spaces and a trailing newline, netted +3 cases out of 300 (p = 0.38). The edit I meant, one sentence of category definitions, took accuracy from 67.0% to 69.3%, which is +7 (p = 0.17). A persona edit netted +6 (p = 0.11). At 300 cases I can't tell either real edit from a no-op.

Under the total, the definitions edit fixed 13 cases and broke 6, and five of the 6 were ordinary World stories the model now filed under Business. A suite that reports one accuracy number hides them.

To call a 2-point change at 80% power you need about 1,000 cases, and a 300-case test detects these edits 28% and 37% of the time. The post has the flip counts and a sample-size table.

<BLOG_URL>
