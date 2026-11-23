---
name: Dev Mode preference
created: 2026-11-22T21:04:00-08:00
status: implemented
overview: Add users.dev_mode, extend preferences CRUD, gate the Status view on Dev Mode, and add a Dev Mode toggle to the user menu.
decisions:
  - "Loren Brown is seeded with dev_mode=true so Status stays visible after setup"
  - "Preferences PUT accepts partial {darkMode?} and/or {devMode?} via COALESCE"
---

# Dev Mode preference

Implemented as specified in the agent turn starting 2026-11-22T21:03.
