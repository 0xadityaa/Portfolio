## Card
Hero "0.0001" in #D97757 next to "0.95 per day, 180 days" in #FAF9F5 on #30302E, with the small caption "a perfect match, six months old". Reuse public/images/blog/decay-curves.svg if it fits.

## Launch thread
If your ranker applies a small daily age penalty, check its half-life. A 5% daily penalty halves a score every 13.5 days, and after six months a note keeps 0.0001 of it. In mine, a perfect two-month-old match almost never beat a mediocre note from this morning.

[image: card]
---
The arithmetic is 0.95 to the power of days. After 7 days a note keeps 0.70, after 30 days 0.21, after 90 days 0.0099. A perfect match from two months ago could almost never beat a mediocre note from this morning.
---
My benchmark stayed green because every test note had the same age: zero. Every multiplier evaluated to 1, so the decay could have been 99% a day without moving a score. The suite had no way to express the bug.
---
The fix was a 180-day half-life with a floor of 0.35, so age nudges a note instead of burying it. A year-old note now keeps 0.51 of its weight, and long-term notes do not decay at all.
---
Rule: turn any "small percentage applied repeatedly" into a half-life before you ship it, and give your test data the axis your ranking uses. A signal that is constant across your tests is untested.

## Link reply
The decay table, the replacement curve and a second bug in the same file, a token-budget packer that ignored token size: <BLOG_URL>
Research note: https://github.com/0xadityaa/Portfolio/blob/main/content/research/five-percent-a-day-sounds-gentle.md

## Long post (for when X Premium is active)
A 5% daily age penalty in a ranking function has a half-life of 13.5 days.

I found one in the scoring code of my side-project memory layer. Older notes lost 5% of their score per day, which sounds polite and left a month-old note with a fifth of its score.

The numbers, as 0.95 to the power of days:
→ 7 days: 0.70
→ 30 days: 0.21
→ 90 days: 0.0099
→ 180 days: 0.0001

A perfect match from two months ago could almost never beat a mediocre note from this morning. My benchmark did not catch it because every test note had an age of zero, so every multiplier was 1.

I replaced it with a 180-day half-life and a floor of 0.35. A note a year old now keeps 0.51 of its weight, and the best answer to your question still wins. The constants are educated guesses that I expect to tune once I have real data on how notes age.

Two habits came out of it. Convert any daily percentage into a half-life before you ship it, and check that your test data varies on every axis your ranking function reads.

## X Article
Title: Why a 5% Daily Penalty Deletes Notes
Host post: If your ranker decays scores by a small daily percentage, work out its half-life before you ship it.
Mine was 13.5 days and my benchmark could not see it. Here is the table, the fix and the test that was missing.

## Follow-ups
1. (+7 days) "Decay is a feature, not a bug." Sometimes. A scratchpad for this week's sprint should forget last month. My mistake was applying steep decay to long-term facts too, so now the long-term tier does not decay at all.
2. (+14 days) The check I run now: for every signal inside a ranking function, does my test data actually vary on that axis? In my benchmark every note had age zero, so a 5% a day penalty scored the same as none.

## Substack Note
I had a 5% daily age penalty in the ranking code of my side project and it looked harmless. Five percent sounds polite. Compounded, it is a half-life of 13.5 days: after 30 days a note keeps 0.21 of its score, and after six months it keeps 0.0001.

My benchmark stayed green the whole time because every test note had an age of zero, so every multiplier was 1. A perfect match from two months ago could almost never beat a mediocre note from this morning.

The fix was a 180-day half-life with a floor of 0.35. The post has the decay table, a second bug in the same file, and the habit I took from it: turn any small repeated percentage into a half-life, and check that your test data varies on every axis your ranking reads: <BLOG_URL>
