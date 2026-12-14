---
name: Feature Docs Sync
description: Keep root FEATURES.md and site/src/content/docs/ (features.md, guides, reference) synchronized in warm, plain-spoken prose on every feature build, change, or deprecation. Use whenever shipping, modifying, reviewing, or deprecating a user-facing feature, route, MCP tool, or env var in CribList.
---

# Feature Docs Sync (CribList)

Every user-facing feature build in CribList updates documentation **in the same
pull request**, never "later". Two files anchor what CribList does today:

1. **`FEATURES.md` (repo root)** — the concise, verifiable capability inventory
   for contributors and agents, mapping every shipped feature to its code paths
   and separating shipped work from planned work.
2. **`site/src/content/docs/features.md`** — the published Features overview on
   `www.criblist.ca/features/`, written for real households.

## 1. Map code changes to docs in flight

Before opening or merging a PR, check what your diff touched:

| Changed code path | Update in the same PR |
| --- | --- |
| `web/` (views, Smart Views, navigation, themes, wishlists, templates, settings, offline) | `FEATURES.md`, `site/src/content/docs/features.md`, and affected pages in `site/src/content/docs/guides/` |
| `api/` (new routes, visibility/auth rules, MCP tools, notifications, export/restore, backup CLI) | `FEATURES.md`, `site/src/content/docs/features.md`, and affected pages in `site/src/content/docs/reference/` (`agent-access.md`, `configuration.md`, `security.md`, `architecture.md`) |
| `docker-compose.yml`, `.env.example`, `deploy/`, `scripts/` | `README.md`, `site/src/content/docs/reference/configuration.md`, `site/src/content/docs/self-host.mdx`, `site/src/content/docs/getting-started/` |
| Outbound email or external network calls (e.g. digests, Open-Meteo, ICS fetch) | `site/src/content/docs/privacy.md` (keep the email and network promises exact) |
| Removed, renamed, or deprecated flags/routes/features | Grep `FEATURES.md`, `README.md`, and `site/src/content/docs/` for the old name; remove it or add a clear `:::caution` migration note |
| Pure refactors, test-only changes, CI chores, or `site/` styling only | No `FEATURES.md` change needed |

Note: `site/src/content/docs/whats-new.mdx` pulls automatically from GitHub
Releases at build time — do not hand-edit release entries there.

## 2. Write in the OurCrib human voice

Documentation should read like a thoughtful builder talking to a real household,
never like enterprise SaaS copy or a generated commit summary:

- **Warm, concrete, and unhurried.** Use real household examples (groceries, the
  hardware-store run, birthday wishlists, a move, packing for a road trip)
  rather than abstract workflow jargon.
- **Short sentences and plain verbs.** Prefer *open, pick, tap, keep, stop* over
  *utilize, configure, facilitate, enable*.
- **Exact UI labels and defaults.** Check the Svelte component and Hono route
  before naming a button, setting section, token prefix, or default value. Never
  document a planned or unimplemented route as if it already ships.
- **Tell the truth about sharp edges.** If losing `CRIBLIST_MASTER_KEY` loses
  every database, or if Google Calendar polls outbound `.ics` feeds only every
  12–24 hours, say so plainly.

### Hard ban list (rewrite immediately if any appear)

Never use: *delve, seamless, seamlessly, empower, leverage, elevate, robust,
powerful, cutting-edge, comprehensive, streamline, unlock, effortlessly,
effortless, game-changer, supercharge, harness, intuitive, state-of-the-art,
best-in-class, revolutionary, facilitate, foster, delve, tapestry, realm,
beacon, paramount, transformative, excited, thrilled, and more*.

Avoid throat-clearing openers (*"In today's fast-paced world…"*, *"Managing a
household can be challenging…"*), binary contrasts (*"It's not just X — it's
Y"*), and repeating the same point twice.

## 3. Verify before opening or merging the PR

1. Confirm every route, env var, token prefix, and button label exists in `api/`
   or `web/`.
2. If you added, renamed, or removed a docs page, update `site/astro.config.mjs`
   (sidebar) and `site/src/pages/llms.txt.ts`.
3. Run the docs typecheck and static build:
   ```bash
   cd site && npm run check && npm run build
   ```
4. Note in the PR description if any screenshot under
   `site/src/assets/screenshots/` now shows an outdated UI and needs a refresh.
