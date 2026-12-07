## Card
Hero "79.5%" in #D97757 next to "465 tokens" in #FAF9F5 on #30302E, no title text, with the two small captions "found the right note, both searches fused" and "pasted per question, vs 18,853 for the whole conversation". Reuse public/images/blog/retrieval-tokens-vs-recall.svg if it fits.

## Launch thread
If your AI tool seems to remember you, it is running a search and pasting the result into your prompt. The model keeps nothing. Fusing keyword and meaning search found the right note 79.5% of the time with 40x fewer tokens than pasting the whole conversation.

[image: card]
---
An LLM is a stateless function. A chat feels continuous because the app resends the whole conversation on every call. "Memory" is three steps: save short notes, search them when you ask, paste the winners above your question.
---
I tested four ways to pick ten notes per question on 1,536 LoCoMo questions. Pasting everything found the answer 99.7% of the time at 18,853 tokens. BM25 keyword search got 63.9% at 349 tokens. Embeddings got 70.4% at 389. Both fused got 79.5% at 465.
---
Pasting everything wins on recall and loses on cost: 18.9 million input tokens over 1,000 questions, against 465 thousand. Keyword search is better than its reputation, and fusing it with embeddings beat embeddings alone by nine points.
---
Finding the note is not answering. With a tiny model answering the questions, accuracy fell from 79.5% retrieval to 44.9% end-to-end. If you build memory, measure both.

## Link reply
The four retrieval setups, the token costs and what I did not measure: <BLOG_URL>
Sources and caveats: https://github.com/0xadityaa/Portfolio/blob/main/content/research/why-ai-tools-forget-you.md

## Long post (for when X Premium is active)
AI memory is a search plus a paste, so memory quality is retrieval quality.

I've been building a shared memory layer on the side called Hivemind. I pointed it at LoCoMo, a public benchmark of long conversations, and tested four ways of picking ten notes per question across the same 1,536 questions, using an offline harness.

What I found:
→ Paste the whole conversation: found the note 99.7% of the time, 18,853 tokens per question
→ Keyword search (BM25): 63.9%, 349 tokens
→ Embedding search: 70.4%, 389 tokens
→ Both fused, then filtered and packed: 79.5%, 465 tokens, 40x fewer than pasting everything

The searches fail on different questions, so each covers the other's blind spot. Keyword search handles variable names, error codes and proper nouns that embeddings blur.

Limits: I built one of the rows, so read any benchmark knowing who wrote the code. This measures retrieval, not answers: with a tiny model answering, 79.5% retrieval fell to 44.9% end-to-end. LoCoMo is casual English chat, not codebase notes. To feel the problem, tell one AI tool a preference, then ask a different tool something that depends on it.

## X Article
Title: How AI Memory Actually Works
Host post: Your AI tool does not remember you. It searches saved notes and pastes them into your prompt.
Here is what I measured on 1,536 questions across four ways of picking the notes, and where the search breaks.

## Follow-ups
1. (+7 days) "Context windows are huge now, just paste everything." Pasting the whole conversation found the answer 99.7% of the time, and cost 18,853 tokens per question, against 465 for fused search. Over 1,000 questions that is 18.9 million input tokens against 465 thousand.
2. (+14 days) The check I run: tell one AI tool a specific preference about your project, then open a different tool and ask a question that depends on it. The moment it misses is where the cheat sheet ends. Retrieval was 79.5% in my test, and 44.9% end-to-end with a tiny model.

## Substack Note
This drove me nuts for months. I explain my repo to Claude Code, then explain it again to Cursor, then a third time to ChatGPT. Then I learned why: a language model remembers nothing. Every memory feature is an app searching saved notes and pasting the winners into your prompt.

So memory quality is retrieval quality, and I measured it. On 1,536 questions, pasting the whole conversation found the answer 99.7% of the time at 18,853 tokens. Keyword search got 63.9%, embeddings 70.4%, and both fused 79.5% at 465 tokens, 40x fewer.

The catch: finding the note is not answering. With a tiny model, 79.5% retrieval fell to 44.9% end-to-end. The post has the table and the limits: <BLOG_URL>
