# Content strategy

How Aditya's writing gets read, packaged, distributed, and monetized across `0xadityaa.dev`, X, Substack, and dev.to. `docs/blog/workflow.md` covers how a blog essay is drafted; this document governs the autonomous 24/7 distribution and revenue loop around it.

## Baseline (2026-12-06)

- **X (`@0xadityaa`):** 33 followers, 108 following, 133 posts, `is_blue_verified: false`.
- **Published social output (Nov 16 – Dec 5):** 38 Typefully-posted tweets produced 1,054 total views (mean 27.7, median 20.5, min 8, max 178), 57 likes, 0 retweets, and 0 bookmarks.
- **Triage completed:** All 120 stale pre-scheduled drafts (`needs-review`) were paused back to `draft` (`paused-pre-factory`), and all 17 open `Post:` PRs (`#135`–`#165`) were labelled `hold` so we relaunch cleanly at one pillar per week with X Articles.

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

## Pure Writing Revenue Target ($1,000 CAD/mo)

Monetization comes strictly from writing and publishing across X and Substack (no SaaS dependency):

1. **Substack Paid Tier + Founding Memberships:** Paid deep-dive tier (~$8–$10 USD/mo = ~$11–$14 CAD) offering weekly reproducible benchmark repos, prompt-eval suites, and agent architecture teardowns.
2. **Newsletter & X Thread Dev-Tool Sponsorships:** Dedicated weekly issue + X Article/thread sponsor slots ($150–$350 CAD/slot once Substack reaches 500–1,000+ targeted AI engineers).
3. **X Original Content Rewards & Creator Subscriptions:** Requires X Premium (`is_blue_verified: true`) and 500k verified impressions per 90 days; original X Articles and high-bookmark threads drive verified impressions while VIP replies feed follower discovery.

## 24/7 Serverless Autonomous Loop

- **Edge Pulse (`workers/content-pulse/`):** Cloudflare Worker cron (`*/30 * * * *`) watches HN/ArXiv AI breakouts and dispatches `content-factory-pulse` to GitHub Actions.
- **Multi-Provider Factory (`.github/workflows/content-factory.yml`):**
  1. `scripts/factory/radar.mjs` scans X VIPs, niche search outliers (`V/F > 15x`, `Bm/L > 1.3`), HN, ArXiv, and optional Grok (`XAI_API_KEY`).
  2. **Claude Pro (`claude -p`)** verifies numbers against `content/blog/` & `content/research/` (`evidence-index.mjs`).
  3. **Gemini Pro (`gemini -p` with Claude fallback)** packages titles, 3-line reader-stake hooks, X/Substack copy, and PNG data cards.
  4. **OpenCode Go + Node Publisher** validates via `npm run social:check`, uploads PNG media, schedules Typefully `x` / `x_article` / `substack` slots, and sends rate-capped VIP replies (`scripts/factory/x-client.mjs`).
- **Self-Evolution (`.github/workflows/content-evolve.yml`):** Daily `scripts/factory/evolve.mjs` updates `content/analytics/ledger.json`, recalculates `strategy-weights.json` by `Bookmarks/View` and `Bookmarks/Likes`, queues 5 fresh variations for any `>=3x` outlier (`outlier-queue.json`), and queues 60-day winner reruns.

### Launch sequence

`scripts/factory/launch-posts.mjs` runs first in every Content Factory run. For each post published within the last 2 days or the next 8, with a new-format `content/research/<slug>/social.md`, it schedules one launch in Typefully (tag `factory-launch`, title `launch / <slug> / <piece>`). Times are Toronto, counted from the publish day D0; a slot already in the past is skipped and logged.

| When | Piece |
| --- | --- |
| D0 12:00 | X Article: the blog body converted for X (math as plain text, tables as bullets, figures as uploaded PNGs), card PNG as the cover |
| D0 17:00 | Launch thread with the card on post 1, the link reply last, and the Substack Note |
| D0+2 09:30 | Long post, one X post |
| D0+7 09:30 | Follow-up 1 |
| D0+14 09:30 | Follow-up 2 |

Every X payload passes `validateSocialPayload` first; a piece that fails is skipped and the errors are recorded. `content/analytics/launches.json` keeps the draft ids, scheduled times and skipped pieces per slug, so a piece is never scheduled twice. To redo a skipped piece, delete its entry there. Pieces skipped for an API error retry on the next run. Preview with `node scripts/factory/launch-posts.mjs --dry-run [--slug <slug>] [--dump-dir <dir>]`.

The launcher runs before `orchestrate-cycle.mjs`, and `nextOptimalSlot` keeps 4.5 hours from every scheduled draft, so launches booked days ahead reserve their slots: D0 is closed to factory posts (09:12, 14:12 and 19:12 are all within 4.5 hours of 12:00 or 17:00), and 09:12 is closed on D0+2, D0+7 and D0+14.
