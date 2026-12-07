## Card
Two boxes on #30302E. Left, "folder filter: 0 notes" in #D97757 under a wall labelled chatgpt.com. Right, "view + ranking weight: 1 note" in #FAF9F5. Reuse public/images/blog/wall-vs-weight.svg if it fits.

## Launch thread
If your AI memory files notes by where they were written, a question from anywhere else comes back empty. I saved a note about a Stripe migration in a coding agent, asked about it in ChatGPT, and my search returned zero notes. The note was in the database.

[image: card]
---
The cause was a folder filter. It ran as a WHERE clause before ranking, so the note never reached the ranker, and no embedding model or reranker could have rescued it.
---
The fix was to drop the walls. Notes live in one space, every search looks across all of it, and "where it was written" became a ranking weight instead of a gate. Asking from the same repo boosts a note, and asking from elsewhere still finds it when it is the right answer.
---
A word makes a promise too. Remove a note from a folder and you expect it gone from somewhere, but a saved view only filters. So I renamed folders to views everywhere in the UI.
---
Rule: a folder is a bet on where you will look, made at save time. Decide at read time when you can, and keep write-time context as a ranking hint.

## Link reply
The full Stripe example, the before and after diagram, and where folders are still the right answer: <BLOG_URL>

## Long post (for when X Premium is active)
A folder is a bet, made when you save something, on where you will look for it later. For AI memory that bet loses constantly.

My side project is a shared memory layer for AI tools. The first schema was the obvious one: every note goes into a folder, every search looks inside one folder. Then I made saving automatic and inferred the folder from where you were, the git repo in a coding agent or the website in a browser chat.

The failure was the first thing the product is supposed to do:
→ In Claude Code, inside acme/payments, I mention we are migrating off Stripe Checkout
→ Later, in ChatGPT, I ask about the migration plan
→ Search looks inside the chatgpt.com folder and returns zero notes

The note was in the database. The folder filter ran before ranking, so nothing downstream could save it.

The fix: one space, search across all of it, and origin demoted from a filter to a ranking weight. I renamed folders to views, since a view filters and never contains.

This is a trade. Without folders shrinking the haystack, your relevance cutoff has to be good, and a ranking weight is not a security boundary. If Client A's context must never reach Client B, use separate workspaces.

## X Article
Title: Why AI Memory Should Not Use Folders
Host post: If your memory feature files notes by repo or app, a question from anywhere else can miss a note that is sitting in the database.
This is the folder wall I built, the zero-result Stripe example and the fix.

## Follow-ups
1. (+7 days) "Then isolation breaks." It does if you need it. A ranking weight is not a wall, so for strict separation between clients use separate workspaces or accounts. Folders are also still right for source files, photos and receipts that a person browses by hand.
2. (+14 days) The rule I use now: decide at read time whenever you can, keep write-time context as a ranking hint instead of a gate, and if a word in your UI promises containment that your database does not enforce, change the word.

## Substack Note
Why doesn't Gmail have folders? It has labels: one email can wear three at once, or none, and peeling one off does not delete the message. I assumed that was a quirk of Google's UI until I built a side project and hit the problem labels exist to solve.

My AI memory app filed every note by the repo or website where it was written. I mentioned a Stripe migration inside a coding agent, asked about it later in ChatGPT, and search returned zero notes. The folder filter ran before ranking, so the note never reached it.

The fix was to search everything and demote origin to a ranking weight. The post covers the renaming, the trade I made and where folders are still right: <BLOG_URL>
