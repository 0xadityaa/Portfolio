---
title: 'How Do LLMs Read Text?'
socialTitle: 'You are billed in tokens, not words: 2,294 characters became 484 tokens'
publishedAt: '2025-09-28'
summary: >-
  A model never sees your text. It sees a list of integers called tokens, and
  that list is what you pay for and what your context limit counts.
tags:
  - llm
  - ai
  - tokens
updated: '2026-11-28'
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/90'
devto_url: 'https://dev.to/0xadityaa/llms-dont-read-your-prompt-they-count-it-2j0e'
---

Ever typed a prompt into ChatGPT or Claude and wondered how it actually understands you? Here's the twist. It doesn't read text the way we do. I got curious, dug into how Large Language Models (LLMs) handle input, and it genuinely changed how I write prompts.

**A model never sees your text. It sees a list of integers called tokens, and that list is what you get billed for and what your context limit counts.**

## The short version

LLMs don't operate on raw text. They chop it into *tokens*, which are just numbers, using algorithms like [byte-pair encoding](https://en.wikipedia.org/wiki/Byte_pair_encoding). Tokens are the currency of AI, meaning you pay per token rather than per character. Below I walk through text turning into tokens, tokens turning back into text, and why it matters for both cost and quality, with code you can run yourself.

## What's a token, and why should you care?

If you've ever glanced at your OpenAI bill and winced, you've noticed you get billed by tokens, not words. Picture a sentence sliced into bite-sized pieces. Sometimes a piece is a full word, sometimes half a word, sometimes a single comma. Each piece is a token, and models like GPT-4o or Llama run everything on top of those pieces.

Why care? More tokens in or out means a bigger bill. And once you understand how tokens behave, you start writing tighter prompts and getting sharper answers.

## Text goes in and numbers come out

Every chunk of text you send gets split into tokens by a *tokenizer*. I played around with `js-tiktoken`, a JavaScript port of OpenAI's [tiktoken](https://github.com/openai/tiktoken) and the tokenizer GPT-4o uses, to watch it happen live.

```typescript
   import { Tiktoken } from 'js-tiktoken/lite';
   import o200k_base from 'js-tiktoken/ranks/o200k_base';
   import { readFileSync } from 'node:fs';
   import path from 'node:path';

   const tokenizer = new Tiktoken(
     // NOTE: o200k_base is the tokenizer for GPT-4o
     o200k_base,
   );

   const textToTokens = (text: string) => {
     return tokenizer.encode(text);
   };

   const input = readFileSync(
     path.join(import.meta.dirname, 'input.md'),
     'utf-8',
   );

   const output = textToTokens(input);

   console.log('Content length in characters:', input.length);
   console.log(`Number of tokens:`, output.length);
   console.dir(output, { depth: null, maxArrayLength: 20 });
```

I ran that against a markdown file with 2,294 characters. Guess how many tokens came out? Just 484.

```text
  Content length in characters: 2294
  Number of tokens: 484
```

That works out to roughly 4.7 characters per token for this file. Tokens aren't letters; they're chunks. One token might be a whole word like "hello", or a slice of a longer word. That's why the token count comes in way lower than the character count, and it's still the exact number driving your bill.

## What the model actually chews on

Here's the kicker. LLMs are trained on tokens, not raw text. All that data they learned from got tokenized first. When a model "writes" a reply, it's predicting the next token, literally a number, based on patterns it picked up in training. It isn't writing English words directly; it's producing numbers that get translated back into words afterwards.

So the whole loop turns your prompt into a list of numbers, crunches them to predict more numbers, and decodes those numbers back into readable text. Kind of wild, right?

## Numbers back to text

Now let's run it in reverse. Once the model outputs tokens, the tokenizer turns them back into something a human can read. I decoded a random token just to see what popped out.

```typescript
  const tokensToText = (tokens: number[]) => {
     return tokenizer.decode(tokens);
   };

  const tokens = [13984];
  const decoded = tokensToText(tokens);
  console.log(decoded);
```

Token `13984` decodes to "VC". Completely random, and kind of funny. That decoding step is how a stream of integers turns into the reply sitting on your screen.

## Why tokens matter beyond the bill

Tokens aren't just about pricing; they're the unit the entire model thinks in. More text means more tokens, which means more compute and higher cost, both going in and coming out. Want to trim your bill? Keep prompts tight and drop the fluff.

It also explains context limits. A model can only hold a fixed number of tokens at once (like 8k or 128k), so a sprawling conversation eventually gets clipped.

## What changed for me

When I started tuning prompts for my own AI projects, thinking in tokens made an immediate difference. Shorter prompts didn't just save money. Replies came back faster and were often **more accurate**, because the model wasn't slogging through clutter it didn't need. If you build with LLMs, spend five minutes playing with a tokenizer. Watching a paragraph collapse into a list of numbers is weirdly satisfying.

## Where I'd stop trusting this post

**These numbers come from one tokenizer and one file.** `o200k_base` is OpenAI's encoding. Claude, Gemini, and Llama each ship their own, so the exact same text yields a different count on each. For Claude you check via its [token counting endpoint](https://docs.anthropic.com/en/docs/build-with-claude/token-counting). My 4.7 characters per token came from English Markdown, while code, JSON, and non-English text usually break into more tokens per character.

**"Shorter prompts are more accurate" is what I observed, not a law.** Cutting junk context helped my projects, while cutting context the model actually needed would have hurt. The habit worth keeping is measuring, not blindly trimming.

**Tokens aren't the whole bill.** Output tokens cost more than input tokens on most price lists, and cached input gets billed differently again. A raw count alone won't tell you the final price.

## The takeaway

LLMs don't speak text. They speak tokens. It's all integers behind the curtain, and internalizing that makes you sharper at building with them. Before you ship a prompt, run it through the tokenizer for the model you're actually calling. Ten lines of code swaps a guess for a real number.
