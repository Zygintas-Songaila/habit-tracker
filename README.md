# Habit Tracker

A small daily habit tracker. Add the habits you want to build, tick each one off every day, and watch your progress in a weekly or monthly grid.

Built with plain HTML, CSS, and JavaScript. No frameworks, no build step, no server. Your data is saved in your browser's `localStorage` and never leaves your device.

## Features

- Add a habit with a name and an optional description (blank and duplicate names are rejected)
- Press **Enter** to add
- **Done today** toggle on every habit
- 7-day grid with ticked days highlighted, plus a **Month** view; step back through past weeks and months
- Tick or untick past days (future days are locked)
- Current streak and completion count for each habit
- Delete a habit, with an inline confirmation
- Light and dark mode, keyboard accessible, works from 375px phone width up to desktop

## Run locally

Open `index.html` in a browser, or serve the folder:

```sh
python -m http.server 8000
```

## Deploy

GitHub Pages serves this repo from the `main` branch, root folder.
