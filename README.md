# LifeOS – Google Edition

**Version:** 2.2.0  
**Project Type:** Personal Productivity & Life Management System  
**Platform:** Google Workspace  
**Development Environment:** Cursor IDE  
**Backend:** Google Apps Script  
**Database:** Google Sheets  
**AI Engine:** Google Gemini API  
**Deployment:** Google Apps Script Web App  
**Repository:** [github.com/mzacdev/lifeos](https://github.com/mzacdev/lifeos)

---

# 1. Project Overview

LifeOS is a personal productivity and life management platform built entirely using the Google ecosystem.

The application provides a centralized dashboard to manage daily activities, personal goals, habits, expenses, journals, and productivity insights.

The system integrates Google Apps Script as its backend, Google Sheets as its database, and Google Gemini API as its AI assistant.

The primary objective is to create a lightweight, responsive, modular, and intelligent personal management application without requiring traditional server hosting or a dedicated SQL database.

## Core Principles

1. Google-native architecture.
2. Modular and maintainable code.
3. Responsive and modern user interface.
4. Secure API key management.
5. Minimal external dependencies.
6. Easy deployment and version control through GitHub.
7. AI-assisted personal productivity.
8. Personal use only.

## Current Status

LifeOS v2.2.0 refreshes the dashboard into a command-center layout: a time-of-day greeting, global search, metric cards, in-place task and habit check-off, donut summaries, and a right rail for cash flow, schedule, and Gemini insight. v2.1.0 records assistant conversations and actions in `AI_LOGS`, then reuses a previous result when the same prompt is asked against the same LifeOS data. v2.0.0 added confirm-then-write prompt CRUD. v1.0.0 remains the earlier deployed baseline: form CRUD, read-only Gemini advice, and optional Calendar, Drive, and Gmail.

Phases 1–7 are complete in source. Phase 6 adds prompt-based create, update, and delete for Tasks, Habits, Expenses, and Journal. Gemini proposes changes from one compact catalog call. LifeOS validates the proposal and writes Sheets only after the owner confirms. Phase 7 stores those conversations and confirmed actions so a repeated prompt can skip Gemini.

Current source also syncs a task deadline to Calendar when the task is created or edited. Saving the task is enough for that local Calendar write. The assistant can propose a Calendar event create from chat, and LifeOS writes that event only after the owner confirms. Calendar remains optional: if it is unavailable, the task still saves in Sheets.

The signed-in owner web app loads real Sheets data, all eight modules, and live Gemini replies. Residual quality and access-control notes remain in [Section 12](#12-development-roadmap). After `clasp push`, a versioned production deploy is still required before the pinned web app URL serves the latest source.

Journal attachments stay deferred. Schema version is `3` because `AI_LOGS` is a new worksheet. Existing TASKS, HABITS, HABIT_LOGS, EXPENSES, JOURNAL, and SETTINGS columns stay unchanged.

---

# 2. Technology Stack

| Component | Technology |
|---|---|
| IDE | Cursor |
| Version Control | Git + GitHub |
| Backend | Google Apps Script |
| Database | Google Sheets |
| Frontend | HTML5 |
| Styling | CSS3 |
| Client-side Logic | Vanilla JavaScript |
| AI Integration | Gemini API |
| File Storage | Google Drive |
| Calendar | Google Calendar |
| Deployment | Google Apps Script CLI (clasp) |

## Development Environment

All development must be performed locally using Cursor.

The project must be synchronized with Google Apps Script using Google clasp.

Development workflow:

1. Write and modify source code locally.
2. Test and review code in Cursor.
3. Commit changes to GitHub.
4. Push source code to Google Apps Script using clasp.
5. Deploy and test the Web App.

Google Apps Script remains the execution environment.

GitHub acts as the source code repository and version control system.

---

# 3. System Architecture

The system follows a modular architecture.

```text
                  USER
                    |
                    v
             LIFEOS WEB APP
                    |
          HTML + CSS + JavaScript
                    |
                    v
             GOOGLE APPS SCRIPT
                    |
       +------------+------------+
       |            |            |
       v            v            v
    MODULES       GEMINI       SERVICES
       |            |            |
       |            |            |
       v            v            v
  GOOGLE SHEETS  GEMINI API  GOOGLE SERVICES
                              |
                    +---------+---------+
                    |         |         |
                  DRIVE    CALENDAR    EMAIL
```

Drive locates or creates `LifeOS_Database`, stores timestamped backups in `LifeOS_Backups`, and stores monthly reports in `LifeOS_Reports`. Calendar reads and writes the owner's default calendar. Gmail sends owner-only summaries, reminders, and weekly reports. All three integrations are optional and must not block core Sheets modules.

Read paths use Apps Script `CacheService` for sheet, dashboard, and calendar payloads. The browser also keeps a last-known snapshot in `localStorage` and `sessionStorage` so a reload can paint immediately, then refresh from the server. **Refresh** skips those caches. Writes invalidate the server cache.

## Architectural Requirements

- Frontend must communicate with Apps Script backend using `google.script.run`.
- Business logic must reside in `.gs` files.
- Frontend must not directly access Google Sheets.
- API credentials must never be exposed in frontend code.
- Database operations must be centralized.
- Each module must have independent business logic.
- Reusable helper functions should be implemented centrally.
- All date and time operations must use `Asia/Kuala_Lumpur`.

---

# 4. Project Folder Structure

Current repository layout:

```text
lifeos/
│
├── .github/
│   └── workflows/
│       └── deploy.yml
│
├── src/
│   ├── appsscript.json
│   ├── Code.gs
│   ├── Config.gs
│   ├── Database.gs
│   ├── Auth.gs
│   ├── Utils.gs
│   ├── Dashboard.gs
│   ├── TaskManager.gs
│   ├── HabitTracker.gs
│   ├── ExpenseTracker.gs
│   ├── Journal.gs
│   ├── GeminiService.gs
│   ├── PromptActions.gs
│   ├── AiLog.gs
│   ├── Integrations.gs
│   ├── CalendarService.gs
│   ├── DriveService.gs
│   ├── GmailService.gs
│   ├── Index.html
│   ├── Logo.html
│   ├── GoogleLogo.html
│   ├── Styles.html
│   ├── Scripts.html
│   └── modules/
│       ├── Tasks.html
│       ├── Habits.html
│       ├── Expenses.html
│       ├── Journal.html
│       ├── Calendar.html
│       ├── AI.html
│       └── Settings.html
│
├── .clasp.json.example
├── .claspignore
├── .gitignore
└── README.md
```

clasp uses `rootDir: "src"`, so `src/appsscript.json` is the Apps Script manifest.

HTML partials are included through Apps Script HTML Service. Copy `.clasp.json.example` to `.clasp.json` locally and insert the Script ID. `.clasp.json` is gitignored.

---

# 5. Database Design

Google Sheets acts as the primary database.

The application automatically initializes its database using a setup function.

Database spreadsheet name:

`LifeOS_Database`

The system creates the following worksheets.

## 5.1 TASKS

| Field | Description |
|---|---|
| task_id | Unique identifier |
| title | Task title |
| description | Task description |
| priority | Low / Medium / High |
| due_date | Task deadline |
| status | Pending / In Progress / Completed |
| created_at | Creation timestamp |
| updated_at | Last update timestamp |
| calendar_event_id | Linked Google Calendar event, set when a task deadline is synced |

## 5.2 HABITS

| Field | Description |
|---|---|
| habit_id | Unique identifier |
| name | Habit name |
| category | Habit category |
| target_frequency | Daily / Weekly |
| description | Habit description |
| is_active | Active status |
| created_at | Creation timestamp |

## 5.3 HABIT_LOGS

| Field | Description |
|---|---|
| log_id | Unique identifier |
| habit_id | Related habit |
| log_date | Completion date |
| completed | Boolean |
| created_at | Record timestamp |

## 5.4 EXPENSES

| Field | Description |
|---|---|
| expense_id | Unique identifier |
| date | Transaction date |
| category | Expense category |
| description | Transaction description |
| amount | Transaction amount |
| type | Income / Expense |
| created_at | Creation timestamp |

## 5.5 JOURNAL

| Field | Description |
|---|---|
| journal_id | Unique identifier |
| date | Journal date |
| mood | Mood indicator |
| title | Journal title |
| content | Journal content |
| created_at | Creation timestamp |
| updated_at | Last update timestamp |

## 5.6 SETTINGS

| Field | Description |
|---|---|
| key | Configuration key |
| value | Configuration value |

Current keys include `schema_version`, `timezone`, `currency`, `initialized_at`, `display_name`, Drive folder ids, last backup/report markers, and Gmail schedule flags. Schema version is `3`.

## 5.7 AI_LOGS

| Field | Description |
|---|---|
| log_id | Unique identifier |
| created_at | Record timestamp |
| source | `assistant` or `dashboard_insight` |
| event | `prompt`, `insight`, `apply`, `cancel`, or `local` |
| prompt | Original user prompt |
| prompt_key | Normalized prompt used for repeat matching |
| fingerprint | Hash of the LifeOS data used for that prompt |
| kind | `advise`, `clarify`, `write`, `insight`, `apply`, `cancel`, `local`, or `error` |
| answer | Assistant reply or apply result |
| actions_json | Validated write actions, including record IDs, used only to rebuild a proposal |
| proposal_id | Linked write proposal |
| gemini_called | Whether that event called Gemini |
| reused_from | Earlier log id when the result was reused |
| outcome | `pending`, `applied`, `cancelled`, `partial`, `failed`, `advise`, `clarify`, `advised`, `reused`, or `local` |
| model | Gemini model used or reused |
| used_data | Routed LifeOS modules for that prompt, which can include `calendar` |

LifeOS keeps the newest 400 log rows. Logging does not invalidate the Sheets read cache.

## Database Rules

- Never recreate or overwrite an existing database containing user data.
- Never delete existing worksheet records during normal application startup.
- Use unique identifiers for all records.
- Validate data before inserting into Sheets.
- Use LockService for operations susceptible to concurrent writes.
- Use batch reads and writes where possible.
- Handle empty worksheets properly.
- Maintain consistent date formatting.
- Database initialization must be idempotent.
- Implement database schema versioning for future upgrades.

---

# 6. Application Modules

## Module 1: Dashboard

The dashboard is the main landing page.

Display:

- A greeting header with the owner's display name, a morning, afternoon, evening, or night greeting from the `Asia/Kuala_Lumpur` clock, today's date, global **Search LifeOS**, a notification list, and the profile initial.
- Four metric cards: task completion, today's habit checks, today's spend, and month balance.
- Today's priorities, ranked from overdue, due today, and priority. Open tasks can be marked complete from the dashboard.
- Task completion as a donut of completed, pending, and overdue work, with a secondary note for the selected date range.
- Habit consistency: remaining habits for today, this week's day circles, streak, and weekly completion.
- Monthly cash flow as a category donut with income, expenses, and balance.
- Upcoming schedule for today and tomorrow from Calendar, plus open task deadlines.
- Recent activity feed.
- LifeOS Intelligence: Gemini daily insight, when the API key is configured.
- Sidebar Google Workspace connection status, with the Google logo. The same status appears in the mobile More sheet.
- A floating LifeOS assistant bot at the bottom of the dashboard. Open it to ask a question or propose a confirmed record change without leaving the dashboard. On a phone, the assistant opens as a full-screen chat with the reply above a compact composer, and Confirm stays visible for proposed changes. Repeated prompts reuse the assistant log when LifeOS data is unchanged.

The date filter sits in a collapsed **Date range** control and defaults to the first of the current month through today. Presets are **Today**, **7 days**, and **This month**. Range completion uses that filter. Open-task counts, today's habits, cash flow, and upcoming deadlines stay current. On the first day of a month, **This month** is a one-day slice, so later deadlines in the month drop out of the range completion note until the end date is widened.

Global search looks through tasks, habits, expenses, and journal entries after two characters and opens the matching module. Notifications list overdue tasks, habits still open today, and today's calendar events. The display name is stored in Settings and falls back to the signed-in email.

Dashboard requirements:

- Use dynamic data from Google Sheets.
- Update statistics without refreshing the entire page.
- Provide visual charts.
- Include date-based filtering.
- Provide shortcuts to other modules.
- Label which views follow the date range and which use the current day or month.
- Prefer progress, timelines, donuts, and cash-flow summaries, with the four top metric cards used as a compact daily snapshot.

## Module 2: Task Manager

Features:

- Create new tasks.
- Edit existing tasks.
- Delete tasks with confirmation.
- Mark tasks as completed.
- Change task priority.
- Set deadlines. Creating or editing a task with a deadline adds or updates that deadline on Calendar when Calendar is available.
- Filter by status.
- Filter by priority.
- Search tasks.
- Display overdue tasks.

Task statuses:

- Pending
- In Progress
- Completed

## Module 3: Habit Tracker

Features:

- Create habits.
- Edit habits.
- Archive habits.
- Restore archived habits.
- Daily completion tracking.
- Weekly completion overview.
- Monthly habit calendar.
- Habit streak calculation.
- Completion percentage.

Suggested habit categories:

- Health
- Exercise
- Learning
- Productivity
- Personal
- Financial

Habits are archived rather than hard-deleted. Existing habit logs stay in `HABIT_LOGS`.

## Module 4: Expense Tracker

Features:

- Record income.
- Record expenses.
- Categorize transactions.
- Edit transactions.
- Delete transactions.
- Monthly financial summary.
- Expense breakdown charts.
- Income versus expenses.
- Monthly balance calculation.

Currency:

`MYR (RM)`

Default categories:

- Food
- Transportation
- Shopping
- Bills
- Entertainment
- Health
- Education
- Other

Financial calculations must be based on actual database records.

Never generate or fabricate financial figures.

## Module 5: Daily Journal

Features:

- Create daily journal.
- Edit journal entries.
- Delete journal entries.
- Mood tracking.
- Search journal.
- View previous entries.
- Monthly journal overview.

Suggested mood options:

- Happy
- Productive
- Neutral
- Tired
- Stressed
- Motivated

## Module 6: Gemini AI Assistant

Gemini AI acts as the personal productivity assistant.

Features:

- Daily planning assistance.
- Task prioritization.
- Productivity analysis.
- Habit improvement suggestions.
- Financial spending summaries.
- Journal reflection assistance.
- Weekly productivity reports.
- Confirm-then-write changes for Tasks, Habits, Expenses, and Journal.
- Confirm-then-write Calendar event creates.

AI must use relevant information from the user's actual LifeOS database.

Example prompts:

"Help me prioritize today's tasks."

"Analyze my expenses this month."

"Which habits have I consistently missed?"

"Give me a productivity summary for this week."

"Help me plan tomorrow based on my pending tasks."

"Add a high priority task due tomorrow."

"Check in my habit for today."

"Log RM12 lunch today."

"Add dentist tomorrow at 3pm."

Question-style prompts still return advice. Create, update, delete, and habit check-in prompts for Tasks, Habits, Expenses, and Journal return a proposal. A prompt that adds a Calendar event also returns a proposal. LifeOS writes Sheets or Calendar only after **Confirm**. Cancel discards the proposal. A prompt may propose up to 5 changes. Habit delete archives the habit and leaves existing logs in `HABIT_LOGS`. Completing a task is an update to `Completed`. A habit check-in writes `HABIT_LOGS` for the named date, defaulting to today. Adding an event from the assistant uses the chat message itself. Confirm creates the event on the default calendar. The assistant does not open the Calendar event form.

Each new assistant prompt makes one Gemini call. Confirm, Cancel, matching, validation, and apply stay in Apps Script and do not call Gemini again. Advice replies are rendered as markdown after HTML is escaped. Proposal labels are escaped text.

Open Calendar, Calendar edit or delete, Drive, and Gmail actions started from the assistant are logged in `AI_LOGS` as local actions with no Gemini call. The **New event** chip asks you to describe the event in chat, then the typed request goes through Gemini. LifeOS writes every assistant prompt, dashboard insight, confirm, cancel, and local Google action to `AI_LOGS`. If the same prompt is asked again and the routed LifeOS data fingerprint is unchanged, LifeOS reuses the stored advice or rebuilds the stored proposal after revalidating the records. A calendar-routed fingerprint includes events from today through the next 14 days. A reused reply does not call Gemini. After records or Calendar events change, or after a write is applied, the next identical prompt calls Gemini again. Recent confirmed actions are also sent with a new Gemini catalog so later proposals can follow the same mapping style. The AI Assistant page shows the log and the Gemini-call / reuse counts.

The same assistant is available from the dashboard as a floating bot at the bottom of the page. It uses the same prompt, confirmation, apply, logging, and reuse flow as the AI Assistant page. Both surfaces keep a conversation thread. After Send, the submitted message rises from the input into the thread, then the assistant reply appears below it. On a narrow screen, the dashboard bot opens as a full-screen chat sheet. The AI Assistant page uses a chat layout: the conversation fills the screen, suggested prompts scroll sideways, and the composer stays at the bottom. Enter sends a message. Shift+Enter adds a new line.

The dashboard also requests a concise daily insight from `askGemini`. That insight is cached in the browser for the current date and can be refreshed on demand. A non-refresh insight can reuse a matching `AI_LOGS` entry. **Refresh insight** always calls Gemini. A confirmed prompt write refreshes the affected screens and does not auto-refresh the daily insight.

## Module 7: Calendar, Drive, and Gmail

These integrations are optional. If Calendar, Drive, or Gmail is unavailable, dashboard stats and CRUD still work.

Calendar uses the owner's default calendar.

- Show today's events on the dashboard.
- Show today and upcoming events on the Calendar page.
- Create, update, and delete events from the Calendar form and list, the same way Tasks, Habits, Expenses, and Journal use New / Edit / Delete.
- Creating or editing a task with a deadline adds or updates an all-day Calendar event when Calendar is available. Clearing the deadline removes the linked event. Completing a task or changing its priority updates the linked event when one already exists.
- **Add to Calendar** and **Update Calendar** remain available as a manual retry when a task has a deadline.
- Deleting a task also removes its linked Calendar event when Calendar is available. Deleting a Calendar event clears the matching `calendar_event_id` on the task.
- Calendar remains optional. If Calendar is unavailable, the task still saves in Sheets.

Drive keeps the live `LifeOS_Database` spreadsheet unchanged.

- **Backup now** copies the spreadsheet into `LifeOS_Backups` as `LifeOS_Database_Backup_yyyy-MM-dd_HHmmss`. Confirm before the copy starts.
- The newest 10 backups are kept.
- **Export monthly report** writes actual task, habit, finance, and journal figures to `LifeOS_Reports`. Confirm before the export starts.
- Delete a listed backup or report from Settings. The live spreadsheet cannot be deleted.
- Journal attachments are not part of this phase.

Gmail sends only to the owner address stored as `OWNER_EMAIL`.

- Send a productivity summary, selected reminders, or a weekly report on demand. Confirm before mail is sent.
- Optional daily reminders at 08:00 and a Monday 08:00 weekly report can be enabled in Settings.
- Schedules stay off until they are turned on.

The assistant can add a Calendar event from a typed request such as **Add dentist tomorrow at 3pm**, or from the **New event** chip, which asks you to describe the event in chat. Confirm creates the event on Calendar. Edit and delete still use the Calendar page. **Backup now**, **Send summary**, and the other Drive or Gmail chips still open the usual confirm flow and do not call Gemini.

## Gemini Integration Rules

- Use Gemini API through Google Apps Script backend.
- Store API credentials in Script Properties.
- Never expose API credentials to browser JavaScript.
- Handle API errors and quota limitations.
- Validate user input.
- Only send relevant data to Gemini.
- Do not send unnecessary personal information.
- Gemini may propose Task, Habit, Expense, Journal, and Calendar event creates. Do not allow AI responses to modify records or Calendar without explicit user confirmation.
- Do not send Drive or Gmail form actions through Gemini. Calendar event create from the assistant uses the same confirm-then-write flow as other prompt changes. A confirmed task write with a deadline may still sync that deadline to Calendar locally after save.
- Use one Gemini call per new assistant prompt. Apply, confirm, cancel, ID matching, validation, logging, and repeated-prompt reuse stay local.
- Send only the routed compact catalog. Reuse the Sheets read cache. Do not auto-retry Gemini after a quota or empty-response error.
- Reuse a stored assistant result only when the normalized prompt and LifeOS data fingerprint both match.
- Do not assume a particular Gemini model is always available. Make the model configurable through Script Properties.

If `GEMINI_MODEL` is empty, the backend falls back to `gemini-3.5-flash-lite`.

---

# 7. User Interface & Design Guidelines

The application must use a premium dark dashboard design.

Design inspiration:

- Linear
- Raycast
- Notion
- Modern SaaS dashboards

## Visual Direction

Color palette:

| Element | Color |
|---|---|
| Background | #101114 |
| Sidebar | #15161A |
| Card | #191B20 |
| Border | #292C34 |
| Primary Accent | #A78BFA |
| Success | #6EE7B7 |
| Main Text | #F1F2F5 |
| Secondary Text | #9297A5 |

## UI Requirements

- Responsive sidebar with the LifeOS mark, Google logo, icon navigation, active states, desktop collapse, and Google Workspace connection status. A collapsed sidebar keeps the Google mark visible. On the desktop web view, the sidebar stays in place while the page scrolls.
- Settings Integrations heading uses the Google logo. Mobile More includes a Google Workspace status row that opens Settings.
- Dashboard greeting, global search, notification list, and profile chip in the top bar. On screens below 768px the same LifeOS mark sits at the left of the top bar and returns to the dashboard.
- Browser tab icon, More sheet header, assistant header, and loading overlay use the same LifeOS mark.
- Mobile bottom navigation below 768px, with Home, Tasks, Habits, Finance, and More.
- More sheet for Journal, Calendar, AI Assistant, and Settings on narrow screens.
- Mobile assistant chat: dashboard bot as a full-screen sheet, AI Assistant page with a pinned composer, and Confirm/Cancel kept next to the proposal.
- Modern typography.
- Consistent spacing.
- Rounded cards.
- Subtle hover animations.
- Clear visual hierarchy.
- Modern data visualization.
- Skeleton loading indicators.
- Empty states.
- Error messages.
- Success notifications.
- Confirmation dialogs.
- Mobile-responsive layouts.
- **Add to Home** on mobile or a narrow screen, hidden when the page is already opened as a home-screen app.

Avoid excessive gradients, unnecessary animations and overcrowded dashboards.

The application should feel like a professionally developed SaaS product.

The Habits weekly overview and monthly habit heatmap keep a minimum row width and scroll sideways on small screens.

---

# 8. Authentication & Security

The application is intended for personal use only.

Requirements:

- Restrict access to the owner's Google account.
- Do not implement public registration.
- Use Google Apps Script Web App access controls.
- Validate the current user's identity where supported by the Workspace deployment configuration.
- Never assume `Session.getActiveUser().getEmail()` is always available.
- Do not rely solely on frontend authentication.
- Keep API keys in Script Properties.
- Never commit secrets to GitHub.
- Avoid storing unnecessary sensitive personal information.
- Validate all backend operations.

Required web app deployment settings:

- **Execute as:** Me
- **Who has access:** Only myself

`src/appsscript.json` sets `executeAs` to `USER_DEPLOYING` and `access` to `MYSELF`.

Owner-only access depends on that Google deployment control. Google sign-in on an **Only myself** web app is the login for this personal app. Under `USER_DEPLOYING`, Apps Script often cannot see the visitor email, so the server identity check is a backup beside **Only myself**.

Important:

Apps Script deployment permissions and Google Workspace administrator policies may affect identity access and authorization.

Do not implement an authentication workaround that exposes the application publicly.

---

# 9. Google Services Integration

Calendar, Drive backup, and Gmail notifications are implemented. Journal attachments remain later work.

## Google Calendar

- Display today's events.
- Display upcoming events.
- Create calendar events from the Calendar page, or from the assistant after Confirm.
- Update existing events.
- Delete events from the Calendar page. Deleting a linked event clears `calendar_event_id` on the matching task.
- Sync task deadlines when a task with a deadline is created or edited, remove the linked event when the deadline is cleared, and keep a manual **Add to Calendar** / **Update Calendar** retry.

## Google Drive

- Store exported reports.
- Backup database information.
- Export monthly reports.

Journal attachments are still deferred.

## Gmail

- Send productivity summaries.
- Send selected reminders.
- Send weekly reports.

All integrations are optional and do not block the core application.

After `clasp push`, re-authorize the Apps Script project so Calendar, Gmail send, and trigger scopes are granted. Until that happens, Settings shows which services still need permission.

---

# 10. Development Standards

Cursor must follow these standards when developing LifeOS.

## Coding Standards

1. Use Google Apps Script V8 runtime.
2. Use modern JavaScript syntax supported by Apps Script V8.
3. Use vanilla JavaScript for frontend logic.
4. Avoid unnecessary frameworks.
5. Keep backend and frontend responsibilities separated.
6. Use reusable functions.
7. Use descriptive function names.
8. Avoid duplicated business logic.
9. Include proper error handling.
10. Write readable and maintainable code.

## Backend Standards

- Use `google.script.run` for frontend-to-backend communication.
- Implement success and failure handlers.
- Never access Google Sheets directly from frontend.
- Centralize database access functions.
- Use batch operations when possible.
- Implement proper input validation.
- Use `LockService` for concurrent writes.
- Avoid excessive calls to Google Sheets.
- Cache read payloads in `CacheService` and invalidate that cache after writes.
- Honor `forceRefresh` so the UI **Refresh** action can skip cache.

## Frontend Standards

- Use semantic HTML.
- Escape dynamic user-generated content.
- Never inject untrusted HTML directly.
- Use reusable UI components and functions.
- Keep UI responsive.
- Avoid unnecessary full-page reloads.
- Provide clear feedback for user actions.

## Error Handling

Every backend operation must return a predictable result or throw a handled error.

Example response:

```javascript
{
  success: true,
  message: "Task created successfully",
  data: {}
}
```

Do not expose internal stack traces or credentials to frontend users.

---

# 11. Setup, GitHub & Deployment

## First-time setup

1. Create an Apps Script project named `LifeOS`.
2. Enable the Apps Script API.
3. Install Node.js and `npm install -g @google/clasp`.
4. Run `clasp login`.
5. Copy `.clasp.json.example` to `.clasp.json` and set the Script ID.
6. Run `clasp push`.
7. In Apps Script, deploy as a Web app with **Execute as: Me** and **Who has access: Only myself**.
8. Open the web app once and confirm `LifeOS_Database` appears in Drive.
9. Open the Apps Script project, run `authorizeIntegrations`, and approve Calendar, Gmail, and trigger permissions.
10. After each production deploy, hard-refresh the live URL. A cached browser tab can keep showing an older UI.

## Script Properties

Set these in Apps Script: Project Settings → Script Properties.

| Property | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini API key. Required for the assistant. |
| `GEMINI_MODEL` | Optional model name. Defaults to `gemini-3.5-flash-lite`. |
| `LIFEOS_SPREADSHEET_ID` | Set automatically after database initialization. |
| `OWNER_EMAIL` | Set automatically when Apps Script can read the owner email. Used as the only Gmail recipient. |

Never put the Gemini key in frontend files, README, or GitHub.

`src/appsscript.json` requests Sheets, Drive, Calendar, Gmail send, trigger, external request, and email identity scopes.

## clasp commands

Use Google clasp to synchronize local source code with Google Apps Script.

```bash
npm install -g @google/clasp

clasp login

clasp pull

clasp push

clasp deployments

clasp deploy
```

`clasp push` updates the project HEAD. A versioned production deployment must be created or updated with `clasp deploy`.

The `/dev` URL follows the latest pushed HEAD. A versioned web app URL stays on its pinned version until it is redeployed.

Local `src/appsscript.json` sets the project timezone to `Asia/Kuala_Lumpur`. App date helpers also pass that timezone explicitly. If a pulled Apps Script manifest still shows another timezone, re-push the local manifest so the deployed project matches source. Both `Asia/Kuala_Lumpur` and `Asia/Singapore` are UTC+8.

## Git workflow

```bash
git add .
git commit -m "Implement task manager"
git push origin main
```

## Optional GitHub Actions deploy

`.github/workflows/deploy.yml` can push source with clasp on manual `workflow_dispatch`. It requires these repository secrets:

- `CLASPRC_JSON`
- `CLASP_JSON`

## Deployment requirements

- Maintain GitHub as the source of truth.
- Do not manually edit deployed production code.
- Test changes before deployment.
- Use a separate development Apps Script project if necessary.
- Never commit `.clasprc.json`.
- Never commit `.clasp.json` when it contains the Script ID.
- Never commit API keys.
- Protect production deployment credentials.
- Keep deployment IDs, Script IDs, and spreadsheet IDs out of public documentation.

---

# 12. Development Roadmap

Development must be performed incrementally.

## Phase 1 – Foundation

- [x] Initialize project structure.
- [x] Configure clasp.
- [x] Configure GitHub repository.
- [x] Create database initialization.
- [x] Implement database helper functions.
- [x] Create application layout.
- [x] Implement dashboard.

## Phase 2 – Core Modules

- [x] Task Manager CRUD.
- [x] Habit Tracker CRUD.
- [x] Habit completion tracking.
- [x] Expense Tracker CRUD.
- [x] Daily Journal CRUD.

## Phase 3 – Gemini AI

- [x] Configure Gemini API.
- [x] Implement secure API integration.
- [x] Build AI assistant interface.
- [x] Add task analysis.
- [x] Add financial analysis.
- [x] Add productivity recommendations.

The assistant reads relevant task, habit, expense, and journal summaries on the server. Live signed-in replies were confirmed on the production web app after `GEMINI_API_KEY` was stored in Script Properties.

## Phase 4 – Google Integrations

- [x] Google Calendar integration.
- [x] Google Drive backup.
- [x] Gmail notifications.

Calendar, Drive backup, monthly report export, and Gmail send-now plus optional schedules are in source. Journal attachments stay deferred. After push, re-authorize the web app and confirm the live deployment includes the new scopes. On the live Settings page, Calendar, Drive, Gmail, and triggers showed Ready with schedules left off.

## Phase 5 – Quality & Deployment

- [x] Test all CRUD operations.
- [x] Test database integrity.
- [x] Test responsive layouts.
- [x] Test error handling.
- [x] Review security.
- [x] Deploy production Web App.
- [x] Update documentation.

CRUD, integrity, validation, layouts, and security were reviewed. The signed-in production web app was then opened as the owner account: Dashboard, Tasks, Habits, Expenses, Journal, Calendar, AI Assistant, and Settings all loaded real data. Gemini answered from the live Sheets records. The production deployment matches current source and remains restricted to the owner.

## Phase 6 – Prompt CRUD

- [x] Interpret assistant prompts as advice, clarification, or a write proposal.
- [x] Propose Task, Habit, Expense, and Journal changes from a simple prompt, including habit check-in.
- [x] Require confirmation before any prompt-based Sheets write.
- [x] Keep one Gemini call per prompt and apply confirmed changes locally.
- [x] Bump the app version to 2.0.0 without changing the Sheets schema.

Prompt CRUD is in source. Current source also proposes Calendar event creates from the assistant after Confirm. After clasp push, redeploy the versioned web app so the live URL serves the latest source. Residual v1 quality notes below remain later patch items.

## Phase 7 – Assistant logs

- [x] Record assistant prompts, dashboard insights, confirms, and cancels in `AI_LOGS`.
- [x] Reuse a previous result for a repeated prompt when LifeOS data is unchanged.
- [x] Revalidate a reused write proposal before showing Confirm again.
- [x] Show reuse status and recent logs on the AI Assistant page.
- [x] Bump the app version to 2.1.0 and the schema version to 3 for the new worksheet.

Assistant logging is in source. After clasp push, redeploy the versioned web app so the live URL serves the latest source. The first load creates `AI_LOGS` and leaves existing records intact.

Current source after v2.1.0 also:

- Syncs a task deadline to Calendar when a task with a due date is created or edited.
- Removes the linked event when the deadline is cleared, and updates a linked event when the task is completed or its priority changes.
- Lets the assistant propose a Calendar event create from chat, then writes that event only after Confirm. Task deadline sync still happens locally after a task save.

## Known issues

These items were listed before the v1 checkup and are now closed:

- The Habits weekly overview now scrolls inside the week card on a narrow phone layout.
- The first paint title is `Dashboard`.
- Mobile uses bottom navigation and a More sheet instead of a drawer.

These residual items remain open for a later patch:

1. Dashboard range completion still follows the date filter. The default range is the first of the current month through today, so tasks due outside that window drop out of the range note. Open-task counts on the command strip use the full task list.
2. When Sheets returns a datetime as a `Date`, `readSheetObjects_` formats it as `yyyy-MM-dd`. `created_at` and `updated_at` can lose the time portion, which can affect recent-activity order.
3. Server authorization can fail open when Apps Script does not return a visitor email. Keep the web app on **Only myself**.
4. The web app currently allows embedding with `XFrameOptionsMode.ALLOWALL`.

Smaller notes: monthly cash flow always uses the current calendar month while range completion uses the date filter. Current source widens module search fields so placeholders stay fully visible, and the dashboard no longer shows a success banner on every reload.

## Remaining work after v1

Optional follow-up, suitable for a later patch:

- Decide whether dashboard range completion should ignore the date filter or default to a wider range.
- Preserve datetime on `created_at` and `updated_at` reads.
- Optionally switch `XFrameOptionsMode` away from `ALLOWALL`.
- Re-push `appsscript.json` if the deployed manifest timezone should match `Asia/Kuala_Lumpur`.
- Polish drawer Refresh if a later mobile layout brings the drawer back.

Journal attachments remain later work.

---

# 13. Instructions for Cursor AI

You are the lead software architect and senior Google Apps Script developer for the LifeOS project.

Your responsibility is to develop a complete, working and maintainable application based on this README.

Follow these instructions strictly.

### Before Coding

1. Inspect the entire existing project structure.
2. Read this README completely.
3. Understand the current database design.
4. Identify existing files and implementations.
5. Check whether a feature already exists before implementing it.
6. Avoid creating duplicate functions or files.
7. Identify architectural problems before modifying code.

### During Development

1. Develop one module at a time.
2. Follow the defined folder structure.
3. Maintain consistency across all modules.
4. Reuse existing database helper functions.
5. Maintain compatibility with Google Apps Script V8.
6. Do not introduce Node.js-only functionality into Apps Script runtime files.
7. Do not hardcode credentials.
8. Do not use unsupported browser or server APIs.
9. Do not modify unrelated modules unnecessarily.
10. Ensure that every UI button and interaction performs its intended action.

### Database Protection

The Google Sheets database is the application's primary data source.

Never:

- Delete existing user records during initialization.
- Recreate an existing database unnecessarily.
- Change existing column names without a migration plan.
- Overwrite existing records accidentally.
- Assume the database is empty.

Any database schema modification must be documented and implemented through a safe migration process.

### After Completing Each Module

1. Review the source code.
2. Check for syntax errors.
3. Verify backend functions.
4. Verify frontend integration.
5. Test CRUD operations.
6. Check error handling.
7. Update the development checklist.
8. Update this README when architecture changes.

### Important Development Rule

Do not attempt to implement the entire application in one massive operation.

Work incrementally, ensure each module works correctly, and maintain a stable application throughout development.

If something is unclear, inspect the existing implementation and make the smallest safe change rather than inventing a new architecture.

---

# 14. Definition of Done

LifeOS v1.0.0 is considered complete when:

- The application is accessible through Google Apps Script Web App.
- The dashboard displays actual database information.
- Users can manage tasks.
- Users can track habits.
- Users can record income and expenses.
- Users can create and manage journal entries.
- Gemini AI can analyze relevant personal productivity data.
- Optional Calendar, Drive backup, and Gmail notifications work when authorized.
- Data persists in Google Sheets.
- Application access is restricted to the intended user.
- The application works on desktop and mobile.
- Source code is maintained in GitHub.
- Deployment through clasp is working.

v1.0.0 is complete for personal use: the production web app is accessible to the owner, the listed modules work against Sheets, Gemini can analyze live data, and clasp deployment is in place. Residual items in Section 12 are follow-up quality notes for a later patch.

LifeOS v2.0.0 additionally requires prompt-based CRUD with confirmation:

- A simple assistant prompt can propose Task, Habit, Expense, and Journal changes, including habit check-in.
- Gemini does not write Sheets until the owner confirms the proposal.
- Confirm and apply do not make a second Gemini call.
- Existing v1 records remain intact because prompt CRUD did not change those worksheets.

LifeOS v2.1.0 additionally requires assistant logging and repeated-prompt reuse:

- Assistant conversations and confirm/cancel actions are stored in `AI_LOGS`.
- A repeated prompt with unchanged LifeOS data reuses the stored result and skips Gemini.
- Schema version is `3` so existing databases gain the `AI_LOGS` worksheet without rewriting other records.

v2.1.0 is implemented in source. Current source also auto-syncs task deadlines to Calendar after a task save, and can propose Calendar event creates from the assistant after Confirm.

LifeOS v2.2.0 additionally requires the command-center dashboard:

- The dashboard greets the owner, searches LifeOS records, and shows metric cards, donuts, and a schedule rail.
- Open tasks and remaining habits can be checked off from the dashboard.
- The live pinned web app serves the latest source only after a versioned clasp deploy.

---

# 15. Final Project Objective

LifeOS is intended to become a personal digital command center.

It should not merely store information.

It should help the user:

- Organize daily life.
- Improve productivity.
- Build better habits.
- Understand personal finances.
- Reflect on personal progress.
- Make better daily decisions through AI assistance.

**Build a system that is practical, intelligent, visually polished, and reliable.**

**LifeOS – Your Life, Your System.**
