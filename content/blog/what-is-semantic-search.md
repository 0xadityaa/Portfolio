---
title: 'What Is Semantic Search?'
socialTitle: 'In semantic search the hard part is vector size and index, not the embedding model'
publishedAt: '2025-04-06'
summary: >-
  Semantic search matches meaning, not keywords. The embedding model was the
  easy bit. Picking a vector size and an index my database could serve was the
  job.
tags:
  - vector embeddings
  - semantic search
  - llm
  - db
updated: '2026-11-28'
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/90'
devto_url: 'https://dev.to/0xadityaa/semantic-search-what-it-is-and-how-i-built-it-52bg'
---

A while back I got handed a fun task at work, adding semantic search to our API pipeline so our LLM could answer customer questions more accurately in real time. I had a rough idea of how semantic search worked (shoutout to my ML professor, that class finally paid off), though I had no clue where to start building it. Here's how it went.

**Most of the work in semantic search isn't picking the embedding model. It's choosing a vector size and an index your database can actually serve fast.**

## The short version

Semantic search matches what you mean, not which exact words you typed. I built it with OpenAI's embeddings model, trimmed the vector dimensions so queries stayed fast, added an index, and switched our query flow from parameter matching to similarity. Search got smarter and quicker, and the LLM's answers improved right along with it.

## What is semantic search, and how is it different?

![rest vs semantic search based agents](/images/blog/rest-vs-semantic-search.png)

Old-school search does *lexical matching*, hunting for the exact word or part of it. Search for "laptop" and you get rows containing the word "laptop", with zero clue that "chromebook" or "MacBook" might be what you're after.

Semantic search *matches meaning* instead of raw strings. Even when you don't type the exact keyword stored in the database, it still finds records that sit conceptually close. That's the whole trick, and it's why it beats plain keyword search on questions written the way humans actually talk.

## How I built it

#### 1. Pick a model and generate embeddings

- First you turn your data into embeddings, long lists of numbers (vectors) that capture what a piece of text means.
- I used OpenAI's [`text-embedding-3-large`](https://platform.openai.com/docs/guides/embeddings). Send text in, get a vector back. Mine came out at 3,072 dimensions, which was great for accuracy and rough for performance, so I trimmed it down to 2,000. More on why in a second.
- You don't need multimodal embeddings unless you're working with images or video. Text-only did the job cleanly for me.

#### 2. Pick the right number of dimensions

- More dimensions carry more nuance and better matches, while also burning more compute and slowing queries down unless you happen to own a supercomputer.
- Bigger vectors slow queries and put pressure on your database, especially at scale, so you experiment until you find the sweet spot. For me, dropping from 3,072 to 2,000 hit a nice balance between speed and relevance.
- That number isn't random either. The `text-embedding-3` models are built to be shortened through the API's `dimensions` parameter, and [pgvector](https://github.com/pgvector/pgvector) only indexes its `vector` type up to 2,000 dimensions.
- Your right number depends on your data, your use case, and how fast queries need to come back.

#### 3. Index your embeddings

- Once the vectors are stored, you need an index. Without one, every single query scans the entire table, and that gets slow in a hurry.
- That's where [approximate nearest neighbor](https://www.mongodb.com/resources/basics/ann-search) (ANN) search steps in. You trade away a tiny bit of recall for a massive speedup, a deal most production setups happily take.
- I weighed three main index types.
  1. [IVFFlat](https://docs.oracle.com/en/database/oracle/oracle-database/23/vecse/understand-inverted-file-flat-vector-indexes.html)
     - Uses k-means clustering to split your data into lists. A search only scans some of the lists, and you pick how many to probe so you can tune speed against accuracy.
     - It needs training, and it's handy when you want explicit knobs to turn.
  2. [HNSW](https://www.pinecone.io/learn/series/faiss/hnsw/) ([original paper](https://arxiv.org/abs/1603.09320))
     - Builds a multi-layered graph of vectors. Search starts at the top layer and narrows in as it closes in on the best matches.
     - Usually gives a better speed-to-recall trade than IVFFlat with zero training, and you can even create the index on an empty table.
  3. [DiskANN](https://www.timescale.com/blog/understanding-diskann)
     - Built for scale, keeping recall high and latency low even across billions of records. It takes more time and memory to build, making it a strong pick when throughput is king.

#### 4. Change the query flow

- In a traditional search setup you parse the user's query, extract parameters, and build a SQL or NoSQL query. Semantic search flips that around.
- You embed the user's plain-language question, then compare that vector against the ones sitting in your database.
- You can measure how close two vectors sit in a few ways.
  - [Euclidean distance](https://en.wikipedia.org/wiki/Euclidean_distance)
  - [Manhattan (or Taxicab) distance](https://www.datacamp.com/tutorial/manhattan-distance)
  - [Negative inner product](https://en.wikipedia.org/wiki/Inner_product_space)
  - [Cosine similarity](https://en.wikipedia.org/wiki/Cosine_similarity)
- I went with cosine similarity because it worked smoothly for text. Compare, grab the top $$n$$ matches, and return them so people can ask in plain English and still get relevant results.

Was it worth the effort? Look at the benchmarks I ran.

![semantic search performance benchmarks](/images/blog/semantic-search-benchmarks.png)

## Where I'd stop trusting this post

**Those benchmarks are one dataset on one system.** They show what happened with our data and our queries. Trust the direction rather than the exact numbers, and rerun them on your own data before betting on anything.

**Semantic search is bad at exact matches.** Embeddings blur a product code, an error ID, or a rare name into its neighbours, while keyword search nails those instantly. Production systems usually run both and merge the results (hybrid search), and Postgres already ships [full-text search](https://www.postgresql.org/docs/current/textsearch.html) for the keyword side.

**ANN indexes trade recall for speed, and they do it quietly.** An approximate index can miss the true best match without throwing a warning. Measure recall against an exact scan on a sample before you trust it.

**Fewer dimensions means losing information.** Shortening the vector kept quality good enough for us, though on a different corpus the cut-off that works could sit higher or lower.

## The takeaway

Semantic search and LLMs pair up naturally. Instead of dumping all of your data onto the model, you use semantic search to narrow it down to the relevant pieces first.

That gives you faster responses, fewer tokens, and sharper answers. It also cuts down on hallucinations because the model gets focused context instead of a giant haystack to wade through.

Put simply, semantic search *filters*, the LLM *interprets*, and your users get something that feels way smarter.
