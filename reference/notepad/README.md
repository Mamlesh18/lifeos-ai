# Weekly Notes

A simple desktop to-do list for the week, Sunday to Saturday. Built with Python and Tkinter,
packaged as a single Windows `.exe`.

## Features

- **Weekly list** – add tasks for the week; tick them off and they move to *Done*.
- **Progress** – done, left, moved and percent complete for the week, with a progress bar.
- **Subtasks** – any task or subtask can have its own subtasks, as deep as you like.
  Ticking a parent ticks everything under it; finishing every subtask finishes the parent.
- **Row buttons** – every task has buttons on the right: `＋` add subtask, `✎` edit,
  `→` move to next week, `✕` delete (`↩` undoes a move). Double-click or right-click also work.
- **Paste a list** – paste an indented list (or click *Paste list*) to add many tasks at once.
  The first level becomes tasks; each deeper indent becomes a subtask of the line above.
  Bullets like `-`, `*`, `•` and `1.` are understood. Choose this week or next week.
- **Move to next week** – the task is copied forward and recorded as *moved* (undo is available).
- **Next week preview** – the bottom of the screen shows next week's tasks and lets you plan ahead.
- **Carry over** – unfinished tasks from last week can be brought into this week in one click.
- **Insights** – per-year totals and a weekly chart of completed / moved / failed / open tasks,
  plus week-by-week and year-by-year tables. Pick the year from the dropdown.

A task counts as **failed** when its week ends without it being done or moved.
Only main tasks are counted in Insights; subtasks are treated as parts of their task.

## Where notes are saved

`%APPDATA%\WeeklyNotes\notes.json` – saved on every change, separate from the program,
so the `.exe` can live anywhere.

## Run from source

```powershell
python weekly_notes.py
```

## Build the .exe

```powershell
.\build.ps1
```

The result is `dist\Weekly Notes.exe`.
