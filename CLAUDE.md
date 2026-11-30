# Habit Tracker

A daily habit grid. Users add habits, tick them off each day, and see their progress in a weekly (7-day) or monthly view.

## Constraints (non-negotiable)

- Plain **HTML, CSS, and JavaScript** only. No frameworks, no libraries, no npm, no build step.
- **No server, no database.** All state lives in `localStorage`.
- Hosted on **GitHub Pages** from the repo root, so `index.html` must stay at the root and every path must be relative.

## Files

- `index.html`: markup and the app shell
- `styles.css`: all styling (CSS custom properties on `:root`)
- `app.js`: state, persistence, rendering, and event handling

## Data model

The `localStorage` key is `habit-tracker:v1`:

```json
{
  "habits": [
    {
      "id": "string",
      "name": "string (required, trimmed, non-empty)",
      "description": "string (optional)",
      "createdAt": "YYYY-MM-DD",
      "done": { "YYYY-MM-DD": true }
    }
  ],
  "view": "week" | "month"
}
```

- Dates are **local** calendar dates in `YYYY-MM-DD` form. Never use `toISOString()` for day keys, because it is UTC and shifts the day near midnight.
- If you change the shape, bump the key version and migrate the old data.
- The theme choice is stored separately, under `habit-tracker:theme` (`"light"` | `"dark"`; missing means follow the OS). An inline script in `<head>` applies it before first paint. In `styles.css` the dark tokens appear twice (the media query and `[data-theme="dark"]`), and the two blocks must stay identical.

## Required behaviour (acceptance checklist)

- [x] Add a habit (name + optional description). An empty or whitespace-only name is rejected with a visible message.
- [x] Pressing Enter in the name input adds the habit.
- [x] Each habit has a "today" tick that toggles.
- [x] A 7-day grid per habit with done days highlighted; a toggle switches to a monthly view.
- [x] Past days in the grid can be ticked too; future days cannot.
- [x] Delete a habit (with confirmation); the deletion survives a reload.
- [x] Empty state message when there are no habits.
- [x] Everything persists across reloads.
- [x] Usable at 1280px and 375px widths with no horizontal overflow.
- [x] Readable contrast (WCAG AA), with visible focus styles for keyboard users.

## Conventions

- Render from state: change `state`, call `save()`, then `render()`. Don't patch the DOM by hand in one place and forget the state.
- Build DOM with `textContent` / `createElement`, never `innerHTML` with user input (XSS).
- Keep it dependency-free and readable; plain functions, no classes needed.

## Running locally

Open `index.html` directly, or serve the folder: `python -m http.server 8000` then visit http://localhost:8000.
