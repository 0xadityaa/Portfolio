---
title: 'Do You Really Need Agents?'
socialTitle: 'Before you build an agent, check a fixed workflow is not cheaper and faster'
publishedAt: '2025-03-30'
summary: >-
  Usually not. Most LLM features are cheaper, faster, and easier to trust as a
  fixed workflow. Here's when an agent earns its keep.
tags:
  - llm
  - ai
  - agents
  - workflows
updated: '2026-11-28'
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/90'
devto_url: 'https://dev.to/0xadityaa/do-you-really-need-ai-agents-3gp2'
---

Whether you work with LLMs or not, you've heard "agent" and "agentic AI" about four thousand times by now. After months of building projects (hobby ones and production ones), eating a ton of content, and working daily with agentic frameworks like [LangGraph](https://langchain-ai.github.io/langgraph/) and [Google Vertex AI](https://cloud.google.com/vertex-ai?hl=en), I have some thoughts.

**Usually, no. Most of what gets built as an agent would be cheaper, faster, and easier to trust as a fixed workflow. An agent should have to earn its spot with a measured result.**

## The short version

Agents are great when a task genuinely needs adaptability, like messy inputs, unpredictable step counts, and automation at scale. They're also wildly overused. For simple, predictable jobs, a fixed workflow or even a single LLM call is more efficient and way more reliable. Start with the boring solution, measure it, and bring in an agent only when the extra complexity clearly pays for itself.

## Why is everyone so hyped about agents?

LLMs unlocked automation that old-school algorithms couldn't touch. Because they can reason through a problem on the fly, naturally every dev and every company wants that baked into their product, automating repetitive chores like updating docs or reviewing PRs. Even coding is semi-automated now, backing up what OpenAI, Anthropic, and Google have been saying about LLMs handling the small stuff.

Agentic AI wants to push that all the way and automate the whole pipeline. As a software engineer, I totally get the urge. The hype also brought a wave of FOMO, though, and now agents get thrown at problems a much simpler setup would handle cleanly. It's like bringing a bazooka to swat a fly.

## How workflows differ from agents

I use the clean split Anthropic draws in [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents). In a workflow, your code decides the path. In an agent, the model does.

### Workflows

A workflow is a predefined sequence. The LLM follows the code path you wrote, keeping things predictable and structured so every step has a clear goal.

Say a user sends a message. A workflow could classify it as "query", "complaint", "feedback", or "information", then return the matching predefined response. It's ideal whenever consistency matters more than flexibility.

![ai workflow](/images/blog/ai-workflow.png)

### Agents

An agent is more free-range. Instead of following a set track, it decides step by step how to find and use information. That makes it non-deterministic, adapting to the context and to whatever tools you hand it.

Where the workflow simply classifies the message, an agent might poke around several data sources, stitch together what it finds, and write a tailored reply. That's powerful for open-ended tasks, and also a lot harder to predict and control.

![ai agent](/images/blog/ai-agent.png)

## When should you use an agent?

Reach for one when small time savings add up fast. Take expense reports, where an agent can scan receipts, categorise line items, and assemble the whole report. A person spends several minutes per receipt doing that. Multiply by hundreds of reports and the manual grind mostly disappears.

Agents also shine when you need flexibility and decisions that can't be scripted ahead of time. Just know the trade you're signing up for, paying extra cost and latency in exchange for better results on messy work. Only take that deal when it actually pays off.

## When should you NOT use an agent?

Skip it when inputs are so ambiguous that you can't verify the output. Think automated legal contract review, where subtle language and intent need a human expert, or generating personalised investment strategies, where subjective judgment is the entire game. In cases like those, one tiny misread turns into an expensive mistake.

If a task demands strict reliability, a workflow is the smarter pick because predictability and consistency get you there. And for plenty of apps, one well-tuned LLM call paired with [retrieval](https://en.wikipedia.org/wiki/Retrieval-augmented_generation) and a few in-context examples gets the job done without any extra machinery.

## Where I'd stop trusting this post

**I wrote this in March 2025, and models have moved since.** Things that needed a carefully scripted workflow back then can go to a single capable model call today, and agents trip less often than they used to. The line between "workflow" and "agent" shifts with every model generation. Treat my examples as dated and the method as the part that holds up.

**The best case for going agent-first** is that a workflow encodes how you understand the task today, forcing you to rewrite it every time requirements shift. For open-ended work like coding or research where you can't list the steps upfront, starting with an agent is the honest design. Anthropic's guide carves out that exact exception.

**I didn't put numbers on any of this.** The cost and latency trade-off is argued, not measured. A fair version of this post would run one task both ways and report tokens, seconds, and error rate.

## The takeaway

My prediction when I wrote this was that 2025 would be the year we moved from "agentic" to "multi-agent" systems, with specialised agents collaborating across complex workflows. Exciting stuff, and also an easy way to pile on complexity and cost if you aren't measuring at every step.

I start by writing the task as a single prompt, then as a fixed workflow. I reach for an agent only when I can point at the exact step where a fixed path fails and back it up with an eval showing the agent beats it.
