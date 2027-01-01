# LifeOS – Google Edition

**Version:** 1.0.0  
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

LifeOS v1.0.0 is implemented and deployed for personal use.

Phases 1–5 are complete in source: foundation, core modules, the Gemini assistant, optional Google Calendar, Drive backup, and Gmail integrations, plus a versioned production web app that matches current source.

The signed-in owner web app loads real Sheets data, all eight modules, and live Gemini replies. Residual quality and access-control notes remain in [Section 12](#12-development-roadmap). Personal v1 use can continue with those notes open.

Journal attachments stay deferred.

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
│   ├── Integrations.gs
│   ├── CalendarService.gs
│   ├── DriveService.gs
│   ├── GmailService.gs
│   ├── Index.html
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
| calendar_event_id | Linked Google Calendar event, set only after an explicit sync |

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

Current keys include `schema_version`, `timezone`, `currency`, `initialized_at`, Drive folder ids, last backup/report markers, and Gmail schedule flags. Schema version is `2`.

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

- Daily command strip: open tasks, today's habit checks, today's spend, and month balance.
- Today's priorities, ranked from overdue, due today, and priority.
- Today's calendar events, when Calendar is authorized.
- Task completion progress and status distribution, with a secondary note for the selected date range.
- Habit consistency: today's progress plus this week's completion heatmap.
- Cash flow for the current calendar month, income-versus-expense comparison, and daily movement.
- Upcoming deadlines as a chronological timeline.
- Recent activity feed.
- Gemini AI daily insight, when the API key is configured.

The date filter defaults to the first of the current month through today. Presets are **Today**, **7 days**, and **This month**. Range completion uses that filter. Open-task counts, today's habits, cash flow, and upcoming deadlines stay current. On the first day of a month, **This month** is a one-day slice, so later deadlines in the month drop out of the range completion note until the end date is widened.

Dashboard requirements:

- Use dynamic data from Google Sheets.
- Update statistics without refreshing the entire page.
- Provide visual charts.
- Include date-based filtering.
- Provide shortcuts to other modules.
- Label which views follow the date range and which use the current day or month.
- Prefer progress, timelines, heatmaps, and cash-flow summaries over repeated statistic cards.

## Module 2: Task Manager

Features:

- Create new tasks.
- Edit existing tasks.
- Delete tasks with confirmation.
- Mark tasks as completed.
- Change task priority.
- Set deadlines.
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

AI must use relevant information from the user's actual LifeOS database.

Example prompts:

"Help me prioritize today's tasks."

"Analyze my expenses this month."

"Which habits have I consistently missed?"

"Give me a productivity summary for this week."

"Help me plan tomorrow based on my pending tasks."

The assistant is read-only. It returns advice in the UI and does not write records to Sheets. Replies are rendered as markdown after HTML is escaped.

The dashboard also requests a concise daily insight from the same assistant. That insight is cached in the browser for the current date and can be refreshed on demand.

## Module 7: Calendar, Drive, and Gmail

These integrations are optional. If Calendar, Drive, or Gmail is unavailable, dashboard stats and CRUD still work.

Calendar uses the owner's default calendar.

- Show today's events on the dashboard.
- Show today and upcoming events on the Calendar page.
- Create and update events.
- Add or update a task deadline on Calendar only when the user clicks **Add to Calendar** or **Update Calendar**.
- Calendar delete is not part of v1. Events can be removed in Google Calendar itself.

Drive keeps the live `LifeOS_Database` spreadsheet unchanged.

- **Backup now** copies the spreadsheet into `LifeOS_Backups` as `LifeOS_Database_Backup_yyyy-MM-dd_HHmmss`.
- The newest 10 backups are kept.
- **Export monthly report** writes actual task, habit, finance, and journal figures to `LifeOS_Reports`.
- Journal attachments are not part of this phase.

Gmail sends only to the owner address stored as `OWNER_EMAIL`.

- Send a productivity summary, selected reminders, or a weekly report on demand.
- Optional daily reminders at 08:00 and a Monday 08:00 weekly report can be enabled in Settings.
- Schedules stay off until they are turned on.

## Gemini Integration Rules

- Use Gemini API through Google Apps Script backend.
- Store API credentials in Script Properties.
- Never expose API credentials to browser JavaScript.
- Handle API errors and quota limitations.
- Validate user input.
- Only send relevant data to Gemini.
- Do not send unnecessary personal information.
- Do not allow AI responses to directly modify database records without explicit user confirmation.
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

- Responsive sidebar with icon navigation, active states, and desktop collapse.
- Mobile bottom navigation below 768px, with Home, Tasks, Habits, Finance, and More.
- More sheet for Journal, Calendar, AI Assistant, and Settings on narrow screens.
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
- Create calendar events.
- Update existing events.
- Sync task deadlines when explicitly requested.

Event delete is not implemented in LifeOS. Use Google Calendar to remove an event.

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

Smaller notes: search placeholders can clip on desktop, the dashboard success banner returns when Dashboard reloads, Calendar events can be edited but not deleted in LifeOS, and monthly cash flow always uses the current calendar month while range completion uses the date filter.

## Remaining work after v1

Optional follow-up, suitable for a later patch:

- Decide whether dashboard range completion should ignore the date filter or default to a wider range.
- Preserve datetime on `created_at` and `updated_at` reads.
- Optionally switch `XFrameOptionsMode` away from `ALLOWALL`.
- Re-push `appsscript.json` if the deployed manifest timezone should match `Asia/Kuala_Lumpur`.
- Polish search field width, banner dismiss, drawer Refresh, and Calendar delete if those become priorities.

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
