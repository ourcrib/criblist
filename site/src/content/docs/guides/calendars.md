---
title: Calendars
description: Bring Google, Outlook, Apple, and school calendars onto one shared family calendar in CribList, and see CribList due dates in your own calendar app.
head:
  - tag: script
    attrs:
      type: application/ld+json
    content: |
      {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[
        {"@type":"Question","name":"How do I connect my Google, Outlook, or Apple calendar to CribList?","acceptedAnswer":{"@type":"Answer","text":"Copy your calendar's secret iCal (.ics or webcal://) address from Google Calendar, Outlook.com, or Apple iCloud and paste it under Settings, Calendars in CribList. There are no external accounts to link."}},
        {"@type":"Question","name":"Can other family members see my work calendar's meeting titles?","acceptedAnswer":{"@type":"Answer","text":"Only if you choose Family sharing. Pick Busy only for a work calendar and your household sees when you are busy so you can plan around it, while meeting titles, locations, and descriptions stay completely hidden. Pick Private if only you should see the calendar."}},
        {"@type":"Question","name":"How often do calendars refresh?","acceptedAnswer":{"@type":"Answer","text":"CribList refreshes connected calendars every 15 minutes and whenever you tap Sync. If you subscribe to CribList due dates inside Google Calendar or Outlook.com, those apps check for updates on their own schedule, usually every 12 to 24 hours."}}
      ]}
---

Households rarely live in one calendar app. One person uses Google Calendar,
another uses Hotmail / Outlook.com, school and sports schedules arrive as Apple
or webcal links, and work meetings are best kept out of the family calendar's
details.

CribList connects all of them using standard calendar links (`.ics` or
`webcal://`) — no Google or Microsoft sign-in prompts, and full control over
how much detail the rest of the house sees.

Calendar sharing works in **both directions** under **Settings → Calendars**:

- **Bring calendars into CribList** — paste a calendar link so its events show
  up on CribList's **Calendar** page and morning **My Day** summary alongside
  everyone's due tasks.
- **Send CribList due dates to your calendar app** — create a personal link you
  can add to Google, Outlook, or Apple Calendar so tasks with due dates show up
  where you already check your schedule.

:::note[External calendars stay read-only]
CribList only *reads* your connected calendars — it never edits or deletes
events in Google, Outlook, or Apple Calendar. To change an external event, edit
it in the calendar app it came from.
:::

## Step 1: Check your household timezone

Your household's timezone is set automatically from your browser when you
create your account, so timed events land on the right day for everyone at
home from the start. If your household ever moves — or the automatic setting
isn't right — here's how to change it:

1. Open **Settings → Calendars**.
2. Under **Household timezone**, choose your timezone (for example
   `America/Toronto`), or tap **Use my browser timezone** to fill it in
   automatically.
3. Tap **Save**.

Changing the timezone also moves events already synced from your calendars
onto their correct days right away — no need to reconnect anything or wait
for the next refresh.

## Step 2: Connect your calendars to CribList

You can add each calendar separately so you can name it, pick a dot colour, and
choose who at home can see its details. Treat a calendar's secret link like a
password — anyone holding that link can read that calendar, which is why
CribList stores it encrypted and never shows your link to other family members.

### Google Calendar

1. Open Google Calendar on a computer and find the calendar under **My
   calendars** on the left.
2. Hover over it, click **`⋮`**, and choose **Settings and sharing**.
3. Scroll down to **Integrate calendar**.
4. Copy **Secret address in iCal format** (a link ending in `.ics`).
5. In CribList (**Settings → Calendars → Connected calendars**), enter a name,
   paste the link, pick a colour and sharing level, and tap **Add calendar**.

### Hotmail / Outlook.com

1. Open Outlook.com and go to **Settings → Calendar → Shared calendars**.
2. Under **Publish a calendar**, choose your calendar and permission level, then
   click **Publish**.
3. Copy the **ICS** link shown.
4. Paste that link into CribList under **Connected calendars** and tap **Add
   calendar**.

:::caution[Work or school Microsoft 365 accounts]
Some employers turn off calendar link publishing on company Microsoft 365
accounts. If the **Publish** section is missing in your work Outlook, your IT
admin has disabled external calendar links — CribList cannot bypass that.
:::

### Apple iCloud / Calendar

1. On a Mac, open **Calendar**, right-click the calendar, and choose **Share
   Calendar…** (or on iCloud.com, click the share icon beside the calendar).
2. Tick **Public Calendar** and copy the `webcal://` link shown.
3. Paste that `webcal://` link straight into CribList and tap **Add calendar**.

### School, sports, Nextcloud & Fastmail feeds

Any schedule link ending in `.ics` or starting with `webcal://` works the exact
same way — paste it in, name it (like *Soccer schedule* or *School calendar*),
and tap **Add calendar**.

## Choosing what your family can see

Each calendar you connect has its own sharing setting, and you can change it at
any time:

| Setting | What the rest of the household sees |
| --- | --- |
| **Busy only — show free/busy times** *(great for work calendars)* | Family members see *when* you are busy (and your calendar's colour), but every event simply says **Busy** with locations and notes stripped out before leaving the server. |
| **Shared with family — full details** | Everyone in the household sees event titles, times, locations, and descriptions. |
| **Private — only me** | Completely invisible to everyone else at home — only you see its events. |

Only you can edit or remove a calendar you connected.

## Step 3: See CribList due dates in Google, Outlook, or Apple Calendar

Want tasks with due dates to show up in your phone's default calendar app?

1. Open **Settings → Calendars** and scroll down to **Sync CribList tasks to
   external calendars**.
2. Add an optional label (like *Phone calendar*) and pick which tasks to include:
   - **All my visible tasks** — both shared family tasks and your own private
     tasks.
   - **Family shared tasks only** — shared household tasks only.
   - **Assigned to me** — only tasks with your name on them.
3. Optionally tick **Include completed tasks**, then tap **Create subscription
   link**.
4. Copy the link right away — it is shown once for your security. (If you ever
   lose it or want to turn it off, tap **Revoke** and make a fresh one.)

Then subscribe in your calendar app:

- **Google Calendar (web):** Next to **Other calendars**, click **+ → From
  URL** and paste the link.
- **Outlook.com:** **Add calendar → Subscribe from web**, paste the link, name
  it, and save.
- **Apple Calendar:** On Mac, **File → New Calendar Subscription…**. On iPhone
  or iPad, **Settings → Apps → Calendar → Calendar Accounts → Add Account →
  Other → Add Subscribed Calendar**.

Due tasks appear as all-day reminders marked *Free*, so they will not block out
your workday availability.

## Using the Calendar page & availability hints

Open **Calendar** from the sidebar (or from **My Day**) to plan around everyone's
week:

- **Month, Week, or Agenda** — switch views at the top depending on whether you
  are scanning the whole month or reading one busy week in order.
- **Open days** — flip on **Open days** to highlight dates where nobody in the
  house has anything scheduled — the easiest way to pick a weekend for a home
  project or dinner with friends.
- **Add a task right onto a date** — click or tap any day and use the quick-add
  box to create a task due on that day.
- **Check availability from any task** — when picking a **Due date** inside a
  task's detail panel, CribList tells you right underneath whether everyone is
  free or who has events that day, with a **Check family availability**
  mini-month you can tap to pick a clear date.

## How fast updates appear

- **Calendars coming into CribList** refresh automatically **every 15 minutes**
  (and immediately whenever you tap **Sync** on the Calendar page or **Sync
  now** in Settings).
- **CribList tasks going out to Google or Outlook** refresh on *their* schedule
  — Google Calendar and Outlook.com usually check subscribed links **every 12 to
  24 hours**, so a newly added due date may take until tomorrow to appear there.

:::note[Self-hosting on a home network?]
If you run your own CribList server and want to adjust the 15-minute refresh
interval or connect a local LAN calendar server (such as Nextcloud or Radicale),
see [Configuration → Calendars](../reference/configuration/#calendars).
:::
