## Thread

A prompt edit that changed only whitespace netted +3 cases on 300 articles (p = 0.38). Two actual edits netted +6 and +7 (p = 0.11 and 0.17).

At 300 cases I can't tell them from a no-op.

[image: /images/blog/prompt-edit-flips.svg]
---
The definitions edit went from 67.0% to 69.3%: 13 cases fixed, 6 broken. Five of the 6 were ordinary World stories (Iraq, Lebanon, Israel, Afghanistan) now filed under Business.

A +2.3 average hid Technology up 11 and World down 4.
---
A persona edit netted +2.0 points: 8 fixed, 2 broken. Only 2 cases flipped under both edits, so two similar scores were two different sets of cases. The baseline re-run matched on all 300, so the text moved the answers.
---
I tested four arms with no multiple-comparison correction. Only the stub prompt clears even a Bonferroni cutoff: 17.7 points lost, 6 fixed, 59 broken. 100 cases catch that 98% of the time. Small changes are the expensive ones.
---
Sample size: N is about 7.85 x flip rate / net change squared (80% power, two-sided alpha 0.05). At 3 to 6% flips and +2 points, that is 650 to 1,000 cases.

Full post: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/did-your-prompt-edit-help

## Singles

A prompt edit that changed only whitespace netted +3 cases out of 300 (p = 0.38). Two actual edits netted +6 and +7 (p = 0.11 and 0.17).

A 300-case eval can't tell them from a no-op.
---
13 fixed, 6 broken, net +7.

That is what a 2.3-point prompt change looked like on 300 articles with a 0.5B model. McNemar p = 0.17, so I can't tell it from luck.
---
A 300-case test catches my +2-point prompt edit 28% of the time, even when the measured effect is the true one. At 1,000 cases it catches it 80%.
---
Prompt edit A: +2.0 points. Prompt edit B: +2.3 points. Cases that flipped under both: 2.

Same score change, different cases.
---
A stub prompt lost 17.7 points on a 0.5B model: 59 cases broken, 6 fixed. 100 cases catch it 98% of the time. A 2-point change needs about 1,000.

## Link post

A whitespace-only prompt edit netted +3 cases at p = 0.38, the same range as two actual edits. Calling a 2-point change takes about 1,000 cases, and the broken list is the part the average hides.

<BLOG_URL>
[image: /images/blog/prompt-edit-power.svg]

## Question

When you edit a prompt, do you look at which individual cases flipped, or only at the overall score, and how many cases is your suite?

## Substack Note

I changed a prompt by doubling the spaces after full stops and adding a trailing newline, an edit no reader would notice. On 300 news articles a 0.5B model netted +3 cases (4 fixed, 1 broken, McNemar p = 0.38). Adding category definitions netted +7 (p = 0.17) and a persona +6 (p = 0.11). At 300 cases I can't tell the two edits from the one that changed nothing.

Underneath, the definitions edit fixed 13 cases and broke 6, and five of the 6 were ordinary World stories now filed under Business. Only 2 cases flipped under both edits, so similar scores were different sets of cases.

The rule I use now: cases needed is about 7.85 x flip rate divided by net change squared. At a few percent of flips and a 2-point change, that is 650 to 1,000 cases. Diff your suite case by case and read the broken list.

<BLOG_URL>
