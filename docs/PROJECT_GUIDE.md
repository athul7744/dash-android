# Project Guide

How this repo is laid out and what the native code does. The app's own code, and the rules behind storage, sync, backup and widgets, are in [web/docs/PROJECT_GUIDE.md](../web/docs/PROJECT_GUIDE.md#android-app).

## Layout

- `web/`: Dash's code, a git subtree of the [Dash](https://github.com/athul7744/dash) repo with the Android changes on top. `bun run build:android` exports it as static files
- `android/`: the Capacitor project that holds those files
- `scripts/`: `fake-account.mjs`, a stand-in server for trying sync, and `preview-export.mjs`, which serves the export
- `docs/screenshots/`: pictures of the native parts. The app's screens are in `web/docs/screenshots/`

Make every change here first. One that suits the web app too is then ported to the Dash repo.

## Native Code

In `android/app/src/main/kotlin/com/athul/dash/`:

- `MainActivity`: the back button, and the screens a widget may open (`WIDGET_ROUTES`)
- `Share.kt`: turns text, a link or pictures shared from another app into an address for the web app's `/share` screen
- `SharedPictures.kt`: copies shared pictures into the cache and keeps them until that screen is done. It turns a HEIC, or a picture over 10 MB, into a JPEG
- `SharePlugin.kt`: opens Android's share list, puts an image on the clipboard, and hands over the shared pictures
- `Shortcuts.kt`: what holding Dash's icon offers. Set each time Dash opens, and each opens one of `WIDGET_ROUTES`
- `RouteMapper`: finds the exported file for a route
- `BackupPlugin`, `BackupZip`: write and read the backup zip through Android's file screen
- `WebFetchPlugin`, `BoundedRead`: read other sites for bookmark titles and images
- `KeyVault`, `KeyVaultPlugin`, `KeyVaultLogic`: keep a copy of the locked notes' keys that only a fingerprint or face opens, and hide the screen from screenshots while such a note is open. `res/xml/data_extraction_rules.xml` keeps that copy from moving to another phone
- `DashWidgetPlugin`: lets the web code redraw widgets, take their taps, read the app's version and say what may run while Dash is closed
- `DashWidget`: what all widgets share. `TaskWidget`, `RingWidget`, `MoodWidget`, `QuoteWidget` and `QuickAddWidget` extend it
- `Live.kt`: the thread all widgets are drawn on, the clock alarm that redraws them, and `DashReceiver`, which takes Dash's alarms and Android's restart and clock messages
- `Reminders.kt`, `ReminderLogic.kt`, `RemindersPlugin.kt`: the reminders, when they are due, and their settings
- `Background.kt`: runs the web code with no screen while Dash is closed, for sync, widget taps and the daily backup
- `TodayTasks.kt`, `EventLogic.kt`: today's tasks for the widget and the reminder, with those an event has still to add
- `WidgetData` reads the database, `WidgetActions` holds taps until the web code saves them, `WidgetLogic` has the rules, and `Palette` the colors

To add a widget: extend `DashWidget`, add a layout, a preview, an `xml/*_widget_info.xml` and a receiver in the manifest, then name its tables in `web/src/lib/shared/widget.ts` and draw it in `Live.changed`. If it changes with the day, add it to `Live.clocked`.

All of it is Kotlin. The Gradle files stay in Groovy, because `cap sync` writes some of them.

## Icon and Start Screen

The icon is Dash's (`web/public/icon.svg`): four outlined tiles that make a D, white on blue. `web/scripts/generate-app-icon.mjs` writes every copy: the launcher's layers, the notification glyph, the PNGs in `mipmap-*` for Android 7, and the web's icons. `drawable/ic_launcher_foreground.xml` holds the glyph, also used for Android's themed icons. The start screen shows the icon on the page's color.

## Build Types

- `debug`: for daily use while developing
- `switchTest`: installs beside the real app and may use plain HTTP, for the stand-in server
- `release`: refuses a web build that has the demo guard on. Signed with the key named in `keystore.properties`, or unsigned without that file

## Tests

- `web/tests/` covers the app. `web/tests/widgets/` also checks that the Kotlin copies of web rules still match
- `android/app/src/test/` covers the native rules that need no phone

[SETUP.md](../SETUP.md#test) has the commands.

## When To Update This Document

Update it when a native class, build type or script is added, removed or changes its job.
