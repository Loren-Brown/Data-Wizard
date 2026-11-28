---
name: commit
description: Write detailed commit messages describing high level changes isnce the last commit
---

## When to Use
Use this skill when the user asks

## Steps
1. Inspect recent changes (`git diff`)
2. Check for unstaged changes.  Make sure user is aware of unstaged changes before moving on.
2. Generate a commit message that details the stagged changes for the entre project
3. Ask the user to review the commit message
4. If the commit message is approved, commit the changes with the commit message.