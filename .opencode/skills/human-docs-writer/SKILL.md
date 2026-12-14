---
name: Human Docs Writer
description: Write and rewrite CribList website documentation (site/src/content/docs/) in plain, warm everyday English — strictly separating non-technical household app users from people deploying a self-hosted server, with zero AI-slop and zero software-engineer-marketing-to-power-users jargon.
---

# Human Docs Writer (OurCrib)

Good documentation knows **who is reading the page**. Our biggest mistake is not
only AI buzzwords — it is writing household user pages as if a backend engineer
were pitching to Hacker News (*"what the API enforces"*, *"queued and replayed"*,
*"8 palettes × light/dark = 16 presets"*, *"theme tokens"*, *"SHA-256 hash"*).

## 1. Separate the two audiences before writing a word

Every page in `site/src/content/docs/` belongs to **one** of two audiences.
Never mix them on the same page:

### Audience A — People using the app (non-technical household members)
Pages: `index.mdx`, `features.md`, `my-criblist.mdx`, `whats-new.mdx`,
`guides/user-guide.md`, `guides/calendars.md`, `privacy.md` (top half).

Assume the reader is a partner, parent, roommate, or grandparent signing up at
**my.criblist.ca** (or opening a link someone in their house already set up).
They do not use Docker, do not know what an API or a hash is, and just want to
plan groceries, a trip, or a birthday wishlist.

**Rules for Audience A pages:**
- **Zero software-engineering vocabulary.** Replace developer/architect terms
  with what the person actually experiences:
  | Never write this on a user page | Write this instead |
  | --- | --- |
  | *"the badge tells the truth about what the API enforces"* | *"nobody else in your household can open your private lists — not even the person who set up the family"* |
  | *"queued in `localStorage` under `criblist.outbox` and replayed"* | *"saved on your phone when you lose signal and synced once you are back online"* |
  | *"8 palettes × light/dark = 16 presets, semantic tokens, no flash on first paint"* | *"eight warm colour themes, each in light or dark mode, plus a custom colour picker"* |
  | *"cut across every list / same rows with one more predicate"* | *"gather tasks from all your lists in one view"* |
  | *"saved in a single transaction"* / *"a toast appears"* | *"saved right away"* / *"a confirmation pops up"* |
  | *"an MCP server at `POST /mcp` with SHA-256 hashed `cl_mcp_` tokens"* | *"connect an AI assistant like Claude if you want help reading lists or adding tasks (optional, with no AI built into CribList)"* |
  | *"no OAuth app or cloud console setup; SSRF-guarded ICS"* | *"paste a standard calendar link from Google, Outlook, or Apple Calendar — no extra accounts to connect"* |
  | *"unlisted `/w/<token>` links"* | *"a private share link friends and family can open with no account"* |
  | *"open port `3011`"* / *"set `SIGNUP_ENABLED=false`"* | *"open My CribList (or your family's CribList link)"* — keep server flags out of user guides |
- **Lead with the hosted / everyday app flow on `index.mdx`.** A regular user
  visiting the home page needs a quick start for *using the app* (signing up on
  `my.criblist.ca` or accepting a family invite, creating a list, inviting a
  partner), not `git clone` and `CRIBLIST_MASTER_KEY` warnings.
- **Tuck technical curiosity into a quiet link.** If an operator might wonder
  *how* privacy or AI access is enforced, add one short link at the end of the
  section (`Curious how privacy works under the hood? See Security model →`)
  instead of explaining SQL predicates inline.

### Audience B — People deploying & operating a server
Pages: `self-host.mdx`, `getting-started/installation.md`,
`getting-started/first-run.md`, `guides/backup-and-restore.md`,
`guides/reverse-proxy-and-tls.md`, `guides/kubernetes.md`, `reference/*`,
`project/contributing.md`.

Here the reader runs Docker, reverse proxies, backups, or code changes. Exact
ports (`3010`/`3011`), environment variables (`CRIBLIST_MASTER_KEY`,
`SIGNUP_ENABLED`), SQLCipher key derivation, `cl_mcp_` token prefixes, and SSRF
guards belong here — written calmly and plainly from one operator to another,
still with zero marketing fluff.

## 2. Hard ban list (both audiences)

Rewrite immediately if you catch yourself writing any of these:

- **AI-slop & SaaS buzzwords:** *delve, seamless, seamlessly, empower, leverage,
  elevate, robust, powerful, cutting-edge, comprehensive, streamline, unlock,
  effortlessly, effortless, game-changer, supercharge, harness, intuitive,
  state-of-the-art, best-in-class, revolutionary, facilitate, foster, tapestry,
  realm, beacon, multifaceted, meticulous, intricate, paramount, transformative,
  excited, thrilled, and more*.
- **Throat-clearing openers:** *"In today's fast-paced world…"*, *"Managing a
  household can be challenging…"*, *"Here's the thing:"*, *"That is the entire
  difference, and it is the whole point."*
- **Binary contrasts & filler:** *"It's not just X — it's Y"*, formulaic
  three-adjective lists (*"fast, reliable, and scalable"*), or explaining the
  same point twice in adjacent sentences.

## 3. Astro / Starlight checklist (`site/`)

1. Verify every button name, menu path, and behaviour in `web/` and `api/`
   before writing it down. Never describe a planned feature as if it exists now.
2. Keep `site/astro.config.mjs` sidebar groups separated by audience (**Start
   here** and **Using CribList** for household users; **Self-hosting** and
   **Reference** for operators).
3. Re-read user-facing diffs out loud as a non-technical partner or parent: if a
   sentence sounds like a developer wrote it to impress other developers,
   simplify it.
4. Run `cd site && npm run check && npm run build` and confirm zero errors.
