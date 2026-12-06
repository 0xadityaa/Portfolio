# Content strategy

How Aditya's writing gets read: what we make each week, how it is packaged, and where it goes. `docs/blog/workflow.md` is how a blog post gets made; this file is what happens around it. Written 2026-12-06 after three weeks of posting with almost no reach.

## Where we started (2026-12-06)

- **X:** 33 followers, 133 posts. Recent posts get 8 to 40 views and one like.
- **Output:** two blog posts a week, each cut into six X posts (thread, three to five singles, a link post, a question) at 09:30 and 12:30 Toronto. 38 went out between 16 Nov and 5 Dec; about 80 more were scheduled through 14 Jan. Fifteen more post pull requests are waiting.
- **The posts themselves are good.** Each one is built on something he measured. That stays: in a feed full of AI summaries, a real number from a real run is the thing nobody else has.

The problem is everything around the post.

## What went wrong

1. **Schedule and walk away.** X shows a post for about 48 hours, ranks posts people finish and send to a friend, and forgets the rest. Six scheduled cuts of one essay, spread over four days, are six posts competing for the same few followers. Nothing was tied to what people were talking about that day.
2. **Nobody saw them first.** X starts a post with the people who already follow or interact with you. At 33 followers and no replies to anyone else, every post started from almost zero.
3. **Openers were data, not a reason to read.** "One scale per matrix: perplexity 10,816,108." is true and interesting once you know why it matters. A stranger scrolling past does not, so they don't stop. The first line has to say what is in it for the reader.
4. **The pillar lived off-platform.** The essay was on the blog, and X got pieces with a link. People on X read on X.
5. **Too narrow, too often.** Fifteen queued posts on LLM eval details is a lot of the same reader. A post worth sharing names someone you would DM it to.
6. **The profile doesn't sell the follow.** "I like to build stuff, and yap about it" doesn't tell a visitor what they get by following.

## The plan

### One pillar a week

One measured piece a week, shipped everywhere on the same day. Cut the blog to one post a week; the rest of the backlog is material for test posts and later pillars.

On pillar day:

| Channel | What goes out | How |
| --- | --- | --- |
| Blog | The post, 08:00 Toronto | Auto-publish, as now |
| X | The post as an **X Article** with its own title and cover | Typefully `x_article` draft (needs X Premium) |
| X | A launch post quoting the Article: the strongest number plus why it matters to you | Typefully, same morning |
| dev.to | Automatic copy | Cross-post action, as now |
| Substack | **A newsletter issue**, not only a Note: the post plus two or three lines on why he ran it | Manual, from the `crosspost` checklist |
| Substack Notes | One Note with the chart | Typefully |

The X Article and the newsletter are the two pieces people can save, finish and forward. Everything else that week points back at them.

### The week

Built around the Tuesday default slot in `scripts/lib/schedule.mjs`.

| Day | What |
| --- | --- |
| Thu, Fri | Test two or three ideas from the backlog as short posts. |
| Sat | Pick the one with the most bookmarks and replies per view. That is next week's pillar if its post is ready. |
| Mon | Packaging: write ten titles for the X Article, the cover, five first lines. Pick one of each. |
| Tue | Pillar day (table above). |
| Wed | Quote the Article with one idea from inside it. Rerun an older post that did well, with a new first line. |
| Sun | Review: bookmarks per view for the week's posts. When one does much better than usual, write more versions of it. |

**Every day (Aditya, about 40 minutes, and no agent can do this part):** 20 minutes replying usefully to people in AI engineering, and 20 minutes quoting a post that is taking off, adding a number, an example or a disagreement. Three to five posts a day in total, four to eight hours apart. At most one of them is scheduled ahead; the rest are written that day.

### Packaging

Spend as long on the title, cover and first line as on the piece.

- **First line:** about the reader, not about Aditya. It names the reader's situation or the stake, then the number proves it. "If you're running 10 MCP servers, your model reads 23,895 tokens of menus before your question." beats "I counted 23,895 tokens."
- **Hook shapes that fit his voice** (from the swipe file at the bottom): a surprising number then its contrast ("Same model, same 4 bits. Perplexity 20.5, or 10.8 million."); "Most people think X. I measured it."; "Stop doing X. Do Y."; "I spent N hours measuring X. Here's what I found:"; "The difference between A and B isn't what you think."
- **X Article titles** can be longer than blog titles and promise a result ("How much your MCP servers really cost (I measured 11)"). Blog titles keep the 3 to 5 word rule in `docs/blog/style.md`.
- **Covers:** the chart from the post, re-drawn big with three or four words. Same dark style every time, so his posts are recognisable before anyone reads the name.
- **Make it worth saving:** a chart, a table, a checklist or a script beats prose. Before posting, answer two questions: who would the reader DM this to, and what would they hate to lose? If neither has an answer, rewrite.
- **Links:** keep the link out of the first post. Put it in a reply or in the Article.

All of `docs/blog/style.md` still applies: his voice, no invented experiences, exact numbers. Banned from the swipe file: anything that pretends to be secret, withheld or "never fails", begging, comment-to-get bait he would not honour, and any claim he did not measure.

### Topics

Topic rules in `docs/blog/research.md` stand, with two added tests:

- **Who sends it?** The post has an obvious reader to forward it to: "my team runs ten MCP servers", "we're about to quantize". A post only its author would forward waits.
- **Why this week?** Prefer topics that touch something people are talking about now (a model launch, a pricing change, a popular tool). The measurement can be evergreen; the hook should be current.

### Reruns

Most followers missed the best post the first time, and right now there are very few followers. After two months, post a winning idea again with a new first line. When something does far better than usual, write five more versions of it.

### Profile

The profile is what turns a view into a follow. Proposed, for Aditya to change:

- **Bio:** "I measure what AI engineers guess about: token bills, agent reliability, evals. Real runs, real numbers." plus the site link.
- **Pinned post:** the current pillar's launch post.
- **Banner:** one of the post charts, in the site's colours.

## How we measure

Track per post in Typefully or X analytics: views, bookmarks, replies, profile visits, follows. **Bookmarks per view** is the number to watch, then follows per profile visit. Followers are the result, not the target. Review on Sunday.

Revisit this file after six weeks (mid-January 2027) against those numbers.

## Rules for agents

- Draft in Typefully; don't schedule a week of posts ahead. Plan at most the pillar-day posts and one evergreen post a day. Scheduling or publishing still needs Aditya's yes per draft.
- Every hook goes through the packaging checklist above before it reaches Aditya.
- Agents cannot reply, quote or trend-jack for him; they can prepare: list posts worth quoting with a suggested addition built only from his published work, marked `[ASK]` where a fact is missing.

## Sources

These are the X articles Aditya saved on 2026-12-06. Their numbers are the authors' own and unverified here.

- "Growing on X isn't hard. It's misunderstood": the 48-hour window, one pillar a week, packaging like YouTube, trend-jacking, reruns.
- "How to Write Posts People Can't Afford to Scroll Past": bookmarks as the metric for small accounts, reader-first first lines, the profile as the thing that converts.
- "How to command attention": novelty, open loops, self-interest; be specific; packaging.
- "A Masterclass On The Psychology Behind Addictive Storytelling": borrow proven formats, open a question early, make it easy to retell in one sentence.
- "50 X hooks" swipe file by @ryangrowthh.
