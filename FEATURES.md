# CribList Features

This file is the canonical feature inventory for `ourcrib/criblist`. It tracks
every user-facing capability that is **shipped on `main` today**, where it
lives in the codebase, and what is still **planned**.

> **Rule for every feature build:** Whenever a pull request adds, changes, or
> deprecates a user-facing feature, API route, MCP tool, or environment
> variable, update **both** this file (`FEATURES.md`) and the reader-facing
> overview (`site/src/content/docs/features.md`, plus any affected guide or
> reference page) in the **same PR**. Load `.opencode/skills/feature-docs/SKILL.md`
> before writing user-facing copy.

---

## 1. Lists, Kanban Boards & Navigation

- **Two views on the same data (`[ List | Board ]`)** — Every list and project
  switches between Wunderlist-style checklist mode and Trello-style Kanban board
  mode without duplicating tasks (`web/src/lib/components/ListView.svelte`,
  `KanbanBoard.svelte`).
- **List view (fast path)** — Pinned top quick-add input (works offline), tasks
  grouped by column/section or sorted by `manual`, `label`, `due`, `priority`,
  or `alpha`, 44px 1-tap complete checkbox, 1-tap `★` star toggle, due-date and
  subtask (`2/5`) pills, and a collapsed-by-default **Completed** drawer with
  inline clear.
- **Board view (planning & triage)** — Horizontal lanes on desktop (with a
  full-width expand toggle), whole-column drag-and-drop plus `Move left` /
  `Move right` and `Add column left` / `Add column right` menu actions, semantic
  lane roles (`default`, `done` auto-completes cards, `rejected` closes ideas
  without marking them done), WIP limits, transition notes
  (`Proposed → Rejected`), and a single-column switcher on mobile (`< md`).
- **Card ordering & priority** — Drag cards **within** a column and **between**
  columns onto gap-based positions (`family migration v12` backfills existing
  rows to `(index + 1) × 1024` per lane, so inserting a card never renumbers the
  whole column; the API rebalances a lane onto fresh gaps only when two cards
  collide). The 1-step **Triage & Move** modal sets **Position in column**
  (`Top / Keep / Bottom`, or `Top / Bottom` when moving columns) plus
  **Priority**, cards show a **priority badge** and a left edge stripe
  (urgent/high), and every card gets compact **Move up / Move down** buttons plus
  `Alt+↑` / `Alt+↓` keyboard shortcuts. In `priority` sort mode, dragging across
  tiers adopts the neighbour's priority (with a toast).
- **Smart Views** — Five live cross-list views: **My Day**, **Starred**,
  **Inbox**, **Assigned to Me** (`assigned`), and **Upcoming** (`Sidebar.svelte`,
  `api/src/routes/workspace.ts`).
- **Mobile 5-pillar bottom bar** — **My Day**, **Lists** (quick modal picker),
  **Projects** (quick modal picker), **Starred**, and **Space** (full workspace
  drawer) at 48×48px minimum touch targets (`BottomNav.svelte`).
- **Global Search** — Instant search across visible projects, lists, tasks,
  notes, labels, and subtasks (`SearchView.svelte`, `web/src/lib/search.ts`).

## 2. My Day Briefing & Smart Day Planner

- **Today at a Glance** — Shows today's visible household calendar events (count,
  all-day vs timed split, next upcoming event) alongside current household
  weather (`MyDayBriefing.svelte`). Timed events drop out of the list and the
  count once they have ended; all-day events always stay.
- **Household Weather (Open-Meteo)** — Place-name geocoding and current/daily
  forecast (`°F` or `°C`, high/low, precipitation probability) fetched from
  Open-Meteo with no API key required and cached per family for 30 minutes
  (`api/src/weather.ts`, `api/src/routes/weather.ts`, **Settings → Weather**).
- **Day Planner** — Collapsible suggestion drawer on **My Day** that ranks open
  tasks (including undated ones) using due dates, weather category
  (`outdoor_friendly`, `indoor_preferred`, `neutral`), and how busy today's
  calendar is (`web/src/lib/my-day-planner.ts`). Suggestions can be added in one
  tap or dismissed for the day. Each list/project has a persisted
  `includeInMyDaySuggestions` setting (default **on**, family migration v11),
  editable from **⋯ → Edit → My Day suggestions**. An excluded project also
  covers its nested lists; exclusion affects only planner candidates, never
  tasks already in My Day or any other view.

## 3. Tasks, Faceted Labels, Custom Fields & Feedback

- **Task detail sheet (`TaskSheet.svelte` / `TaskForm.svelte`)** — Single bottom
  drawer on mobile and right-hand panel on desktop for title, notes, priority
  (`low`, `normal`, `high`, `urgent`), due date (with household availability
  hints), **My Day** toggle, subtasks, labels, custom fields, assignee, list /
  project / column move, visibility, and chronological feedback comments.
- **Subtask checklists** — Ordered checklist items per task (`2/5` row pill and
  card progress bar). Nested tasks-under-tasks are intentionally unsupported.
- **Type-ahead & faceted labels** — Case-insensitive deduplicated labels with
  `key:value` facets (e.g. `for:Mom`, `store:Costco`). Filtering on a board or
  in MCP OR-matches within a facet key and AND-matches across facet keys; sorting
  by `label` groups items for single-list multi-store runs (`LabelCombobox.svelte`,
  `LabelFilterBar.svelte`, `web/src/lib/sort.ts`).
- **User-defined Custom Task Fields & Spend Rollups** — Reusable `text`,
  `number`, `currency`, `url`, `date`, and `checkbox` fields created in
  **Settings → Custom task fields** (`private` or `family`) and attached opt-in
  per list or project (`api/src/routes/workspace.ts`). Attached `currency`
  fields sum per-column and board totals in integer cents.
- **Task comments & transition notes** — Chronological feedback thread per task
  (`/api/v1/tasks/:id/comments`) recording human or agent notes and optional
  column transition badges (e.g. `Ideas → Purchased`).

## 4. Private & Family Spaces (Two-Layer Privacy)

- **Per-family SQLCipher database** — Each household lives in its own encrypted
  SQLite file (`<CRIBLIST_DATA_DIR>/db/<familyId>.db`) keyed via HKDF-SHA256 from
  `CRIBLIST_MASTER_KEY` (`salt = familyId`, `info = 'criblist:db'`).
  `registry.db` holds only routing, instance settings, and hashed bearer tokens
  (`api/src/db-core.ts`, `api/src/namespaces.ts`).
- **API-enforced inner visibility** — Every project, list, standalone task,
  custom field, template, and activity entry carries `visibility` (`private` |
  `family`) and `owner_user_id`. Every read and write enforces
  `(visibility = 'family' OR owner_user_id = ?)` bound to the verified JWT
  `userId`.
- **Creation defaults** — Standalone **Inbox** tasks default to `private`. Lists
  and projects inherit the space they are created from in the UI (**My Private
  Space** or **Family Shared Space**) and default to `family` in the API when
  unspecified.
- **Household roles & invites** — `owner`, `admin`, and `member` roles; email or
  copy-link invitations under **Settings → Family sharing**
  (`api/src/routes/families.ts`).

## 5. Public Shareable Wishlists & Gift Registries

- **Unlisted public links (`/w/:token`)** — Any list can publish an unlisted,
  revocable guest link backed by a SHA-256-hashed `cl_wish_` token in the
  registry (`api/src/routes/wishlists.ts`, `ShareWishlistModal.svelte`,
  `web/src/routes/w/[token]/+page.svelte`).
- **Account-free guest claiming** — Friends and extended family open `/w/:token`
  with no login, view items (including attached custom fields like `Cost` or
  `Product Link`), and claim items (*"I got this"*) with an optional name and a
  note visible only to the guest who claimed it. A browser-held `claimSecret`
  lets that guest unclaim later; atomic SQL prevents double-claiming.
- **Surprise mode & controls** — List owners can add a welcome note, disable
  claiming (view-only list), turn on **Surprise mode** (`hideClaims` hides claim
  badges from the list owner inside the app), regenerate or revoke the link, or
  clear an individual claim. Live shared lists show a `Public` badge in the
  sidebar, search, and smart views.

## 6. Reusable List & Project Templates

- **Built-in gallery (12 templates, 5 categories)** — Read-only code-defined
  templates across `Seasonal & Home`, `Travel & Packing`, `Routines`,
  `Hosting & Events`, and `Household Projects` (`api/src/template-gallery.ts`,
  `TemplatesView.svelte`).
- **Custom templates (`private` or `family`)** — Create from scratch, fork a
  built-in, snapshot an existing list or project (`save_container_as_template` /
  `POST /api/v1/templates/from-container`), or refresh a template from a live
  container with optional dry-run diff (`api/src/routes/templates.ts`).
- **Relative due-date offsets** — Template tasks store `dueOffsetDays`, resolved
  against a chosen anchor date when stamping out a new list or project.

## 7. Shared Calendar & Two-Way ICS Sync

- **Household IANA timezone** — Seeded from your browser when you create your
  household (invalid or missing values fall back to `UTC`), and adjustable in
  **Settings → Calendars** so timed events land on the same wall-clock day for
  everyone. Changing it immediately re-places already-synced timed events onto
  their correct days in the same transaction (`api/src/calendar-sync.ts`).
- **Inbound ICS / `webcal://` feeds** — Poll external calendars every
  `CALENDAR_SYNC_INTERVAL_MINUTES` (default `15`, `0` disables) and on demand,
  with SSRF protection (`api/src/calendar-fetch.ts`), secret URLs encrypted at
  rest, and per-feed share modes: **Private**, **Busy only** (strips titles,
  locations, and descriptions in the API), or **Family** (`api/src/routes/calendars.ts`).
- **Outbound `.ics` task subscriptions** — Revocable `/api/cal/cl_cal_….ics`
  links (SHA-256 hashed) scoped to `all`, `family`, or `assigned` tasks (with
  optional completed tasks), published as transparent all-day events.
- **Unified Calendar view & due-date availability** — **Month**, **Week**, and
  **Agenda** layouts with an **Open days** toggle, inline quick-add on a chosen
  date, and free/busy availability hints inside `TaskSheet` (`CalendarView.svelte`).

## 8. Proactive Email Notification Digests

- **Daily & weekly digests** — Opt-in per user under **Settings → Email
  notifications** (`api/src/notifications.ts`, `api/src/routes/notifications.ts`),
  evaluated in the household timezone on a background sweep
  (`NOTIFICATION_SWEEP_INTERVAL_MINUTES`, default `15`, `0` disables).
- **Configurable scope & content** — Delivery hour, weekly weekday, task scope
  (`all`, `assigned_or_private`, `assigned`, `family`), approaching window (`1`,
  `3`, `7`, or `14` days), toggles for overdue, due today & approaching, My Day &
  Starred, weekly 7-day completion recap, `skipWhenEmpty`, on-demand preview
  email, and 1-click signed unsubscribe (`/api/notifications/unsubscribe/:token`).

## 9. History, Recovery, Offline, Themes & Admin

- **Family Activity Stream** — 365-day append-only workspace log (`Activity` in
  sidebar, `api/src/activity.ts`) respecting `private`/`family` visibility and
  retroactively syncing visibility when an item's sharing changes. Each task's
  detail panel also shows a per-item **History** timeline
  (`GET /api/v1/tasks/:id/activity`, `listTaskHistory` in `api/src/activity.ts`)
  that always surfaces who created the item and who last checked it off, merged
  from the task row and the stream so it survives an export/restore.
- **Recently Deleted & Archive** — Deleting a list or project soft-deletes it
  into **Recently deleted** (`TrashView.svelte`, `api/src/trash.ts`) for a
  household-configurable retention window (default `7` days, `1`–`365` for
  owners/admins) before permanent purge; **Archive** shelves finished projects
  indefinitely without purging.
- **Offline Outbox** — Disconnected task mutations queue in `localStorage` under
  `criblist.outbox` (capped at 200 entries) and flush on mount, every 60s, or via
  **Settings → Offline changes → Sync now**.
- **16-Preset Theme Engine** — 8 palettes (`crib`, `forest`, `sage`, `slate`,
  `espresso`, `terracotta`, `ocean`, `blush`) × light/dark = 16 semantic-token
  presets plus a custom theme editor (`ThemePicker.svelte`, `web/src/lib/theme.ts`).
- **Export, Restore & SQLCipher Backup CLI** — Portable per-family JSON export
  and owner/admin restore (`GET /api/v1/families/:id/export`,
  `POST /api/v1/families/:id/restore`), plus the SQLCipher-aware volume backup
  CLI (`npm --workspace api run db:backup` / `db:restore`, optional passphrase via
  `CRIBLIST_BACKUP_PASSPHRASE`, `api/src/backup-cli.ts`).
- **Platform Admin Panel** — Promoted via `ADMIN_EMAIL` (or first registered
  user when unset): open-signup and email-verification toggles, stored SMTP
  configuration + test email, system overview, and redacted registry inspector
  (`AdminPanel.svelte`, `api/src/routes/settings.ts`).

## 10. Agent Access (MCP Server)

- **Streamable HTTP at `POST /mcp`** — Stateless MCP tool server (`api/src/mcp/handler.ts`),
  proxied same-origin by the web container, rate-limited to 120 requests/minute
  per token (`api/src/mcp/rate-limit.ts`).
- **Personal `cl_mcp_` tokens** — Any signed-in member can mint and revoke their
  own tokens in **Settings → Agent & MCP access** (`api/src/mcp/tokens.ts`),
  stored as SHA-256 hashes with optional **Read-only** scope, **Allow private
  items** toggle (`allowPrivate`), and optional `expiresAt`.
- **Resource & 27 tools (`api/src/mcp/tools.ts`)**:
  - Resource: `criblist://family/export`
  - Read tools (11): `list_workspace_summary`, `list_containers`, `list_tasks`,
    `get_task`, `list_calendar_feeds`, `list_calendar_events`,
    `list_task_comments`, `list_custom_fields`, `summarize_container`,
    `list_templates`, `get_template`
  - Write tools (16): `create_task`, `update_task`, `move_task_column`,
    `manage_subtasks`, `create_container`, `update_container`,
    `bulk_update_task_labels`, `add_task_comment`, `manage_columns`,
    `create_custom_field`, `update_custom_field`, `delete_custom_field`,
    `instantiate_template`, `save_container_as_template`, `create_template`,
    `update_template`

`move_task_column` and `update_task` accept `placement` (`top` | `bottom`),
`before_task_id` / `after_task_id`, and `priority`, so an agent can drop a card
at an exact position or re-rank it in one call (`api/src/mcp/tools.ts`,
`computeDropPosition`).

---

## Planned (Not Yet Shipped on `main`)

Do **not** document these as live features until their routes and UI land:

- **CribTracker webhook bridge (`POST /bridge/cribtracker`)** — Design reserved
  in `AGENTS.md` and `.env.example` (`CRIBLIST_BRIDGE_SECRET`), not yet
  implemented in `api/src/`.
- **CribTracker list import** — Planned companion import path.
- **Recurring task rules** — `recurrence_rule` column exists on `tasks`, repeat
  scheduler/math not yet shipped.
- **Natural-language quick-add dates** — Parsing `"milk tomorrow"` in quick-add.
