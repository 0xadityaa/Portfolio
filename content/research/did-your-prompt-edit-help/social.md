## Thread

A prompt edit took Qwen2.5-0.5B from 67.0% to 69.3% on 300 news articles. Underneath: 13 cases fixed, 6 broken. McNemar p = 0.17.

Calling it real takes about 1,000 cases.

[image: /images/blog/prompt-edit-flips.svg]
---
Five of the 6 broken cases were ordinary World stories (Iraq, Lebanon, Israel, Afghanistan) that now got filed under Business.

The edit fixed 11 Technology cases and broke none. A +2.3 average hid Technology up 11 and World down 4.
---
A persona edit scored +2.0 points: 8 fixed, 2 broken, and only 2 cases flipped under both edits. A control that changed only whitespace flipped 5 cases and scored +1.0. The baseline re-run matched on all 300, so the text moved the answers.
---
Against that, an edit that cut the prompt to a stub lost 17.7 points: 6 fixed, 59 broken. 100 cases catch that 98% of the time. Small wins are the expensive ones to see.
---
The sample-size rule: N is about 7.85 x flip rate / net change squared. At 3 to 6% flips and +2 points, that is 650 to 1,000 cases. Under that, diff case by case and read the broken list.

Full post: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/did-your-prompt-edit-help

## Singles

13 fixed, 6 broken, net +7.

That is what a 2.3-point prompt gain looked like on 300 articles with a 0.5B model. McNemar p = 0.17, so I can't tell it from luck.
---
Changing only the whitespace in a prompt flipped 5 of 300 cases and scored +1.0 point. Same model, same machine, and the baseline re-run matched on all 300. The text moved the answers.
---
A 300-case test catches my +2-point prompt edit 28% of the time, even when the measured effect is the true one. At 1,000 cases it catches it 80%.
---
Prompt edit A: +2.0 points. Prompt edit B: +2.3 points. Cases that flipped under both: 2.

Same score gain, different cases.
---
A stub prompt lost 17.7 points on a 0.5B model: 59 cases broken, 6 fixed. 100 cases catch it 98% of the time. A 2-point gain needs about 1,000.

## Link post

A 2-point prompt win was 13 cases fixed and 6 broken out of 300. Calling it real takes about 1,000 cases, and the broken list is the part the average hides.

<BLOG_URL>
[image: /images/blog/prompt-edit-power.svg]

## Question

When you edit a prompt, do you look at which individual cases flipped, or only at the overall score, and how many cases is your suite?

## Substack Note

I added one sentence of category definitions to a prompt and a 0.5B model went from 67.0% to 69.3% on 300 news articles. Seven more cases right. Underneath, the edit fixed 13 cases and broke 6, and five of the 6 were ordinary World stories that now got filed under Business.

McNemar's test on those flips gives p = 0.17, so 300 cases can't tell the edit from luck. A resampling on the real flips says it takes about 1,000 cases to call it 80% of the time. A persona edit scored +2.0 points but flipped almost entirely different cases, and an edit that changed only whitespace flipped 5 and scored +1.0.

An edit that cut the prompt to a stub lost 17.7 points, and 100 cases catch that 98% of the time. Big regressions are cheap to see and small wins are expensive. Diff your suite case by case and read the broken list.

<BLOG_URL>
