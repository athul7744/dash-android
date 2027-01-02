# Dash for Android

A personal productivity workspace for your phone. Tasks, time tracking, notes, quotes, bookmarks, and events, all in one place. It works offline, with no account and no server, and syncs across devices if you want it to.

This is the Android app of [Dash](https://github.com/athul7744/dash), which runs in a browser.

<p align="center">
  <img src="web/docs/screenshots/dash-phone.webp" width="30%" alt="The home screen: a ring of the day’s hours around a greeting, with search and mood below">
  <img src="web/docs/screenshots/dash-sections-phone.webp" width="30%" alt="The dashboard scrolled down to the quote of the day, a bookmark to revisit and today’s tasks">
  <img src="web/docs/screenshots/light-dash-phone.webp" width="30%" alt="The home screen in light mode">
</p>

## Install

Download the APK from the [latest release](https://github.com/athul7744/dash-android/releases/latest) on your phone and open it. It needs Android 7 or later. Dash tells you when a newer version is out; install it over the old one and your data stays.

## What It Does

### Dashboard and search

The home screen opens on today: a ring of its 24 hours in the colors of what you logged, a search field, a row of dots to rate your mood, and one suggestion for what to do next. Scroll down for a quote, a bookmark to revisit, today's tasks, your hours and the week's journal.

Search covers every task, note, bookmark, quote, event and journal entry, including the words inside your notes, and forgives a small typo.

### Tasks and tags

Subtasks, tags, due dates and priorities, grouped by when they are due. Give a task a time, and your phone reminds you then. Press its bell to be reminded days ahead too, once or every few days until it is due. Swipe a task right to finish it; Undo takes it back. One set of tags works across tasks, notes, bookmarks, events and highlighted days.

<p align="center">
  <img src="web/docs/screenshots/tasks-phone.webp" width="30%" alt="Open tasks grouped into overdue, today, upcoming and no date">
  <img src="web/docs/screenshots/search-phone.webp" width="30%" alt="Search results for “svalbard”, grouped by kind">
  <img src="web/docs/screenshots/tag-phone.webp" width="30%" alt="The Aurora tag, with its notes, tasks, bookmarks, events and days">
</p>

### Tracker

Pick an activity and drag across the hours to log your time. Rate your mood each day, write a journal entry, and see a year of hours or moods at a glance. A day also shows what you wrote, how you felt and what you marked on the same date in earlier years.

<p align="center">
  <img src="web/docs/screenshots/tracker-week-phone.webp" width="30%" alt="A week of logged hours, colored by activity">
  <img src="web/docs/screenshots/tracker-activity-phone.webp" width="30%" alt="A year of hours, one row a day">
  <img src="web/docs/screenshots/tracker-mood-phone.webp" width="30%" alt="A year of moods, month by month">
</p>

### Notes

Nested blocks, markdown shortcuts, slash commands, tables, code, math, images and files. Type `[[` in any item to link it to any other, and see the links as a graph. Copy a note as text, Markdown or an image.

- **Folders**: up to five levels deep. Deleting one keeps its notes
- **Locked notes**: a password encrypts a note's text, pictures and files on your phone. Your fingerprint or face can open it. Nobody can recover a forgotten password
- **Import from Logseq**: pick a zip of your notes; you can undo the whole import

<p align="center">
  <img src="web/docs/screenshots/notes-phone.webp" width="30%" alt="Notes in the gallery view">
  <img src="web/docs/screenshots/note-phone.webp" width="30%" alt="A note with a banner, tags, colored text and a callout">
  <img src="web/docs/screenshots/graph-phone.webp" width="30%" alt="The graph of links between items">
</p>

<p align="center">
  <img src="web/docs/screenshots/folder-phone.webp" width="30%" alt="The Trips folder, with a folder inside it and its notes">
  <img src="web/docs/screenshots/locked-note-phone.webp" width="30%" alt="A locked note, showing its title and tag and asking for the password">
  <img src="web/docs/screenshots/note-bookmark-phone.webp" width="30%" alt="A note with a bookmark shown as a card">
</p>

### Quotes, bookmarks and events

Keep lines worth remembering and links to read later; one of each comes back every day. Read a saved page in Dash, even offline, and sort unread links one at a time. An event keeps the history of something that repeats, works out when it is next due, and can add a task for it. Skip a round you don't need, and keep a cost or a distance with each entry.

<p align="center">
  <img src="web/docs/screenshots/quotes-phone.webp" width="30%" alt="The quote of the day above the whole collection">
  <img src="web/docs/screenshots/bookmarks-phone.webp" width="30%" alt="A bookmark to revisit above the saved links">
  <img src="web/docs/screenshots/events-phone.webp" width="30%" alt="Events, each with how often it happens and when it is next due">
</p>

<p align="center">
  <img src="web/docs/screenshots/read-phone.webp" width="30%" alt="The saved text of a bookmarked page, with its reading time, author and tags">
  <img src="web/docs/screenshots/sort-phone.webp" width="30%" alt="Sorting bookmarks one at a time, with buttons to drop, mark as read or keep">
</p>

[Dash's README](https://github.com/athul7744/dash#readme) describes every feature in full. One is for the web only: push notifications sent from a server.

### Getting started

The first time you open Dash, a short tour shows what each app is for and offers a starter set: activities, moods, and an example in each app. **Settings → Data** removes it all at once. If you've used Dash before, restore a backup or set up cloud sync from its first page. A list on the dashboard then has one thing to try in each app, and **How Dash works** in the menu explains every part.

<p align="center">
  <img src="web/docs/screenshots/welcome-phone.webp" width="30%" alt="The first page of the tour, with a ring of colored hours">
  <img src="web/docs/screenshots/guide-phone.webp" width="30%" alt="How Dash works, with a button for each part and what the dashboard is for">
</p>

## Made For Your Phone

### Widgets

Long-press the home screen, choose **Widgets**, then **Dash**.

<p align="center">
  <img src="docs/screenshots/widgets.webp" width="45%" alt="The five widgets in dark mode: quick add, mood, your day, today’s tasks and the quote of the day">
</p>

- **Today's tasks**: what is due and overdue, with a tick for each
- **Your day**: today's tracked hours as a ring
- **Mood**: one tap records today's mood, a second tap clears it
- **Quote of the day**: the same quote Dash shows
- **Quick add**: capture, or a new task, note, quote or bookmark

All can be resized, and they follow the phone's light or dark theme. A tick or a mood shows at once, and so does a change you make in Dash. With cloud sync on, a tick or mood uploads within seconds even while Dash is closed; without it, Dash saves it when you next open it.

### Share from other apps

In any app, tap **Share**, then **Dash**, to keep a link or some text as a bookmark, task, note or quote. Dash guesses which, fills in the form, and saves when you say so. Photos and screenshots go into a new note or one you have, up to 10 at a time.

**Share** in the menu of a quote, bookmark or note sends it the other way.

### App shortcuts

Hold Dash's icon for **New task**, **New note**, **Capture** and **Track time**.

### Reminders

A task reminds you at its time, and ahead of its due date on the days you choose, with buttons for **Done** and **In 1 hour**. **Settings → Reminders** has three more, all off at first:

- **Tasks due today**: once a day at a time you choose, with anything overdue
- **Log your time**: every 2 hours between two times you choose, if you logged nothing in them
- **Quote of the day**: the quote on your dashboard, once a day at a time you choose

The phone makes them itself, so they need no server and work while Dash is closed.

### New versions

Dash asks GitHub once a day if a newer version is out, and shows a link when there is. **Settings → About** turns this off.

## How It Works

Dash saves everything in a database on the phone, so it is instant and needs no internet. You choose where else it goes:

- **Nowhere**: the default. The header reads **Local**. Uninstalling Dash deletes everything, so keep a backup.
- **A backup**: **Settings → Backup** saves one zip to the phone, Google Drive or any other place Android lists, and **Daily backup** keeps it up to date. You can restore it on this phone or a new one while cloud sync is off. The zip isn't encrypted, apart from what is in locked notes.
- **Cloud sync**: **Settings → Storage** connects the app to your own Supabase and PowerSync projects. The app shows what will happen to your data before it changes anything. See [SETUP.md](SETUP.md#cloud-sync-optional).

## Build It Yourself

You need Bun, JDK 21 and the Android SDK (platform 36).

```bash
cd web
bun install
bun run build:android
bunx cap sync android
cd ../android
./gradlew :app:assembleDebug
```

See [SETUP.md](SETUP.md) for installing it, cloud sync and testing.

## Documentation

- [SETUP.md](SETUP.md): building, installing, cloud sync, and testing sync
- [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md): how the repo is laid out and what the native code does
- [web/docs/PROJECT_GUIDE.md](web/docs/PROJECT_GUIDE.md): the app itself, for contributors

## License

[GPL-3.0](LICENSE)
