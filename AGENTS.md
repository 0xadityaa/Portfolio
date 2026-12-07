# Portfolio

Aditya Negandhi's personal site and blog, live at https://www.0xadityaa.dev. Next.js App Router on Vercel. `main` is production: every merge deploys.

`0xadityaa/Portfolio` (this repository) is meant to be private, but is **public from 2026-12-07 until January 2027**. It holds the site source, scheduling scripts, analytics ledger, and autonomous publishing workflows. All published blog posts, research notes, runnable benchmark scripts, and figures are mirrored automatically to the **public** repository `0xadityaa/blogs` (`DATA.blogsRepo`). Content is Markdown in the repo, review happens in pull requests, scheduling and syndication run in GitHub Actions. There is no CMS and no database.

## Working here

- Install with `npm install --force` (the React 19 peer ranges need it; Vercel does the same).
- Before opening a pull request, run `npm run posts:check && npm run social:check && npm run typecheck && npm run build`. The Vercel build runs them on every PR; there is no CI workflow.
- Keep all public links to articles, research notes, raw data, and runnable code pointed at `0xadityaa/blogs` (`DATA.blogsRepo`), never `0xadityaa/Portfolio`, which goes private again. Run `npm run blogs:sync -- --dry-run` (or `--push`) to preview or mirror to `0xadityaa/blogs`; the `Pipeline` workflow syncs it twice a day.
- Work on a branch and open a pull request. Merging is Aditya's call: a merge is a production deploy. Blog posts are the exception: a post's pull request carries a `Publish: YYYY-MM-DD HH:MM` line (Toronto time) and the `Pipeline` workflow merges it up to 15 hours ahead, and the site shows it at that time, with no human step. Aditya stops one by labelling the pull request `hold` the day before. A post pull request that touches anything outside the post still needs him.
- Secrets live in GitHub Actions secrets and Vercel env vars. Refer to them by name only.

## GitHub Actions budget

`.github/workflows/pipeline.yml` is the only scheduled workflow: four runs a day, one job each. Add automation as a step there. Never add a workflow or trigger that starts a run per push, pull request, comment or external event: private repositories share 2,000 minutes a month and every job bills at least one.

## Where things are

- `src/data/resume.tsx`: everything about Aditya shown on the site (bio, jobs, projects, stack). Edit facts here, not in page components. Add only facts he has given you.
- `content/blog/<slug>.md`: blog posts. The file name is the URL.
- `content/research/<slug>.md`: the research note behind each post.
- `src/lib/markdown-pages.ts`: the Markdown twin of every page, served at `<url>.md` for agents. When a page gains or loses content, update its twin in the same change.
- `scripts/crosspost.mjs` and `scripts/platforms/`: syndication to dev.to, Medium, Substack.
- `scripts/sync-public-blogs.mjs`: public mirror into `0xadityaa/blogs` (`npm run blogs:sync`).
- `scripts/factory/export-substack-pack.mjs` and `content/substack/`: Substack newsletter issues and 1200px PNG figures (`npm run substack:pack`).

## Read before you start

- Writing, editing, or scheduling a blog post: `docs/blog/workflow.md`. It is the process, with the approval gates.
- Researching a post, or picking topics: `docs/blog/research.md`.
- Any prose that will be published under Aditya's name: `docs/blog/style.md`.
- Why the writing rules and the publish slot are what they are: `docs/research/`.
- Cross-posting, secrets, adding a platform, or a failed Pipeline run: `docs/publishing.md`.
- Content strategy, X/Substack packaging, autonomous 24/7 loop, and writing revenue targets: `docs/content-strategy.md`.
- Drafting or scheduling social posts (X, Substack Notes) through Typefully: the `typefully` skill in `.claude/skills/typefully/`, `scripts/factory/`, and `npm run social:check`.
- Adding a chart or diagram to a post (animated SVG figures): `docs/visuals.md`.
- Changing how the site looks or renders: `docs/site.md` for the design rules and the performance budget.
- Reproducing this look and voice on another product, or handing the design to another agent: `docs/design-system.md`. It is self-contained: tokens, type, components, artwork, motion, voice, and what Aditya rejected.
