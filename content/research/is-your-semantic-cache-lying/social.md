## Card
Two question strings stacked, "Is it safe to use castor oil at 36 weeks to induce labor?" and "... at 39 weeks ...", in #FAF9F5 on #30302E, with "cosine 0.989" in #D97757 between them, no title text. The bar chart in public/images/blog/semantic-cache-false-hits.svg is the second image.

## Launch thread
If you run a semantic cache, these two questions can share one answer: "castor oil at 36 weeks" and "castor oil at 39 weeks" score 0.989 cosine on MiniLM. At a 0.85 threshold, 28% of that cache's hits on 5,000 Quora pairs were wrong answers.

[image: card]
---
Raising the threshold does not fix it. The wrong share only falls from 33% at 0.80 to 21% at 0.90 and 14% at 0.95, while the hit rate falls from 42% to 20% to 9%. Near-duplicate questions that differ in one detail score like real paraphrases.
---
More pairs above 0.95 that Quora labels as different: Hale County vs Clarke County rehab centers (0.961), Northeastern vs Western Illinois University (0.959). The detail that flips the answer is a small part of the vector.
---
The threshold also means different things per model. Random unrelated pairs average 0.05 on MiniLM, 0.38 on bge-small and 0.77 on e5-small. At 0.80, 14% of unrelated pairs clear it on e5-small.
---
Before you ship one: take 200 pairs that differ in one detail and 200 real paraphrases, embed both, and plot the two score distributions. If they overlap, no threshold is safe. Add an entity check or narrow what you cache.

## Link reply
The 0.85 sweep for three embedding models and what a 10% wrong share costs: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-your-semantic-cache-lying

## Long post (for when X Premium is active)
A semantic cache at a 0.85 threshold served the wrong answer on 28% of its hits.

I tested a MiniLM cache on 5,000 Quora question pairs (95% interval 26 to 30%). It hit 32% of pairs and missed 38% of the true duplicates. "Castor oil at 36 weeks" and "castor oil at 39 weeks" scored 0.989.

What the sweep showed:
→ The wrong-hit share fell from 33% at 0.80 to 14% at 0.95, and the hit rate fell from 42% to 9%
→ To hold wrong hits to 10%, MiniLM needed 0.966 and kept 13% of duplicates
→ No threshold reached 5% on MiniLM or e5-small, and bge-small reached it at 0.987 with 7% of duplicates kept
→ Embedding one query took 33 to 84 ms on 4 CPU threads, hit or miss

Quora is a hard case on purpose, because most of its non-duplicates are related questions, so read 28% as a worst case. I scored each pair directly instead of searching a full cache. To test your own: embed 200 near-miss pairs and 200 real paraphrases, and check whether their scores overlap.

## X Article
Title: Why Raising the Threshold Won't Fix Your Semantic Cache
Host post: A semantic cache saves tokens until it answers the wrong question.
On Quora pairs, a MiniLM cache at 0.85 was wrong on 28% of hits. Here is why a higher threshold does not fix it.

## Follow-ups
1. (+7 days) "That is a hard dataset." It is, and 28% is a worst case. But on non-duplicate pairs alone the false-hit rate at 0.85 is 14% for MiniLM, 25% for bge-small and 73% for e5-small. Test your own traffic mix.
2. (+14 days) The rule: a semantic cache should check entities before it returns a hit. Compare numbers, names and other entities in the two queries and refuse the hit when they differ. I did not test this one, so run it on your own pairs.

## Substack Note
"Is it safe to use castor oil at 36 weeks to induce labor?" and the same question at 39 weeks have a cosine similarity of 0.989 under MiniLM. A semantic cache with a threshold below that returns the first answer to the second asker, and those are different questions with different answers.

I measured how often this happens on 5,000 Quora question pairs. A MiniLM cache at 0.85 hit 32% of pairs, and 28% of those hits were wrong. Raising the threshold does not fix it: at 0.95 the wrong share is still 14%, and the hit rate falls to 9%. The damage comes from questions that differ in one detail, not from unrelated text. The post has all three models, the sweep tables and what I would try instead: <BLOG_URL>
