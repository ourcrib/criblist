---
title: Features
description: What CribList does today — everyday lists, Kanban boards, My Day weather and planning, public wishlists, templates, calendars, email digests, and MCP agent access.
---

CribList is a private home for the lists and projects a household keeps:
groceries and the hardware-store run, chores, packing, birthday wishlists, and
the bigger shared efforts — the move, the renovation, the trip — that need more
than a checkbox.

It is the sibling app to [CribTracker](https://github.com/ourcrib/cribtracker).
CribTracker is the care log; CribList is the list and board app. They share a
design language and a per-family encryption model, and they are built to run
side by side (CribList on **3010/3011**, CribTracker on **3000/3001**).

This page describes what is in the app today. [First run →](getting-started/first-run/)
gets you to a signed-in instance; [User guide →](guides/user-guide/) walks
through day-to-day use.

## The feel is the point

Fast, low-friction checklists for everyday errands — a quick-add box, one
satisfying tap to check something off, a star that means something, and done
items out of your way — paired with visual drag-and-drop boards when a project
needs stages, labels, due dates, checklists, and assignees. Same data, two ways
to see it, switched with one compact `[ List | Board ]` toggle.

## Two views, one list

Every list and project can be viewed as a simple checklist or switched to a
Kanban board.

### List view

The fast path, and the default for lists:

- A **quick-add box pinned at the top** — type a title, press Enter, keep
  typing. No modal for the common case, and it works offline.
- Tasks **grouped by section** (or board column) when the list has them, or
  sorted manually, by **label** (handy when one shopping list covers three
  stores), by **due date**, by **priority**, or **A–Z**. Completed items never
  interleave with open ones.
- A **one-tap checkbox** on the left — big enough to hit without aiming — and a
  **star (`★`) toggle on the right** that puts the item into Starred right away.
- **Due-date, label, custom-field, and subtask-count (`2/5`) pills** on the row.
- A **collapsible "Completed" drawer** at the bottom — collapsed by default,
  expanding to show done items with an inline **clear completed** action.

### Board view

The planning and triage path:

- **Horizontal-scrolling columns** on desktop with **draggable cards** between
  them, plus an **expand-width toggle** so wide boards can use the whole browser
  window.
- **Rearrange columns** by dragging their handle or from the column menu (`⋮`),
  and **insert a column** to the left or right of any existing stage.
- **Column roles and WIP limits** — mark a column as **Done** (dropping a card
  there completes it automatically, like *Purchased*) or **Rejected** (parks
  ruled-out ideas without counting them as completed tasks), and set optional
  work-in-progress caps.
- **One-step Triage & Move** — move a card to another stage and leave a short
  reason (such as `Proposed → Rejected: over budget`) in one action.
- **Mobile-first board layout** — on phones, boards switch cleanly one column at
  a time instead of squishing lanes horizontally.

Tapping a card or a row opens the same task sheet, whether you are in List or
Board view.

## Smart Views, Search & My Day

Five Smart Views cut across every list so what matters surfaces without digging.
They query the same tasks rather than keeping a second copy, so they never drift
out of sync.

| Smart View | What it answers |
| --- | --- |
| **My Day** | Today's calendar and weather briefing, a smart **Day Planner**, and the tasks you picked for today. |
| **Starred** | Your `★` items — the "keep an eye on this" set, wherever they live. |
| **Inbox** | Everything you quick-added before filing it into a list or project. |
| **Assigned to Me** | Tasks assigned to you across shared household lists and projects. |
| **Upcoming** | Open tasks with a due date, soonest first. |

- **My Day briefing & Day Planner** — **My Day** opens with your pinned
  quick-add bar above **Today at a Glance**: how many calendar events are on the
  books today, what is up next, and your household's current weather (powered by
  Open-Meteo under **Settings → Weather**, in `°F` or `°C`, with no API key
  needed). Underneath, the collapsible **Day Planner** suggests open tasks —
  undated ones included — nudging outdoor errands up on clear mild days and
  indoor tasks up when the weather turns wet or freezing, or keeping the list
  light when your calendar is packed.
- **Global Search** — jump to **Search** at the top of the sidebar to match
  projects, lists, task titles, notes, labels, and subtasks across everything
  you are allowed to see.
- **Five pillars on mobile** — on a phone, the bottom bar keeps **My Day**,
  **Lists**, **Projects**, **Starred**, and **Space** (the full workspace
  drawer) within thumb reach.

## Private and Family spaces

Every project, list, and standalone task carries a **visibility**:

- **`private`** — visible only to you.
- **`family`** — visible to every member of the household.

This boundary is enforced in the **API**, not merely hidden in the interface. A
private list is invisible to other family members — it never leaks through a
join, a count, a search, an email digest, or a non-owner export. The lock and
people badges in the app reflect the exact rule the server enforces.

Standalone **Inbox** tasks start **private** by default. New lists and projects
take the space you open them from (**My Private Space** or **Family Shared
Space**), and you can flip any item you own between private and shared from its
settings or task sheet. See the [security model →](reference/security/) for how
visibility and per-family encryption fit together.

## Tasks: checklists, faceted labels, custom fields & comments

- **Subtasks are checklists** with a `2/5` count pill on the row and a filled
  **progress bar** on the board card.
- **Faceted `key:value` labels** — use plain tags (`Errands`, `Costco`) or
  grouped facets (`for:Mom`, `for:Dad`, `store:Hardware`). On a board, the label
  filter bar matches any tag within the same facet (`for:Mom` OR `for:Dad`) and
  narrows across different facets (`for:Mom` AND `store:Hardware`).
- **Custom task fields & spend totals** — create reusable fields under
  **Settings → Custom task fields** (`Text`, `Number`, `Currency`, `URL`,
  `Date`, or `Checkbox`, scoped to private or family) and attach them only to
  the lists or projects that need them — such as `Cost`, `Product Link`, and
  `Size` on a gift board while keeping Groceries plain. When a **Currency**
  field is attached, Board view automatically totals the spend per column and
  across the board.
- **Priority, assignees, notes & feedback threads** — every task carries a
  priority (`low`, `normal`, `high`, `urgent`), an optional household assignee,
  free-form notes, and a chronological comment thread for decisions and notes.

## Public wishlists & gift registries

Sometimes a list needs to leave the house — a birthday wishlist, a holiday gift
list, or a baby registry — without asking grandparents and friends to create an
account.

- **Unlisted `/w/<token>` links** — open any list's **Share** menu to turn on a
  public link, add an optional welcome note, and revoke or regenerate the link
  whenever the occasion is over. Live shared lists carry a **Public** badge in
  the sidebar, search, and Smart Views so you never forget what is shared.
- **Guest item claiming ("I got this")** — guests browse the list with no login
  and tap **Claim** (optionally leaving their name and a private note to
  themselves) so two people never buy the same gift. A guest can undo their own
  claim from the same browser, and household members can clear a claim if plans
  change.
- **Surprise mode** — flip on **Hide claims from me** when the wishlist is your
  own: guests still see what has already been claimed so they avoid duplicates,
  while your view inside CribList keeps the surprise intact.

## Reusable templates

Stop rebuilding the same seasonal checklists and trip boards from scratch:

- **Built-in gallery** — 12 ready-to-use list and board templates across five
  household categories (**Seasonal & Home**, **Travel & Packing**, **Routines**,
  **Hosting & Events**, and **Household Projects**), from *Fall & Winter Home
  Maintenance* and *Family Road Trip Packing* to *Holiday Gift Planning* and
  *Moving & Relocation*.
- **Custom templates** — save any live list or project as a reusable template
  (private or family-shared), edit its columns and tasks, or sync changes from a
  live board back into its template with a preview diff first.
- **Relative due dates** — template tasks can carry day offsets ("7 days before
  departure"), which turn into real calendar dates when you pick an anchor date.

## Shared calendar & ICS sync

Households rarely live in one calendar app, so CribList uses plain **iCalendar
(`.ics`)** links in both directions — no OAuth app to register, no cloud console
setup, and secret feed URLs encrypted at rest.

- **Inbound ICS feeds** — paste any `.ics` or `webcal://` URL (Google Calendar,
  Hotmail / Outlook.com, Apple iCloud, Nextcloud, or school and sports feeds).
  Pick a **share mode** per feed: **Private** (only you), **Busy only** (the
  household sees free/busy blocks with titles, locations, and descriptions
  stripped in the API — ideal for work calendars), or **Family** (full details).
- **Outbound `.ics` task feeds** — mint a revocable subscription link scoped to
  all your visible tasks, family shared tasks only, or tasks assigned to you,
  and subscribe from Google, Outlook, or Apple Calendar.
- **Unified Calendar view & availability hints** — view family feeds and due
  tasks together in **Month**, **Week**, or **Agenda** layout, highlight **Open
  days** where everyone is free, and check household availability right inside a
  task's due-date picker.

See [Calendars →](guides/calendars/) for step-by-step setup and refresh timing.

## Daily & weekly email digests

When outbound email (SMTP) is configured on the instance, each household member
can opt into a morning or weekly summary under **Settings → Email
notifications**:

- **Daily morning digest & weekly planning digest** — delivered at your chosen
  hour (and weekday) in the household's timezone, never the server's.
- **Scoped to what you care about** — include all visible tasks, tasks assigned
  to you plus your private tasks, assigned only, or family shared only, with a
  `1`, `3`, `7`, or `14`-day approaching window and an optional 7-day completion
  recap on the weekly email.
- **Quiet by default** — off until you turn it on, skips empty mornings when
  there is nothing due, lets you send a preview immediately, and includes a
  one-click unsubscribe link in every footer.

## Activity, recovery, themes & offline

- **Family Activity stream** — **Activity** in the sidebar keeps a 365-day log
  of what changed across the workspace, filtered by the same private/family
  rules as the lists themselves.
- **Recently deleted & Archive** — deleting a list or project moves it to
  **Recently deleted** for a household-configurable recovery window (7 days by
  default, adjustable from 1 to 365 days by owners and admins) before it is
  purged for good. **Archive** tucks finished projects away indefinitely without
  deleting them.
- **16-preset theme engine** — **8 palettes × light/dark = 16 presets**
  (**crib**, **forest**, **sage**, **slate**, **espresso**, **terracotta**,
  **ocean**, and **blush**), plus a custom theme editor. Every surface and board
  label uses semantic tokens, applied before first paint with no flash.
- **Offline outbox** — quick-adds and task updates made offline queue locally
  under `criblist.outbox` (up to 200 entries) and sync automatically when your
  connection returns.
- **Multi-caregiver roles & backup** — invite household members as **owner**,
  **admin**, or **member**; export or restore a family's workspace as JSON under
  **Settings → Data**, and snapshot encrypted SQLCipher volumes with the backup
  CLI. See [Backup & restore →](guides/backup-and-restore/).

:::note[Roles govern administration; visibility governs content]
An owner or admin can manage invitations and household retention settings, but
they do **not** see another member's **private** lists in the app. Administration
and personal privacy stay separate on purpose.
:::

## Agent access (MCP)

CribList can expose its workspace to an AI agent you run over the **Model
Context Protocol** at `POST /mcp` — so an agent can check what is due this week,
triage a gift board, sum a project's `Cost` column, or stamp out a packing list
from a template, without CribList running a model of its own.

Under **Settings → Agent & MCP access**, any signed-in member can mint a
personal `cl_mcp_` token (shown once, stored only as a SHA-256 hash, revocable
at any time), optionally narrowed to **Read-only** or **Family items only**
(`allowPrivate` off). Every tool runs through the same routes and visibility
rules as the web app.

See [Agent access (MCP) →](reference/agent-access/) for client setup and tools.

## What it deliberately does not do

- **No telemetry, and no analytics.** CribList does not phone home by default.
  (If you set a household weather location, the server fetches forecasts for
  those coordinates from Open-Meteo and nothing else.)
- **No accounts-within-accounts, no social feed, no silent sharing.** People join
  your household only when invited, and public wishlists are opt-in per list.
- **No model inside CribList.** Agent access lets an agent *you* run talk to
  your instance; CribList runs no model and does nothing in the background when
  no agent is connected.
- **No real-time multiplayer sync engine.** The offline outbox handles basements,
  subways, and flights cleanly without the weight of operational-transform sync.
