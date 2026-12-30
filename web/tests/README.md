# Test Suites

This folder holds the project's Vitest suites and lightweight test helpers.

## Layout

One folder for each part of the app. The sections below name each file and what it covers; the file itself has the details.

- `*.test.ts` runs in Node. `*.dom.test.ts` and `*.dom.test.tsx` run in jsdom.
- `tests/notes/`: notes, with `editor/`, `page/`, `import/` and `locked/` inside.
- `tests/shared/`: what several apps use, such as capture, trash, settings and app updates, plus helpers used by more than one suite.
- `tests/setup/`: the jsdom setup, and the guard that stops `bun test`.
- `tests/tags/sqlite.helpers.ts`: opens an in-memory SQLite (`node:sqlite`) with the tables of `AppSchema`. Use it in any suite that has to run its SQL for real.
- `tests/widgets/*.csv`: cases shared with the native tests. `WidgetLogicTest.kt` reads `daily-quotes.csv` and `EventLogicTest.kt` reads `due-events.csv`.

## Current Notes Suites

In `tests/notes/`:

- `notes-content.test.ts`: normalizing a note's document, reading old plain text, and its text and Markdown forms.
- `notes-tree.test.ts`: the tree of nested blocks and their visible order.
- `notes-write.test.ts`: a new page and its first block are written at once.
- `note-page-utils.test.ts`: the outline's entries, and reading stored tag ids.
- `note-page-shell.dom.test.tsx`: the whole note page with mocked data: what waits for what while it loads, read-only, font and size, find, and the phone's tools.
- `editor-profiles.dom.test.ts`: the journal's editor has the notes editor's schema without the syntax highlighter.
- `folders.test.ts`: the folder tree, its depth limit, moving, deleting and Undo.
- `folder-screens.dom.test.tsx`: the folder screens and picker on real SQLite.
- `notes-list-ahead.dom.test.tsx`: the first visit to the list of notes draws from what was read ahead.
- `add-pictures.test.ts`: shared pictures going into a note on real SQLite, with nothing left behind when one fails.
- `banner.test.ts`: a page's banner image: reading, writing, removing, checking the file, and the crop.
- `link-embed.test.ts`: what a link card stores, and what editing it changes.
- `mentions.test.ts`, `link-mention.test.ts`: finding a note's title in plain text, turning it into a link, and undoing that.
- `reconcile-note-edges.test.ts`: saving a note writes only the link rows that changed.
- `note-export.test.ts`: a note copied as Markdown and as text, and how sharp its picture is.
- `note-image.dom.test.ts`: what a note copied as a picture leaves out.
- `word-count.test.ts`: counting words, and the reading time.
- `date-tokens.test.ts`: date chips, and the dates that search and `[[` recognize.
- `slash-commands.test.ts`: filtering and grouping slash commands.
- `block-context-menu-options.test.ts`, `block-menu.dom.test.tsx`: the block menu's moves, names and kinds, and a query's filters.
- `icon-picker.test.ts`: what the icon picker finds, and that every icon has its file.
- `properties.test.ts`: parsing property definitions and custom values, broken JSON included.
- `page-properties.test.ts`: edits to a page's properties, which share one JSON column, never overwrite each other.
- `manage-properties.dom.test.tsx`: the Properties dialog, with real counts.
- `query-block-content.test.ts`: how a query is stored.
- `query-block-sql.test.ts`: what each filter and sort finds on real SQLite.
- `query-block-cells.dom.test.tsx`: editing the cells of a query's table.
- `use-optimistic-value.dom.test.ts`: showing an edit at once, without a flicker when the saved value arrives.
- `page-nav-stack.test.ts`: the trail of pages.
- `system-pages.test.ts`: `systemPageId` gives the same id on every device.
- `graph.test.ts`: building the graph and its neighborhoods.
- `graph-picture.test.ts`, `graph-labels.test.ts`: fitting the graph to the screen, and keeping its names clear of each other.

In `tests/notes/page/`:

- `note-bars.dom.test.tsx`: the bars around a note, its menus, and the phone's tools.
- `note-head.dom.test.tsx`: the title, folder, summary and tags.
- `note-foot.dom.test.tsx`: links to the note, its graph, files and log.
- `note-outline.dom.test.tsx`, `note-section-bar.dom.test.tsx`: which heading the outline marks, and which one stays at the top.
- `note-page-banner.dom.test.tsx`: showing, moving and removing the banner, with only the page update mocked.
- `note-page-properties.dom.test.tsx`: the properties on a note.
- `notes-list.dom.test.tsx`: the list of notes: tag strip, layouts and placeholders.
- `notes-layout.dom.test.tsx`: the pages panel's stored settings.
- `notes-workspace.dom.test.tsx`: opening a folder from the address, and deleting the note that was asked about.
- `notes-navigation.dom.test.tsx`: the trail through the browser's back button and a reload.
- `page-search-popup.dom.test.tsx`: finding a note or starting one.
- `menu-position.dom.test.ts`: where an editor menu opens.
- `edge-swipe.dom.test.tsx`: where a swipe from the screen's edge counts.
- `graph-canvas.dom.test.tsx`, `graph-view.dom.test.tsx`, `graph-controls.dom.test.tsx`: the graph by touch and mouse, its card and search, and its controls.

In `tests/notes/locked/`, with `locked.helpers.ts`:

- `lock.test.ts`: locking a note leaves no plain text anywhere on the device, and a failure changes nothing.
- `open-note.test.ts`: saving a locked note while it is open, its files, and changes that sync brings.
- `remove-lock.test.ts`: taking the lock off gives everything back.
- `two-devices.test.ts`: two devices saving or locking at once keep both texts.
- `clear-copies.test.ts`: clearing the plain copies of a note that another device locked.
- `lock-screens.dom.test.tsx`: the lock, unlock, password and reset screens.

## Current Links Suites

In `tests/links/`:

- `tokens.test.ts`: the `[[label|kind:id]]` link format.
- `reconcile.test.ts`: `reconcileEntityRefs`, which writes the link rows for a text.
- `resolve.test.ts`, `graph-resolve.test.ts`: what each end of a link points at, for lists of links and for the graph. A journal page reads as a day, and an item in the trash as nothing.
- `entity-ref-chip.dom.test.tsx`: what opens a link in the text.
- `entity-popup.dom.test.tsx`: when the popup closes and when it stays.
- `entity-row.dom.test.tsx`: rows for items of any app.

## Single-Document Editor Suites (`tests/notes/editor/`)

- `block-document.test.ts`: rows to one document and back, and moving old task lists to task blocks.
- `block-schema.dom.test.ts`, `extensions.dom.test.ts`: the schema is valid, and content comes through a live editor unchanged.
- `block-id-plugin.test.ts`: stable block ids, with no duplicates after a split or paste.
- `block-diff.test.ts`: only changed blocks are written.
- `block-persister.test.ts`, `block-persister.dom.test.ts`: loading, saving, and taking in changes from another device.
- `block-commands.dom.test.ts`: Enter, Backspace, Delete, Tab and moves on every kind of block.
- `block-normalize.dom.test.ts`: each block holds one content node.
- `block-style-menu.dom.test.tsx`: the Style entry of the block menu.
- `ink.dom.test.ts`: colored words, highlights and callouts, in storage, menus and Markdown.
- `slash-single.dom.test.ts`: where `/` opens the menu, and what each command does.
- `task-shortcut.dom.test.ts`, `markdown-block-shortcuts.dom.test.ts`: what typing `[]`, `---`, `![]()` or `!blue` turns into.
- `paste.dom.test.ts`: pasted HTML and copied blocks.
- `markdown-paste.test.ts`, `markdown-paste.dom.test.ts`: Markdown to blocks, when a paste counts as Markdown, and pasted links.
- `image-insert.dom.test.ts`: adding image files. A failed one leaves no block and no stored file.
- `image-adopt.test.ts`: storing a copy of images that come from other sites.
- `link-embed-insert.test.ts`: adding a link card, also when the lookup fails.
- `link-menu.dom.test.tsx`: the bar by a link, and a link card's menu.
- `reference-resolver.dom.test.ts`: the `[[title]]` under the caret.
- `note-tools.dom.test.ts`: the phone's tools for a block, a link and a checklist.
- `note-view.dom.test.ts`: spacing, folding, find, and read-only.
- `task-embed.dom.test.tsx`: a task shown in a note.
- `read-only-block-renderer.dom.test.tsx`: blocks drawn outside the editor.

## Current Import Suites

`tests/notes/import/` covers the Logseq and Markdown importer. Its fixtures come from a real vault, because real files hold shapes nobody would invent, such as a bullet with several paragraphs or `%3A` in a file name.

- `unzip.test.ts`: zips from different tools give the same paths as a picked folder.
- `scan-import.test.ts`: the state of each file before anything is written.
- `logseq-normalize.test.ts`: each Logseq syntax as Markdown. What has no Markdown form is kept and counted.
- `page-properties.test.ts`: reading property values, dates and banner positions.
- `property-mapping.test.ts`, `tag-mapping.test.ts`: which property or tag each key and value becomes.
- `title-allocator.test.ts`: titles from file names, and settling clashes.
- `import-summary.test.ts`: what the import says before it starts.
- `run-import.test.ts`: the writes: groups of files, failures, images, banners, tags and properties.
- `undo-import.test.ts`: finding the last import from what each page stores.
- `round-trip.test.ts`: a vault in and out on real SQLite, with links, the journal, stopping and importing twice.
- `import-dialog.dom.test.tsx`: the steps on screen, and undo.

## Current Shared Suites

In `tests/shared/`:

- `capture.test.ts`: guessing what a shared text or link should become.
- `capture-input.test.ts`: which fields each kind keeps. A field missing here is lost without a word.
- `capture-flow.test.ts`: a share from its address to the saved item.
- `quick-capture.dom.test.tsx`, `capture-tags.dom.test.tsx`: the capture form, its draft and its tags.
- `share.test.ts`: finding the link in an incoming share, and making a task's title from it.
- `share-out.test.ts`: what a shared quote or bookmark reads like.
- `shared-pictures.dom.test.tsx`: the screen for shared pictures.
- `trash.test.ts`: moving to the trash, restoring and deleting for good, for each kind.
- `trash-page.dom.test.tsx`: the Trash page, and that a delete takes only what its question counted.
- `settings-dialog.dom.test.tsx`, `reminders-section.dom.test.tsx`, `logs-section.dom.test.tsx`: the groups in Settings.
- `releases.dom.test.tsx`: the notice of a newer Android app, and the Updates group.
- `version-history.test.ts`: fails when the version being built has no notes in What's new.
- `app-update.test.ts`, `app-update-watcher.dom.test.tsx`: when a new web version loads by itself, and when it asks.
- `background.dom.test.ts`: the order of the work Android runs with no screen.
- `flush-on-hide.dom.test.tsx`: unsaved work is saved when the app goes away.
- `debounced-update.test.ts`: delayed saves, and JSON edits kept when the fields beside them fail.
- `precache-guard.test.ts`: what the service worker may keep, and which addresses need a session.
- `offline-shells.test.ts`: which stored page stands in for one never opened on this device.
- `use-cached-query.dom.test.tsx`: lists remembered between visits.
- `use-settled.dom.test.tsx`: when a first load counts as done.
- `system-page-order.dom.test.tsx`: quotes and bookmarks are listed newest first.
- `ranked-order.test.ts`: the ranks that order blocks.
- `item-colors.test.ts`: tags, activities and moods share 32 colors, each readable in both themes.
- `accent-contrast.test.ts`: each app's accent has at least 4.5:1 contrast in both themes.
- `display-font.test.ts`, `use-display-font.dom.test.ts`: the display fonts, and the stored choice.
- `motion.test.ts`, `haptics.test.ts`: the shared motion values, and when the phone vibrates.
- `greeting.test.ts`: the greeting for each time of day.
- `calendar-presets.dom.test.tsx`: the quick picks and Clear in the shared `Calendar`.
- `alert-dialog.dom.test.tsx`: a question takes one answer.

In `tests/motion/`:

- `flourish.dom.test.ts`: the small movement that answers each action.
- `screen-transition.dom.test.tsx`: which screens fade and which come in from the right.

## Current Encryption Suites

`tests/encryption/` knows nothing about notes:

- `encryption.test.ts`: keys, passwords, encrypted rows and encrypted bytes.
- `session.test.ts`: when open keys are dropped, and that Dash tries to save first.
- `biometric.test.ts`: the fingerprint calls.

## Current Data and Sync Suites

- `tests/powersync/upload-helpers.test.ts`: one change per row, the table order, and which errors to retry. List every table that others reference; an unlisted one uploads last.
- `tests/powersync/upload-data.test.ts`: uploading against a fake Supabase client. Only a refused row is set aside, and a passing error keeps the batch.
- `tests/powersync/server-tables.dom.test.ts`: a table the server doesn't have yet is refused before a write.
- `tests/powersync/demo-guard.test.ts`: in the Android test build, only `[DEMO]` tasks and their edits are uploaded.
- `tests/cloud-switch/merge-plan.test.ts`: how a device's data and an account's data join.
- `tests/cloud-switch/switch.test.ts`: the move itself on real SQLite. A failed write changes nothing.
- `tests/cloud-switch/account-rows.test.ts`: reading a whole account, past the API's page limit.
- `tests/cloud-switch/server.test.ts`: checking the server a user types in.
- `tests/cloud-switch/cloud-switch-dialog.dom.test.tsx`: what the user sees and agrees to.
- `tests/backup/backup.test.ts`: a backup and restore on real SQLite, byte for byte.
- `tests/backup/daily.test.ts`: when the daily backup runs, and when it must not replace the last one.
- `tests/backup/daily-dialog.dom.test.tsx`, `restore-dialog.dom.test.tsx`: the two dialogs.
- `tests/storage/paths.test.ts`: where files are stored, and which types and sizes are allowed.
- `tests/storage/block-attachments.test.ts`: a block keeps only the file it shows.
- `tests/storage/blob-preview.test.ts`: one stable address per image, freed when nothing shows it.
- `tests/storage/downscale.test.ts`: how far an image is shrunk, and which formats are left alone.
- `tests/storage/remote-image.test.ts`: fetching an image through the proxy. Any failure reads as no image.
- `tests/web-fetch/page-metadata.test.ts`: reading another site's page, with private hosts refused.
- `tests/web-fetch/android-client.test.ts`: the same on Android, without `/api`.

## Current Widget Suites

In `tests/widgets/`:

- `apply-actions.test.ts`: saving what was tapped on a widget.
- `native-copies.test.ts`: the rules, colors and icon that the Kotlin code repeats.
- `widget-links.dom.test.tsx`, `new-item-param.dom.test.tsx`: opening the screen a widget points at, once.
- `pause.dom.test.tsx`: what is saved when Android takes Dash off the screen.

## Current Quotes Suites

- `tests/quotes/daily.test.ts`: the quote of the day.
- `tests/quotes/quotes.test.ts`: reading a stored quote. A field dropped here is erased by the next edit.
- `tests/quotes/collections-ui.dom.test.tsx`: the Quotes and Bookmarks pages, their add dialogs, and the list and tile views.

## Current Bookmarks Suites

- `tests/bookmarks/daily.test.ts`: the bookmark to revisit.
- `tests/bookmarks/metadata.test.ts`: the title, description and image in a page's HTML.
- `tests/bookmarks/oembed.test.ts`: finding and reading a page's oEmbed data.

## Current Events Suites

- `tests/events/schedule.test.ts`: when an event is next due, for each kind of schedule.
- `tests/events/actions.test.ts`: matching a typed action to ones used before.
- `tests/events/events.test.ts`: reading stored events and entries, and their averages.
- `tests/events/recall.test.ts`: how gaps and due dates are worded, and counts by month.
- `tests/events/events-ui.dom.test.tsx`: the Events screens.

## Current Search Suites

- `tests/search/derive-text.test.ts`: the text each kind gives the index.
- `tests/search/match-query.test.ts`: reading a query, highlighting, and matching with typos.
- `tests/search/filter-tokens.test.ts`: `kind:` and tag filters as chips.
- `tests/search/reconcile.test.ts`: a change made while the index is reading is caught.
- `tests/search/tag-rename.test.ts`: renaming a tag re-reads only the items that carry it.
- `tests/search/journal-search.test.ts`: journal entries in the index, on real SQLite.
- `tests/search/palette.dom.test.tsx`: the search screen.

## Current Tags Suites

- `tests/tags/entity-tags.test.ts`: putting tags on an item and taking them off.
- `tests/tags/create-tag.test.ts`: the tag is saved before its id is returned.
- `tests/tags/manage-tags.test.ts`: renaming, recoloring, deleting and restoring a tag.
- `tests/tags/tagged-items.test.ts`: the SQL behind the tag pages.
- `tests/tags/tags-surface.dom.test.tsx`: the tag pages and the edit sheet.
- `tests/tags/tag-selector.dom.test.tsx`: the tag picker.
- `tests/tags/selected-tag-pills.dom.test.tsx`: the pills, and where each leads.
- `tests/tags/tag-color-mark.dom.test.tsx`: the square with one or two tag colors.

## Current Tracker Suites

- `tests/tracker/day-keys.test.ts`: the two kinds of day key. Hours use UTC and everything else the local day, so mixing them puts data on the wrong day.
- `tests/tracker/day-summary.test.ts`: a day's hours by activity.
- `tests/tracker/hour-runs.test.ts`: joining hours into blocks, and which hours a drag paints.
- `tests/tracker/fill-year.test.ts`: filling a year on real SQLite, only empty hours, and undoing it.
- `tests/tracker/year-insights.test.ts`: the numbers in the year's Insights.
- `tests/tracker/moods.test.ts`: which moods count as good or bad on a scale of any length.
- `tests/tracker/activity-categories.test.ts`: which activities count as productive.
- `tests/tracker/pill-rows.test.ts`: splitting pills over two rows.
- `tests/tracker/time-grid.dom.test.tsx`: painting by drag, tap and key, and the phone's layouts.
- `tests/tracker/use-time-grid.dom.test.tsx`: what painting writes. An hour or a day never gets two rows.
- `tests/tracker/grid-history.dom.test.tsx`: undo and redo.
- `tests/tracker/time-grid-skeleton.dom.test.tsx`: the grid's placeholder doesn't move when the page loads.
- `tests/tracker/week-navigator.dom.test.tsx`, `week-swipe.dom.test.tsx`: going from week to week.
- `tests/tracker/week-widgets.dom.test.tsx`, `productivity-ratio.dom.test.tsx`: the cards under the week.
- `tests/tracker/week-journal.dom.test.tsx`: the week's journal.
- `tests/tracker/year-activity-grid.dom.test.tsx`, `year-view-controls.dom.test.tsx`: the year's grid and its controls.
- `tests/tracker/highlight-pins.dom.test.tsx`: the year's highlight pins.
- `tests/tracker/manage-items-dialog.dom.test.tsx`: editing activities and moods.

## Current Dashboard Suites

- `tests/dashboard/home.dom.test.tsx`: the page as a whole, and each route's placeholder on a cold start.
- `tests/dashboard/dash.dom.test.tsx`: the ring, hero, tracking and tasks sections.
- `tests/dashboard/day-ring.test.ts`: the ring's shapes, and its description in words.
- `tests/dashboard/hero-action.test.ts`: `chooseHeroAction`, which picks what to suggest next.
- `tests/dashboard/hero-return.dom.test.tsx`: the mood and suggestion show at once on coming back.
- `tests/dashboard/journal.dom.test.tsx`: the journal's week.

## Current Highlights Suites

- `tests/highlights/highlights.test.ts`: reading, grouping and saving highlights, with their tags.
- `tests/highlights/pin-layout.test.ts`: `placePins`, which keeps pins clear of each other and inside the card.
- `tests/highlights/year-page.dom.test.tsx`: the `/year` page.

## Current Day Suites

- `tests/day/day-surface.dom.test.tsx`: the day page.
- `tests/day/on-this-day.dom.test.ts`: what "On this day" finds, on real SQLite.

## Current Shell Suites

- `tests/shell/app-bar.dom.test.tsx`, `app-links.dom.test.tsx`: the app bar, its links and the More menu.
- `tests/shell/sheet.dom.test.tsx`: closing a sheet by its handle.
- `tests/shell/toast.dom.test.tsx`: the kinds of toast, how long each stays, and Undo.
- `tests/shell/keyboard-inset.dom.test.tsx`: keeping the field in view above a phone's keyboard.
- `tests/shell/focus-rings.dom.test.tsx`: focus rings show for the Tab key alone.
- `tests/shell/android-back.dom.test.tsx`: Android's Back closes the top dialog first.
- `tests/shell/system-bars-theme.dom.test.tsx`: Android's bars follow Dash's theme.
- `tests/shell/sync-indicator.dom.test.tsx`: the sync status in a header.
- `tests/shell/powersync-provider.dom.test.tsx`: widgets and background work start once.
- `tests/shell/login.dom.test.tsx`: the sign-in page.

## Current Tasks Suites

- `tests/tasks/task-groups.test.ts`: the grouped list's query on real SQLite.
- `tests/tasks/task-sort.test.ts`: each order and its reverse. Every order ends in `id`, or "load more" could skip or repeat a task.
- `tests/tasks/create-task.test.ts`: `createTask`, the one way to make a task, and its defaults.
- `tests/tasks/due-date-info.test.ts`: how a due date is worded and when it turns red.
- `tests/tasks/undo-state.test.ts`: taking back a completed task, with its log entry and the next task it made.
- `tests/tasks/swipe-action.dom.test.tsx`: when a swipe on a card counts.
- `tests/tasks/tasks-ui.dom.test.tsx`: the Tasks page and card.

## Usage

- `bun run test`: both layers, the Node suites and then the jsdom suites.
- `bun run test:node`: only the Node suites.
- `bun run test:dom`: only the jsdom suites.
- `bun run test:watch`: the Node suites, again on each change.
- `bunx vitest run tests/notes`: the Node suites of one folder.
- `bunx vitest run --config vitest.dom.config.ts tests/notes/editor/block-commands.dom.test.ts`: one jsdom suite.

The jsdom suites load `tests/setup/dom.ts`, which stands in for what jsdom lacks (`matchMedia`, `ResizeObserver`, `IntersectionObserver`, `PointerEvent` and React's `ViewTransition`) and makes Motion skip its animations.

Don't use `bun test`. It starts Bun's own runner, which supports neither `vi.mock` hoisting nor jsdom, so tests that pass under Vitest would fail. `bunfig.toml` loads `tests/setup/bun-runner-guard.ts`, which stops it and prints the commands above.

Keep new tests close to the part of the app they protect. Move a helper into `tests/shared/` once more than one suite uses it.