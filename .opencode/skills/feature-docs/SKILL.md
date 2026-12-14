---
name: Feature Docs Sync
description: Keep root FEATURES.md and site/src/content/docs/ (features.md, guides, reference) synchronized on every feature build, change, or deprecation — using plain household language for app users and technical precision only on self-hosting/reference pages.
---

# Feature Docs Sync (CribList)

Every user-facing feature build in CribList updates documentation **in the same
pull request**, never "later". Read `.opencode/skills/human-docs-writer/SKILL.md`
alongside this skill so user-facing copy stays warm, simple, and free of
developer jargon.

Two files anchor what CribList does today:

1. **`FEATURES.md` (repo root)** — the concise technical capability inventory
   for contributors and agents, mapping every shipped feature to its code paths
   and separating shipped work from planned work.
2. **`site/src/content/docs/features.md`** — the published Features overview on
   `www.criblist.ca/features/`, written strictly for **everyday household users**
   (not software engineers).

## 1. Map code changes to the right audience's docs

| Changed code path | Update in the same PR |
| --- | --- |
| `web/` (views, Smart Views, navigation, themes, wishlists, templates, settings, offline) | `FEATURES.md` (technical ledger) + `site/src/content/docs/features.md` and `guides/user-guide.md` (**plain household language — zero API/storage/token jargon**) |
| `api/` (new routes, visibility/auth rules, MCP tools, notifications, export/restore, backup CLI) | `FEATURES.md` + `site/src/content/docs/reference/` (`agent-access.md`, `configuration.md`, `security.md`, `architecture.md`) for technical detail + `features.md` if user-visible |
| `docker-compose.yml`, `.env.example`, `deploy/`, `scripts/` | `README.md`, `site/src/content/docs/reference/configuration.md`, `site/src/content/docs/self-host.mdx`, `site/src/content/docs/getting-started/` |
| Outbound email or external network calls (e.g. digests, Open-Meteo, ICS fetch) | `site/src/content/docs/privacy.md` (keep email and network promises exact) |
| Removed, renamed, or deprecated flags/routes/features | Grep `FEATURES.md`, `README.md`, and `site/src/content/docs/` for the old name; remove it or add a plain migration note |
| Pure refactors, test-only changes, CI chores, or `site/` styling only | No `FEATURES.md` change needed |

Note: `site/src/content/docs/whats-new.mdx` pulls automatically from GitHub
Releases at build time — do not hand-edit release entries there.

## 2. Keep the two audiences separate

- **On user-facing pages (`index.mdx`, `features.md`, `my-criblist.mdx`, `guides/user-guide.md`, `guides/calendars.md`):**
  Write for a non-technical household member using **My CribList** (`my.criblist.ca`)
  or an already-running family link. **Never** write developer-to-power-user copy
  like *"enforced in the API"*, *"queued in localStorage and replayed"*,
  *"8 × 2 = 16 presets"*, *"semantic tokens"*, *"saved in a single transaction"*,
  *"SHA-256 hash"*, *"OAuth"*, or Docker flags (`SIGNUP_ENABLED`). Explain what
  the person taps and what happens in everyday life.
- **On self-hosting & reference pages (`self-host.mdx`, `getting-started/*`, `guides/backup-and-restore.md`, `guides/reverse-proxy-and-tls.md`, `guides/kubernetes.md`, `reference/*`):**
  Put exact commands, ports (`3010`/`3011`), env vars, encryption details, and
  MCP tool schemas here.
- **Zero AI-slop on any page:** See the ban list in
  `.opencode/skills/human-docs-writer/SKILL.md`.

## 3. Verify before opening or merging the PR

1. Confirm every UI label, menu path, route, and default matches `web/` and `api/`.
2. Check that no technical/backend jargon leaked onto `index.mdx`, `features.md`,
   `my-criblist.mdx`, or `guides/user-guide.md`.
3. If you added, renamed, or removed a docs page, update `site/astro.config.mjs`
   (under the right audience group) and `site/src/pages/llms.txt.ts`.
4. Run:
   ```bash
   cd site && npm run check && npm run build
   ```
5. Note in the PR description if any screenshot under
   `site/src/assets/screenshots/` now shows an outdated UI.
