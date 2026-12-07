# Site design and performance

## Design rules

Warm charcoal and clay, in the spirit of Claude's dark interface, with custom-drawn artwork in place of stock imagery. Changes extend this; they do not restyle it. The portable version of these rules, with every token value and the list of what Aditya rejected, is `docs/design-system.md`.

- Three pages: home, projects, blog. Posts and project write-ups hang off the last two. A new top-level page needs Aditya's say-so.
- Dark only: warm charcoal background, ivory ink. Every colour is a token in `src/app/globals.css`; use them through Tailwind (`bg-card`, `text-muted-foreground`, `text-brand`), never raw hex.
- One accent, clay (`brand`): link underlines, the avatar background, the current job on the timeline. Not for large fills.
- Headings are Newsreader (`font-serif`, medium weight). Body is 15px DM Sans. Dates, labels and chips are DM Mono (`.meta`, `.chip`).
- Radius: cards `rounded-2xl`, buttons and thumbnails `rounded-lg`, chips `rounded-md`.
- A title stands alone: no kicker, number or label above it. Dates and other metadata go below.
- Artwork is code, not image files:
  - `PostCover`: a pattern generated from a seed on a tinted background. Every post gets one automatically from its slug.
  - `HeroArt`: the home page illustration, an isometric Rubik's cube that scrambles and then slowly solves itself. A client component; it stops off screen and for reduced motion.
  - `Signature`: his signature under every post, drawn stroke by stroke in pen order the first time it scrolls into view. The strokes are in `src/lib/signature-strokes.ts`, traced from his signature image.
  - `ProjectArt`: one line drawing per project, keyed by repo name. A new featured project needs a drawing added there (it falls back to a generated pattern).
  Draw in ink (`stroke-foreground`) on a `--tint-N` background, 2.5px round strokes, no gradients.
- Screenshots appear only on a project's own page.
- Technologies and social links are shown as logos (`TechList`, `src/lib/tech-icons.ts`, files in `public/icons`). Every technology named in `src/data/resume.tsx` has a logo: svgl first, Simple Icons (`si-*`) where svgl has none, and a hand-drawn `glyph-*` for concepts that are not brands. Adding a technology means adding its logo and map entry in the same change.
- Copy is casual and a little cheeky, first person, like Aditya talking to a friend who codes. Jokes never replace the fact: every line still says what the thing is. Commas and periods where an em dash would go, and no emoji in the interface.

## What goes where

The home page is the whole introduction, in this order: hero and bio, what he is building (`DATA.building`, one product at a time, with its own artwork), latest writing, selected projects, experience and education on one timeline beside the stack, then a bare row of social icons (no heading, no email button). Hobbies do not get a section. There is no about page; `/about` redirects home.

Individual blog post pages (`/blog/[slug]`) render as pure Server Components and include `<Signature />`, a static subscribe card linking Substack (`DATA.contact.social.Substack.url`) and `/rss.xml`, and a link to the post's Markdown source on public `0xadityaa/blogs` (`DATA.blogsRepo`, since `0xadityaa/Portfolio` is private). Footer source links also point to `DATA.blogsRepo`, and `src/lib/markdown-pages.ts` mirrors both links in `.md` twins.

## Performance budget

Every page is rendered to HTML on the server and served from Vercel's CDN, refreshed every 10 minutes (`revalidate = 600`) so a scheduled post appears on time. Keep it that way:

- A page stays a Server Component. `"use client"` is for a leaf that needs state or a browser API (the filters, the hero cube, the signature, copy buttons).
- Reading `cookies()`, `headers()`, or `searchParams` in a page makes it render per request and breaks the budget. Filter on the client instead.
- Animation is CSS (`.fade-in`) and stops for reduced motion. The site ships no animation library.
- Images go through `next/image` with real `sizes`. Only the first screen gets `priority`.
- Budget: HTML response under 200ms from the CDN, Lighthouse accessibility and SEO at 100. Check with `curl -w '%{time_starttransfer}\n' -o /dev/null -s <url>` after a deploy.

## Markdown mode

Agents can read any page as Markdown: `<url>.md`, `/index.md` for the home page, or the page URL with `Accept: text/markdown`. `/llms.txt` is the index and `/llms-full.txt` is the whole site. The twins are built in `src/lib/markdown-pages.ts` and routed by the rewrites in `next.config.mjs`. A new page type needs a twin, an entry in `markdownPagePaths`, and a line in `/llms.txt`.
