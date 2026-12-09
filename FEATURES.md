# Data Wizard Features

**App version:** 0.1.0 (`data-wizard/app/package.json`)

Everything a user can see and do in the Data Wizard web app. Data Wizard is a proof of concept: it runs locally, sign-in is simulated, and the services have no real security.

## Sign in and navigation

- **Sign in** with an email address. The password isn't checked. The default user is `loren.brown@data-wizard.demo`.
- **Clear sign-in errors:** an unknown email shows "No user found for that email"; other failures show "Sign-in failed. Try again."
- **Stay signed in** across page reloads.
- **Header tabs:** Home, Explorer, and Status (Status appears only in dev mode).
- **Mobile layout:** on small screens the header tabs and settings move into a menu drawer.
- **Not found page** with a "Back home" button.

## Landing page

- **Project README:** the landing page shows the project's README as a formatted document, with headings, lists, and checkboxes. Its links to other project documents open the files on GitHub in a new tab.

## User settings (user menu in the header)

- **Dark mode:** switch the whole app between light and dark themes. Saved per user.
- **Dev mode:** show or hide the Status tab. Saved per user.
- **Connections:** list, add, edit, and delete warehouse connections. Each connection has a name, an environment (demo, developer, test, or production), and an address. Deleting asks for confirmation.
- **Open Router Key:**
  - choose the AI model (Claude Opus 5.5, GPT-5, GPT-5 mini, or GPT-5 nano, through OpenRouter);
  - save a private API key (stored encrypted; only the last four characters are shown);
  - remove a saved key.
- **Sign out.**

## Warehouse Explorer

### Browsing
- **Warehouse tree:** every warehouse you can access, with its environment, schemas, tables, and views. The first warehouse opens automatically.
- **Data preview:** select a table to see sample rows right away.
  - Choose the sample size (1 to 1,000 rows) and reload.
  - Empty values show as "NULL".
  - A **Columns** tab lists each column's type, whether it can be empty, and its primary key.
- **Mobile:** the tree and the preview take turns on screen. Swipe right, or press Back, to return to the tree.

### Data quality
- **Evaluate:** right-click a table to check every column, or right-click a column to check just that one. The AI agent looks for issues such as:
  - inconsistent status values;
  - invalid email addresses;
  - missing values;
  - non-standard dates and phone numbers;
  - money not stored with two decimal places;
  - true/false values stored as text;
  - values that should be split, or moved to their own table.
- **Progress:** a spinner shows while a check runs.
- **Colour-coded results:** each checked column gets a dot: **green** (no issues), **yellow** (some issues), or **red** (serious issues). The Columns tab shows the score out of 5.
- **Plain-English details:** hover over a column to see each issue, why it matters, and the evidence found.
- **Results are remembered:** they're stored and reload when you reopen a table.

### Fixing issues
- **Fix:** right-click a table or column that has issues and choose **Fix**. The AI agent writes a corrected version of the table. Your warehouse is never changed.
  - A spinner covers the data preview while the fix runs, saying what's being fixed.
  - When it's done, the Explorer switches to the virtual view and shows the result as a **draft**.
  - Fixes can split data into new tables, combine tables, and change how columns are stored.
- **No code:** you see a short plain-English summary of each change, never SQL.
- **Original / Virtual toggle** (top right of the tree):
  - **Original** shows your real warehouse;
  - **Virtual** shows it with your fixes applied: fixed tables appear as `<table>_virtual`, alongside any new tables a fix created;
  - Virtual mode is marked with a yellow "Virtual" tag and a yellow outline on the tree and the preview;
  - the toggle is greyed out until a fix exists;
  - your selected table follows the toggle.
- **Approve or roll back:**
  - a banner shows the draft's summary with **Approve** and **Rollback**;
  - the same buttons appear next to the draft's tables in the tree;
  - after approving, **Rollback** undoes the most recent change.
- **Improve a fix:** fixing a table again improves its current fixed version, rather than starting over.
- **Reset:** clear every fix for a warehouse (asks for confirmation first).
- **Export** the approved fixes, ready for an engineer to use:
  - as a **SQL script** of views;
  - as a **dbt project**.

## Status (dev mode)

- One line per backend service (users, warehouse, agent, data quality, and transform), each with a coloured status dot and the state of everything it depends on.
- Checked every 5 seconds. A notification appears when a service goes down.

## Errors and feedback

- Failed actions show a short message. If no API key is saved, the message explains how to add one; if there's nothing to fix, it says to run Evaluate first.
- Success messages confirm saves, deletes, and changes.
