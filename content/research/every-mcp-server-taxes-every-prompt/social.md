## Card
Hero "23,895" in #D97757 on #30302E, with the caption "tokens of tool definitions, ten MCP servers" and a second line in #FAF9F5: "a 2,000-token prompt is 8% of the request". Reuse public/images/blog/tool-definitions-per-request.svg if it fits.

## Launch thread
If you run ten MCP servers, your model reads 23,895 tokens of tool menus before it reads your question. On a 2,000-token prompt that is 92% of the input. On Sonnet 5.5 at 20,000 calls a day, it is $28,674 a month uncached.

[image: card]
---
I booted up 11 popular MCP servers, asked each for its tool list and counted the tokens: 146 tools, 24,395 tokens. Server count tells you little. Schema size tells you a lot: chrome-devtools is 6,751 tokens, fetch is 296.
---
Three servers are 72% of that short prompt, five are 84%, ten are 92%. You pay for the menu even when the model never calls a tool, because the tools parameter is billed as input.
---
Prompt caching cuts the ten-server bill from $28,674 to $1,433.70 a month, a 95% drop. It does not shrink what the model has to read: all 143 tool schemas, every turn.
---
Before you add a server, run its tools/list and count the tokens. If it costs more than a quarter of your typical prompt and gets used on a fraction of turns, defer it or leave it off.

## Link reply
The token counts per server, the monthly bill at three volumes, and where caching stops helping: <BLOG_URL>
Script and raw tool lists: https://github.com/0xadityaa/Portfolio/tree/main/content/research/every-mcp-server-taxes-every-prompt

## Long post (for when X Premium is active)
Ten MCP servers add 23,895 tokens to every request, before you type a word.

I started 11 popular servers on my laptop, asked each one for its tool list, and counted the tokens with tiktoken's o200k_base: 146 tools, 24,395 tokens in total. Ten of them add up to 23,895.

What I found:
→ chrome-devtools alone is 6,751 tokens, fetch is 296, so schema size matters more than server count
→ Next to a 2,000-token prompt (a size I picked for scale), three servers are 72% of the input, five are 84%, ten are 92%
→ On Sonnet 5.5 at 20,000 calls a day, ten servers cost $28,674 a month uncached
→ With every call hitting the cache, that falls to $1,433.70, a 95% cut, but the model still reads all 143 schemas each turn

Caching fixes the invoice, not the context. A cache lives 5 minutes by default, and editing one tool definition busts the whole prefix. Anthropic's docs also warn that tool selection degrades past 30 to 50 tools.

Limits: o200k_base is OpenAI's tokenizer, not Claude's, so trust the ranking and the order of magnitude, then check your provider's usage field. I measured tokens and arithmetic, not a live model. To check yours, call tools/list on each server and count.

## X Article
Title: What Ten MCP Servers Cost Per Request
Host post: Your MCP servers send 23,895 tokens before your question does.
I counted the tool definitions of 11 servers, priced them at three volumes, and checked how far caching and tool search really help.

## Follow-ups
1. (+7 days) "Prompt caching already solves this." On price, mostly: $28,674 falls to $1,433.70 a month if every call hits the cache. But caches expire after 5 minutes by default, one edited tool busts the prefix, and the model still reads all 143 schemas every turn.
2. (+14 days) The rule I use: if an MCP server costs more than a quarter of my typical prompt and only gets used on a fraction of turns, I defer it or keep it off until I need it. chrome-devtools alone is 6,751 tokens. fetch is 296.

## Substack Note
I wrote once that connecting ten MCP servers makes your model burn tokens reading tool menus. I had never measured it. So I started 11 popular servers, asked each for its tool list and counted: 146 tools, 24,395 tokens.

Ten of them add 23,895 tokens to every request. Next to a 2,000-token prompt, that is 92% of the input. The spread is wide: chrome-devtools is 6,751 tokens, fetch is 296. At 20,000 calls a day on Sonnet 5.5, the ten servers cost $28,674 a month uncached and $1,433.70 with perfect caching.

If you run MCP servers, call tools/list on each and count the tokens before you add the next one. The post has the per-server table, the pricing arithmetic and why caching fixes the bill but not the context: <BLOG_URL>
