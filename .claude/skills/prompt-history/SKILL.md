---
name: prompt-history
description: Log the user's prompt in the project prompt history (AI Ussage/prompts/HISTORY.md). Use for every user prompt (a UserPromptSubmit hook reminds you), or when asked to update the prompt history.
---

## When to Use
After every user prompt. A `UserPromptSubmit` hook in `.claude/settings.json` reminds you each time.

## Steps
1. Run `date "+%Y-%m-%d %H:%M %Z"` to get the local date and time the prompt arrived.
2. At the end of your turn, add one row to `./AI Ussage/prompts/HISTORY.md` (the folder is spelled `AI Ussage`):
   `| # | YYYY-MM-DD | HH:MM TZ | IMPACT | prompt | outcome |`
   - **#**: one more than the last row
   - **IMPACT**: `LOW` (questions, small tweaks, docs), `MEDIUM` (plan decisions, scripts, behavior changes in one area), or `HIGH` (new features, architecture changes, plan approval)
   - **prompt**: the user's text as sent. Escape `|` as `\|` and write line breaks as `<br>`.
   - **outcome**: one short line saying what was done or answered
