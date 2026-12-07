## Card
"+418 tokens, +3 points" in #D97757 on #30302E, with the contrast line "template slip: 66% to 25%" in #FAF9F5 beneath it, no title text. Reuse public/images/blog/few-shot-vs-template.svg as the second image.

## Launch thread
Few-shot examples are billed on every request. On Qwen2.5-0.5B, eight examples added 418 prompt tokens and moved AG News accuracy from 66% to 69%, which is 3 points on 100 articles: 139 tokens per point, if the points are real.

[image: card]
---
That 3 points sits inside the noise. A 100-article score carries a 95% interval about 18 points wide, and the three example sets scored 66, 68 and 73 at eight shots. One shot made it worse: 58.3% across three sets.
---
What did cost accuracy was the template. Drop the assistant header and it scored 25%. Qwen's format swapped for Llama-2's scored 31% with no examples. In both rows label mass was 0.000: I was reading the logits where the model wanted to open a new turn.
---
Eight examples did repair the Llama-2 template, to 58%. They show the model how an answer starts. The prompt with no template at all, ending on "Category:", scored 70% and 77%, a hint rather than a finding.
---
Before you add an example, print the exact string your model sees and check that it ends where the answer should start. Then run 0, 3 and 8 shots across three example sets.

## Link reply
Every template variant, the paired tests and the cost table at three volumes: <BLOG_URL>
Code and data: https://github.com/0xadityaa/Portfolio/tree/main/content/research/is-few-shot-worth-the-tokens

## Long post (for when X Premium is active)
Eight few-shot examples made a Qwen2.5-0.5B prompt 5.5 times longer and bought 3 points of accuracy.

On 100 AG News articles it scored 66% with no examples and 69% with eight: +418 prompt tokens, or 139 tokens per point if the points are real. A 100-article score carries a 95% interval about 18 points wide.

What I found:
→ One example made it worse: 58.3% across three example sets
→ Eight shots at 100,000 queries cost $83.53 extra uncached and $4.18 with a cache read
→ A chat template missing its assistant header scored 25%, and Llama-2's format scored 31% with no examples, because the answer position broke
→ A prompt with no chat template scored 70% and 77%, ahead of the model's own template in all three sets at eight shots

Only one of those three sets clears p < 0.05, so the no-template result is a hint. I tested one 0.5B model on one task, and a bigger model may gain more from examples. To test yours, print the exact prompt string, check that it ends where the answer starts, and compare 0, 3 and 8 shots across three example sets.

## X Article
Title: What Few-Shot Examples Cost Per Request
Host post: Every example in your prompt is billed on every request.
Eight of them bought 3 points of noise on a 0.5B model, and a template slip cost far more. Here is the token arithmetic and the check to run first.

## Follow-ups
1. (+7 days) "A bigger model would gain more." Possibly, and I did not test one. On Qwen2.5-0.5B, eight shots gave 66% to 69% with three example sets at 66, 68 and 73, and none cleared p = 0.05 against zero shots. Run your own sets.
2. (+14 days) The rule: check the template before you add an example. Label mass was 0.000 in the rows that scored 25% and 31%, so the answer position was broken, not the model.

## Substack Note
Eight examples made my prompt 5.5 times longer. On Qwen2.5-0.5B and 100 AG News articles, accuracy went from 66% with no examples to 69% with eight: +418 prompt tokens for 3 points, or 139 tokens per point if the points are real. At 100 articles, a score carries a 95% interval about 18 points wide, so that gain sits inside the noise.

What cost accuracy was the template. A chat template missing its assistant header scored 25%, and Llama-2's format on a Qwen model scored 31% with no examples, because I was reading the logits at the wrong position. Before you add an example, print the exact string your model sees and check where it ends. The post has the cost table at three volumes and every template variant: <BLOG_URL>
