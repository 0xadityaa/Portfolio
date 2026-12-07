# Publishing and syndication

The site is the original; every other platform gets a copy with its canonical link pointing home. Public Markdown articles, research notes, benchmark code, and SVG figures are also mirrored to public `https://github.com/0xadityaa/blogs` while `0xadityaa/Portfolio` remains private.

| Where | How | Needs |
| --- | --- | --- |
| Site, `/rss.xml`, `/llms.txt`, `<url>.md` | Automatic within 10 minutes of `publishedAt` | Nothing |
| dev.to | `Cross-post` action, API | `DEVTO_API_KEY` secret (set) |
| Medium | Manual: "Import a story" link in the checklist | A Medium account |
| Substack | Manual, from the checklist | A Substack publication |
| Hacker News | Manual and selective: prefilled submit link in the checklist | An HN account |
| X, Substack Notes | Typefully drafts, cut from the post (see "Social posts") | `typefully` skill, API key |

Why three of these are manual, with sources, is in `docs/research/distribution.md`. In short: Medium archived its API and issues no new tokens, and its rules forbid scripted access to the website; Substack has no publishing API; Hacker News has a read-only API and asks people to submit by hand. Each of these is a deliberate stop, so route around them only with a supported API.

The channels that matter for now are X, Medium and Substack. LinkedIn is deliberately off the plan; Bluesky and Mastodon have free APIs if that changes.

## Social posts (Typefully)

Short-form posts on X, X Articles, and Substack Notes go through Typefully (`364514`, `@0xadityaa`), governed by `docs/content-strategy.md` and enforced by `npm run social:check` (`scripts/check-social.mjs`).

- Automated pipeline: `.github/workflows/content-factory.yml` + `workers/content-pulse/` run autonomously across Claude Pro, Gemini Pro, OpenCode Go, and X/Grok radar (`scripts/factory/`), scheduling into non-colliding Toronto slots (`09:00`, `14:00`, `19:00`).
- `docs/blog/style.md` applies: every post carries a real measurement, table, chart PNG (`scripts/factory/render-card-png.mjs`), or diff. No engagement bait, no em/en dashes, no emoji, and no link in `posts[0]` (put source links in follow-up replies or inside the X Article).
- What to cut from: 2026+ measured posts and live niche outliers. Older 2024–early-2025 explainers stay on the site.
- Weekly pillar shape: canonical blog post (`0xadityaa.dev`) + `dev.to` (`socialTitle` when present) + standalone X Article (`x_article`) + quote/bookmark cuts + Substack newsletter issue (`npm run substack:pack` into `content/substack/`) + Substack Note.
- Public `0xadityaa/blogs` mirror: `scripts/sync-public-blogs.mjs` (`npm run blogs:sync`) and `.github/workflows/sync-blogs.yml` sync non-draft `content/blog/*.md` (with private `crosspost_issue` stripped), `content/research/**` (excluding internal `social.md`), `public/images/blog/**`, and a generated live `README.md` index into `0xadityaa/blogs` using the `BLOGS_DEPLOY_KEY` write deploy key on every merge to `main` and daily at `14:18 UTC`.
- `GITHUB_DISPATCH_TOKEN` used by `workers/content-pulse/` must be a fine-grained PAT with `Actions` and `Contents` write on the private `0xadityaa/Portfolio` repository.
- Typefully Creator plan is active; check `social-sets:get` for `publishing_quota` if scaling frequency.

The key: generate one at https://typefully.com/?settings=api and run `.claude/skills/typefully/scripts/typefully.js setup`, choosing the global location so the key lands in `~/.config/typefully/`, outside the repo. `.typefully/` is gitignored in case the local option is picked. For GitHub Actions later: `gh secret set TYPEFULLY_API_KEY`.

## How the Cross-post action decides

`scripts/crosspost.mjs` runs hourly, at seven past. A post is due on a platform when it is not a draft, its `publishedAt` has passed, it returns 200 on the site, it was published on or after `CROSSPOST_SINCE` (default 2026-10-01, so the older archive is left alone), and its frontmatter has no URL for that platform.

After publishing it writes the URL into the post's frontmatter and commits to `main`. That field is the record: a platform with a URL is never posted to again. Platforms that cannot be automated go into one issue per run, labelled `crosspost`, with the exact steps for each post; `crosspost_issue` in the frontmatter stops it being opened twice.

A backlog drains slowly on purpose: at most `CROSSPOST_MAX` API publishes per run (default 1), oldest post first, and a platform that answers with an error is left alone until the next run. dev.to rate-limits after two posts in quick succession, so twelve posts take about three hours.

**Site-only posts.** Put `syndicate: false` in a post's frontmatter and the Cross-post action ignores it completely: nothing to dev.to, no Medium, Substack or Hacker News lines, no `crosspost` issue, and `update-devto.mjs` skips it too. The post still appears on the site, in `/rss.xml`, in `/llms.txt` and at `<url>.md`. Use it for writing that does not belong on tech channels, such as the philosophy posts (tag `philosophy`, which also gives the post its own "Philosophy" filter on `/blog`). Social posts for those go through Typefully by hand, and a Substack issue is pasted in manually.

To try it safely: Actions, Cross-post, Run workflow, leave "dry run" ticked. Locally: `npm run crosspost -- --dry-run`.

`CROSSPOST_SINCE` and `CROSSPOST_MAX` are repository variables (Settings, Secrets and variables, Actions, Variables). `CROSSPOST_SINCE` is set to 2024-01-01 so the whole archive is syndicated. To keep one post off a platform, put any placeholder in its field, for example `devto_url: skip`.

## When posts go out

The time is the `Publish:` line in the post's pull request, merged automatically by the Auto-publish action (`docs/blog/workflow.md`, stage 4); `/publish <date>` on the pull request does the same by hand. With no date it takes the default slot, Tuesday 09:00 Toronto time, defined in `scripts/lib/schedule.mjs`. The evidence for that slot is weak and says so; revisit it against the site's own analytics after a dozen posts.

## After rewriting a published post

The Cross-post action only publishes; it never edits a copy that already exists. When a post that has a `devto_url` changes, run the **Update dev.to copies** workflow by hand (`gh workflow run update-devto.yml -f dry_run=false`). It pushes the current title, summary, tags and body to each existing dev.to article. Medium and Substack copies are edited by hand.

A post with `draft: true` is unpublished on dev.to the next time update-devto runs, and published again when `draft` is removed.

## The GitHub profile README

The "Writing" list on github.com/0xadityaa is rewritten from `/rss.xml` by a workflow in the profile repository (`0xadityaa/0xadityaa`, `.github/workflows/latest-posts.yml`). It runs hourly, so a new post shows up there within the hour with nothing to configure.

A workflow in this repository cannot write to another repository with its built-in token. To refresh the profile the moment a post is cross-posted, add a `PROFILE_REPO_TOKEN` secret here: a fine-grained personal access token limited to the `0xadityaa/0xadityaa` repository with "Contents: read and write". The Cross-post action then triggers the profile workflow directly.

## Secrets

Set with the GitHub CLI so the value never lands in a file or a chat:

```bash
gh secret set DEVTO_API_KEY
```

- **`DEVTO_API_KEY`**: dev.to, Settings, Extensions, "DEV Community API Keys", generate.
- **`MEDIUM_INTEGRATION_TOKEN`**: only if the account already holds a token from before Medium stopped issuing them. With it set, Medium publishes by API; without it, Medium stays in the checklist.
- **`CLAUDE_CODE_OAUTH_TOKEN`**: lets `@claude` work in issues and pull requests, and powers stage 2 research in `.github/workflows/content-factory.yml`.
- **`TYPEFULLY_API_KEY`**: Typefully v2 API token for autonomous draft/media scheduling on `@0xadityaa`.
- **`X_AUTH_TOKEN`** & **`X_CT0`**: logged-in X session cookies used by `scripts/factory/` radar, paced VIP replies, and metrics collection.
- **`GEMINI_OAUTH_CREDS_JSON`** & **`OPENCODE_AUTH_JSON`**: OAuth/API configs for Gemini Pro and OpenCode Go CLIs inside GitHub Actions.
- **`XAI_API_KEY`** *(optional)*: enables Grok API trend ranking inside `scripts/factory/radar.mjs`.
- **`BLOGS_DEPLOY_KEY`**: ed25519 SSH write deploy key scoped to `0xadityaa/blogs` so `.github/workflows/sync-blogs.yml` pushes public post/artifact updates from private `0xadityaa/Portfolio`.
- **`GITHUB_TOKEN`** (Vercel env var, already set): GitHub stats and the repo list on the site.

## When a run fails

The run log names the platform and prints its response. A failed platform is retried on the next run; the ones that succeeded are already recorded and are skipped.

- 401 or 403: the secret is wrong or expired. Regenerate and set it again.
- 429 from dev.to: rate limited. Expected while a backlog drains; the run still passes and the post goes out on a later run.
- 422 from dev.to: usually a duplicate title or canonical URL, meaning the article exists. Find it on dev.to and add its URL to the frontmatter by hand.
- The post is "not live on the site yet": the page has not re-rendered. It resolves itself within 10 minutes.

## Adding a platform

1. Add `scripts/platforms/<name>.mjs` exporting `{ name, field, secret, publish(post, secret) }`. `publish` returns the public URL and sets the canonical link to `post.url`. For a platform with no API, export `{ name, field, manual(post) }` and it joins the checklist.
2. List it in `scripts/platforms/index.mjs`.
3. Pass its secret through in `.github/workflows/crosspost.yml` and document it above.
4. Dry-run before merging.
