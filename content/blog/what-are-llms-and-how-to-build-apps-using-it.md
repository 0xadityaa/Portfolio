---
title: 'What Are LLMs, Really?'
socialTitle: 'An LLM only predicts the next token; the useful part is the scaffolding you build'
publishedAt: '2025-02-18'
summary: >-
  An LLM just predicts the next token. Everything useful is the scaffolding
  around it, context, tools, and memory. My map via LangChain and LangGraph.
tags:
  - llm
  - ai
  - langchain
  - langgraph
updated: '2026-11-28'
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/90'
devto_url: 'https://dev.to/0xadityaa/what-are-llms-and-how-to-build-stuff-using-it-4l68'
---

Ever wondered how ChatGPT, Claude, Gemini, Deepseek, Llama, and friends understand you and write back like a person? **An LLM only predicts the next token, so every useful app is really the scaffolding you build around it, deciding what context it sees, which tools it can call, and what it remembers.**

## So what is an LLM?

A Large Language Model is an AI system built to process and generate human-like text. Under the hood it's deep learning, specifically the [Transformer architecture](<https://en.wikipedia.org/wiki/Transformer_(deep_learning_architecture)>) from the paper [Attention Is All You Need](https://arxiv.org/abs/1706.03762). These models are trained on enormous piles of text like [fineweb](https://huggingface.co/datasets/HuggingFaceFW/fineweb), which is how they pick up language patterns, context, and meaning. That's what makes them good at generating text, translating, summarising, and a lot more.

Old rule-based systems followed instructions someone wrote by hand. LLMs are probabilistic, predicting the most likely next word based on what they saw in training. That's why they can field such a wide range of questions and still give replies that fit the context.

### The five words you'll keep hearing

1. **Tokenization.** Breaking text into smaller units called tokens. A token can be a word, part of a word, or a single character, depending on the tokenizer. Models work on tokens, not raw text.
2. **Embeddings.** Lists of numbers (vectors) that represent words or phrases and capture how they relate to each other. They're how a model knows two different words mean similar things.
3. **Context window.** The most text a model can handle at once. Bigger window, more it can keep in mind, more coherent the answers. Go past it and the early parts of the conversation fall off.
4. **Temperature.** The randomness dial. Turn it up for creative, varied output. Turn it down for predictable, repeatable output.
5. **Fine-tuning.** Training a model further on a specific dataset so it gets sharper at a specialised job, like medical, legal, or financial work.

## What LLMs are good and bad at

LLMs, and AI in general, are ***NOT a magic bullet***. Here's where they shine and where they fall on their face.

### Where they're awesome

- Writing human-like, coherent text that fits the context.
- Pulling out and summarising big chunks of information fast.
- Working across lots of languages.
- Producing structured output.

### Where they struggle

- They hallucinate, and they're confident about it.
- Short memory and a limited context window.
- They can be biased, depending on the training data.
- Logical reasoning isn't their strong suit.
- They're expensive and energy-hungry to run.

OK, that's the model. Now, how do you actually build something with it?

## How to build with LLMs

On its own, an LLM can't do much. If you want to solve a real problem instead of shipping one more plain chatbot, you have to hand it real resources like internet access and tools for calling APIs or querying a database. For that, [LangChain](https://www.langchain.com/) is one common starting point.

### LangChain

If you're serious about building apps with LLMs, LangChain is worth knowing. It gives you a structured way to talk to models and makes it much easier to hook them up to outside data sources, databases, and APIs. It ships with pre-built pieces for memory, chaining several LLM calls together, and wiring up external tools like search APIs. Chatbot, research assistant, AI-powered knowledge base, whatever you're making, it takes a lot of the plumbing off your plate.

#### Why LangChain rocks

- **Integrations.** Plug into different models, databases, and external APIs without much fuss.
- **Tools.** The model can use search APIs, calculators, and other tools to give better answers.
- **Chains.** String several LLM calls together like a conversation flow.
- **Memory.** Keep conversation context across multiple exchanges.

#### Keeping your AI chat on track

LLMs have a limited attention span (that context window again), so long conversations get messy fast. You have three basic ways to keep them under control.

- **Trimming.** Cut the parts of the conversation you don't need.
- **Filtering.** Keep only the most relevant messages.
- **Summarising.** Turn a long-winded chat into a short recap.

#### What can you build with it?

Plenty, from chatbots and smart search to writing assistants and automated research tools. It shines on anything that needs to talk to databases, external APIs, and knowledge retrieval systems.

It has limits though. LangChain structures your AI interactions, yet it's still bound by the model's own constraints like the context window and no built-in long-term memory. On its own it also doesn't give you complex multi-step orchestration, which is where LangGraph comes in.

### LangGraph

[LangGraph](https://langchain-ai.github.io/langgraph/) is a flexible framework for building dynamic, multi-step AI apps. Where a simple app is prompt in and answer out, LangGraph lets you build workflows with multiple decision points, several agents talking to each other, and structured automation. It's especially handy when your AI needs to go back and forth with users, juggle different workflows, or remember things across sessions.

With it you can route queries, break a big task into smaller steps, and run things in parallel. Automating customer service flows, walking users through a process step by step, or generating content with a human in the loop all fit right into it.

#### Storing conversation data

Want your AI to "remember" things? LangGraph gives you a few storage options.

1. **Memory Saver.** Stores data locally for quick access.
2. **Postgres Saver.** Uses PostgreSQL for external storage.
3. **MongoDB.** Stores conversations in a NoSQL database.
4. **Redis Saver.** Fast, efficient storage for AI memory.

#### Getting it production-ready

- Use a different thread ID for each conversation.
- Save conversation history with persistent checkpoints.
- Avoid huge user prompts that overwhelm the model.
- Stream responses so it feels smooth.
- Handle errors like rate limits and content moderation cleanly.

### Prompt engineering

To get accurate, relevant answers out of an LLM, the prompt matters a ton. [Prompt engineering](https://en.wikipedia.org/wiki/Prompt_engineering) is part art, part science, and how you frame the question directly shifts the quality of the reply.

#### Who's who in a conversation

- **SystemMessage.** Sets the ground rules, behaviour, and personality of the AI, defining a persona, tone, or overall guidelines.
- **HumanMessage.** What the user sends, usually text typed by a person.
- **AIMessage.** What the model sends back, either text or a request to call a tool.
- **ToolMessage.** Carries the result of a tool call back to the model after outside data gets fetched or processed.

## Where I'd stop trusting this post

**You might not need a framework at all.** The best counter-argument comes from Anthropic's [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), which recommends starting with direct API calls because frameworks add layers that hide the prompts and make debugging harder. If your app is one or two model calls, the plain SDK is less to learn and less to break.

**This is a map from February 2025.** Framework APIs in this space shift every few months, and my list of things LLMs "struggle" with has shrunk since. Check the current docs before copying a pattern from here.

**It's an overview, not a build log.** There's no code in this post and no measurements. For a worked example, [Finchat](/projects/Finchat) is the app these notes came out of.

## The takeaway

Building with LLMs is easier than ever with tools like LangChain and LangGraph. Chatbots, smart assistants, and knowledge-search apps all boil down to prompt engineering, context management, and conversation workflows.

If you remember just one thing, decide what the model needs to see, what it's allowed to do, and what it should remember, in that exact order. The right framework is whichever one makes those three decisions easiest to read.
