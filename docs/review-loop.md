# Nightly Review Loop

Automated end-of-day analytics, bookmark classification, weight evolution, and next-day planning for `@0xadityaa`. Implemented in `scripts/factory/review-day.mjs` and run nightly after `scripts/factory/evolve.mjs` by the evening run of `.github/workflows/pipeline.yml`.

## Schedule

- **Pipeline:** the evening run of the single scheduled `.github/workflows/pipeline.yml` (4 runs/day, one job each) runs `evolve.mjs` then `review-day.mjs` as its `review` task.
- **Manual trigger:** GitHub Actions `workflow_dispatch` with optional `dry_run` flag (`true` prints the report and tomorrow's plan without committing or modifying files).

## Inputs & Signal Sources

1. **Typefully (`status=published`) & `content/analytics/ledger.json`:** Matches all X posts, launch pieces, outbound replies, and `reply_back` items published on the target Toronto calendar date.
2. **FxTwitter (`enrichWithFxTwitter`):** Refreshes views, likes, replies, retweets, and bookmarks sequentially (`320ms` spacing, zero X session cookie calls).
3. **Account snapshot:** One `getUserSafe(x, "0xadityaa")` call records current followers, following, statuses, and `is_blue_verified` (progress toward the `500` verified follower gate for X Original Content Rewards).
4. **Bookmark signals (`x-bookmarks`):** Clones/runs pinned `pxnz3r/x-mcp` (`5bdd24148590e726d2c2e753815864eb5ab57070`) sequentially before review (`sync --pages 2` + `list --json --limit 40`), classifies new saves into `content/analytics/bookmarks-seen.json` by format, hook style, topic, and author, and feeds aggregate priors (never copying bookmark copy or external numbers) into the review prompt.
5. **Taste profile (`content/analytics/taste-profile.json`):** a 14-day EMA of what Aditya saves (topics, formats, hooks, top authors) with a confidence weight. It proposes small bounded weight nudges; the ledger's own post metrics keep veto power (see Taste loop).

## Outputs

- `content/analytics/daily-plan.json`: Tomorrow's plan (`version: 1`, `generatedBy: "review-day"`) selecting one focus post/topic, one factory post (text/visual families rotate by date), optional daily Substack Note (`note` or `note_image`), reply budgets, `vip_focus`, and review lessons.
- `content/analytics/taste-profile.json`: Rolling taste shares plus the bounded deltas applied each night.
- `content/analytics/reviews/YYYY-MM-DD.md` & `YYYY-MM-DD.json`: Daily markdown summary and structured stats.
- `content/analytics/reviews/week-YYYY-Www.md` & `bookmarks-YYYY-Www.md`: Written every Sunday rolling up 7-day performance and bookmarked format/hook trends.

## Guardrails & Deterministic Fallback

- **Weight bounds:** Every weight in `topic_weights`, `hook_weights`, and `format_weights` can move at most `+-15%` per Toronto day from `day_start` and stays clamped inside `[0.5, 2.5]`. New keys cannot be invented by the model. Taste deltas compose inside the same clamp, so the combined ledger+taste move never exceeds `+-15%`/day.
- **Hard ceilings:** `daily-plan.json` is sanitized to 1 factory post/day, hours `7..21` Toronto, >= 2h spacing around launches, <= 6 outbound reply drafts/day (human-approval-gated, never auto-sent), and <= 15 reply-backs/day.
- **Launch override:** If tomorrow is a blog launch day (`publishedAt`) or scheduled relaunch (`content/analytics/relaunch-queue.json`), `focus.slug` is forced to that live post. Future unpublished drafts are never selected.
- **Fallback:** Nightly review calls `runCliJson("claude", ...)` via `scripts/factory/cli-llm.mjs`, falling back automatically across `claude -> gemini -> opencode` if a CLI hits a 5-hour quota window or returns non-JSON text. `.github/workflows/pipeline.yml` installs all three CLIs and hydrates Gemini/OpenCode credentials so fallback runs succeed in Actions too. If all three CLIs fail (`REVIEW_STUB_LLM=fail|junk`), `review-day.mjs` writes a deterministic fallback plan via `defaultPlan` (`scripts/factory/daily-plan.mjs`) so the next day's factory never stalls.

## Taste loop

Consumption is a signal, not just output. `scripts/factory/taste.mjs` (pure functions) rolls each night's classified bookmarks into `taste-profile.json` (EMA, `alpha 0.3`, 14-day window) and proposes absolute weight targets for keys with real taste share only. Proposals are scaled by confidence (`classified items / 10`, capped at 1), halved where the ledger has pushed the key below `1.0`, and capped at `+-0.05` per key per day before `applyWeightChanges()` binds them to the `+-15%` anchor clamp. Absence of bookmarks is never dislike: keys with no taste share are untouched, and no new keys are ever created. Likes, follows-diff, and VIP-boost follow-ups land behind the same guards.

## Manual Override

Edit `content/analytics/daily-plan.json` directly on `main` for tomorrow's Toronto date (`YYYY-MM-DD`). Both `scripts/factory/orchestrate-cycle.mjs` and `scripts/factory/engage.mjs` read `daily-plan.json` (passing it through `normalizePlan` ceiling checks) whenever its `date` matches today's Toronto date.
