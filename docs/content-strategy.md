# Content strategy

How Aditya's writing gets read, packaged, distributed, and monetized across `0xadityaa.dev`, X, Substack, and dev.to. `docs/blog/workflow.md` covers how a blog essay is drafted; this document governs the autonomous 24/7 distribution and revenue loop around it.

## Baseline & setup status (2026-12-07)

- **X (`@0xadityaa`):** Early-stage account with X Premium active (`is_blue_verified: true`, 34 followers on 2026-12-06). Goal: reach **500 verified followers** for X Original Content Rewards.
- **Public vs private repos:** `0xadityaa/Portfolio` (site, analytics ledger, automation) is meant to be private; it is public from 2026-12-07 until January 2027. Public article links and reproducible benchmark artifacts live at `https://github.com/0xadityaa/blogs`, synced by the `Pipeline` workflow.
- **Flagship "Start Here" post:** `scripts/factory/publish-start-here.mjs` builds and publishes/schedules a 4-card conversion post showcasing core benchmarks (`23,895` MCP tokens, `48.8%` step-14 loop decay, `2.8 req/hr` cache break-even, `17 -> 10.8M` int4 perplexity) with `0xadityaa.dev/blog`, `github.com/0xadityaa/blogs`, and `substack.com/@0xadityaa` links in the reply.
- **Substack pack & capture:** `npm run substack:pack` (`scripts/factory/export-substack-pack.mjs`) builds Substack-ready `issue.md` files and 1200px PNG figures in `content/substack/`, while every blog post page carries a Server-Component subscribe card linking `https://substack.com/@0xadityaa` and `/rss.xml`.

## What failed and how the factory fixes it

1. **Posting into an empty room:** With 33 followers and zero outbound replies to larger accounts, median views sat below follower count. Fix: paced autonomous replies (`30–100/day` across the 20-account VIP watchlist in `content/analytics/vip-watchlist.json`) citing verified numbers from `content/research/`.
2. **Schedule-and-walk-away collision:** X applies a ~48-hour novelty window and scales down competing self-posts. Six scheduled cuts per essay cannibalized each other. Fix: 3 daily non-colliding slots (`09:00`, `14:00`, `19:00` Toronto, minimum 4.5h spacing) with 50% dynamic capacity reserved for live trend-jacking and quote-posts.
3. **Data-first openers instead of reader stakes:** Abstract benchmark numbers get scrolled past. Fix: every opener uses a reader-stake "you" frame, dollar/token cost, or contrast + time bound (`scripts/factory/orchestrate-cycle.mjs` generates 10 YouTube-modeled titles and 5 hooks per pillar).
4. **Off-platform link penalties & banned bait:** Bare links in `posts[0]` and "Reply X and I'll DM" bait depressed reach. Fix: `npm run social:check` (`scripts/check-social.mjs`) blocks links in `posts[0]`, DM bait, em/en dashes, emoji, and stock hype phrases before Typefully scheduling.
5. **Pillar off-platform:** Long-form X reading happens inside X Articles (`x_article`) and Substack newsletters. Fix: every weekly pillar ships simultaneously as a canonical blog post (`0xadityaa.dev`), `dev.to` syndication (`socialTitle`), standalone `x_article`, and Substack Newsletter Issue (`content/substack/`).

6. **One finding recut seven ways:** the December research (`docs/research/x-growth-2026-12.md`) found long single posts, X Articles and self-quotes that answer an objection earn the saves; seven short cuts of one number earn nothing. Fix: each post's `content/research/<slug>/social.md` holds one launch package (card, launch thread, link reply, long post for X Premium, X Article title and host post, two follow-ups a week apart, Substack Note), checked by `npm run social:check`, which now also rejects question-only posts and lab-notebook openers.

## Profile & packaging rules

- **Bio:** Aditya's own ("I like to build stuff, and yap about it / SWE • Architecture • AI Eng • Philosophy"). He restored it on 2026-12-07 after rejecting a positioning rewrite; the factory never edits the profile.
- **Visual identity:** Every X post and X Article cover carries a 2x retina PNG (`1200x675`, rendered via `scripts/factory/render-card-png.mjs`) in `#30302E` charcoal, `#FAF9F5` ivory, and `#D97757` clay (the site palette in `docs/blog/style.md`) with `@0xadityaa` + `0xadityaa.dev` attribution and zero full-title text repeated inside the graphic.
- **Frontmatter `socialTitle`:** Blog posts keep crisp 3–5 word site titles (`docs/blog/style.md`) while an optional `socialTitle` field provides high-CTR packaging for `dev.to` (`scripts/crosspost.mjs`), Substack, and X Articles.

## Reply voice

Replies sound like Aditya typing between builds, not a memo (his call, 2026-12-07): casual and sharp, one thought, usually under 160 characters and never over 200 (hard ceiling 40 words), lowercase starts and contractions welcome, agreement alone is a skip. Every reply carries exactly one of: a mechanism, a measured number with its condition, a counterexample or failure mode, or a named free artifact; a question back earns the author's reply but never opens one. No plugs for his posts, no links except a single link to a named free artifact, no "I'd want", "worth noting", "same lesson", "quietly", exclamation marks or emoji. When there is nothing sharp to add, the factory skips the post. The prompt with examples is `buildReplyPrompt` in `scripts/factory/orchestrate-cycle.mjs`; `npm run social:check` rejects memo-style replies and bare-link replies.

## Revenue target ($1,000 CAD/mo), X first

X monetization comes first (Aditya, 2026-12-07). X Premium is active since 2026-12-07.

1. **X Original Content Rewards.** X closed the old Creator Revenue Sharing program in 2026 and replaced it with Original Content Rewards, applied for in Creator Studio. Third-party summaries agree on an active Premium subscription, at least **500 verified followers**, and a 90-day window of verified impressions, with a stricter originality review; the exact impression bar is reported inconsistently, so read it from Creator Studio before planning around a number. The account is at 33 followers, so the gate to work towards is verified followers, and the levers are the two that earn them: one long, saveable launch per post (X Article plus thread, `scripts/factory/launch-posts.mjs`) and specific replies under larger accounts in the same niche.
2. **Substack paid tier** (about USD 8/month): roughly 111 paid subscribers reach CAD 1,000 on their own, about 3,000 free subscribers at 3.5% conversion. Month 12 to 18 is the base case (`docs/research/x-growth-2026-12.md`).
3. **Sponsorships** are a bonus until the list passes about 5,000: a slot at 3,000 subscribers is worth roughly CAD 55 to 111.

Track weekly: followers and verified followers, verified impressions over the trailing 90 days, bookmarks per 1,000 views on launches, and Substack subscribers. Check eligibility in Creator Studio at 500 verified followers.

## 24/7 Serverless Autonomous Loop

- **Multi-Provider Factory (`.github/workflows/pipeline.yml`):**
  1. `scripts/factory/radar.mjs` scans the 35-account Blue-verified-weighted watchlist in `content/analytics/vip-watchlist.json` (plus `author_verified` and builder-tier boosts from `enrichWithFxTwitter`), niche search outliers (`V/F > 15x`, `Bm/L > 1.3`), HN, ArXiv, and optional Grok (`XAI_API_KEY`).
  2. **Claude Pro / Gemini Pro / OpenCode Go (`scripts/factory/cli-llm.mjs`)** use 3-way bidirectional fallbacks (`claude <-> gemini <-> opencode`, plus `runCliJson` fallback on non-JSON quota banners) so no step stalls on a 5-hour quota window.
  3. **Node Publisher & Safety Gates** validate via `npm run social:check`, upload PNG media, schedule Typefully `x` / `x_article` / `substack` slots, and send rate-capped VIP replies (`scripts/factory/x-client.mjs`).
- **Self-Evolution (evening Pipeline run):** Daily `scripts/factory/evolve.mjs` updates `content/analytics/ledger.json`, recalculates `strategy-weights.json` by `Bookmarks/View` and `Bookmarks/Likes`, queues 5 fresh variations for any `>=3x` outlier (`outlier-queue.json`), and queues 60-day winner reruns.

### Launch sequence

`scripts/factory/launch-posts.mjs` runs first in every Content Factory run. For each post published within the last 2 days or the next 8, with a new-format `content/research/<slug>/social.md`, it schedules one launch in Typefully (tag `factory-launch`, title `launch / <slug> / <piece>`). Times are Toronto, counted from the publish day D0; a slot already in the past is skipped and logged.

| When | Piece |
| --- | --- |
| D0 12:00 | X Article: the blog body converted for X (math as plain text, tables as bullets, figures as uploaded PNGs), card PNG as the cover |
| D0 17:00 | Launch thread with the card on post 1, the link reply last, and the Substack Note |
| D0+2 09:30 | Long post, one X post |
| D0+7 19:00 | Follow-up 1 |
| D0+14 19:00 | Follow-up 2 |

Every X payload passes `validateSocialPayload` first; a piece that fails is skipped and the errors are recorded. `content/analytics/launches.json` keeps the draft ids, scheduled times and skipped pieces per slug, so a piece is never scheduled twice. To redo a skipped piece, delete its entry there. Pieces skipped for an API error retry on the next run. Preview with `node scripts/factory/launch-posts.mjs --dry-run [--slug <slug>] [--dump-dir <dir>]`.

The launcher runs before `orchestrate-cycle.mjs`, and `nextOptimalSlot` keeps 4.5 hours from every scheduled draft, so launches booked days ahead reserve their slots: D0 is closed to factory posts (09:12, 14:12 and 19:12 are all within 4.5 hours of 12:00 or 17:00), and 09:12 is closed on D0+2, D0+7 and D0+14.

### Daily cadence & formats

Every Toronto day centers on **one focus topic and live post** chosen by `content/analytics/daily-plan.json` (generated nightly by `scripts/factory/review-day.mjs`, or deterministically via `scripts/factory/daily-plan.mjs`).

- **Schedule:** `.github/workflows/pipeline.yml` runs four times a day at `07:30`, `11:30`, `15:30` and `19:30` EST (the Tuesday pillar post is part of the first). Each run schedules at most one planned factory post (keeping >= 2h spacing from launches and other drafts), drafts (never sends) up to 4 outbound VIP replies for human approval, and runs `scripts/factory/engage.mjs` to answer mentions and thread replies.
- **Format mix:** factory posts rotate across `short` (<= 280 weighted X chars), `long` (700 to 1,500 chars on X Premium), `thread` (3 to 7 posts), `carousel` (1 to 3 tight lines with 2 to 4 rendered PNG figures/cards), `quote`, and `article` (X Article, capped at 1 extra per week outside launches). One factory original ships per day, alternating the text (`short`/`long`) and visual (`carousel`/`thread`) families by date. Every launch thread carries a numbered 1/2/3 mechanism list built from the post's measured numbers, and every pillar reuses its fixed series grammar (recorded as `series` on the ledger item). Substack Notes ship once daily (when no launch thread already carries one) as either text-only `note` or single-image `note_image`. Teaser-only openers with the payload in the link reply are rejected: the number, mechanism, or question lives in `posts[0]`.
- **Hard ceilings:** at most 1 factory X post/day, 6 outbound reply drafts/day (approval-gated, see below), and 15 reply-backs/day (`engage.mjs`, max 5/run and max 2/conversation/day; pure thanks acknowledgements receive a like). Substack Notes schedule automatically via Typefully, while full Substack issues and Substack comment replies stay manual because Substack has no publishing or comments API.
- **Nightly review & evolution:** the `19:30` EST Pipeline run does it (`docs/review-loop.md`), syncing recent bookmarks (`x-bookmarks` signal only), refreshing FxTwitter metrics, updating topic/hook/format weights (<= +-15%/day in `[0.5, 2.5]`, taste-profile nudges included), and writing the next day's plan.

### Approval-gated outbound replies (2026-12-07)

Automated reply volume got the X session temporarily locked in December 2026, and the follow research confirmed replies should be written or approved by a person. Outbound VIP replies are now **drafted, never auto-sent**: `orchestrate-cycle.mjs` records them as `reply_draft` ledger items (6/day cap). Each morning the digest lists pending drafts with short codes; Aditya approves by code and `scripts/factory/approve-queue.mjs --approve <code...>` schedules them as Typefully replies (`reply_to_url`) at staggered Toronto slots through the day, re-validating each one first. Inbound reply-backs (`engage.mjs`, answering people talking to him) stay live.

### Cross-platform reply sweep (2x daily)

A twice-daily Pipeline sweep (11:30 + 19:30 EST) answers readers on all three platforms while respecting what each platform's API allows:

- **X:** fully automated both ways (`engage.mjs` reply-backs every factory cycle; outbound VIP replies via the approval queue above).
- **dev.to:** `engage-devto.mjs` reads article comment trees through the public API and drafts tone replies (`devto_reply_draft`). dev.to's key API returns 404 on comment writes, so posting stays a manual one-click paste on the comment URL; the next sweep re-checks on-site state, so pasted replies leave the queue automatically.
- **Substack:** `substack-watch.mjs` polls the public reader feed and recent Note pages for comment counts and drafts replies (`substack_reply_draft`). Substack exposes no write API at all (session cookies only, which CI must not hold), so posting stays manual here too, with the same re-check loop.

`approve-queue.mjs --list` shows all three queues every morning; only X drafts can be scheduled from chat. The radar scores reply-worthiness (thread velocity, questions, evidence overlap, 12h age cap) instead of parent virality, so the drafts queue only fills with answerable threads.
