# Project Guide

This document is the technical reference for developers and coding agents working on Dash.

Use this together with:

- [README.md](../README.md) for product overview
- [SETUP.md](../SETUP.md) for environment setup, backend provisioning, and deployment

## Tech Stack

Next.js 16 · PowerSync · Supabase · Tailwind CSS v4 · Shadcn/UI · Tiptap 3.22.5 · KaTeX · Vitest · Serwist

## What Dash Is

Dash is an offline-first Next.js application with six apps under one shell:

- `Tasks` — todo management with subtasks, tags, due dates, priorities, and trash/restore
- `Tracker` — time-block logging on a 7-day x 24-hour grid, a user-configurable mood scale (the `moods` table), yearly heatmaps, and weekly widgets
- `Notes` — a local-first outline editor built on pages, blocks, graph edges, and explicitly owned attachments
- `Quotes` — a collection of quotes stored in the notes backend (a hidden `kind: "quote"` system page) with a favorites-weighted daily resurfacing on the dashboard
- `Bookmarks` — saved links stored in the notes backend (a hidden `kind: "bookmark"` system page) with platform detection, server-fetched titles, tags, read/unread, and an unread-weighted daily "revisit"
- `Events` — a log of recurring "things" stored in the notes backend (a hidden `kind: "event"` system page): each event carries a dated occurrence history and an optional schedule + lead time, and a client-side reconciler materializes a real Task before each scheduled occurrence. Occurrences can attach to *any* entity, giving it a timeline (see [Events App Structure](#events-app-structure))

Content enters through **universal capture**: the share target (`/share`) and the quick-capture dialog sort shared links and text into an app (see [Universal Capture](#universal-capture)). **Search** (⌘/Ctrl+K) runs ranked, full-text search over all five kinds of item and the journal, including the text inside notes, and jumps between apps (see [Search](#search)). Any item can **link to any other** with an inline `[[ ]]` reference, which shows as a backlink and in the graph (see [Cross-App Links & References](#cross-app-links--references)).

Quotes, Bookmarks, and Events keep their items in the notes `pages`/`blocks` tables through system pages, so they add no synced tables. The search index is local and never synced.

Testing is organized separately under `tests/`, with app-group suites and shared helpers rather than colocated source tests.

The app is designed so the browser-local database is the primary runtime source of truth. UI reads and writes happen against local SQLite through PowerSync, and cloud sync happens in the background.

## High-Level Architecture

```mermaid
graph LR
    User([User]) <--> UI[Next.js App Router UI]
    UI <--> LocalDB[(Local SQLite via PowerSync)]
    LocalDB <--> Sync[PowerSync Sync Engine]
    Sync <--> Cloud[(Supabase Postgres)]
```

Key runtime behavior:

1. The app boots the local PowerSync-backed SQLite database first.
2. Once local DB init completes, the UI renders from cached local data.
3. Cloud sync is connected in the background and should not block initial UI paint.
4. Many writes are debounced or optimistic so the interface stays responsive even when sync is behind.

## Root App Structure

### App Router shell

- `src/app/layout.tsx`
  - Root HTML shell
  - Mounts `ThemeProvider`, `PowerSyncProvider`, `ToastProvider`, `CaptureProvider`, `CommandPaletteProvider`, and, on the web only, Vercel analytics
  - `<body>` carries `suppressHydrationWarning` because the pre-paint display-font script mutates its attributes before hydration
  - Defines the global full-height app layout
  - Loads the app's fonts via `next/font`: Inter (body), Lora (serif/journal), Geist Mono (code), and the display fonts Fraunces, Hanken Grotesk and Bricolage Grotesque, each as a CSS variable
  - A small inline script runs before first paint: it sets `data-display-font` on `<body>` from `localStorage` (see [Typography](#typography-and-display-font)), and `data-drift` when Moving background is off

- `src/components/powersync-provider.tsx`
  - Initializes local SQLite first with `initLocal()`
  - Only after local init succeeds does it render the app tree
  - Starts `connectCloud()` in the background so sync does not block the UI

### Shared shell components

- `src/components/AppHeader.tsx`
  - The one header. Props: `app`, `back`, `mainAction`, `actions` (desktop only), `mobileMenuItems` (the screen's own items, first in the phone's More menu), `phoneTitle` (`"none"` when the screen draws its own title row), `phoneTools` (a toolbar in place of the phone's app links), and `children` (a row under the title, such as filters)
  - Desktop: one 64px bar with links to Dash and the six apps (only the current one named), sync status, "Search everything" (not on Dash, which has its own field), the screen's `actions` and main button, Settings, and the More menu
  - Phone: a title row on top, the app bar at the bottom, and the main button floating above it
  - Sets `document.body.dataset.app`, so a dialog drawn outside the page still wears the app's accent
  - Mounts the one `SettingsDialog`, and `ImportLogseqDialog` while it is open. Anything else that wants Settings calls `dispatchOpenSettings()` (`src/components/shell/open-settings.ts`)
  - Hosts `SearchIndexProgressBar`, a thin bar on the header's bottom edge that shows only while the search index is building (see [Search](#search))

- `src/components/shell/*` — the parts every screen is built from; see [Building a screen that fits](#building-a-screen-that-fits)
  - `AppBar.tsx`: `AppLinks` (in the desktop header and the phone bar), `PhoneAppBar`, and `MoreMenu`. The menu has the screen's items, then Search (phone only), Year, Graph, Tags, Trash, Settings, and Logs when they are kept. `isLong` puts all but the screen's items behind "Go to". From `lg` the desktop header has its own Settings button, so the menu's is hidden
  - `MainButton.tsx`: `MainButton` takes a `MainAction` (`label`, `onClick`, optional `icon` and `disabled`); `PhoneFloat` holds a screen's own control at the same height, clear of toasts
  - The desktop header holds from 640px up by giving up words before buttons:
    - the search field turns into its icon when the room left (a container query on its slot) can't hold all of it
    - below `xl`: the actions' labels
    - below `lg`: the main button's label, Settings and the Tags link (More has both)
    - below `md`: the current app's name and the sync word
  - Give a header action a `title` and an `aria-label`, and hide its label with `max-xl:hidden`
  - `HeroPanel.tsx`, `Drift.tsx`, `EntityTile.tsx`, `SectionLabel.tsx`, `EmptyState.tsx`
  - `KeyboardInset.tsx`, mounted once in the layout:
    - It publishes the height the on-screen keyboard covers as `--keyboard-inset`, and ignores a pinch zoom. The Android app makes the page shorter instead, so there it stays 0
    - While a keyboard is up, `<html>` has `data-keyboard`, which hides everything marked `data-keyboard-away`: the app links, the main button and `PhoneFloat`, but not a note's tools. Don't mix it up with `data-tabbing`, which `FocusRings` sets while the Tab key is in use
    - It keeps the field being typed in, or the caret in a long text, above the keyboard and a note's tools

- `src/components/SyncIndicator.tsx`
  - Shows PowerSync's state as a dot and a word (Connected, Connecting, Syncing, Offline…) on every header. A retry after a failure still reads Offline. `compact` fits a header; `dotOnly` is for an open note's phone bar, which has no room for the word
  - Its status popover also surfaces the search index state (`idle`/`building N/M`/`ready`/`unavailable`). In offline mode it reads Local, and the popover has only the search index

- `src/components/SettingsDialog.tsx`
  - One `Dialog`, so a bottom sheet on a phone. Groups in order:
    1. Appearance (theme)
    2. Display font
    3. Notifications (web push); in the Android app, Reminders (`src/components/settings/RemindersSection.tsx`)
    4. Motion (Moving background)
    5. Android only: Storage (`StorageSection.tsx`, cloud sync) and Backup (`BackupSection.tsx`)
    6. Data: refused changes when there are any, check for updates (web only), add starter activities and moods, import from Logseq, undo last import when there is one, Trash, and reset local data (only with cloud sync)
    7. Logs
    8. Account; in the Android app, Updates (`UpdatesSection.tsx`)
  - Reset asks first, closes both dialogs, wipes the local DB and search index, and syncs again in the background
  - Logs (`src/components/settings/LogsSection.tsx`): a switch, off until chosen, that keeps the newest 200 `logger` entries in memory until Dash closes. While it is on, they open from here and from the More menu, with a Copy button. The choice is `keep-logs` in `localStorage`; `NEXT_PUBLIC_ENABLE_LOG_VIEW` sets the default (`src/lib/shared/logger.ts`)
  - Display font uses `useDisplayFont` (see [Typography](#typography-and-display-font)); Moving background uses `useDrift`

- `src/components/toast/ToastProvider.tsx`
  - `toast({ message, kind, actionLabel, onAction, duration })`. Kinds: `done`, `gone`, `failed`, `update`; without one, a toast with an Undo reads as `gone` and any other as `done`. Three show at most. A toast with an action or a failure stays 6 seconds, the rest 3
  - While one shows it sets `--toast-lift`, which raises the main button clear of it

### Building a screen that fits

Every screen uses the same parts, so start from these before writing new chrome. [The design reference](design/README.md) holds a board for each screen, the color and type sheet, and how to use them for a new one.

- **Frame:** `AppHeader` with the route's `AppConfig`, then content padded with `--app-gutter-x` at the sides and `--mobile-bottom-fab-clearance` at the foot, so the last row clears the phone's floating button.
- **One main action** goes in `mainAction`. Everything else is a plain button in `actions`, with a matching item in `mobileMenuItems` for the phone.
- **Sections:** `SectionLabel` heads a section of a page; `CollectionHeading` heads a plain list, and its `late` turns it red. Both are sentence case in the heading font and plain ink: no capitals, no wide letter spacing, no rule beside them. `DashSection` is one of the dashboard's sections. `HeroPanel` opens Quotes and Bookmarks only.
- **Lists of mixed kinds:** `EntityList` holding `EntityRow`s (`src/components/links/EntityRow.tsx`), each with an `EntityTile`. Don't pick icons per screen.
- **Nothing to show:** `EmptyState`, one sentence on hatching with an optional action.
- **Dialogs:**
  - `ui/dialog` is a sheet from the bottom under 640px, with a handle (`ui/sheet-handle`) that closes it on a tap or a drag down. Pass `sheet={false}` for a popup that places itself.
  - `ui/alert-dialog` is a sheet with no handle, for a question that needs an answer. `AlertDialogAction destructive` fills its button red, and an action ignores a second press while its dialog closes. Prefer an Undo toast to a question when the act can be taken back.
  - Buttons go in `DialogFooter`: stacked with the main one on top on a phone, in a row on a desktop, Cancel outlined.
  - In a long dialog only the middle scrolls, so the title and buttons stay. A dialog over another dims it. A popover scrolls instead of growing past the room it has.
- **One accent per app.** `data-app="<id>"` sets `--app-accent`, `--app-tint` and `--on-app` for all that lies inside it (`src/app/globals.css`). Use `bg-app`, `text-app`, `bg-app-tint` and `text-on-app` rather than a color name. An item from another app takes its own `data-app`. The journal has one too (`data-app="journal"`, yellow), worn wherever a day's entry is written. Each accent must keep 4.5:1 contrast on its tint and under a button's label.
- **Colors that mean something stay put.** Filters keep their own colors (a tag its tag color, Overdue red), red is for late and delete, green for done, and hatching (`.hatch`) for no data, except in Dash's ring, where empty hours are plain gray.
- **Surfaces:** cards are `bg-card` with `border-border` and an 18px radius, sheets and dialogs 28px. Fields use `bg-field`.
- **Nothing appears on hover.** A row's controls show at all times, so a gap never stands where a button might be.
- **Add opens a dialog.** Quotes and Bookmarks use `NewItemDialog` (`src/components/capture/`), Events `NewEventDialog`; nothing is written until it is saved. Tasks opens one draft, tinted, at the top of the list and returns to it if pressed again. Notes asks for a title and can start without one.
- **Add forms share one shape.** `FormHead` (`src/components/shell/`) is the top: a small title over the field you write in, on the item's color with its icon behind (a tag, activity or mood uses the color being picked). Under it come icon rows on hairlines and one wide button, from the classes in `src/components/ui/form-rows.ts`; `FormTagsRow` is the tags row. A dialog closes with its ✕, so it has no Cancel.
- **Size:** anything pressed is at least 44px on a phone, by its box or an `after:` hit area. No text is under 12px.
- **Floating things** take their height from the tokens: `--app-bar-top` (the phone bar's top edge), `--main-button-bottom`, `--toast-lift`, and `--keyboard-inset`.
- **Moving color** (`Drift`) belongs to the dashboard, search, and the two hero panels. It stands still under reduced motion, or with Moving background off in Settings (`src/lib/shared/drift.ts`, `src/hooks/use-drift.ts`; stored as `background-drift` and put on `<body data-drift>` before first paint).

### Route-level loading behavior

- No route has a `loading.tsx` that draws anything. The pages ship inside the app, so the old screen stays until the new one is ready, a few hundredths of a second; a loading screen between them would show for React's minimum of 300 ms, as a flash. `tracker` and `notes` have one that returns `null`, because their layouts hold the screen. A cold start is covered by `AppBootSkeleton`, and a screen's first visit by its own skeleton while its queries run

- `src/components/AppBootSkeleton.tsx`
  - Shown by `powersync-provider` while the local database opens. It picks the skeleton for the address, down to the tracker's view, an open note or the notes list, one event or all, and one tag or all, so a refresh starts on the right one. It sits in a box as tall as the screen, like the shell it stands in for
  - A route with no skeleton of its own (sign-in, share) gets `BrandLoader` (`src/components/skeletons/BrandLoader.tsx`), the wordmark over three dots

- `src/components/ui/skeleton.tsx`
  - `Skeleton` is one shimmering box, the default. `SkeletonWave` wraps a long list, and its direct children fade in and out in turn from the top
  - The animation is in `globals.css` (`.skeleton*`) and stops under `prefers-reduced-motion`. Content slides up a little in place of the skeleton (`.skeleton-settle-in`), without a fade of its own, since the change of screen has one
  - `.skeleton-late` hides the boxes for the first 400 ms, for waits that are nearly always shorter

Important convention:

- The header is treated as stable app chrome, not data-dependent content.
- Loading UI should generally appear below the real header when possible.
- Every loading skeleton mirrors its real layout (desktop and mobile) so nothing shifts on handoff. A list with more than one layout (notes, bookmarks) draws its skeleton in the one last used.
- A screen waits for everything that decides its height, not only its main rows: Notes for the favorites as well as the recent notes, Tasks for subtasks, Year and an event for their tags, Day for every app it reads. A picture that arrives later has its space held (`CardBanner` in `src/components/notes/page/overview-views.tsx`).

## Directory Map

### Routes

- `src/app/page.tsx` — the welcome dashboard (home/start page; see [Dashboard](#dashboard-structure))
- `src/app/login/page.tsx` — sign-in page
- `src/app/share/page.tsx` — PWA share target → universal capture triage (see [Universal Capture](#universal-capture))
- `src/app/tasks/page.tsx` — tasks dashboard
- `src/app/tracker/page.tsx` + `src/app/tracker/[view]/page.tsx` — path-based tracker (`/tracker/<view>`, `week`/`activity`/`mood`; `/tracker` redirects to `/tracker/week`; see [Tracker App Structure](#tracker-app-structure))
- `src/app/notes/layout.tsx` + `src/app/notes/[[...slug]]/page.tsx` — the notes shell (path-based `/notes`, `/notes/<id>`; see [Notes App Structure](#notes-app-structure))
- `src/app/quotes/page.tsx` — quotes collection
- `src/app/bookmarks/page.tsx` — bookmarks collection
- `src/app/events/page.tsx` + `src/app/events/[id]/page.tsx` — the events grid and single-subject detail (see [Events App Structure](#events-app-structure))
- `src/app/graph/page.tsx` — the vault graph (see [Notes App Structure](#notes-app-structure))
- `src/app/day/[date]/page.tsx` — one calendar day; bare `/day` (`src/app/day/page.tsx`) is today (see [The Day surface](#the-day-surface))
- `src/app/year/page.tsx` — a year's highlights by month (see [Highlights](#highlights))
- `src/app/tags/layout.tsx` + `src/app/tags/page.tsx` + `src/app/tags/[id]/page.tsx` — every tag, and everything that carries one (see [Tags](#tags))
- `src/app/trash/page.tsx` — the cross-app trash
- `src/app/api/bookmark-metadata/route.ts` / `src/app/api/remote-image/route.ts` — server proxies that read a page's title, description and image address, and an image's bytes. Both need a signed-in user and refuse private hosts. The Android app has no server and uses `WebFetchPlugin` instead (see [Android App](#android-app))
- `src/app/background/page.tsx` — the blank page Android loads for a [background run](#background-runs)

### Shared components

- `src/components/AppHeader.tsx`
- `src/components/shell/*`
- `src/components/CollectionHeading.tsx`
- `src/components/SyncIndicator.tsx`
- `src/components/LogViewerDialog.tsx`
- `src/components/ManageNamedColorItemsDialog.tsx`
- `src/components/tags/*` — the tag pages (see [Tags](#tags)) and the shared tag controls:
  - `TagPill` is a tag's one look, and a link to its page with `linked`. `SelectedTagPills` and `TagPillStrip` lay several out. A pill inside another button stays plain.
  - `TagSelector` finds a tag and switches it on or off, with how many things each is on: a popover on a desktop, a sheet on a phone. Pass `allowCreate={false}` where it filters a list rather than tagging an item, `align` for a trigger pinned to the right edge, and `triggerContent`/`triggerProps` when the trigger is an icon button.
  - `TagFilterButton` is the filter version, with three tags at most. `summary="count"` shows a numbered badge (tasks); `"tag"` names the first tag, cut short if long, with `+N` for the rest (bookmarks, events). `tagColor` paints it in that tag's color.
  - Its shell comes from `src/components/ui/tool-button.ts`, shared with the sort menu. Base, size and ring are separate there, so a button in a tag's color doesn't get two outlines.
- `src/components/ui/color-swatches.tsx` — the row of named colors, used by `ManageNamedColorItemsDialog` and `TagEditor`.
- `src/components/tracker/YearSelect.tsx` — the outlined year picker at the head of the tracker's two year views.
- `src/components/ui/calendar.tsx` — the one date picker (tasks, notes properties, query cells and filters, events, the day surface, the `/` date command).
  - A single-date calendar gets a row of quick picks under it: Today, Tomorrow, Next week (`DATE_PRESETS`). Pass `presets={false}` to hide the row, or an array of `{ label, date }` to replace it. A caller's own `footer` goes below it.
  - Pass `clearable` where "no date" is a valid value, for a `×` at the end of the row (task due dates and the three notes date fields).
  - The row is `w-0 min-w-full` so that the grid, not the labels, sets the calendar's width.
- `src/components/motion/*` — the shared Motion parts (see [Motion System](#motion-system)): `Reveal` (on scroll), `FadeIn`, `AnimatedList` + `MotionListItem` (lists whose items come and go), `ScreenTransition` + `SharedPart` (one screen to the next), `LeavingItems` + `FoldingRows` (what goes when something is deleted), and `DrawnCheck` (a tick that draws itself). All honor reduced motion.
- `src/components/journal/*` — the day journal, shared by the dashboard and the tracker: `DailyJournalEntry` (one day's inline editor over a lazily-created per-day page) and `WeekJournalDiary` (the tracker's week-of-days diary). See [Journal](#journal).
- `src/components/settings/*` — the groups of the Settings dialog that need more than a few rows, and the dialogs they open (backup, cloud sync, version history).
- `src/components/skeletons/*` — one loading skeleton per screen, used by `AppBootSkeleton` and the screens.

### Dashboard components

- `src/components/dashboard/DashFrame.tsx` — the page's frame: both headers, the hero, and the column of sections, so the loading skeleton has the same ones (see [Dashboard Structure](#dashboard-structure))
- `src/components/dashboard/DashBones.tsx` — stand-ins for the mood, the quote, the bookmark and the tasks, drawn by both the boot skeleton and the live sections until their data arrives. They pulse by opacity, and the ring's `.ring-sweep` turns by transform, so both keep moving while the database opens
- `src/components/dashboard/DashSection.tsx` — a panel in one app's tint on a phone, its rounded top over the one before it, and a plain card from `sm`; `DASH_LINK` is the look of its links
- `src/components/dashboard/DayRing.tsx` — today's 24 hours as a ring; the shape comes from `src/lib/dashboard/day-ring.ts`
- `src/components/dashboard/DashboardHero.tsx` — the ring around the greeting, the search field, the mood row, and one nudge
- `src/components/dashboard/DashboardGreeting.tsx` — the date (a link to today's Day page) over the greeting
- `src/components/dashboard/HeroAction.tsx` — the nudge (opens a task, scrolls to a section, or navigates)
- `src/components/dashboard/MoodPicker.tsx` — a dot per configured mood (from the `moods` table), writing to `daily_ratings`; shared with the Day page
- `src/components/dashboard/TodayTasks.tsx` / `TodayTracking.tsx` — up to five overdue or due tasks with quick add, and the day's hours by activity
- `src/components/dashboard/DashboardQuote.tsx` / `DashboardBookmarks.tsx` — the daily "quote of the day" / "revisit". `variant` renders the dashboard section or the hero atop `/quotes` and `/bookmarks`; the section shows stand-ins while it loads, and both render nothing when there is no content
- `src/components/dashboard/DashboardJournal.tsx` — this week's journal as a Mon–Sun strip (dots mark written days, days ahead are disabled) over the selected day's inline editor; one page per day (see [Journal](#journal))
- `src/components/command/CommandPaletteProvider.tsx` + `SearchSurface.tsx` — global search, mounted app-wide and opened by ⌘/Ctrl+K. It fills a phone and is a popup from `sm`. The provider owns the query, the commands and the results; the surface draws the field, the kind pills and the list. It searches all five kinds of item and the journal (`searchEntities`, see [Search](#search)), marks the matches, shows a piece of a note's text, and has commands to go to a place (every app, a date, Graph, Year, Tags, Trash), capture, or add an item.
  - Filter tokens (`src/lib/search/filter-tokens.ts`, pure) read at most one `kind:` and one `tag:` from the query, and the two combine (`kind:task tag:work`). A kind shows as its lit pill, so pressing a pill and typing the token do the same. A tag shows as a removable chip in the field. Backspace at the start drops the tag, then the kind. A lit pill with no text lists that app, newest first.
  - A `tag:` filter lists every item with that tag (`useEntitiesByTag`), within the lit kind if there is one. Quotes have no tags, so it never lists one.
  - Also listens for reference-chip open events (see [Cross-App Links & References](#cross-app-links--references))
- `src/components/command/EntityPopup.tsx` — opens any task, bookmark, quote or event in that app's own card, looked up live by id (notes open at `/notes/<id>`). On a phone it is a titled sheet with a Close button, on a desktop the card over a blurred page, on a solid `bg-background` backing. Search, the dashboard nudge and reference chips use it. It closes itself when the route changes, or when its item is deleted from the card's own menu.
- `src/components/capture/QuickCapture.tsx` — one-step capture, opened by the dashboard's Capture button and ⌘/Ctrl+I (see [Universal Capture](#universal-capture))

### Task-specific components

- `src/components/tasks/TaskCard.tsx`
- `src/components/tasks/TaskMetadataEditor.tsx`
- `src/components/tasks/TaskFilterBar.tsx` / `TaskSortMenu.tsx`
- `src/components/shell/LoadMoreSentinel.tsx` — the end of a list with more to load, shared by Tasks, Events, Quotes and Bookmarks
- `src/components/tasks/ManageTagsLink.tsx` — the desktop header's link to `/tags`, also on Notes and Year
- `src/components/tasks/TasksPageSkeleton.tsx`

### Tracker-specific components

- `src/components/tracker/TrackerWorkspace.tsx`
- `src/components/tracker/TimeGrid.tsx` / `TimeGridSkeleton.tsx`
- `src/components/tracker/ActivityToolbar.tsx` / `ActivityPillStrip.tsx` / `FilterPill.tsx`
- `src/components/tracker/WeekNavigator.tsx` / `WeekViewSkeleton.tsx`
- `src/components/tracker/UndoButton.tsx`
- `src/components/tracker/FillYearDialog.tsx`
- `src/components/tracker/YearActivityGrid.tsx` / `YearRatingGrid.tsx` / `YearGridSkeletons.tsx`
- `src/components/tracker/YearViewControls.tsx` / `YearHighlightPins.tsx` / `YearSelect.tsx` / `year-insights.tsx`
- `src/components/tracker/ManageActivitiesDialog.tsx` / `ManageMoodsDialog.tsx`
- `src/components/tracker/widgets/*`

### Notes-specific components

- `src/components/notes/editor/*` — the single-document editor: `SingleBlockEditor`, the plain-DOM block NodeView (`blockNodeViewDom.ts`), the nodes with their own view (`TaskLineNode`, `QueryBlockNode`, `TaskEmbedNode`, `LinkEmbedNode`, `NoteImageView`), and the shared React overlays (`BlockMenuLayer`, `SlashMenuLayer`, `RefMenuLayer`, `LinkMenuLayer`, `TableToolbarLayer`)
- `src/components/notes/folders/*` — the folder bar, picker and editor, and the folders in the notes panel
- `src/components/notes/locked/*` — the screen in place of a locked note, the lock dialog, and the password reset
- `src/components/notes/graph/*` — the graph at `/graph`, and the small one at a note's foot
- `src/components/notes/NoteBlockEditorExtensions.ts` / `NoteBlockEditorMath.ts` / `NoteBlockEditorCode.ts` / `NoteBlockEditorColor.ts` / `NoteBlockEditorInk.ts` / `NoteBlockEditorSlash.ts` — shared Tiptap nodes, marks, and extensions used by the editor schema
- `src/components/notes/ReadOnlyBlockRenderer.tsx` — non-editable render of a page's blocks (peek/backlink previews) through the same schema
- `src/components/notes/BlockContextMenu.tsx`
- `src/components/notes/block-context-menu-options.ts`
- `src/components/notes/ManagePropertiesDialog.tsx`
- `src/components/notes/page/*` — the list, the open note, and the bars around it (see [Notes App Structure](#notes-app-structure))

### Library folders

- `src/lib/shared/apps.ts` — app registry behind the header, the app links, and search
- `src/lib/shared/destinations.ts` — the identity of each place that is not an app: Dash, day, year, graph, tags, trash
- `src/lib/shared/offline-shells.ts` — which precached page stands in for an address never opened on this device
- `src/lib/shared/auth.ts` — current-user lookup with session caching
- `src/lib/shared/share.ts` — parsing incoming share payloads and title generation
- `src/lib/shared/capture.ts` — pure capture classifier (`classifyShare`, `detectPlatform`, `looksLikeQuote`) plus `captureFields` / `fitCaptureFields` / `canSaveCapture`, which fit pasted text to each target; no DB imports so it stays testable
- `src/lib/shared/capture-actions.ts` — `buildCaptureInput` (the triage's shared fields → the fields the chosen target stores) + the `saveCapture` dispatcher that writes a capture into the chosen app (bookmark/quote/task/note) + `captureResultHref`
- `src/lib/shared/daily-pick.ts` — shared deterministic "of the day" primitives (`dayNumber`, `hashInt`, pool/index salts) reused by the quotes + bookmarks daily picks
- `src/lib/shared/debounced-update.ts` — debounced local writes and execute batching
- `src/lib/shared/draft.ts` — text typed into a new task or Quick capture and not saved yet, kept on the device until the form is saved or closed. In IndexedDB: `localStorage` reaches the disk seconds late, so an ended app loses it
- `src/lib/shared/logger.ts` — runtime logging abstraction
- `src/lib/shared/ranked-order.ts` — reusable LexoRank ordering helpers that can be shared across app groups
- `src/lib/shared/utils.ts` — shared UI/class/date/escapeHtml helpers
- `src/lib/shared/display-font.ts` — display-font options, storage key, and the `isDisplayFont` guard (see [Typography](#typography-and-display-font))
- `src/lib/shared/greeting.ts` — pure time-of-day greeting pools + `timeOfDayForHour` (used by the dashboard hero and the next-best-action picker)
- `src/lib/shared/motion.ts` — the shared Motion vocabulary (durations, easings, spring, variants); the single source of truth for animation feel, mirrored by the CSS `--motion-*` tokens (see [Motion system](#motion-system)). `still()` says whether the system asks for less movement, for code that moves things without Motion
- `src/lib/shared/item-colors.ts` — the 32 assignable color names shared by tags, tracker activities, and moods, with swatch, tag badge, grid cell, and chart/graph colors; stored names stay stable across all three. All of them are the one `hex`, which the Android widgets draw too (`Palette.kt`): `cell` is that fill under dark text, or white on the few deep colors. They are written as values because Tailwind 4's own colors of the same names are harsher
- Year-grid labels and other small print use the full `text-muted-foreground`, not a fainter version of it.
- `--background` in `src/app/globals.css` is `#fafafa` in light mode and `#050506` in dark. `--field-surface` (`bg-field`) sets search and form fields apart from the page and the cards; inline card editors, document titles, and the rich-text editor have no fill of their own.
- Every `textarea` breaks long words (`overflow-wrap: anywhere` in the base layer), so a long link in a `field-sizing-content` field wraps and its form keeps its width.
- `src/lib/dashboard/hero-action.ts` — pure rule+weighted-score picker (`chooseHeroAction`) for the hero's contextual nudge
- `src/lib/dashboard/day-ring.ts` — pure geometry of the dashboard's ring: `hourRuns`, `arcPath`, `nowPoint`, and `describeRing` for its spoken label
- `src/lib/tasks/task-groups.ts` — the grouped list's query and paging (see [Tasks App Structure](#tasks-app-structure))
- `src/lib/tasks/undo-state.ts` — completing a task with an exact way back
- `src/lib/tasks/colors.ts` — tag palette and class helpers backed by the shared item colors
- `src/lib/tasks/tasks.ts` — priority, due-date, and URL helpers (`normalizeUrl`/`getLinkHost`/`extractFirstUrl`); pure (no DB) so the capture classifier can import it
- `src/lib/tasks/create-task.ts` — `createTask(...)`, adds a task and its tags
- `src/lib/tasks/tags.ts` — `createTag` and `ensureTagIdsByName`
- `src/lib/tags/*` — `entity-tags.ts` (membership), `manage-tags.ts` (rename, recolor, delete, restore), `tagged-items.ts` (the tag pages' SQL, addresses and row text); see [Tags](#tags)
- `src/lib/highlights/*` — the days marked as highlights, and where their pins go on the year grids; see [Highlights](#highlights)
- `src/lib/backup/*` / `src/lib/cloud-switch/*` / `src/lib/web-fetch/*` — backups, turning cloud sync on, and reading other sites; see [Android App](#android-app)
- `src/lib/shared/storage-mode.ts` / `server-config.ts` — whether this device syncs, and with which server
- `src/lib/quotes/quotes.ts` / `quotes/daily.ts` — quote CRUD over the `kind:"quote"` system page (content `{ text, author, link, favorite }`; `updateQuote` takes a partial patch), and the favorites-weighted `pickDailyQuote`
- `src/lib/bookmarks/*` — `bookmarks.ts` (CRUD over the `kind:"bookmark"` system page), `daily.ts` (the unread-weighted `pickDailyBookmark`), `metadata.ts` (the pure `parseMetadataHtml`), `oembed.ts`, `ssrf.ts` (which hosts may not be fetched), and `fetch-metadata.ts`: `refreshBookmarkMetadata` stores the page's image as the bookmark's preview attachment and, with `setTitle`, fills in the title; `refreshBookmarkTitle` does both.
  - `readPageMetadata` (`src/lib/web-fetch/page-metadata.ts`) reads a page for the web's server route and the Android app alike. It returns `{ title, description, image, host }` and stops at `</head>` or 1 MB.
  - When the page gives no `og:title` or no image, it asks the page's **oEmbed** endpoint: one the page names, or one from a small table (YouTube, whose page has no useful tags without a browser).
  - **A page chooses the endpoint it names, so it must be on the page's own host**, and it passes the blocked-host guard too. Providers on another host belong in the table.
  - An `og:` value always wins. A plain `<title>` gives way to oEmbed's title. A `name="description"` is dropped only when oEmbed answered and the page had neither `og:title` nor an image, since it then describes the site, not the page.
- `src/lib/events/events.ts` / `events/schedule.ts` / `events/recall.ts` / `events/actions.ts` / `events/materialize.ts` — event + occurrence CRUD over the `kind:"event"` system page, the pure recurrence engine, the pure wording of gaps and due dates, the pure action-vocabulary helpers, and the on-mount reconciler that materializes due scheduled events into Tasks (see [Events App Structure](#events-app-structure))
- `src/lib/tracker/activities.ts` — tracker activity palette and cell/dot class helpers backed by the shared item colors
- `src/lib/tracker/ratings.ts` — `setDailyRating`, the one writer of a day's mood (insert, update or clear), used by `MoodPicker` and `useTimeGrid`. It asks the database for the saved row, so a day never gets two
- `src/lib/tracker/moods.ts` / `src/hooks/use-moods.ts` — the user-configurable, ordered mood scale (`moods` table): `DEFAULT_MOODS`, `moodByValue`/`moodHex`/`moodDotClass`, and `moodRange`/`moodTier` (good/bad-day classification computed from the scale's range). `daily_ratings.score` stores a mood's `value`.
- `src/lib/tracker/day-keys.ts` — UTC-naive/local date-key helpers, incl. `recentNaiveWindow` for the "logged in the last 2h" check
- `src/lib/tracker/hour-runs.ts` — pure painting helpers: joining hours into blocks, the hours a fast drag skipped, whether a stroke fills or clears, and the hour under a point
- `src/lib/tracker/pill-rows.ts` — splits a row of pills into two of even width
- `src/lib/tracker/year-insights.ts` — pure, DB-free year rollups for the tracker year views: `computeActivityYearInsights` (total hours, monthly totals, and a per-activity breakdown — hours/share, monthly trend, weekday pattern, cadence, peak month and recency — plus a sleep-per-night rollup; future-excluded via a UTC now-gate) and `computeMoodYearInsights` (average + coverage, monthly/weekday mood averages, a per-mood-level breakdown — days/share, monthly & weekday counts, streak, peak month, recency — and a weekly-rhythm summary; local-date gated). Rendered by `src/components/tracker/year-insights.tsx`
- `src/hooks/use-notes.ts` — local SQLite query hooks for note pages and blocks (excludes `properties.kind`-tagged system pages from Notes lists)
- `src/hooks/use-quotes.ts` / `src/hooks/use-bookmarks.ts` / `src/hooks/use-events.ts` — live query hooks reading the quote/bookmark/event blocks off their system page (a "settled" latch keeps the empty state from flashing during the page-id → query swap); `use-events.ts` also serves occurrences, per-subject aggregates, the action vocabulary, subject-label resolution, and `useEventMaterializer`
- `src/lib/links/tokens.ts` / `links.ts` / `resolve.ts` — the cross-app link layer: the `[[label|kind:id]]` token grammar (`parseRefTokens`/`stripRefs`/`formatRefToken`) with each kind's icon, label and `data-app` (`REF_KIND_ICON`/`REF_KIND_LABEL`/`REF_KIND_APP`), the generic reader/writer over `edges` (`reconcileEntityRefs`/`replaceEdges`/`deleteEntityEdges`, serialized per source id), and the opaque-id → `{kind,label}` resolver. See [Cross-App Links & References](#cross-app-links--references)
- `src/components/links/*` — `EntityRefNode` (the inline chip, a Tiptap node), `RefField` (a card's one-line field that can hold chips), `EntityRow` / `EntityList` (one item as a list row, and the card that holds many), `LinkedFrom` (a card's "N linked" popover: a small graph and the items that link here)
- `src/hooks/use-links.ts` / `use-entity-search.ts` — reactive backlinks (`useBacklinks`) and the shared all-entity `[[` search. `useEntitySearch` runs the ranked FTS query when the index is ready and falls back to the in-JS per-app match otherwise (see [Search](#search))
- `src/lib/search/*` + `src/hooks/use-search-index.ts` — the local full-text search layer: `derive-text.ts` (pure per-kind → `{title,body,aux}` derivation), `search-index.ts` (the FTS5 engine — probe, DDL, watermark reconcile, backfill, progress store), `query.ts` (`searchEntities` — the ranked query API for ⌘K + `[[`), `match-query.ts` (pure query parser + fuzzy + highlight helpers), `occurrences.ts` (`searchOccurrences` for the events timeline). `use-search-index.ts` binds the progress store to React. See [Search](#search)
- `src/components/SearchIndexProgressBar.tsx` — the one-time build indicator on the app header (renders nothing when idle)
- `src/lib/storage/*` + `src/hooks/use-attachment-url.ts` / `use-attachment.ts` / `use-entity-image.ts` / `use-image-source.ts` — file attachments. Only the `attachments` row syncs through PowerSync. The bytes go to a private Supabase Storage bucket (`attachments`) and stay on the device.
  - **Storing:** `attachFile(file, {pageId}|{blockId})` keeps the bytes on the device (`local-blob-store.ts`, OPFS or else IndexedDB) and inserts a `pending` row. If the owner's row isn't written yet, call `storeFileBytes` first and `insertAttachmentRow` once it is: the server refuses a file's row that arrives before its owner, and the file then stays on one device. `discardStoredBytes` drops bytes that never got a row.
  - **Syncing:** `attachment-sync.ts` watches the table. It uploads pending files, four at a time (`UPLOAD_CONCURRENCY`), downloads a file when it is first shown, and removes Storage objects that no row points at, which catches deletes made offline. `paths.ts` has the pure path, size and type rules.
  - **Remote images:** `remote-image.ts` is the one way in. `fetchRemoteImage` gets the bytes. `fetchPreviewImage`, for link cards and bookmark previews, also shrinks the image to 640px wide (`downscale.ts`), except SVG and GIF, and drops the file extension when the format changed, because `extFor` trusts it over the MIME type. If shrinking fails, the original is kept.
  - **Showing:** `blob-preview.ts` holds the files stored this session, with one lasting object URL per attachment. The editor rebuilds every `<img>` when rows change, so a new URL each time would flicker. Read the URL during render (`usePreviewUrl`), not in an effect; the hook also claims and releases it, and a URL is revoked only when nothing holds it and it has left the cache.
  - **Lookups:** `useImageSource` (from an attachment id to a picture, for every surface that has only the id), `useAttachment` (one row by id), `useAttachmentUrl` (a row to a URL), and `useEntityImages(ids)` (the first image of each item in a list, in one query). Use `useEntityImages` in a list, not `useEntityImage` per card.
  - **Deleting:** `deleteEntityAttachments(id, ctx?)` is part of deleting any item that can own files.
  - **Where files show:** a note's inline images and banner (see [Notes App Structure](#notes-app-structure)), bookmark previews, and Files at a note's foot (`NoteFoot.tsx`: add, open, delete). Files lists every file of the note; an inline image shows as "In the note" and goes only when the image itself is deleted.
  - A locked note's files are encrypted before they are stored (`src/lib/notes/locked/files.ts`).
- `src/lib/shared/trash.ts` + `src/hooks/use-trash.ts` / `use-trash-action.ts` — the trash, shared by every app.
  - Deleting a bookmark, quote, event, note or task only marks it: `blocks.deleted_at`, `pages.deleted_at`, or `tasks.state='trashed'`. Its links, tags, files and occurrences stay, so a restore loses nothing. Every list and search query must leave marked rows out: `deleted_at IS NULL`, or `state != 'trashed'` for tasks (`useSystemPageBlocks` does it for bookmarks, quotes and events).
  - `softDeleteEntity` / `restoreEntity` set and clear the mark, on the item's occurrences too, and bump `updated_at` so the search index sees it. `purgeEntity` deletes for good, through each app's own delete function.
  - `useTrashAction` is what cards call to delete with an Undo toast. `useTrashedItems` feeds `/trash`.
  - `/trash` opens from the More menu, Settings and ⌘K. It groups items by when they were deleted (Today, This week, This month, Earlier). Select, Restore all and Delete all sit in a toolbar above the list, since the header's `actions` show on a desktop only.
  - Every permanent delete asks first, one item included, and deletes only the items the question was opened for. `purgeEntities` / `restoreEntities` run one at a time over a copy of the list, because the live one shrinks as they go.
  - A note's blocks don't go to the trash, only whole notes.
- `src/hooks/use-derived-state.ts` — `useDerivedState(source, transform)`: local editable state that follows a prop, set during render instead of in an effect; used by `TaskCard` and others
- `src/hooks/use-display-font.ts` — reads/writes the selected display font via `useSyncExternalStore` + `localStorage`, applying it to `<body data-display-font>`
- `src/hooks/use-settled-timestamp.ts` — when the open note was last edited, held still while its edits are being saved
- `src/hooks/use-edge-swipe.ts` — edge swipes on a phone; on an open note the left edge opens the pages and the right edge the outline; `data-no-edge-swipe` opts an area out
- `src/hooks/use-swipe-action.ts` — swipe a card right to act on it (touch, under 640px). It may start on a button, which it then does not press; it leaves fields, `data-no-swipe`, a field being edited and sideways scrollers alone
- `src/hooks/use-completed-toast.ts` — the "Completed" toast and its Undo, shared by `TaskCard` and `useCompleteTask`
- `src/hooks/use-complete-task.ts` — completes a task with its subtasks and linked events, for the dashboard and a task shown in a note
- `src/hooks/use-tagged-items.ts` — `useTagUsage` and `useTaggedItems`, the reads behind the tag pages
- `src/hooks/use-page-nav-stack.ts` — the trail of pages behind the path above a note, kept in `sessionStorage`
- `src/hooks/use-property-definitions.ts` — reactive query hook for workspace property definitions
- `src/hooks/use-optimistic-value.ts` — shows an edit before its write comes back from the database (the page's custom values, query cells, the mood row). It clears whenever the stored value changes, so don't use it for a field being typed in: a debounced write landing mid-edit would put an older copy back. Such a field holds its own draft while focused (`TypedValue` in `NotePageProperties.tsx`)
- `src/hooks/use-greeting.ts` — snapshots the greeting/date once per mount
- `src/hooks/use-hero-action.ts` — gathers live signals (tasks, recent tracking, mood, journal) and returns the chosen nudge, the most-relevant task, which day the mood row asks about, and `ready`
- `src/hooks/use-today-hours.ts` — today's hours for the ring and the hours section, with the clock read again each minute
- `src/lib/notes/notes-content.ts` — note document normalization, serialization (including math nodes), and plain-text extraction
- `src/lib/notes/notes-tree.ts` — tree building and visible block ordering helpers for note blocks
- `src/lib/notes/banner.ts` — a page's banner image: reading it out of `pages.properties`, writing it back, storing a picked file or a remote URL, and the drag-to-crop maths — see [Notes App Structure](#notes-app-structure)
- `src/lib/notes/import/*` — the Logseq/markdown importer: `logseq-normalize` (Logseq syntax → plain markdown), `logseq-blocks` (that markdown → blocks, with highlights, dates, links and formulas), `page-properties`, `property-mapping` / `tag-mapping` (what is there and a suggested action for each), `title-allocator`, `asset-index` (picture reference → picked file), `pick-markdown-files` and `unzip` (folder, zip or files), `scan-import` (the dry run), `import-summary` (the dialog's wording), `run-import` and `undo-import` (the writes). See [Notes App Structure](#notes-app-structure)
- `src/lib/notes/editor/*` — the single-document editor without React:
  - **Rows and document:** `block-schema` (the `block` wrapper node), `block-document` (rows to one document and back, and old `taskList` nodes to task blocks), `block-diff` (the fewest writes for a change), `block-persister` (debounced save, and changes from other devices), `block-id-plugin` (lasting block ids), `block-normalize` (one content node per block)
  - **Commands:** `block-commands` (split, merge, move, indent and outdent, the last two over every selected block), `slash-single` (finds and applies a `/` command: a date goes in where it was typed, a heading or checkbox changes its line and keeps the words, a table or divider opens below), `note-tools` (the phone toolbar)
  - **Paste:** `markdown-paste` turns pasted markdown text into blocks. `pasteUrlAsLink` links a pasted bare URL, `insertBlockNodes` puts blocks beside the caret's line rather than under it, and `copiedText` is the plain text of a copied selection. A paste into code stays as it is
  - **Images and cards:** `image-insert` / `image-adopt` and `link-embed-insert` (see [Notes App Structure](#notes-app-structure)), `task-embed` (a task shown in a note), `file-keeper` (where an editor's files go; a locked note encrypts them)
  - **Reading:** `find` (find in note), `folding` (kept per device, never saved to the note), `read-only` (refuses every edit)
  - **Looks:** `ink` (text color and highlights), `callout`
  - **Extension lists:** `extensions` (notes) and `extensions-journal` (no code highlighting), both over `extensions-shared`
  - `task-embed`, `ink` and `callout` are stored so that an older Dash can still read the block. Do the same for a new node or mark: one it doesn't know makes it show the whole note empty
- `src/lib/notes/query-block-content.ts` — encode/decode codec between the query UI's `QueryBlockConfig` and the stored note document (config lives in a `queryBlock` node's attrs)
- `src/lib/notes/notes.ts` — note page CRUD, title and property writes, edge reconciliation, and the `ensureSystemPage` helper (feature-owned pages; `createStarterBlock: false` for pages made only when needed, like the journal)
- `src/lib/notes/system-pages.ts` — deterministic ids for "system pages": notes pages tagged with `properties.kind` (e.g. `journal`) and located by `uuidv5(kind:userId:key)`, so features can reuse the notes store while staying hidden from `/notes`
- `src/lib/notes/page-nav-stack.ts` — pure trail logic (`pushEntry`, `popToEntry`, `stepTo`): going to a page already on the trail shortens it
- `src/lib/notes/folder-tree.ts` / `folders.ts` + `src/hooks/use-folders.ts` — folders: the tree from its rows (pure), the writes, and the rows with their note counts. Filing a note leaves its `updated_at` alone, so the list keeps its order
- `src/lib/encryption/*` — encryption for any kind of item; it knows nothing about notes. `crypto.ts` is AES-GCM by WebCrypto, `keys.ts` makes a random key per purpose and wraps it with the password (Argon2id, `hash-wasm`), `items.ts` reads and writes `encrypted_items`, `session.ts` holds the open keys in memory and closes them after 5 idle minutes, and `biometric.ts` is the Android fingerprint unlock (nothing on the web)
- `src/lib/notes/locked/*` — locked notes: `content.ts` (what is private, and adding one copy's text to another; pure), `open-note.ts` (`LockedNote`: the open note, its saves and files), `lock.ts` (locking, removing the lock), `files.ts` (encrypted files), `clear-copies.ts` (takes the old plain text of a locked note out of this device's database file), `reset.ts` (a forgotten password: **deletes the notes it locked**, then its keys)
- `src/lib/notes/note-store.ts` — `NoteStore`, where an open note's properties and files go; a locked note has its own. Code inside a note uses `useNoteStore()`, or it would write a locked note's private values in plain text
- `src/lib/notes/note-text.ts` — a note's own font and text size, kept in its page properties
- `src/lib/notes/note-export.ts` / `note-image.ts` — a note copied as text, Markdown or a picture
- `src/lib/notes/tag-directory.ts` — the tags in use on notes, each with its pages
- `src/lib/notes/editor/note-tools.ts` — the phone toolbar's commands: `openInsertMenu`, `startLink`, `toggleChecklist`
- `src/lib/notes/properties.ts` — CRUD operations for property definitions and custom property value parsing

### PowerSync integration

- `src/lib/powersync/AppSchema.ts` — the local tables and their **local indexes**. An index exists only in this device's SQLite file, so adding one needs no Supabase column, sync-rule change or migration: the next launch builds it.
  - Add one when its filter leaves few rows and its query runs often. SQLite won't use an index for a filter that matches most rows, and every insert pays for each index.
  - An `OR` across two columns makes SQLite scan the whole table. Ask for the two columns as branches of a `UNION ALL` instead (see `useEntityImages`).
  - `rejected_uploads` and `device_state` are local-only tables and never sync.
- `src/lib/powersync/db.ts` — database instance and lifecycle: `initLocal` (opens local SQLite, then starts the search index, file uploads and `watchLockedCopies`), `connectCloud` (does nothing in offline mode), `reconnectCloud`, `resetLocalDatabase` (drops the search index so it rebuilds)
- `src/lib/powersync/SupabaseConnector.ts` — sends local writes to Supabase. `uploadData` takes up to `CRUD_BATCH_LIMIT` (1000) writes a call, reduces them to one per row, and sends upserts, then deletes, then patches. Upserts and deletes go per table, in chunks (`UPSERT_CHUNK`, `DELETE_CHUNK`; 10 rows for `encrypted_items`). Signed out, nothing is sent and the queue waits.
  - **Table order:** grouping by table loses the order of the local writes, so `PUT_TABLE_ORDER` in `upload-helpers.ts` sends a parent before its children (`folders` → `pages` → `blocks` → `attachments`, `tags` → `entity_tags`) and `DELETE_TABLE_ORDER` does the reverse. **List any table with a foreign key to another table.** One left out goes last, and a child that arrives before its parent is refused (SQLSTATE 23503).
  - **Refused rows:** a data, integrity or access error (`isFatalResponseCode`: classes 22, 23, 42) can never succeed, and would block every write behind it. So that row is set aside and the rest go up. A refused bulk upsert is sent again row by row to find it.
  - **Missing parents:** `upsertOneByOne` drops a row whose parent is gone from this device too. A note or folder whose folder is gone goes up without the link instead (`LOOSE_LINKS`).
  - **Never set aside:** `encryption_keys` and `encrypted_items` (`MUST_ARRIVE`). Uploading stops at them, since the deletes behind them remove the plain text they replace, and going on would lose the note.
  - **Any other error** is thrown as an `UploadError` with its code, and the batch is tried again.
  - `src/lib/powersync/rejected-uploads.ts` keeps the refused changes in the local-only `rejected_uploads` table, because the next download overwrites the local row. Settings lists them, to try again or discard.
- `src/lib/powersync/server-tables.ts` — `requireServerTable(table)` for a table added after people set up their projects. Call it before writing the first kind of row that needs the table: a missing table isn't a refusal, so the row would be retried forever and hold back everything behind it
- `src/lib/powersync/erase.ts` — overwrites deleted rows in the database file, so a locked note's old text can't be read from it
- Ordering within a table, and across batches, comes from the op order — which is the order of the local writes. So **a row must be written locally after the row it points at**: see `storeFileBytes`/`insertAttachmentRow` in the attachment layer, and the note importer, which writes a page, its blocks, then its `attachments` rows in that order.

### Tests

- `tests/notes/*` — notes-specific Vitest suites
- `tests/tasks/*` — task-specific Vitest suites
- `tests/tracker/*` — tracker-specific Vitest suites
- `tests/quotes/*` / `tests/bookmarks/*` — quotes/bookmarks daily-pick + metadata suites
- `tests/events/*` — the recurrence-engine (`schedule.ts`), action-vocabulary (`actions.ts`), and event/occurrence parse (`events.ts`) suites
- `tests/links/*` — the cross-app reference token grammar (`tokens.ts`)
- `tests/search/*` — search text derivation (`derive-text.ts`) and the pure query grammar / fuzzy / highlight helpers (`match-query.ts`)
- `tests/encryption/*` / `tests/notes/locked/*` — keys, encrypted rows and the open session; locked notes end to end
- `tests/powersync/*` / `tests/storage/*` — the upload connector, and file attachments
- `tests/backup/*` / `tests/cloud-switch/*` / `tests/widgets/*` — backups, turning cloud sync on, and the Android widgets
- `tests/web-fetch/*` / `tests/motion/*` — reading other sites, and screen changes
- `tests/tags/*` — tag membership, edits, and the tag pages' SQL on a real SQLite (`sqlite.helpers.ts`)
- `tests/dashboard/*` / `tests/day/*` / `tests/highlights/*` / `tests/shell/*` — the dashboard, the Day page, highlights and the year page, and the shared shell
- `tests/shared/*` — shared fixtures, builders, and assertions reused across app groups (incl. the capture classifier)
- `tests/README.md` — current suite map and short descriptions of what each test file covers

### Notes App Structure

Routing (path-based, shell in the layout):

- The address is the state: `/notes` is the list and `/notes/<id>` is a note. The route is an optional catch-all, `src/app/notes/[[...slug]]/page.tsx`, whose page returns `null`.
- The list also takes `?folder=<id>` or `?folder=unfiled`. Moving between folders only changes the address (`history.pushState`), and leaving a note goes back to the folder the list was on.
- The graph maps every app, so it lives at `/graph` (`src/app/graph/page.tsx`), outside the notes shell.
- **A surface waits for its data once.** A watched query runs again whenever a table it reads is written, and its `isLoading` goes back up when the screen mounts again. A screen gated on the raw flag falls back to a skeleton over rows it already has. `src/hooks/use-settled.ts` turns the flag into "has loaded at least once"; use it for any surface-level gate.
- **A page's summary costs a block read.** `NOTE_PAGE_SELECT` carries a correlated subquery pulling the first block's JSON per page, which is right for a handful of cards and wrong for every page in the vault. `useAllNotePages` (always mounted — it feeds the wikilink title index) uses `NOTE_PAGE_COLUMNS` without it; `useAllNotePagesWithPreview(enabled)` is the summary-bearing list, taken only by the page-search popup while it is open and by the command palette, which only mounts when open
- **A screen you come back to should already be there.** Leaving an app closes every query its screen was watching. `src/hooks/use-cached-query.ts` keeps the rows each query last settled on outside React, keyed by the query and its parameters, and shows them on the next visit while the real query runs.
  - **Where to use it:** any query that decides what a screen first shows, except one that seeds an editor, which must start from current rows.
  - **Parameters:** keep them the same between visits. A clock time in them makes every visit a new query, so Dash's nudge asks from the start of the hour.
  - **Flags:** `isLoading` means "nothing to show". `isFetching` is false while remembered rows are shown. `isStale` means the parameters just changed and `data` may still be the last ones' rows.
  - **Notes are read ahead.** `preloadNote()` reads a note before the screen changes (300 ms at most), and `keep: false` shows those rows once and forgets them. Open a note through `dispatchOpenEntity("note", id)` or `useNotesNavigation`, which do this. A plain link doesn't, so `EntityRow` hands a press on its link to the first. `preloadNotesList()` reads the Notes list once the app is up.
  - **Forgetting:** `clearRememberedQueries()` runs on a local reset, on sign-out and when a note is locked, so old rows can't come back.
  - **Don't keep the `WatchedQuery` itself alive** between mounts: every screen ever visited would go on querying in the background.
  - **The user id is cached too:** `cachedUserIdOrNull()` gives `useCurrentUserId` its value at once, so a screen that derives a system page from it can query on its first render.
- **One query for a list, not one per row.** A hook that reads a row's companion data — its tags, its preview image — belongs on the list, keyed by every visible id, not inside the card. Twenty cards each running their own lookup is twenty live queries that all re-run whenever anything writes to that table. `useEntityTags(ids)` and `useEntityImages(ids)` both return a `Map` the list indexes into
- The whole workspace UI lives in `src/components/notes/page/NotesWorkspace.tsx`, mounted by `src/app/notes/layout.tsx`. In the **layout** it sits above the route loading boundary, so going between the list and a note, or from note to note, never remounts the notes panel. It reads which one to show from `usePathname()`.
- `loading.tsx` returns `null`, since a full-page skeleton would flash over the panel. `AppBootSkeleton` covers a cold load.
- Page cards navigate via the in-app transition: `selectPageOnClick` intercepts a plain left-click and lets cmd/ctrl/middle-click open a new tab.

Responsibilities:

- Draws the list or the open note, from the path (see Routing above).
- Keeps whether the desktop notes panel is shown in `useNotesLayoutState` (a `useSyncExternalStore`-backed `localStorage` store, shown in the server snapshot so hydration stays consistent), beside the open state of its groups, the phone's drawer and the outline sheet.
- Reads pages, blocks, backlinks, attachments, and mentions from local SQLite through `src/hooks/use-notes.ts`.
- Resolves note page tag ids from the `entity_tags` table (batched via `useEntityTags`) through the shared `tags` table.
- Narrows the list, its favorites and its tag counts to the open folder. A note made from the list goes in that folder.
- Supports custom page properties stored in `pages.properties.custom`, resolved against workspace-wide `property_definitions`.
- Uses `ManagePropertiesDialog` for workspace-wide property definition CRUD (create, rename, delete, emoji icons, and select-option editing).
- Preserves the shared header-first loading model used across the app.
- The page is edited as ONE ProseMirror/Tiptap document (`SingleBlockEditor`): each `blocks` row is a `block` node, so split/merge/indent/nesting/selection/undo are all native ProseMirror behavior (one undo timeline — Ctrl+Z and the toolbar buttons are identical). The block-row DB model is unchanged; a persister assembles rows → doc on load and decomposes doc → rows on save.

Key modules:

- `src/components/notes/page/*`
  - **The list:** `NotesListBar` (search or create, and a strip of tags with counts) over `NotesOverview` (favorites and recent notes as rows, gallery or timeline). `ViewSwitch` (over the shared `src/components/shell/ViewSwitch.tsx`, as in Bookmarks) picks the layout, on the first group's heading row. On a phone Graph has a button beside the search field; on a desktop the header holds Tags, Properties and Graph. The main button, "New note", opens `NotesPageSearchPopup` with `purpose="new"`: creating comes before the matches, and "Start without a title" makes an untitled note.
  - **Folders:** `src/components/notes/folders/*`. A note is in one folder or none (`pages.folder_id`), and folders nest (`folders.parent_id`), 5 levels at most (`MAX_FOLDER_LEVELS`), checked when one is made or moved.
    - `FolderBar` sits over the list: the path to the open folder, and the folders in it, each with a count of every note further in. The list shows only the notes directly in the folder.
    - `FolderPicker` is the one way to choose a folder: from the note's heading, from the note menu, and for a folder's own place.
    - `FolderEditor` adds, renames, recolors, moves and deletes. Deleting keeps the notes (in no folder), moves inner folders up one level, and has Undo.
    - `folder-drag.ts` lets a mouse drop notes and folders on folders.
    - **Two devices can disagree.** Each can move a folder into the other, so `buildFolderTree` cuts a loop at one folder, the same on every device. A folder with a missing parent shows at the top level, one past the limit still shows, and a note whose folder is gone counts as unfiled.
  - **An open note:** `NotePageShell` (mounted afresh per page) holds the note's drafts and actions and reports them up as a `NotePageShellHandle`; `NotesWorkspace` draws the bars from it. `NotesEditorContent` stacks the note itself: banner, `NoteHead` (icon, title, summary, folder, tags, and one Add button for what is missing), properties, the editor, then `NoteFoot`. It waits for the page, its blocks, files, tags and property definitions together, then shows all of it at once (`.note-arrive`); the editor takes the shell's rows (`blocks`) rather than read them again.
  - **Locked notes:** `src/components/notes/locked/*`, `src/lib/notes/locked/*`, `src/lib/encryption/*` and `use-locked-note.ts`. `pages.properties.encrypted` marks the page (`locked` only means read-only).
    - **What is encrypted:** the text, private properties and list of files are one `encrypted_items` row, and each file is encrypted too. The title, icon, tags, folder, favorite, font, text size and dates stay readable. A new page property is private unless `content.ts` lists it in `VISIBLE`.
    - **Opening:** `LockedNoteGate` stands in for the note until the keys are open. "Forgot password?" there deletes every note no open key can read, then the keys (`locked/reset.ts`).
    - **Writing:** the usual note screen shows an open one, with `NoteStoreContext`, the editor's `save` and `keepFilesWith` sending every write to `LockedNote`. **Anything new that writes to an open note must go through these**, or it stores plain text.
    - **Two devices:** each save adds a row and deletes those it was read from, so two devices saving at once leave two rows, and the next read joins their texts. Plain blocks, properties or files found on a locked page (an older Dash wrote them) move in when it opens.
    - **Old copies:** locking also clears the note from the upload queue, the refused uploads, the search index and the free space of the database file. `clear-copies.ts` does the last two on the other devices, and again once the server has the deletes. It also removes stored files that no row names once they are an hour old: bytes are stored before their row, so newer ones may still be on their way. Supabase's own backups may keep the old text for some days.
    - **Closing:** the keys are in memory only (`encryption/session.ts`). Leaving the note, five idle minutes, Lock now, or Android taking Dash off the screen locks it again. Wrap anything that opens a system picker in `whilePicking`, or the picker locks the note.
  - `NoteBars.tsx` holds the bars and the note menu:
    - `NoteDesktopBar`: notes panel toggle, path, edited time, text color, undo and redo, outline, favorite, note menu.
    - `NotePhoneBar`: Notes, edited time, outline, favorite and More, with the path beneath.
    - `NoteTools`: the phone's toolbar in place of the app links, with add a block, link, checklist, text color, tags, undo and redo. A read-only note has only Allow editing there. It rides above the keyboard and leaves the caret where it is.
    - **The note menu:** Find in note, Fold all, Font and size, Make read-only, Log an event, Move to folder, Lock with password (or Lock now, and Lock options to change the password or remove the lock), Copy as, Share, Shortcuts, and Delete note. On a phone the rest of the app is under Go to.
    - **Font and size** (`NoteTextDialog.tsx`, `src/lib/notes/note-text.ts`) are kept per note, as `font` and `textSize` in the page's properties.
  - `NotesPagesPanel.tsx` — the other notes: search, favorites, recently opened, folders, and tags with their notes (twelve each, then a link to the tag's page). A 272px column on a desktop, `NotesPagesDrawer` on a phone.
  - `NoteOutline.tsx` — the note's headings: in the margin beside the text where there is room (from 1310px with the notes panel, 1040px without), otherwise in an "In this note" sheet.
  - `NoteSectionBar.tsx` — the heading of the part being read, pinned over the text at every width. One bar rather than sticky headings, since a heading and its text are mostly siblings and a sticky one would have nothing to stick within.
  - `NoteFoot.tsx` — what stands under the text: Linked from (notes with the words around the link, then other apps' items; eight, then "Show all") beside `LocalGraphPanel`, which is built only when it is close to view; Mentioned, not linked; Files; Logged here (`OccurrenceLog`); and the created date with the blocks, words and reading time.

- `src/components/notes/editor/SingleBlockEditor.tsx` + `useSingleBlockEditor.ts`
  - Mounts one Tiptap editor for the whole page from the block rows, owns the persister lifecycle + remote reconcile, and routes the structural keys (Enter/Tab/Backspace/Delete) through `editorProps.handleKeyDown` so block-level behavior beats plugin keymaps. Typing with a whole block selected (a divider, an image) goes on a new line under it (`typeBelowBlock`) rather than replacing it. Also handles `[[page]]` reference click/hover.

- `src/components/notes/editor/blockNodeViewDom.ts`
  - Plain-DOM NodeView for the `block` wrapper (a hover grip that opens the block menu, and the fold mark). It names the kind of each block (`data-kind`: text, heading, todo, rule or box), and `globals.css` spaces blocks by that alone. A new block that draws a box needs no margin of its own. Plain DOM instead of a React NodeView per block keeps large pages fast; a single shared React `BlockMenuLayer` renders the actual menu.

- `src/components/notes/editor/BlockMenuLayer.tsx` / `SlashMenuLayer.tsx` / `RefMenuLayer.tsx` / `TableToolbarLayer.tsx` / `LinkMenuLayer.tsx`
  - One shared React overlay each (not per block): the grip's block menu (text styles, Style, the four moves, delete, each named; a move that can't be made stays grayed in its place), the caret-anchored slash-command menu, the `[[`-triggered reference autocomplete, and the table menu (a row or column on either side, or delete one), whose button sits inside the row being edited, in room the last column keeps for it. All of them use the `EDITOR_MENU_*` classes in `menu-position.tsx`. The slash menu opens on a `/` that starts a line or follows a space, in text, headings and checkboxes; only typing opens it, and Escape keeps it shut for that `/`. In a table cell or a quote it offers dates only. `RefMenuLayer` searches **all entities** and inserts an `entityRef` chip node bound to the target id; it's portalled to `<body>` and re-anchors on scroll (see [Cross-App Links & References](#cross-app-links--references)). Shared with the cards' `RefField`.

- `src/components/notes/editor/menu-position.tsx`
  - Where the editor's menus go: `menuBounds` is the part of the window no bar or keyboard covers, `placeMenu` fits a menu above or below its anchor and cuts its height when neither side has room, and `AnchoredMenu` is the box they all use.

- `src/components/notes/MarkdownCheatsheetDialog.tsx`
  - Reference popup (opened from the note menu's "Shortcuts" item) listing every markdown/keyboard shortcut, grouped.

- `src/components/notes/graph/*` + `src/hooks/use-note-graph.ts` + `src/lib/notes/graph.ts`
  - A map of every app with **one node per item**: every note, and every task, bookmark, quote, event or day that has a link (see [Cross-App Links & References](#cross-app-links--references)). Only resolved links exist as edges, so links to pages not yet made don't appear.
  - **Data:** `graph.ts` holds the pure helpers: `buildGraph` (an undirected, deduped, weighted graph from the resolved edges), `neighborhood` and `isOrphan`. `use-note-graph.ts` resolves both ends of each `edges` row (`type IN ('ref','page_ref')`) to a node. It colors notes by their first tag; other kinds take their app's accent on the canvas. Items with no links gather in **one cluster per kind** (`GraphCluster { kind, count, nodes }`), which opens on a tap.
  - **Layout:** `useGraphLayout` finds each item's place with `d3-force` in short slices, draws nothing until it is done, and keeps the places while the app is open, so the graph never moves by itself. Clusters stand beside the linked items (`dockPucks`).
  - **Drawing:** `NotesGraphCanvas` draws SVG. Pan and pinch write the camera straight to the page; React only follows to choose icons and names (`pickLabels`: 12px at any zoom, never over each other, most linked first). A tap lights an item and its links and shows `GraphCard`, whose Open goes to the note or `EntityPopup`; a second tap opens it too. A mouse drags a node; a finger always pans.
  - **Screen:** `NotesGraphView` holds find (`findNodes`), the filters and the chosen item, and remembers all but the search text, with the camera, until the app closes. `GraphControls` is the header's second row: find, "Items with no links" and "Links away". A phone keeps those two in a "Graph options" sheet with `GraphKey`, the key of apps and note tags that also filters; wider, the key floats over the graph. Inside an open cluster the row holds its find and the way back, and on a phone the tag filter.
  - **Ways in:** the More menu, ⌘K, the notes list, and the "Graph" link under a note's own graph all open `/graph`. `next.config.ts` redirects `/notes/graph` there.
  - **Small graph:** `LocalGraphPanel` uses the same canvas (`mini`) at a note's foot and behind each card's `LinkedFrom` popover. A tap opens the item, every node is one size at any zoom (the full graph sizes them by number of links), and an item linked to nothing shows no graph.

- `src/components/notes/editor/TaskLineNode.ts` / `QueryBlockNode.tsx`
  - `taskLine` is a single checkbox line — each checklist item is its OWN block (`blockType: "task"`), no `taskList` wrapper. `queryBlock` is an atom NodeView rendering the existing `QueryBlockView`.

- **Markdown / Logseq import** — `src/lib/notes/import/*` + `src/components/notes/page/ImportLogseqDialog.tsx`
  - Opened from **Settings → Data** ("Import from Logseq"). `AppHeader` mounts the dialog while it is open. Steps: pick → reading → summary → writing → done. Lists for files, tags and properties open from the summary (`ImportMappingRows.tsx`). It can't be closed while writing or undoing.
  - **Android gets a zip, not a folder**: its file picker can't hand over a folder. `unzip.ts` reads the zip with the browser's `DecompressionStream` and gives the same paths a folder pick would.
  - **The scan is a real dry run.** Every file is parsed first, so a status (`ready` / `already` / `empty` / `org` / `failed`) is a fact. Only counts are kept. Logseq's own folder is skipped, except its day format, and so are folders whose name starts with a dot.
  - **Defaults lose nothing.** A property on three or more notes becomes a property; a rarer one is written in the note's text. `tags::` values always become tags, a `#hashtag` from two notes on. New names are hyphenated, because `tag:` search stops at a space. A note keeps its file's date as the day it was made. A tag that is also a link is written last, because a card shows the first line.
  - **Ids and titles are settled before the first write**, so links to later or renamed notes are right at once. A note's id comes from its vault path, so a cut-off import can be finished. After a stop, links to notes that never came turn back into `[[text]]`.
  - **Files are written 20 at a time**, because every list on screen is read again after each write. A group that fails is written again file by file. Pictures are stored before the write. `properties.kind` must stay absent on notes.
  - **Journal files go into their day**, under what is there. The day's page keeps `importedBlocks`, so an undo takes out only those lines and leaves any changed since.
  - **Images come from two places.** One in the picked folder is stored from disk. One at a web address is fetched through `/api/remote-image` when "Save web pictures" is on (it is by default, and the summary shows the count).
    - A downloaded image keeps its `src`, so the web address survives a Markdown export; a local one drops it.
    - A local picture the vault doesn't hold becomes the text "Missing picture: name".
    - One that can't be fetched keeps its web address, and the editor's adopt pass tries again when the note is opened.
  - **Banners stay banners.** `banner::` becomes the page banner and `banner-align::` its crop: `bannerAlignPercent` reads percentages and CSS keywords. A banner at a web address goes through the same download as an image and counts in its total. The scan resolves each one first (`banner: "local" | "remote" | "missing"`). A missing one counts among the pictures that "aren't in what you chose", and its note arrives without a banner.
  - Pages carry `importedFrom`, `importedAt` and `importedBatch`. `undoImportBatch` works from those in one write: notes to the Trash, lines out of the journal. Reached from the done step and "Undo last import" in Settings. A note locked since the import keeps these encrypted, so an undo leaves it alone.
  - Dropping a `.md` onto an open note inserts it inline at the drop point — the same normalizer, then the existing `insertMarkdown` (`useSingleBlockEditor.ts` `handleDrop`).

- **Copying a note** — the note's menu copies it as text, Markdown or an image. `exportNote` (`src/lib/notes/note-export.ts`) writes the first two from the live editor, with a nested block as a list item, which is what a pasted list becomes. `pictureOfNote` (`src/lib/notes/note-image.ts`) copies the page out of sight, removes everything classed `not-in-picture`, and draws it with `html-to-image`. A long note is drawn less sharp, and one no canvas can hold is refused. Give any new control on the note page that class
- **Link preview cards** — `src/lib/notes/link-embed.ts` + `src/lib/notes/editor/link-embed-insert.ts` + `src/components/notes/editor/LinkEmbedNode.tsx`
  - `/embed` asks for a web address and turns it into a card: title, description, host and thumbnail. The `linkEmbed` node is an atom in the `blockContent` group, so it sits in a `block` wrapper like any other block-level content, and its attrs *are* the card — **a snapshot taken once, never re-fetched**, so a note opens the same offline as online and reads the same a year later. The thumbnail is stored as a block-owned attachment and resolves through `useImageSource`, exactly as an inline image does
  - Metadata comes from `/api/bookmark-metadata`, the same auth-gated, SSRF-guarded proxy bookmarks use, and the image through `fetchRemoteImage`. **Every lookup is allowed to fail**: no metadata, a host that won't serve its image, or no network each give a thinner card rather than none — the URL and its host are always enough to show something and to click through
  - A thumbnail goes through `fetchPreviewImage` (`src/lib/storage/remote-image.ts`), which every stored `og:image` shares with a bookmark's preview — see the attachment layer below for what it does and why
  - The write order is `image-insert.ts`'s, for the same reason: mint the block id, cache the bytes under it, insert the block, flush so the `blocks` row lands, *then* write the `attachments` row — one written ahead of its parent is refused by the server's foreign key and stranded on one device. A failed insert discards the bytes, which is the whole cleanup
  - A card degrades to its URL in plain text (so edge reconcile and markdown round-trip keep the link, not a title that points nowhere) and to `[title](url)` in markdown; its title and description join the text the search index reads, which is the only copy of the linked page held here
  - Pressing a card opens its page. Its menu has Copy link, Edit and Delete; a read-only note leaves the last two out.
  - Edit offers the address and the title (`mergeLinkEmbedEdit`). A new title touches no network. A new address re-reads the description, host and thumbnail (`refetchLinkEmbed`), and keeps the title only if you changed it in the same edit.
  - Saving leaves the block owning exactly the thumbnail it shows (`keepOnlyBlockAttachment`), or none when the new page has no picture. **Nothing else removes the old ones:** the orphan sweep only looks for Storage objects with no live row, and Files won't delete a file a block owns.
  - The editor's link toolbar passes over a card (`linkAt`). It edits a link *mark*, and a card is a node: the end position it works out from the text length can run past the end of the document and make `removeMark` throw.
  - **Pasting a URL makes a link**, not a card (`pasteUrlAsLink`). Embedding is deliberate, because a URL typed mid-sentence is the common case
- **Inline images** — `src/lib/notes/editor/image-insert.ts` / `image-adopt.ts` + `src/components/notes/editor/NoteImageView.tsx` + `src/hooks/use-attachment.ts`
  - The `image` node (`NotesImage`, in `NoteBlockEditorExtensions.ts`) carries an `attachmentId` attr pointing at a row in the attachment layer; `src` holds a plain URL for an image not yet stored. `NoteImageView` is the React NodeView that resolves whichever is set (`useAttachment` → `useAttachmentUrl`), shows a loading/missing/failed placeholder otherwise, and edits alt text. A blob URL must never be written into attrs — it's per-session and per-device, and attrs are persisted. The NodeView is attached in `extensions.ts` rather than on the node, so the node stays importable without dragging the db into it.
  - `insertImageFiles` is the one path behind paste (`handlePaste`, only when the clipboard carries no text, see `clipboardImageFiles`), drop (`handleDrop`, positioned with `posAtCoords`) and the `/image` slash command (`custom: "image-picker"`, handled in `SlashMenuLayer`). **Its order matters:**
    1. Mint the block id.
    2. Store the bytes under it.
    3. Insert the block carrying both ids.
    4. Await `flushAllBlockDocumentPersisters()`, so the `blocks` row lands.
    5. Write the `attachments` row, which the server refuses if it arrives before its block.
  - Once the `blocks` row exists, removing the image makes a delete write, and the persister then drops the block's attachments. A failed insert has recorded nothing, so only the bytes have to go. One image is one block (`block-normalize` enforces one content node per block), which is what makes the entity-wide `deleteEntityAttachments(blockId)` safe.
  - `ImageAdopt` is a debounced pass that finds images still at an `http(s)` address (`findAdoptableImages`), downloads them through `fetchRemoteImage`, and points the node at the stored file (`adoptImage`, which takes that step as a callback so a test needs no editor). It flushes the persisters before it writes the `attachments` rows, for the same reason as above.
  - That one pass covers every way an address gets in: the `![alt](url)` input rule, pasted Markdown, and an image copied off a web page. It skips `data:`/`blob:` srcs and blocks with no id yet, does nothing offline, and leaves the address in place when a fetch fails.
  - **Both paths roll back a stored file that nothing ends up referencing** — a rejected insert slice, or a node that moved before the adopt pass could point at it. Nothing else would reclaim it: the persister's cascade needs a block row, and the orphan sweep only removes objects whose row is *gone*. In the adopt case a kept file is worse than a leak, since the image still carries its URL and the next pass would store another copy.

- **Page banner** — `src/lib/notes/banner.ts` + `src/components/notes/page/NotePageBanner.tsx`
  - A wide cover image above the page title. The bytes are an ordinary **page-owned attachment** (`attachFile(file, { pageId })`) and the page's `properties` JSON records which one it is: `banner` (the attachment id) and `bannerAlign` (the vertical crop as a percent, absent when centered). `attachments` has no role column, so this needs no schema change — and because the file is page-owned it syncs, appears in the note's Files marked "Banner", cascades on a hard delete and survives a soft one, so a page restored from the Trash keeps its banner.
  - `banner.ts` holds the model: `readPageBanner` / `writePageBanner` (clearing both keys when removed), `attachBannerFile` — which validates with `isAllowed` itself, since `pickImageFiles` validates nothing — `attachBannerFromUrl` (through the same `fetchRemoteImage` proxy as bookmark previews), and `nextAlignFromDrag`, pure so the drag math is tested without a pointer.
  - Two components, because the two states belong in different places: `NotePageBanner` renders above the title with hover controls (reposition / replace / remove), and `AddBannerChip` sits in the heading, since there is nothing to hover over when a page has no banner. `NoteHead` takes it as a `bannerSlot`, so the heading stays unaware of banners.
  - **Replacing** a banner deletes the image it replaced (`bannerImageToDiscard`), by id, since clearing the page's attachments would take every file on it. Choosing the same picture again deletes nothing.
  - **Removing** a banner only clears the property. The file stays in the note's Files, where deleting it clears the property too. A banner whose row is gone renders nothing rather than a broken frame.
  - The gallery card shows it as a strip (`CardBanner` in `overview-views.tsx`), mounted only for a page that has one, so a plain card runs no lookup.

- `src/components/notes/NoteBlockEditorExtensions.ts` / `NoteBlockEditorMath.ts` / `NoteBlockEditorSlash.ts` / `NoteBlockEditorCode.ts` / `NoteBlockEditorColor.ts`
  - Shared Tiptap building blocks reused by the single-document schema: reference decorations (`[[page refs]]` + `{date}` tokens) / date auto-format / markdown links / arrow replacement; markdown-typing input rules that create blocks — divider (`---`), image (`![alt](url)`), checkbox (`[]`/`[x]`), and block color (`!blue`/`!none`) — alongside the ones each node ships (headings, quote, code, math); inline (`$...$`) and block (`$$...$$`) math with KaTeX NodeViews; the slash command catalog (+ filter/group helpers, including `/math`, `/todo`, `/date`); the code block toolbar; and per-block background colors.

- `src/lib/notes/editor/block-persister.ts`
  - Debounced per-page persister (2s after the last key, 10s at most while typing goes on; a save that fails is tried again): decomposes the doc to rows, diffs against the last-known set (churn-minimal ranks, net-zero writes, failure retention), reconciles per-block edges, and merges remote row changes back into the open doc with `addToHistory:false`. `FlushOnHide` calls `flushAllBlockDocumentPersisters()` when the page is hidden or closed. An optional `deleteWhenEmpty` deletes the whole page when the doc is emptied (the journal uses it so a cleared day leaves nothing behind).
  - All block content shares one shape — a normalized note document. Query blocks store their config inside a `queryBlock` node's attrs (via `src/lib/notes/query-block-content.ts`), so nothing special-cases query content.

- `src/lib/notes/editor-document-helpers.ts`
  - `getResolvedPageReferenceAtPosition` — resolves the `[[title]]` under a cursor position (backs reference click/hover), plus related document helpers.

- `src/lib/notes/property-helpers.ts`
  - Property definition config parsing, property resolution, and option badge styling.

- `src/components/notes/BlockContextMenu.tsx`
  - `BlockContextMenuContent` — the positioning-free block-menu button row (type conversion, move, indent/outdent, delete), and `BlockStyleMenu`, its Style page, rendered by `BlockMenuLayer`.

- `src/components/notes/block-context-menu-options.ts`
  - Context menu option generation logic, providing block-type-aware action lists.

- `src/components/notes/NotesPageBreadcrumb.tsx`
  - The path above an open note, in both bars: Notes, the pages you came through, then the current one. `src/components/notes/page/useNotesNavigation.ts` builds the trail from presses, links and the browser's back button, over `src/hooks/use-page-nav-stack.ts`.

- `src/components/notes/QueryBlockView.tsx` / `QueryBlockFilters.tsx` / `QueryBlockCells.tsx`
  - Inline query block UI: filter builder, column selector, sorting, and cell renderers. Every choice in it opens the one `QueryMenu` (`QueryBlockMenu.tsx`). Each filter is a small chip that reads as a phrase (`FilterChip`), and its fields open under it. A filter with no value yet is skipped, numbers are compared as numbers, and "is any of" holds several options. Query blocks display filtered views of pages with property columns.
  - Config is encoded/decoded through `src/lib/notes/query-block-content.ts`; the result table sizes columns from shared width constants so rows span the full scrollable width.
  - Inline cell and tag edits are optimistic via `src/hooks/use-optimistic-value.ts`, and tag cells reuse the shared `TagSelector`.

- `src/components/notes/PagePeekPopover.tsx`
  - Page peek preview shown on hover, or on a tap on a touch screen, over page reference links.

Additional notes editor behavior:

- **Section bar**: `NoteSectionBar` pins the heading of the part being read over the text. The headings themselves don't stick.
- **Block style** — the block (grip) menu's one Style entry: a color, or a callout. The colors are `INK_COLORS`, the same ones words and highlights take, named after item colors; each has one pair of values in `globals.css` (`--ink`, `--mark`) that all three are drawn from. A block has one or the other (`setBlockStyle`), and both are drawn as the same rounded box. A to-do or code takes a color only. `!blue`, `!none` and the slash menu do the same.
- **Text color and highlight** — `TextColorButton` in both note bars colors the selected words, or what is typed next. In the editor they are marks (`NoteBlockEditorInk.ts`); in a `blocks` row the text stays plain and an `ink` attribute on the line lists the colored stretches (`src/lib/notes/editor/ink.ts`, at the edges of `block-document.ts`). A Dash that doesn't know a mark shows its whole note empty, and an older web app may share the rows; an attribute it passes over. Markdown has no color, so copies leave it out.
- **Callouts** — note, tip, important and warning, from the slash menu or Style in the block menu. A callout is a quote with a `callout` attribute (`src/lib/notes/editor/callout.ts`), so an older Dash shows a quote. In Markdown they are GitHub's alerts (`> [!TIP]`), both ways.
- **Links** — a link doesn't open when pressed. `LinkMenuLayer` puts a bar by it on hover or tap: open, copy, edit, unlink. A link card opens when pressed and has a menu for the rest. Both edit in `LinkForm`.
- **Cards and the keyboard** — a press on a query, link card or task card never focuses the note, so only a field in it brings up the keyboard (`handleDOMEvents.mousedown` in `useSingleBlockEditor.ts`).
- **Folding** — `src/lib/notes/editor/folding.ts`. A heading folds the blocks up to the next heading as high; any block folds those nested in it. The ids of folded blocks are kept in `localStorage`, so folding never saves or syncs. A part opens by itself when the caret, find or the outline goes into it.
- **Find in note** — `src/lib/notes/editor/find.ts` + `NoteFindBar.tsx`, from the note menu or Ctrl+F. Case and accents don't matter, and a chip or a card matches by its words.
- **Read-only** — `locked` in the page's properties, so it syncs. It only stops edits; a note locked with a password is another thing (see Locked notes). The editor is read-only, `src/lib/notes/editor/read-only.ts` refuses whatever would write past that, and the head, properties, files and tools lose their controls. A control inside a block that edits it takes the class `note-edit-only`, which hides it. A task shown in the note can still be ticked.
- **Tasks in a note** — `/task` makes a task, or takes an open one, and shows its own `TaskCard` (`TaskEmbedNode.tsx`): title, priority, date, link, tags and subtasks are all edited in place, and are the task's own. A row stores it as a line with a link to the task and `embed: "task"` (`src/lib/notes/editor/task-embed.ts`), so an older Dash shows the link. Deleting the block leaves the task.
- **Mentions** — `NoteMentions.tsx` lists lines in other notes that write this note's title without linking it, and links one on a press. `useUnlinkedMentions` narrows them in SQLite and `src/lib/notes/mentions.ts` decides: whole words, not in links or code, titles of three letters or more. A mention in a read-only note can't be linked from here.
- **Markdown shortcuts** — every block type can be created by typing its markdown (`#`, `>`, ` ``` `, `---`, `[]`, `![]()`, `!color`, …); `[[` autocompletes page links and `{date}` renders a date token. The full list is under "Shortcuts" in the note menu.
- **Date tokens** — typing `{May 2, 2025}` or the date slash commands (`/today`, `/tomorrow`, `/date`) inserts an inline date chip, styled as a link-underline in tracker teal (dates read as time, matching the reference-chip link treatment). Date chips, reference chips and inline math are `selectable: false`: the caret steps over them, since a selected one would be replaced by the next letter typed.
- **Hover grip** — a drag/menu handle appears in the left margin on hover; clicking it opens the block menu.
- **Emoji icons** — pages, properties and highlights take a Fluent Emoji by name, or any emoji character, drawn by the device. Each Fluent one is its own small file in `public/icons/emoji` (`bun run generate:icons`), so a page loads only the ones it shows; the web app's service worker keeps those, and the Android app has them all. `findIcons` (`IconPickerPanel.tsx`) searches names first, then related words, adds country flags, leaves skin tones out until asked for ("waving hand dark"), and takes a typed or pasted emoji as it is.

Conventions:

- Keep `src/components/notes/page/NotesWorkspace.tsx` (mounted by `notes/layout.tsx`) as the route orchestrator and state wiring layer; the `[[...slug]]` page/loading files stay empty.
- Move reusable route-local UI and hooks into `src/components/notes/page/` before expanding the route file.
- Keep editor-owned helpers alongside the editor when they are specific to note block behavior.
- Attachments are owned by either a page or a block, never both.
- The whole page is one editor; there is no per-block mounting. Keep block chrome as plain DOM in the NodeView + one shared React overlay, not a React NodeView per block, which is slow at 100+ blocks.
- Page navigation triggers an entrance animation; the skeleton shows until the editor's blocks load.

### Custom Page Properties

The notes app supports Notion-style custom properties per page:

- **Schema**: `property_definitions` table holds workspace-wide definitions (name, type, config with optional icon and select options).
- **Per-page values**: Stored in `pages.properties.custom` as `{ [definitionId]: value }`.
- **Supported types**: text, number, date, select, checkbox, url.
- **UI**: `src/components/notes/page/NotePageProperties.tsx` is the folded section under the title, with its count: a card of rows on hairlines. A value is typed in the same place it is read (`TypedValue`), so nothing moves when it is pressed. Its fields exist only while it is open (`FoldingRows`), and taking one off gives an Undo toast. `+` opens `ManagePropertiesDialog` with its `note` prop.
- **Management**: `src/components/notes/ManagePropertiesDialog.tsx` provides workspace-wide property definition CRUD with emoji picker, type selector, and select-option editing. A new property is named and given its kind at the top; each of the others says its kind and how many notes have it (`PROPERTY_USES_QUERY`), and opens in place to be renamed, given an icon or options, or deleted. A new select opens at once, since it needs options. Opened from the notes list: Properties in the desktop header, Manage properties in the phone's More menu. Opened from a note (`note`), each row also has Add, the ones the note lacks come first, and a new property goes on the note at once.
- **Data flow**: `src/lib/notes/properties.ts` handles definition CRUD and value parsing. `src/hooks/use-property-definitions.ts` provides reactive query access.

## Dashboard Structure

The home route (`src/app/page.tsx`) is the welcome dashboard and the app's `start_url`. `DashFrame` lays it out as one scroll at every width: the hero, then the sections. The hero is at least as tall as the screen, so no section shows until the page is scrolled; the arrow at its foot scrolls to them. On a phone the sections are panels in their apps' tints that slide up over the hero; from `sm` they are plain cards in a 760px column. `Drift` moves behind the hero.

- **Order:** quote, bookmark to revisit, today's tasks, today's hours, journal. Each is a `DashSection` in its own app's tint, whose content enters through `motion/Reveal`.
- **Ring:** `DayRing` draws today's 24 hours, noon at the top and midnight at the bottom, each run of hours in its activity's color and the empty hours in plain grey. `useTodayHours` (`useTimeGrid` + `summarizeDay`) feeds both the ring and `TodayTracking`. The ring is for reading; painting happens on the Day page and in Tracker.
- **Mood:** `MoodPicker` is always shown. Late at night it asks about yesterday until yesterday is rated.
- **Nudge:** `useHeroAction` gathers signals — pending/overdue/due-today tasks (and the most-relevant one), whether time was logged in the last 2h (`recentNaiveWindow`), whether mood was rated, and whether today's journal page exists — and feeds the pure `chooseHeroAction` picker (`src/lib/dashboard/hero-action.ts`). `HeroAction` shows one: a task opens its popup, plan scrolls to `#today-tasks`, track goes to `/tracker/week`, journal scrolls to `#journal`. When the pick is the mood, the mood row above is the nudge and no second one shows. Until every signal is in, `MoodBones` holds the space.
- **Today's tasks:** `TodayTasks` lists up to five overdue or due tasks, then counts the rest. Completing one goes through `useCompleteTask`, so it takes its subtasks with it and undoes the same way as on the Tasks page. A field under the list adds a task with no date.
- **Search and capture:** the search field opens search (`useCommandPalette()`, also ⌘/Ctrl+K anywhere) and the Capture button opens `QuickCapture` (also ⌘/Ctrl+I). On a phone the top row holds Capture, Settings and the More menu.
- There is no route restoration — the app always opens on the dashboard.

## Tasks App Structure

Primary route:

- `src/app/tasks/page.tsx`

Responsibilities:

- Runs the main task list query and tag filter query from local SQLite
- Maintains local UI filter state for task state, priority, tag filters, and pagination
- Reads the list order from `?sort=` and `?reverse=1` (`buildTaskOrderBy` in `src/lib/tasks/tasks.ts`: due date, priority, date added, title; each ends in `id ASC` so `LIMIT` paging can't skip or repeat a row). Tasks with no date stay last either way, and one with no priority sorts as the medium it shows as. An unknown value falls back to `due`, and changing it resets the paging window with the filters. There is no by-completion order: under the default `pending` filter every row has no `completed_at`, so it would collapse to `id ASC` and look shuffled
- Groups the list by what it is sorted by: due date (Overdue, Today, Upcoming, No date; only while just `pending` is on), priority, or date added (Today, Last 7 days, Last 30 days, Older). Titles run in one list. `src/lib/tasks/task-groups.ts` builds the query: it ranks rows inside each group with a window function, so each group pages on its own (`GROUP_PAGE_SIZE`, `LoadMoreSentinel`) and still carries its full count, with the local day as the boundary. Groups stack on a phone and stand side by side from `sm`
- Renders the filter row through `TaskFilterBar`: scrolling state, priority and tag pills, with **Tags and Sort pinned at the right edge**. The tag button (`TagFilterButton`) shows how many tags are chosen, and its label from `sm`. The sort button names the order at every width, with arrows for its direction.
  - The pinned pair has an opaque `bg-background`, with a hairline `border-l` on a phone, so the pills clip there instead of running under it.
  - The `.pill-scroller` mask fades the pills at an edge only when there is more to scroll to. Scrollbars are hidden app-wide, so the fade is the only sign that the row scrolls.
  - `useScrollAffordance` watches the row's first and last child and sets `more-start` / `more-end`, which drive two registered properties the mask reads. Don't use `animation-timeline: scroll()` for this: it holds its last progress once the row stops overflowing, and the fade stays on the wrong side.
- Keeps optimistic draft tasks in memory before they are persisted
- Renders the shared header (main action "New task") with the filter row beneath it
- Distinguishes an empty list caused by having no tasks from one caused by the active filters: the first offers the add action and the second offers Clear filters, both through `EmptyState`. The count behind that decision includes trashed rows — an account whose tasks are all in the trash is not "empty" — and Clear filters resets the state filter to *all* states, not back to `pending`, or it would land on another empty view whenever nothing is pending
- Uses `TaskCard` for task editing and subtask management
- Lays a list without groups out in the same CSS columns as quotes, bookmarks and events (`columns-1 md:columns-2 xl:columns-3`), so cards pack under each other whatever their height. A sorted list therefore reads column by column, and Tab and screen readers follow the same order.
- Puts `content-visibility: auto` (with `contain-intrinsic-size: auto 150px`) on cards from the seventh on. On content already on screen it delays the first paint.
- Draft cards render first, ahead of the sorted rows, so a new task never appears below the fold
- Links to `/tags` from the desktop header (`ManageTagsLink`), where tags are edited

Important child components:

- `src/components/tasks/TaskCard.tsx`
  - Owns inline task editing behavior
  - Handles title, priority, due date, tags, state changes, and subtasks
  - Completing goes through `trackTaskCompletion` (`src/lib/tasks/undo-state.ts`), and so does a swipe to the right on a phone (`useSwipeAction`). The caller records the task and subtasks as they stand (`recordTaskState`) and saves them completed; it returns the way back, and Undo writes those rows again. It also takes back what the scheduler did about it (`trackCompletionLog` in `src/lib/events/materialize.ts`): the event log the completion added, and the next task if one has been made. If you have already changed that next task, the event stays as it is, log included. A subtask, or reopening a task, raises no toast
  - Shows subtask progress as a segmented bar with "N of M", and folds finished subtasks behind a toggle; a trashed card shows them all
  - Persists a draft through `createTask()` in `src/lib/tasks/create-task.ts`, the same path capture, `/share`, and event materialization use — the card keeps no INSERT of its own
  - A failed draft save leaves the draft and its text on screen, reports the error in the draft footer, and returns the button to "Save task"
  - Uses `debouncedUpdate()` for merged updates
  - Uses optimistic local state for deletes and subtasks

- `src/components/tasks/TaskMetadataEditor.tsx`
  - Shared due-date and tag picker row
  - Used inside both task editing and the `/share` task creation flow

- `src/components/tasks/TasksPageSkeleton.tsx`
  - Shared loading primitives for tasks route fallback and in-page loading state

- `src/components/tasks/TaskFilterBar.tsx`
  - The filter row in one place: the scrolling state/priority/tag pills (active first), the pinned tag filter (`TagFilterButton`) and the sort menu. Pure presentation — every filter value and its setter is a prop, so the page owns the state

- `src/components/tasks/TaskSortMenu.tsx`
  - The list's order control: a pinned button with the order's name and arrows for its direction, opening a radio menu of `TASK_SORT_OPTIONS` where each order says what it puts first. A last row, Reverse, turns the current one around. `SORT_ICONS` is a `Record<TaskSort, LucideIcon>`, so adding an order without an icon fails to compile

Tasks page loading model:

- In-page initial query loading uses `TasksFilterRowSkeleton` and `TasksContentSkeleton`
- The header remains real chrome instead of being skeletonized

## Tracker App Structure

Activities and moods start empty. `StarterOffer` (`src/components/tracker/StarterOffer.tsx`) offers a ready-made set on the week view until there are some or it is declined, and Settings can add it at any time; both call `addStarters` (`src/lib/tracker/starters.ts`), which skips names and values already in use. Nothing is offered before the first sync, when an account's own would look missing.

Routing (path-based, shell in the layout):

- URLs are path segments: `/tracker/week`, `/tracker/activity`, `/tracker/mood`; `/tracker` redirects to `/tracker/week`. The `[view]` page and `loading.tsx` return `null`.
- The whole tracker UI lives in `src/components/tracker/TrackerWorkspace.tsx`, mounted by `src/app/tracker/layout.tsx`. In the **layout** it sits above the route loading boundary, so switching views never unmounts the shell or flashes a route skeleton, as in Notes. It reads the view from `usePathname()` and pushes the sibling path; `pendingView` makes the switch show at once. `AppBootSkeleton` covers a cold load, shaped by the path.
- **Each view is built on its first visit and kept mounted after**, shown and hidden rather than swapped. A year heatmap owns its queries, so unmounting it would mean a full skeleton on every return. A view slides in from the side its tab is on (`slide-in-side`).
- **A mounted view has to be told when it is off screen.** Both year grids portal their floating highlights flag and Insights button to `<body>`, where the panel's `hidden` can't reach them, so they take an `active` prop that gates the portal and its dialog.

Responsibilities:

- Serves three views: `week`, `activity`, and `mood`
- Holds the brush and renders the toolbar, the week's widgets and the journal; the grid's own data and writes come from `useTimeGrid`
- Renders the shared header and a tracker-specific tab strip
- Uses `ManageActivitiesDialog` and `ManageMoodsDialog` (titled Activities and Moods) for their CRUD

**`src/hooks/use-time-grid.ts`** owns the grid itself — activity types, the day window's `time_logs` and `daily_ratings`, the optimistic overlay for both, and the two writers — for *any* set of days, so the week view and the Day surface paint the same cells through one implementation. It exposes `setCell` as an intent ("this hour becomes that activity, or nothing"); the brush stays with each surface. Optimistic entries are dropped by render-time reconciliation guarded on the source data's identity, so there's no extra render pass.

**Undo and redo** (`src/hooks/use-grid-history.ts`): the week view and the Day surface paint through `useGridHistory(grid)`, which keeps the last 100 steps while the screen is open. A step is one stroke (`onStroke` marks its start), one mood, or one filled year. Undoing a step made on another week or day goes there. `UndoButton` draws both buttons: beside the week's pill on a phone, shown only when they have something to do, and in the tab row on a desktop. `useUndoKeys` adds Ctrl/Cmd+Z, Shift+Z and Y outside text fields.

**Fill a year** (`FillYearDialog`, `src/lib/tracker/fill-year.ts`): tracks the same hours of one activity, sleep unless changed, from 1 January to 31 December, days to come included. Only empty hours are filled, all in one transaction. With no sleep activity yet, it makes one. It opens from the Tracker's header, or its More menu on a phone.

**The day is keyed two ways, and `src/lib/tracker/day-keys.ts` holds both.** `time_logs.start_timestamp` is UTC-naive — local wall-clock parts stamped into a UTC instant — so its day is the *UTC* date of that instant (`utcDateKey`, `utcDayBounds`), while `daily_ratings.rating_date`, the journal key and every other app's timestamp are the *local* day (`localDateKey`, `localDayBounds`). They coincide for tracker rows only because the write pre-shifts. Nothing should derive a day key outside that module: the UTC-naive storage is a known debt whose eventual migration wants one seam, not a scatter of `getUTCHours()` calls.

**`src/lib/tracker/day-summary.ts`** rolls one day's cells up by activity, busiest first — shared by both year grids' popovers and the Day surface.

### The Day surface

`src/app/day/[date]/page.tsx` — `/day/<yyyy-MM-dd>`, a cross-app destination like `/trash`, carrying its own `AppConfig` (`src/lib/shared/destinations.ts`, shared with its skeleton). Bare `/day` is today. `src/components/day/DaySurface.tsx` answers "what happened on this day" across every app, in this order:

- **Date header** — the weekday opens a calendar; beside it Today, the highlight flag, and the previous/next arrows
- **Highlights** — a banner per highlight in its tag's color: press to edit, X to remove with an Undo (see [Highlights](#highlights))
- **Journal** — first, because it is the one thing here you come to write (`DailyJournalEntry`, which materializes its page on the first keystroke). The page passes `hasEntry` from `useJournalEntryDays`, which tests for *blocks*, not for the page: linking a day creates its page, and a day you have only mentioned should still read as unwritten
- **On this day** — the same date in earlier years, newest first: its highlights, mood and the start of its journal (`useOnThisDay`, `OnThisDay`). A year with none of these is left out, and so is the section when no year has any
- **The day** — `MoodPicker`, the hours tracked, and one bar of the day's shares with the rest hatched (`summarizeDay`)
- **Hours** — the same `ActivityToolbar` and `TimeGrid` as the week; given one day, the grid lays it out as two halves with every block named
- **Tasks** due or completed that day, **Logged** (events), **Saved** (notes, bookmarks and quotes kept that day), and **Linked from** (`useBacklinks` on the day's journal page id, the anchor a `[[day]]` reference resolves against)

`src/components/skeletons/DayLoadingSkeleton.tsx` is its boot and route fallback. The date and its buttons show at once; `DayBodySkeleton` stands under them until the whole day is read.

Everything it lists is an `EntityRow` (`src/components/links/EntityRow.tsx`) inside an `EntityList` card: the kind's icon on its app's tint (`EntityTile`), a label, a second line and a detail at the right, opening through `dispatchOpenEntity` exactly as an inline `[[ ]]` chip does, so a task opens its popup and a note navigates. Kinds that only navigate pass `href` as well, which keeps the row a real link. Use it on any surface that lists several kinds together rather than choosing icons there: a new kind then reaches every such list at once.

`src/hooks/use-day.ts` holds its reads. Every store it touches timestamps a **real instant**, so they all window on `localDayBounds`; the tracker rows are the exception and go through `useTimeGrid`. **Sections stay separate deliberately** — interleaving UTC-naive blocks with real instants into one chronological feed would order them wrongly by the viewer's UTC offset.

**A day is a linkable entity.** `[[Sep 15, 2026|day:<id>]]` is a reference like any other, so a day has backlinks and a place in the graph. That is how Tracker, keyed by date rather than by id, joins it.

- **The anchor** is the date's journal page, a real `pages` row with a deterministic id. `RefKind` has `day`, and `classifyEntityRow` reads a `journal` page as one. Opening a day goes to `/day/<key>`, read from the page's `key` (`systemPageKey`), because `systemPageId` is one-way.
- **The `[[` picker** offers a day when the query reads as a date, whether or not anything is written there. Inserting the reference creates the page, since an edge needs a real row at its end, and `DailyJournalEntry` doesn't prune an empty day that something links to.
- **A `{MMM d, yyyy}` chip links its day too.** `reconcileEntityRefs` reads the chips from the same text as the `[[ ]]` tokens and writes a `ref` edge to the journal page's id. The page needn't exist: a backlink resolves the *source*, and reconcile runs inside transactions where creating one isn't safe. `parseDateTokensInText` takes only the canonical form, because `new Date` reads `{summary}` as March.
- **Icons:** use `REF_KIND_ICON` and `REF_KIND_APP` wherever a day can appear, not ``getApp(`${kind}s`)``. A day has no app, and that lookup silently falls back to the first one.

**The search index holds only days with a journal**, and only its words: an empty journal page gets no row, and the date is left out, or "mon" would find every Monday. A date is recognized instead (below).

**⌘K recognizes a date** — "sep 15", "2026-09-15", "yesterday", "today" — and offers it under *Go to*. That recognition is `parseDayQuery` (`date-tokens.ts`), shared with the `[[` picker so both agree on what a date is: it fills in the current year (`new Date("sep 15")` lands in 2001) and demands a month name or digits around a separator first, because `new Date` otherwise reads "meeting notes 2026" as January. The dashboard's date opens today. A day wears emerald, near Tracker's teal but apart from it.

**Dates across the app lead here:** a `{date}` chip in a note (`DateTokenNode` parses its label back to a date, since the attr holds only what it shows), a day in either year heatmap, the week journal's dates and an occurrence's date. A task's due chip doesn't: a press on it opens the calendar to change the date.

The Day header's previous and next arrows slide the day's content with directional React view transitions. Today, the date picker and Undo change the day without one. Moving between screens has its own transition (`src/components/motion/ScreenTransition.tsx`, from `src/app/template.tsx`). `next.config.ts` turns on Next's view transitions, and `src/app/globals.css` turns off the default root crossfade, and every slide under reduced motion.

Ticking or unticking a task goes through `setTaskState` (`src/lib/tasks/tasks.ts`), which writes the state and `completed_at` together, so a task finished anywhere shows on its day. Moving one to the Trash and back is `src/lib/shared/trash.ts`, which writes only the state: a task with a `completed_at` comes back completed, any other pending. The `Journal · ` prefix has one place that builds it, `journalPageTitle` (`src/hooks/use-journal.ts`), and one that takes it off, `dayLabelFromPageTitle` (`system-pages.ts`).

Two fields exist for this page: `tasks.completed_at` (any edit moves `updated_at`, so it can't say when a task was finished) and `addedAt` on quotes and bookmarks. Older rows have no `addedAt`, so `useDayCaptures` windows on `COALESCE(NULLIF(json_extract(content,'$.addedAt'),''), updated_at)`. A block's `updated_at` is set on insert, so for one never edited it is the time it was saved.

Important child components:

- `src/components/tracker/ActivityToolbar.tsx`
  - The brushes: an eraser, then a pill per activity. `phoneRows` sets one or two rows on a phone; `splitPillRows` balances the two by width

- `src/components/tracker/TimeGrid.tsx`
  - The hours of one day or several, in three layouts: one day is its morning beside its afternoon, an hour to a row, each half painted on its own (`day-halves`); the week on a phone is columns, one day wide and paintable and the rest slim until tapped (`week-columns`); the week from `sm` is a strip per day with its hours across (`day-strips`)
  - Neighboring hours of one activity draw as one labeled block (`joinHours`, `src/lib/tracker/hour-runs.ts`). On a strip a name breaks between words and fades at the block's edge, and a block of one or two hours shows its whole name above it on hover, key focus or tap (`BlockTag`)
  - Takes a `brush` and calls `onPaint` for each hour. `useHourPainting` (`src/hooks/use-hour-painting.ts`) turns a drag, tap or key press into those calls: the first hour decides whether the stroke fills or clears, hours a fast drag jumped are filled in, and with no brush the touch scrolls the page. `onStroke` comes before the first hour of each. Arrow keys, Home and End move between hours
  - Every hour has its number, in both of the week's layouts. On a phone the days' names stay in view under the brushes while the hours scroll
  - The day tile holds the mood picker, when `ratings` is passed, and the day's name opens `/day/<key>`

- `src/components/tracker/WeekGridFrame.tsx`
  - Holds the week's brushes over its hours. On a phone the brushes stick to the top, and `--week-sticky-top` tells `TimeGrid` where its days' names stick under them. A sideways swipe on the grid, or on the cards and journal below it, changes the week (`useSwipe`, `src/hooks/use-swipe.ts`); with a brush picked up, a day's paintable hours carry `data-no-swipe` and a drag there paints

- `src/components/tracker/WeekNavigator.tsx`
  - A step either side of the week, whose number and year are both pickers. `pill` is the phone's version, floating above the app bar

- `src/components/tracker/WeekViewSkeleton.tsx`, `TimeGridSkeleton.tsx`, `YearGridSkeletons.tsx`
  - The shapes of the week and the two year views, shared by the in-app and cold-boot skeletons

- `src/components/tracker/YearActivityGrid.tsx`
  - Year heatmap for tracked activity, a 24h × 365-day canvas with every day and hour numbered. On a phone it runs edge to edge and scrolls with the page; wider, it is a framed window that scrolls inside itself.
  - From `lg` a "This year" panel (`ActivityYearInsights`) stands beside it: total hours with a monthly sparkline, a ranked list of activities (hours, share, bar), and a sleep-per-night strip. Below `lg` the Insights button in `YearViewControls` opens the same in a dialog.
  - Pressing an activity or the sleep strip shows its detail: monthly trend, weekday pattern, cadence, peak month and when it was last done, with a way back. The numbers come from `src/lib/tracker/year-insights.ts`.

- `src/components/tracker/YearRatingGrid.tsx`
  - Year calendar for daily mood, twelve month cards. A mood's pill dims every other day. "Insights" opens a "Mood in <year>" dialog with `MoodYearInsights`: an average-mood headline + monthly sparkline (colored by each month's mood), a ranked **mood explorer** (days · share per level), and a **weekly rhythm** strip, with the same drill-down pattern as the activity panel.

- `src/components/tracker/YearViewControls.tsx`
  - The highlights flag and the filled "Insights" button: side by side from `sm`, floating above the app bar on a phone. A year with no data shows an `EmptyState`.

- `src/components/tracker/ManageActivitiesDialog.tsx`
  - Thin wrapper around the shared named-color CRUD dialog
  - Each activity carries a `category` (`productive | neutral | rest | sleep`), editable per row, plus inline rename

- `src/components/tracker/widgets/*`
  - Weekly analytics and summaries. Below the full-width grid the Week view is a two-column region on desktop (`lg`): widgets on the left, the journal as a sticky column on the right; it stacks to one column on smaller screens.
  - Widget semantics (productive/passive split, sleep stats) are driven by each activity's `category`, threaded from the page as a name→category map — never inferred from the activity name
  - The cards stay mounted from week to week, so a pick is kept as a day or a name and looked up in the data on each render. A pick with nothing to show counts as none

- `src/components/journal/WeekJournalDiary.tsx`
  - The Week view's journal, in the right-hand column beside the widgets: one card with a row per day so far, each a `DailyJournalEntry` with its date, a link to that day, beside it (future days and entirely-future weeks are hidden). See [Journal](#journal).

Tracker loading model:

- `src/app/tracker/loading.tsx` returns `null` (the workspace lives above the boundary and shows its own view-scoped skeletons); cold loads use `AppBootSkeleton`.
- Within the workspace, `loadingActivities || loadingLogs` shows `WeekViewSkeleton` for the week view body.
- The shared header remains real chrome during loading.

## Journal

One journal per day, shared by the dashboard and the tracker Week view.

- **Storage:** each day is one notes system page (`kind:"journal"`, key = the `yyyy-MM-dd` day from `journalDayKey`, id via `systemPageId`), edited with `SingleBlockEditor`. Journal pages are hidden from `/notes`. In the graph, a day shows only when something links to it or it links to something.
- **Lazy, self-cleaning:** `ensurePage` makes the page on the first keystroke, and `deleteWhenEmpty` deletes it when the day is cleared, so browsing empty days saves nothing. A day something links to keeps its page.
- **Two editor profiles:** `NOTE_EDITOR_EXTENSIONS` (`src/lib/notes/editor/extensions.ts`) and `JOURNAL_EDITOR_EXTENSIONS` (`extensions-journal.ts`) share one list (`extensions-shared.ts`). Only the code block differs: notes highlight syntax with `lowlight`, a journal shows it plain. That keeps the highlighter (~86KB gzip) out of the tracker route, so `SingleBlockEditor` takes the list as a prop and doesn't import it. Each list is built once, not per editor.
- **The journal profile keeps the whole schema**, refs and `{date}` chips included: a journal block can hold a pasted table, an image or `$math$`, and a node type missing from the schema would make that stored content unparseable.
- **Built when near the screen:** `WeekJournalDiary` waits for an `IntersectionObserver` (`nearScreen(900)`) before it renders rows, with placeholders the size of the real rows until then. It then builds its editors one at a time, each in an idle moment.
- **One query for inbound links:** `useLinkedTargets(pageIds)` answers "is this day linked?" for a whole week in one query; the entry takes `isLinked` as a prop instead of counting `edges` per day.
- **`DailyJournalEntry`** is one day's inline editor. The caller passes `hasEntry` from one `useJournalEntryDays` query for the whole week, so a day with text opens straight in the editor, and an empty one shows a prompt until pressed. Its entrance animation is off, because changing day mounts the editor again.
- **Surfaces:** `DashboardJournal` (`src/components/dashboard/`), a Mon–Sun day strip over the selected day, and `WeekJournalDiary` (`src/components/journal/`), the tracker's week of days. `src/hooks/use-journal.ts` holds `journalDayKey`, `ensureJournalPage` and `useJournalEntryDays`.

## Highlights

The few days in a year worth remembering, each a single dated line. They are called highlights, not events, because the Events app tracks things that recur.

- **Storage:** one notes system page (key `"year"`, via `systemPageId`), one block per highlight, `content = { at, title, note, emoji }`. The page, block and tag rows all use the kind `HIGHLIGHT_STORED_KIND` (`"highlight"`).
  - `at` is a local calendar day (`yyyy-MM-dd`), as `localDateKey` and `journalDayKey` make it, so "18 Apr" stays 18 Apr in any time zone.
  - `emoji` is a Fluent Emoji sprite name or a raw emoji; `SpriteIcon` draws both.
  - **Tags** are its only classification and its only color. They are `entity_tags` rows with `entity_kind = "highlight"`, written with `setEntityTags` and dropped with `deleteEntityTags`. A highlight has two at most (`MAX_HIGHLIGHT_TAGS`); the picker and the write path both hold to that.
  - There are only tens a year, so every screen loads the whole collection.
- **Read path:** `useHighlights` runs one cached query for the highlights (`useSystemPageBlocks`) and one for all their tags, by kind, so every highlight carries its `tagIds`. `useHighlightsByYear`, `useHighlightDays(year)`, `useHighlightsForDays(dayKeys)` and `useDayHighlights(dateKey)` group that list in JS, with no query of their own.
- **Marking:** a flag at the head of the Day surface's date navigation opens `HighlightDialog` for a new highlight. It is filled once the day has one, and shows a count past one. The dialog, a sheet on a phone, has a title, then rows for Day, Icon, Tags and Note.
  - On the Day page each highlight is a banner under the date. Pressing it opens the dialog, and its X removes it with an Undo toast. That is the only place to delete one.
  - A pin in the tracker's year views and a row on `/year` open the same dialog.
- **In the week and the journals:** a highlighted day wears a square in its tags' colors (`TagColorMark`): by the day's name in the tracker's grid (`TimeGrid`), under the date in its week journal (`WeekJournalDiary`), and in the dashboard's date strip (`DashboardJournal`). All three read the days through `useHighlightsForDays(dayKeys)`. A highlight with no tags shows no mark there.
- **Header:** `/year` links to `/tags` from its desktop header (`ManageTagsLink`), because a highlight's language is its tags. **Mark today** is its main button and opens the dialog in place.
- **Reading:** `/year` lists every year with a highlight down one page, the newest first, each with a count and its highlights under month headings. The year figure is a picker, the buttons beside it step to the earlier or later year, and from `lg` a list of years stands at the side when there is more than one. All of them scroll to a year, and `?year=` links to one. A row opens that highlight's editor; its tags link to their own pages.
  - The day popovers in the tracker's year views list the day's highlights too.
- **Year views:** pins stay hidden until the flag (`YearPinsToggle`) is pressed. The flag shows how many highlights the year has. It sits beside "Insights" in `YearViewControls`, or in the head of the activity view's side panel where that is shown. Pressing it lays a bubble over each marked day (`YearHighlightPins`); pressing a bubble opens that highlight's editor.
  - **Placement** runs before the browser paints: the bubbles render, their measured sizes go to the layout, and the positions commit. A bubble's width comes from its label, up to 13rem and two lines.
  - **Mood grid:** `layoutByDate` stacks each month's pins down its card in date order, in two columns when the month has four or more and the card has room. No pin starts above its card's header. When a stack is taller than the card, `onLayout` reports the extra height and the card grows by it while the pins show. A line runs from each date to the nearest edge of its bubble. The dates are measured from the page, and again by a `ResizeObserver`. Don't defer that to `requestAnimationFrame`: a background tab never runs one.
  - **Activity grid:** each bubble sits ten pixels right of the grid's left edge, level with its day's row, with a small point on its own left edge and no line. `placePins` (`src/lib/highlights/pin-layout.ts`) moves one that would cover another along the row, right and left in turn. It lets two overlap rather than move one to another date. Rows outside the visible window keep their own position.
  - Pointing at a pin thickens its line. That is written straight to the SVG nodes, so the other pins don't render again.
- **Shared helpers:** `nextSortRank` and `ensureSystemPage` come from `src/lib/notes/notes.ts`. `summarizeDayHighlights` sums up a day for a pin (titles joined, the first highlight's icon and tags), so both year grids build the same bubble. Turn a day key into a Date with `localDayFromKey` (`src/lib/tracker/day-keys.ts`), never `new Date("yyyy-MM-dd")`, which reads it as UTC.
- **Files:** `src/lib/highlights/highlights.ts` (parse, group and summary helpers, and block CRUD), `src/lib/highlights/pin-layout.ts`, `src/hooks/use-highlights.ts`, `src/components/day/HighlightDialog.tsx`, `src/app/year/page.tsx`. `yearApp` in `destinations.ts` gives the route its name and icon; the More menu and the command palette link to it.

## Shared Named-Color CRUD Pattern

The Activities and Moods dialogs share one reusable primitive:

- `src/components/ManageNamedColorItemsDialog.tsx`

This component owns:

- dialog open behavior
- create input and color picker UI
- optimistic create overlays
- optimistic color updates
- optional inline rename (opt-in via `onRename`)
- optional per-row category dropdown (opt-in via `categoryOptions`/`onUpdateCategory` — used by activities)
- delete confirmation dialog before removing items
- reconciliation between optimistic and persisted rows

It is wrapped by:

- `src/components/tracker/ManageActivitiesDialog.tsx`
- `src/components/tracker/ManageMoodsDialog.tsx`

Tags have their own editor (see [Tags](#tags)).

If one of these dialogs breaks, start with the shared component first.

## Tags

One `tags` table serves tasks, notes, bookmarks, events and highlights, so a rename or a new color shows everywhere at once. Tags are edited in one place, `/tags`.

- **Routes:** `src/app/tags/layout.tsx` mounts `TagsSurface` for both `/tags` and `/tags/<id>`; both pages return `null`. The surface reads the tag off the address (`tagIdFromPath`), so `TagLink` only changes the address: moving between tags is instant, works offline, and keeps the list beside the page where it was. `/tags/_` is the offline stand-in for a tag never opened before.
- **The index** (`TagsSurface`): every tag, fullest first, with how many things carry it and a bar split by kind. A desktop also keeps the list of tags by name at the left (`TagsFrame`).
- **A tag's page** (`TagPage`): what carries it, grouped by kind, eight rows a group until "Show all". Kind pills show one kind; "Narrow to" adds a second tag and keeps what has both. Both live in the address (`?kind=`, `?with=`), so Back steps out of them. Rows are `EntityRow`s, and dots at the right show each row's other tags. A highlight is listed as a day and opens it.
- **Editing** (`TagEditor`): a sheet with a name, a color and Delete. An existing tag saves as you go: a color at once, a name when the field is left or the sheet closes. Two tags may share a name; the sheet says so. Delete asks nothing, because `restoreDeletedTag` puts the tag and every link back under the same ids.
- **`src/lib/tags/tagged-items.ts`** holds the SQL, as builders the tests run on a real SQLite. Read membership through `LIVE_ITEM_SQL`: an `entity_tags` row outlives its item's trip to the Trash, so a bare count would not match the list it leads to.
- **`src/lib/tags/manage-tags.ts`** — `renameTag`, `recolorTag`, `deleteTag`, `restoreDeletedTag`. **`src/lib/tags/entity-tags.ts`** — `setEntityTags`, the single writer of membership.
- **`createTag`** (`src/lib/tasks/tags.ts`) resolves once the row is written, not debounced: a membership row that reaches the server ahead of its tag is refused by the foreign key and dropped.
- A `TagPill` anywhere links to its tag's page, except in a compact row or inside another button.

## Universal Capture

Four ways in:

- **PWA share target** — `src/app/share/page.tsx`. The manifest (`public/manifest.json`) declares a GET `share_target` at `/share`; on an installed Android PWA a shared link/text lands here, in `CaptureTriage mode="page"`. (iOS Safari doesn't support Web Share Target.)
- **Android app** — `Share.kt` takes `ACTION_SEND` with plain text and opens the same `/share` address, through `WidgetLinks` if Dash is running. It takes text and images only.
- **Pictures, in the Android app** — `Share.kt` also takes up to 10 images, sent alone or together. `SharedPictures.kt` copies them into the cache off the main thread, and `/share` with `pictures=1` and `at=<id>` shows `SharedPictures` in place of the triage: a new note, or one picked from a list. `addPicturesToNote` puts them at its end. The copies in the cache go when the pictures are saved or canceled, or when the next share comes.
- **In-app quick capture** — `src/components/capture/QuickCapture.tsx`, opened from the dashboard's Capture button or ⌘/Ctrl+I (`CaptureProvider`; ignored while you type in a field). It has one field over a row of type pills (`CaptureTypes`: Task, Note, Quote, Link), in the color of the app the text will go to. The field starts with a draft that was cut short, else with the clipboard, unless you have typed. The type is guessed from the text until you pick one. Save, or ⌘/Ctrl+Enter, stores it in one step. "Add details" opens `CaptureTriage` with the same text and type.

`src/components/capture/CaptureTriage.tsx` is the full form. It:

- classifies the payload with `classifyShare` (`src/lib/shared/capture.ts`) → a smart default target (URL → Bookmark with platform detected, short text → Quote, prose → Note)
- holds one set of fields (title, text, url, author, due date, tags), so what is fetched or typed stays when the user switches the target. A URL fetches its title and description by itself, through `fetchPageMetadata`
- maps those fields to the target with `buildCaptureInput` (`src/lib/shared/capture-actions.ts`): the one url is a bookmark's address, a task's link, a quote's source link, or a last line in a note's text. It is pure, so tests check that no filled field is dropped

**Sharing out** — `ShareItem` (`src/components/shell/`) is in the menus of quotes, bookmarks and notes. It opens Android's list (`Share.text` in `src/lib/shared/share-out.ts`), or the browser's own where it has one; without either it isn't shown.

Quick capture and the full form both save through `saveCapture` (`capture-actions.ts`) → `createBookmark` / `createQuote` / `createTask` / `createNoteFromText`, then show `CaptureSaved`: "Saved to X", with Open, Capture another and Done. `NewItemDialog` ("New quote", "New bookmark") shows the full form with `fixed` (one type, no type pills) and `onSaved` (a toast in place of `CaptureSaved`).

All writes are local, so they work offline. On the web, the proxy (`src/proxy.ts`) keeps `/share?...` across a sign-in through `sanitizeNextPath`.

## Cross-App Links & References

Any item can link to any other (task→bookmark, quote→note, event→note, note→anything) with inline `[[ ]]` chips. A day can be linked too (see [The Day surface](#the-day-surface)). All links are rows in the `edges` table.

- **Token grammar** — `src/lib/links/tokens.ts`. `[[label|kind:id]]` is an id-bound link to any entity (what new inserts produce); a bare `[[label]]` resolves by page title. `stripRefs(text)` returns the label-only text for any surface that shows the raw string without an editor (command palette, dashboard, lists, graph labels). `parseRefSegments` splits a string into text runs + id-bound chips for the editor.
- **Edges** — `source_block_id → target_id`, each a block id, a task id or a page id (all uuids). `type` is `page_ref` (a bare `[[title]]`) or `ref` (bound to an id); queries for links match both with `refTypeSql`. A source may be a task, so `source_block_id` has no foreign key, and app code removes an entity's edges when it is deleted (`deleteEntityEdges`, the block persister, `deleteNotePage`).
- **Reconcile (single writer)** — `reconcileEntityRefs(sourceId, texts)` in `src/lib/links/links.ts` reads the tokens in the text a source owns and makes its edge rows match, writing only the difference. A `{date}` chip links its day the same way. Ids are uuidv5, and runs for one source wait for each other, or two could insert the same id. Each source has one place that calls it. **A subtask's links belong to its parent task**: they are the union of the task's title and all its subtasks' titles.
- **Authoring** — `src/components/links/`. `EntityRefNode` is an inline Tiptap node drawn as a chip: the kind's icon and an underlined label. Pressing it sends an open event. `RefField` is a plain text field that can hold those chips: a string in, a string out, so the card still saves its own column. It takes `singleLine`, `clearOnCommit`, `maxLength` and `readOnly`. Task titles, subtasks, the add-subtask field, a bookmark's note, a quote's text, and an event's title and "Tracks" field use it; notes use the node in their own editor. The `[[` picker is `RefMenuLayer`, over `useEntitySearch`.
- **Backlinks** — `src/hooks/use-links.ts` and `src/lib/links/resolve.ts`. `useBacklinks(id)` turns every inbound edge into `{kind,id,label}`, each source once, with a note's blocks counted as the note.
  - `LinkedFrom`, on the task, bookmark and quote cards and in Events on an item's page, is an "N linked" popover with the local graph and the list of items.
  - A note's foot (`NoteFoot`) lists the notes that link to it with the words around each link (`useLinkedNoteReferences`), then the other apps' items from `useBacklinks`.
  - `CommandPaletteProvider` handles a chip's open event: a note or a day opens its page, the other four open in `EntityPopup`. That popup shows the real cards, whose delete needs the undo toast, so `ToastProvider` wraps `CommandPaletteProvider` in `layout.tsx`.
- **Graph** — one node per item over these edges; see [Notes App Structure](#notes-app-structure).
- **Tags** — `entity_tags(entity_id, entity_kind, tag_id)` is the only record of which tags an item has, for tasks, notes, bookmarks, events and highlights. The `tags` table holds only names and colors, and no item's row has a tag field of its own.
  - **Writing** (`src/lib/tags/entity-tags.ts`): `setEntityTags(entityId, kind, tagIds)` works as the edges writer does, and bumps the item's `updated_at` so search reads it again. `deleteEntityTags` runs when an item is deleted for good. `deleteTag` takes a tag off everything, and `bumpTaggedItems` touches what carried it.
  - **Reading:** take names and colors from `useAllTags()` (`src/hooks/use-tags.ts`), never from a `SELECT` of your own. `useEntityTags(ids)` reads the tags of many items in one query, `useEntitiesByTag(tagId)` serves the `tag:` filter in ⌘K, and `useTaggedItems` the tag pages (see [Tags](#tags)).
  - **Filtering** is an indexed `id IN (SELECT entity_id FROM entity_tags WHERE tag_id = ?)`. The search index stores tag names.

## Search

Full-text search over every app uses **SQLite FTS5** in the same local database. The code is in `src/lib/search/`, with the React hooks in `src/hooks/use-search-index.ts`.

**The index is a local cache that can be thrown away.** It never syncs (it isn't in `AppSchema`), and every path works while it is empty or missing, then rebuilds it. Three local tables:

- `search_index` (fts5) — one row per item you can open: `kind, entity_id` (UNINDEXED) + `title, body, aux`. It covers notes, top-level tasks, bookmarks, quotes, events, and journal pages with text (kind `day`, with an empty `title`: `searchEntities` fills in the date and `dateKey` from the page). A match in the title counts most, then the body, then `aux`. A locked note has only its title and tags here.
- `occurrence_index` (fts5) — one row per logged occurrence: `occ_id, thing_id, thing_kind, at` (UNINDEXED) + `action, place, note`. Feeds the events Timeline only — occurrences stay out of ⌘K.
- `search_meta` — `schema_version`, `watermark`, `tag_names`, `backfill_done`, `backfill_cursor`.

**One reconciler keeps it current.** `search-index.ts` registers one `db.onChangeWithCallback({tables:['pages','blocks','tasks','tags']})` watcher, which fires for local edits and synced ones alike. Nothing else writes to the index as you edit; only locking a note does, through `forgetNoteText`, to remove its words.

- Each pass writes the rows whose `updated_at` is past the stored watermark, then removes rows whose item is gone.
- Note text is nested JSON, so `derive-text.ts` reads it in JS with `extractNoteText`, with each `[[…]]` link reduced to its label. After a change there, raise `SCHEMA_VERSION` so every device rebuilds.
- Every write to a note's blocks must bump its page's `updated_at`, as the persister's `onPersisted` does, or search misses the change.
- An item's row holds its tags' names, and a rename touches neither the item nor its links. So `search_meta` keeps the names last read (`tag_names`), and a changed name reads every item with that tag again.
- Writes run one after another.

**Lifecycle** (`src/lib/powersync/db.ts`): `initLocal` calls `ensureSearchIndex()`, which checks for FTS5, makes the tables, and clears them when `schema_version` differs. Then `primeSearchIndexLocal()` starts the reconciler and builds the index at once if it isn't built. `buildSearchIndexAfterSync()` does the same after the first sync, for a device that started empty. The build runs in batches, goes on from a saved cursor if it was cut short, and shows its progress in `SearchIndexProgressBar` on the header and in the sync popover.

**Query API** (`query.ts` and the pure `match-query.ts`): `searchEntities(query, {kinds?, limit?, perKind?, excludeId?})` splits the input into a `kind:` filter, `"exact phrases"` and free words (`parseSearchQuery`), builds the FTS query (`buildMatch`: words match by their start), and ranks with bm25.

- A query of one letter uses `LIKE`. When nothing matches, `fuzzyMatchTitle` looks for titles a few letters off.
- Matches come marked with private-use characters. Split them with `toHighlightSegments`, or remove them with `stripHighlight`.
- `searchOccurrences` (`occurrences.ts`) does the same for the Timeline. It also takes the ids of the things whose name matched, which the caller finds.

**Where it is used:** ⌘K (`CommandPaletteProvider`) and the `[[` picker (`useEntitySearch`) call `searchEntities`; the events Timeline calls `searchOccurrences`. Each also has a plain substring match in JS, which it uses until `useSearchIndexReady()` is true, so search works before the first build and without FTS5.

## Quotes App Structure

Route: `src/app/quotes/page.tsx`. Quotes are `type:"quote"` blocks on one hidden system page (`kind:"quote"`, key `"library"`); `content` is `{ text, author, link, favorite, addedAt }`.

- `src/lib/quotes/quotes.ts`: CRUD. `updateQuote` takes a partial patch
- `src/hooks/use-quotes.ts`: the live queries
- `QuoteCard`: the editable card in the masonry list, newest first. It picks its surface from the id, and `look.ts` its text size from the length
- `DashboardQuote`: the quote of the day, which favors starred ones: a section on the dashboard, and `variant="hero"` in the `HeroPanel` atop `/quotes`. The hero's height and `Drift` colors are in `src/components/quotes/hero.ts`, shared with the skeleton
- The optional source `link` is a `TaskLink` chip on the card and a link in the daily quote's `Attribution`. Search finds a quote by its author and link

## Bookmarks App Structure

Route: `src/app/bookmarks/page.tsx`. Bookmarks are `type:"bookmark"` blocks on one hidden system page (`kind:"bookmark"`, key `"library"`); `content` is `{ url, title, note, favorite, unread, addedAt }`, and tags are in `entity_tags`.

- `src/lib/bookmarks/bookmarks.ts`: CRUD. `src/hooks/use-bookmarks.ts`: the live queries
- `DashboardBookmarks`: the daily bookmark to revisit, which favors unread ones: a section on the dashboard, and `variant="hero"` in the `HeroPanel` atop `/bookmarks` (`src/components/bookmarks/hero.ts`)
- Titles come from `fetchPageMetadata`: on the web through `/api/bookmark-metadata`, which needs a sign-in and guards against SSRF; on Android through the native side (see [Android App](#android-app))
- One field on the page both searches and adds a pasted link
- `TagFilterButton` beside it filters by tag. It shows once a bookmark has a tag, and hides while a pasted link turns the field into an add action. It wears the first selected tag's color and reads `<first> +N`. It filters the list in SQL and search results in JS

The layout switch on the list's heading picks a view, remembered per device (`useBookmarkView` in `src/components/bookmarks/view.ts`, which also holds each view's layout classes, shared with the skeleton):

- **Cards** — `BookmarkCard`: thumbnail, editable title and note, tags, the site, and read/unread, tags, star and a menu.
- **List** and **Tiles** — `BookmarkLine` and `BookmarkTile` (`BookmarkCompact.tsx`): the title is a link, with read/unread and a menu beside it. The menu adds Star and Edit, which opens the same `BookmarkCard` in a dialog.

`BookmarkParts.tsx` holds what all three share: the picture, the read button, the menu and refetching.

## Events App Structure

Routes: `src/app/events/page.tsx` (the grid) + `src/app/events/[id]/page.tsx` (single-subject detail). The Events app is an **occurrence log** — a dated history of things that happen — that also schedules tasks. An occurrence can attach to *any* entity, not just an event.

Two block types on one hidden system page (`kind:"event"`, key `"log"`, title "Events") — no schema change:

- **Event** (`type:"event"`) — a thing you track. Content JSON: `title/link/priority` (tags live in `entity_tags`), an optional `schedule` (`null` = log only, no tasks), `daysBefore` (how early its task appears), `taskTitle`/`taskLink` (for the task it makes; empty = the event's own), `defaultPlace`, an optional other item it tracks (`subjectKind`/`subjectId`), `active`, and what the scheduler last did (`lastMaterializedKey`/`lastTaskId`/`lastLoggedKey`).
- **Occurrence** (`type:"occurrence"`) — one dated record ("Serviced · Jul 25"). Content JSON: `at` (ISO instant), `action` (the free "what happened" string), `place`, `note`, `source` (`manual`/`task`/`schedule`), and its subject (`subjectId` + a denormalized `subjectKind`).

**An occurrence can belong to any item.** Its subject id is in `content.subjectId` (query it with `OCCURRENCE_SUBJECT_SQL`), not in `parent_block_id`, whose foreign key would refuse a note's or a task's id. An event with no `subjectId` is its own subject; set one (the "Tracks" field) and its logs go on that other item's timeline. Occurrences make no `edges` rows and `RefKind` has no `occurrence`, so they stay out of backlinks, the graph and ⌘K. Only the events **Timeline** searches them, through `occurrence_index` (see [Search](#search)).

Files:

- `src/lib/events/events.ts` — event and occurrence CRUD:
  - `createEvent` takes an `id`, so the page can open before the write
  - `logOccurrence` (`at: null` stores an entry with no date), `updateOccurrence`, `deleteOccurrence`
  - `deleteEvent` also deletes the event's own occurrences. `deleteSubjectOccurrences(subjectId)` does so for any other item: call it wherever an app deletes one for good
  - `computeThingStats` and `statsFromAggregate` are pure. They work out when it was last done, the average gap, whether it is overdue, and when it is next due
- `src/lib/events/schedule.ts` — the recurrence rules, pure and with no database: the `EventSchedule` union (`once`/`weekly`/`monthly`/`yearly`/`interval`), `nextOccurrenceOnOrAfter` (by the local calendar; a day past the month's end becomes its last day; `interval` counts from the last occurrence), `formatSchedule`/`describeSchedule`, and `dueOccurrence`, which decides whether a task is due yet.
- `src/lib/events/recall.ts` — what a card and its page say at a glance, pure: `describeGap` (a usual gap in days, weeks, months or years), `dueStatus` (the one due pill: late, soon or later), and `countByMonth` (how often each thing happened in each of the last twelve months, by the month it was locally).
- `src/lib/events/actions.ts` — pure helpers that keep one action from being spelled several ways: `caseKey` (joins words that differ only in case or spaces), `stemKey` (word endings, for suggestions only), `editDistance`, `buildActionVocabulary`, and `rankActionMatches` (→ `exact`/`reuse`/`didYouMean`). Word endings and typos only suggest; they never change what was typed.
- `src/lib/events/materialize.ts` — turns due events into tasks, and finished tasks into log entries. `materializeDueEvents()` runs on the client: from `useEventMaterializer` on the dashboard, `/events` and an event's page, after a widget tap, and in the Android app's [background runs](#background-runs). Running it twice is safe, and calls share one run.
  - **Complete → log:** when the event's last task is completed, it logs an occurrence at that time. An `interval` then counts from it.
  - **Due → task:** it makes the task under a fixed id, `uuidv5(eventId:occurrenceKey)`, so two devices make the same one. `lastMaterializedKey` stops it from making one twice, and it waits while the last task is still open.
  - `generateTaskForEvent(eventId)` makes a task now, due today, for any event, with a schedule or without. Its key is `manual:<taskId>`, so completing it logs an occurrence with source `"task"` (a scheduled one has `"schedule"`) and leaves the schedule alone.
  - `trackCompletionLog(taskId)` lets Undo take back what completing a task did here: the log entry, and the next task if nobody has touched it.
  - Logs go to `subjectId ?? eventId`. Tags come from `entity_tags`.
- `src/hooks/use-events.ts` — live queries: `useEvents`/`useEvent`, `useOccurrences` (all, or one subject's), `useThingAggregates` (each subject's count, first and last, worked out in SQLite), `useThingMonths` (the last twelve months' entries, counted per thing by `countByMonth`), `useActionVocabulary`, `usePlaceSuggestions`, `useSubjectLabels` (subject ids → names), `useAllOccurrenceSubjects` (every subject, so the Timeline can search by name), and `useEventMaterializer`.

The card views (All, Scheduled, Overdue) filter by tag through the same `TagFilterButton`, beside the tabs; a card must have every chosen tag. The Timeline tab lists occurrences, so the button is hidden there. The filter runs before the list is cut to what is on screen, so the page reads every card's `entity_tags` rows first.

The **Timeline** view searches the whole history with `searchOccurrences`: action, place, note, and the name of the thing. Until the index is ready it filters the newest 500 entries in JS.

Components (`src/components/events/`):

- `EventCard` (list card) and `SubjectCard` (another app's item you have logged against, under that app's tile)
- `EventFacts` — `DuePill`, and `YearBars`: twelve bars, one a month, filled where it happened
- `EventDetailSurface` — the page for either: usual gap, next due or last logged, `EventHeatmap` (the last 53 weeks; it scrolls sideways on a phone), Make a task, schedule, and `EventSubjectField` ("Tracks", the other item its logs land on) at the left from `lg`, the log at the right
- `EventLogNow` — the way to log. It always opens Compose, so nothing is logged by accident: a popover on a desktop card, a dialog elsewhere. `variant` is `icon` (on other apps' cards), `tint` (the "Log" pill on an event card) or `main` (the page's filled button). `EventComposeDialog` is the same form for a menu item
- `ActionInput` — typeahead/dedup/fuzzy over the vocabulary, rendered as a positioned `div`, not a popover, so it can nest inside the Compose popover
- `OccurrenceLog` — a thing's log by month; each entry can be edited, or deleted with an Undo that puts it back under the same id
- `NewEventDialog` — a name, how it repeats, the usual place, a link and tags; it opens the new event's page
- `ScheduleFields` — the repeat line and its choices, in `NewEventDialog` and `EventScheduleDialog`
- `EventScheduleDialog` — how it repeats, the lead time, the task it makes, and a pause switch; removing the schedule can be undone

**Logging from other apps:** "Log an event" is in a note's page menu (`NoteBars.tsx`) and on the bookmark and quote cards — each passes its own `{subjectKind, subjectId}`. The corresponding deletes wire `deleteSubjectOccurrences` into `bookmarks.ts`, `quotes.ts`, `trash.ts`, and `TaskCard`'s permanent-delete branch.

`createTask` (`src/lib/tasks/create-task.ts`) takes an optional deterministic `id`, used by the materializer.

## Using Events

Each occurrence is one dated record of what happened to one thing. From those, Dash works out how often it happens, when it is next due, and whether it is late. A schedule also makes tasks. The usual ways to use it:

- **Pure log (no schedule).** Make an event "Call Mom" and hit Log each time with the action "Called". Dash shows how often you call and when you last did; no tasks are created (`schedule = null`).
- **Self-correcting chore (`interval`).** "Service the car — every 6 months", lead 7 days. Seven days before it's due a task appears in Tasks; completing it logs a "Serviced" occurrence and the 6-month clock restarts from that date, not from the calendar.
- **Calendar reminder.** "Pay rent — monthly on the 1st", lead 3 days → a task each month on the 28th.
- **Log onto another thing.** On a note (or bookmark/quote), hit "Log an event" and type an action → the note grows its own timeline, and the entry also appears in the Events feed under the note's name (subject resolved by `useSubjectLabels`).
- **Scheduled event *about* another thing.** Set what an event "Tracks" (say, the Car note): its reminder tasks still fire, but each completion logs onto the Car note's timeline instead of the event's own (effective subject = `subjectId ?? eventId`).
- **Generate a task on demand.** "Make a task" (event card ⋯ menu, or the event's page) spawns a one-off task from any event right now — no schedule needed. Completing it logs an occurrence just like a scheduled task, so it also covers a log or task that was lost.

Reusing an action word: typing an `action` autocompletes from words already used; a case/spacing match ("Serviced" vs "serviced") snaps together silently on commit, while a tense or typo ("Servicing", "Servcied") is offered as *did you mean* and never rewrites what you typed.

## Data And Write Flow

### Read path

- UI components use `useQuery()` from `@powersync/react`
- Queries read from local SQLite, not directly from Supabase
- This keeps the UI fast and available offline

### Write path

There are four common write patterns:

1. Direct local execute
   - Used when the action should persist immediately
   - Example: some direct inserts/deletes via `db.execute()`

2. Debounced field updates
  - Implemented in `src/lib/shared/debounced-update.ts`
   - Used when rapid repeated edits should merge into one update
   - `debouncedJsonEdit()` (same file) changes one key inside a JSON column. Edits wait together and go into the row as it stands when they save, so two quick edits, or one from another device, don't undo each other. A page's properties are written only this way, through `updateNotePageProperties` (`src/lib/notes/notes.ts`)
  - Important for task editing and notes page metadata updates

3. Single-document editor persistence
   - Implemented in `src/lib/notes/editor/block-persister.ts` (+ `block-diff.ts`)
   - The editor holds one ProseMirror doc; on each edit a debounced flush decomposes it to block rows and writes them in one transaction
   - Before writing, the decomposed rows are diffed against the last-known set so net-zero churn (e.g. edit + undo within the debounce window) writes nothing, and sibling ranks are reused where possible to avoid rank churn
   - A failed save keeps the changes and tries again after the same pause. Remote changes to a page with no unsaved edits go into the open doc with `addToHistory:false`

4. Debounced execute batching
  - Also implemented in `src/lib/shared/debounced-update.ts`
   - Used for insert-like or one-shot writes that should batch and dedupe

Important implementation notes:

- Pending updates are keyed by `table:id`, not just `id`
- `flushAllUpdates()` flushes queued executes before updates
- `tasks`, `pages`, and `blocks` are treated as having `updated_at`

## Auth And User Context

- `src/lib/shared/auth.ts` exposes `getCurrentUserId()`: the session's user on the web, `deviceOwnerId()` in the Android app
- Many create flows fetch the user id before local writes
- An open locked note's edits don't go to `blocks`: they go through the persister's `save` to `LockedNote`, which encrypts them (see [Notes App Structure](#notes-app-structure))
- `src/components/SettingsDialog.tsx` signs out through Supabase client auth (web only)

## Android App

A static export (`bun run build:android`, `NEXT_PUBLIC_BUILD_TARGET=android`) inside a Capacitor shell. `IS_ANDROID_BUILD` marks what differs from the web.

**Storage modes** (`src/lib/shared/storage-mode.ts`): `offline`, the default, needs no account; `cloud` also connects PowerSync. Both use the same tables. The local-only `device_state` table holds the mode, the id that owns the rows, and once sync is set up the account and server. The transaction that moves the rows writes it. The mode and owner are also in local storage, because they are needed before the database opens, and `initLocal` makes that copy match the database. `connectCloud` refuses unless the session is the device owner's.

**The status and navigation bars**: the page draws behind them (`viewport-fit=cover`, Android build only), so anything at the top or bottom edge must clear `env(safe-area-inset-*)`. `SystemBarsTheme` sets their icon color from Dash's theme, which can differ from the phone's.

**The back button**: `MainActivity` first asks the page (`AndroidBack`) to close the top dialog, sheet, menu or find bar, which it does by sending Escape. With nothing open it goes back in history, and from the first screen it leaves Dash running in the background. A new overlay needs a `dialog`, `alertdialog`, `menu` or `listbox` role, or `data-closes-on-back`, and must close on Escape.

**Locked notes** (`KeyVaultPlugin.kt`, `KeyVault.kt`; `src/lib/encryption/biometric.ts`): the phone can keep a copy of the keys that opens only with a fingerprint or face. If those change on the phone, the copy is lost and the password still works. While a locked note is open, `setScreenPrivate` hides the screen from screenshots and the list of recent apps. Leaving Dash locks the note.

**The home-screen widgets** (`DashWidget.kt` and the five classes that extend it; `src/lib/shared/widget.ts`): today's tasks, the day ring, mood, quote of the day, and quick add.

- They read the database file themselves (`WidgetData`), so they work while Dash is closed. They never write to it, since a write from there would miss the upload queue
- A tick or a mood goes into a list on the phone (`WidgetActions`) and shows at once. `applyWidgetActions()` saves it through the app's own code: at once if Dash is running, in a [background run](#background-runs) if sync is on, otherwise when Dash next opens. The task keeps the time of the tap
- `startWidgets()` tells the native side when a widget's tables change, and `Live.kt` redraws it, joining changes that come faster than it draws
- An edit in Dash can wait a second in `debouncedUpdate`, so leaving Dash saves it at once: `MainActivity.onPause` calls `window.dashPause`. That takes the focus from the field being typed in, since titles save when they lose it, writes notes and fields, and for 1.5s lets no write wait (`flushForPause`), because a note's title is looked up before it is queued
- `Live.kt` also redraws at midnight, and every 10 minutes while a day ring is placed. That alarm doesn't wake the phone: with the screen off it runs when the phone next wakes. Android's own redraw every 30 minutes stays as a fallback
- A task ticked in the widget keeps its row for 3 seconds before it joins the finished ones, so a second tap can't land on another task (`TaskWidget.held`)
- Whatever takes a tap has a ripple: `widget_press` where it has no background of its own
- Another device's change shows once Dash has synced: at once while it runs, else after the next background run
- A tap that opens Dash carries a route from the list in `MainActivity`. `WidgetLinks` follows it while Dash runs; from closed, Android loads the route
- Widgets follow the phone's theme, not Dash's. Their colors are in `values/widget_colors.xml` and `values-night/`, copied from `globals.css`
- `Palette.kt`, the quote pick in `WidgetLogic.kt` and `EventLogic.kt` repeat rules from the web code. `tests/widgets/native-copies.test.ts` fails if either side moves alone

<a id="background-runs"></a>**Background runs** (`Background.kt`; `src/lib/shared/background.ts`): while Dash is closed, Android starts it with no screen, on the blank `/background` route, and `runBackgroundWork()` saves widget taps, syncs, adds event tasks, uploads files and makes the daily backup.

- It runs about hourly with sync on, every six hours with only the daily backup on, and soon after a widget tap with sync on. With both off nothing runs. Android picks the exact time and may hold a run back
- Only one page may have the database open. If Dash is running behind another app, its own page does the work; opening Dash ends a run at once
- The sign-in is a cookie, which Android's web view writes to disk late. The end of a run and leaving Dash both call `CookieManager.flush()`; without it, a renewed sign-in is lost if Android ends the process
- It is the web code, not a Kotlin copy, because sign-in, upload and file rules must not exist twice. The page and Dash must share one process, or they would not share storage

**New versions** (`src/lib/shared/releases.ts`; `ReleaseWatcher`, `UpdatesSection`): no store updates the app, so once a day, when Dash comes on screen, it asks GitHub for the latest release and offers its page if that is newer than the installed `versionName`. A failed try doesn't count. Settings → Updates can turn this off or check at once. A release's tag must be `v` and the `versionName`.

**What's new** (`src/lib/shared/version-history.ts`, `VersionHistoryDialog`; Settings → Updates): what each version brought, kept in the app so it reads offline. Every release adds its own entry, written for the person using it; a test fails when the `versionName` being built has none. Versions newer than the installed one are left out.

**Reminders** (`Reminders.kt`; `src/lib/shared/reminders.ts`; `RemindersSection.tsx`): the web app's two notifications, and the quote of the day, made on the phone with no push server.

- Settings live in the phone's own preferences, since they are needed while Dash is closed
- One alarm covers them all. Each start of Dash, restart, update or clock change calls `Reminders.plan()`, which also shows one that is up to 2 hours late
- A reminder on screen follows the data: it changes as tasks are ticked, and goes when none are left or an hour is logged. The quote goes at midnight, and is the one `quoteOfTheDay` gives the widget; with no quotes saved, none shows
- Android 14 and later hold back alarms at a set minute until the user allows them, so Settings offers that while a reminder is on
- An event's task exists only once `materializeDueEvents()` has run. Until then `TodayTasks.kt` works it out from the event, with the id the web code will give it, for the reminder and the tasks widget. A tick on one carries its event and day, and `materializeOccurrence()` makes the task first

**The cloud switch** (`src/lib/cloud-switch/`, `src/components/settings/`):

- `account-rows.ts` reads what this device's rows could meet in the account. It never writes, and throws rather than reading a failure as an empty account
- `merge-plan.ts` is pure: device rows and account rows in, rows to upload and a summary out. The preview and the switch both run it.
  - It joins what the server allows once per account (activity by name, mood by value, rating by day, log by hour), tags and properties by name, and folders of one name in the same place
  - It gives system pages the id they have under the account, rewrites every mention of it, and puts a journal day written on both sides in one page
  - Encrypted text can't be read here, so it never leaves any out. A note locked on one side only stays locked, with both texts
  - A new synced table must be added to `SYNCED_TABLES`, and to the plan if the server has a uniqueness rule for it
- `switch.ts` applies the plan in one transaction and clears the upload queue first, since each row is queued again once. The account's copies of joined rows (`standIns`) are written before that clearing, so they are here at once and don't upload
- Turning sync off downloads files that are only in the cloud, disconnects without clearing, and signs out. The rows keep the account's id, so turning it on again for that account needs no merge, and another account is refused

**The server** (`src/lib/shared/server-config.ts`): a web build has its addresses from the environment. The Android build has none, and `scripts/build-android.mjs` blanks them so `.env.local` can't leak in. The user enters theirs in `ServerForm`, which refuses a secret key; they are kept in local storage.

- Read addresses through `serverConfig()`, never from `process.env`. `createClient()` makes a new Supabase client when the server changes
- `check-sync-server.ts` opens the PowerSync stream once before the preview, so a wrong address is found before any data moves
- `requireServerTable()` (`src/lib/powersync/server-tables.ts`) checks that the account's project has a table added after it was set up, before the first row goes in. Without that the row could never upload, and would hold back every change after it
- The repo and guide addresses are in `src/lib/shared/links.ts`

**Editing sync** uses the same dialog and the same check as setting it up. What is typed is tried through `createTrialClient()`, which stores no session, so backing out leaves the server and sign-in in use alone. `applySwitch()` then does one of these in a single transaction:

- A new key: saved, nothing else.
- Another PowerSync address: waiting changes upload first, then `powersync_clear` empties the synced tables and they download again.
- Another project or account: files only the old account has are fetched, then the rows merge into the new one as on first setup.

Always clear with `powersync_clear` when rows change account. It also forgets the download position; without that the new account counts as already downloaded, and the file sweep would delete its files. While sync is on, `device_state` holds the server too and has the last word.

**One id on both sides**: a restored backup, or a move to a copy of a project, brings rows the account already has. `planMerge()` keeps them as one row, compares the content (`sameContent`), and asks the user about real differences. The preview reads the whole account for this.

**Backup and restore** (`src/lib/backup/`): one zip with `dash.json` (every synced row) and `files/<attachment id>`. `BackupPlugin.kt` builds it in the cache and saves it through Android's file screen, where Google Drive is one of the places. So there is no Google sign-in, no key, and no access to other files. Locked notes stay encrypted in it.

- Restoring replaces everything on the device in one transaction, and is off while sync is on. Settings such as the theme aren't in a backup
- A new synced table is included once it is in `SYNCED_TABLES`. If an older Dash would restore the new file wrongly, raise `VERSION` in `format.ts`. `writeBackup` still writes version 1 when the backup has no rows from `SINCE_VERSION_2`, so an older Dash can read it

**The daily backup** (`daily.ts`, `DailyBackupWatcher`) writes the same zip over one file the user chose, with Android's lasting permission for that file. It runs once a day, when Dash is in use or in a [background run](#background-runs).

- It skips a run that would replace the last backup with less: an empty device, an account still downloading, or files missing only because it is offline
- It tries again an hour after a failure. A failure shows in Settings and once a day as a message, which waits until Dash is open
- The cache holds one backup at a time, so anything that uses it goes through `inTurn()`

**Reading other sites** (`src/lib/web-fetch/`): pages can't do it themselves (CORS), and the app has no server routes. `client.ts` asks `/api/bookmark-metadata` and `/api/remote-image` on the web, and the native `WebFetchPlugin` on Android, which reads https only. `page-metadata.ts` holds what both share. A new feature that needs a server route must have a native answer too.

**The demo guard**: `bun run build:android --demo-guard` makes a build that may upload only `[DEMO]` tasks and no files, for trying sync against a real account. It throws every other change away, so never merge data you want to keep with it. The build writes `build-info.json`, and Gradle refuses a release while the guard is on.

## App Registry And Visual Identity

- `src/lib/shared/apps.ts` is the central registry for each app's route, name, and icon for tasks, tracker, notes, quotes, bookmarks and events
- An app's colors come from `[data-app="<id>"]` in `src/app/globals.css`; a new app needs a block there, in light and dark, beside its registry entry
- The header, the app links (desktop bar and phone bar), and search all read this registry, so an entry shows up in each on its own
- If a new app is added, start there first
- **Stacking order**, so a new layer doesn't land under one it should cover: dialog and drawer at 50, alert dialog at 60/61, the editor's `[[` menu at 80, **toasts at 90**, and the short marks of `flourish.ts` at 95, which take no taps. Nothing that can raise a toast may cover it, or its Undo is out of reach
- **Every route has its own tab title and icon.** A `layout.tsx` per route sets the title (`"<Name> | Dash."`) and a `public/icon-<name>.svg` favicon; Dash itself uses `icon.svg`. The places that are not apps (Dash, a day, the year, the graph, tags, the trash) have their `AppConfig`s in `src/lib/shared/destinations.ts`, not in the registry above. A route and its loading skeleton use the same one
- **Reusing the notes backend:** Quotes, Bookmarks, Events, highlights and the journal are "system pages" (`src/lib/notes/system-pages.ts`): a `kind` and a fixed `uuidv5` id, hidden from `/notes`. Use this for any app that needs storage and sync without a schema change: extend `SystemPageKind` and add a small CRUD lib and hook, as in `src/lib/quotes/`.

New shell behavior should extend the shared parts, in Notes too, not add parts for one app.

## Installed-App Feel

On the web, Dash can be installed as a PWA. `globals.css` keeps what stops it from acting like a browser page under one heading, "Installed-app behaviour":

- **`overscroll-behavior: none`** on `html`/`body`, `contain` on scroll containers. Without it, a swipe down at the top reloads the app on Android, and pulls the page off its background on iOS
- **`-webkit-tap-highlight-color: transparent`** — no gray flash on a tap
- **`-webkit-touch-callout: none`** on the body — no browser menu on a long press of a link or image. Fields you type in turn it back on
- **`user-select: none`** on controls only (buttons, labels, tabs, menu items). A note, a quote and a task title stay selectable

`src/lib/shared/haptics.ts` gives a short buzz when an action changes something: a task ticked, an hour painted, something trashed with an undo. Keep it rare, and never use it for navigation. iOS has no API for it, so anything that buzzes must also show what happened. It is off under reduced motion. The Android app needs the `VIBRATE` permission in its manifest, or the web view drops every buzz.

**Opening a screen offline.** `next.config.ts` precaches the app's pages without their data (`APP_SHELLS`, ~6 KB gzipped each), so every section opens offline on a device that never visited it. Every screen reads its rows from SQLite after it loads, so the list grows only when an app is added.

- `additionalPrecacheEntries` replaces the plugin's own scan of `public/`, so `publicAssets()` lists those files again. Without it the icons and web manifest drop out of the precache
- `public/icons/emoji` is left out, since there are too many to fetch at install; `sw.ts` keeps each one once it is shown
- `/tracker/[view]` names its three views with `generateStaticParams`, so they are prerendered and can be precached

**What the precache may keep.** The service worker fetches every precache URL once, at install, and keeps the answer until that entry's revision changes, so a wrong answer stays. Three rules keep one out:

- **Static files never meet the sign-in check.** `src/proxy.ts` leaves them out of its matcher by extension (`svg`, `png`, `ico`, `json`, `txt`, fonts and others), so a file added to `public/` needs no listing. Otherwise the check could answer with the sign-in page, and the precache would store that under the file's URL. Put nothing private in `public/`. `tests/shared/precache-guard.test.ts` pins which paths are checked.
- **A redirect is refused, not followed.** `refuseRedirectedPrecache` (`src/lib/shared/precache-guard.ts`), a precache plugin in `sw.ts`, rejects any response that came by redirect. The only redirect here is the sign-in check, and Serwist would store the sign-in page under the original URL. One refused entry fails the install: the running worker stays, and the next update check tries again. Any `cacheWillUpdate` plugin turns off Serwist's own rejection of error responses, so this one repeats it.
- **To replace a bad copy, bump `PUBLIC_ASSET_GENERATION`** in `next.config.ts`. A `public/` file's revision is its hash together with that constant, and a device never fetches an entry again while its revision is the same.

To clear a bad entry on one device by hand, delete the precache under DevTools → Application → Cache Storage and reload. **Never "Clear site data"**: that also wipes IndexedDB and OPFS, which hold the local database and any file or tag that has not reached the server yet.

Data pages are not precached, since there is one URL per note or day. They fall back to their section's page (`fallbacks` in `src/app/sw.ts`): `/notes/<id>` → `/notes/_`, `/day/<date>` → `/day`, `/events/<id>` → `/events/_`, `/tags/<id>` → `/tags/_`. The table is `src/lib/shared/offline-shells.ts`, and each page named there must be in `APP_SHELLS`.

- This works because none of those pages renders data on the server. They read their date or id from `usePathname`, not `useParams`, which would give the values the stand-in was built with
- Notes, events and tags use the id `_`, not their list, because the list draws different placeholders. HTML that doesn't match the address makes React throw the page away and draw it again

A route's page must be a plain wrapper, not `export { X as default } from …`: Next cannot read segment config such as `generateStaticParams` through a re-export, and says nothing about it.

**Saving edits when the app goes away.** Writes wait before they reach SQLite (a second for a field, two for a note's text), so the newest typing is only in memory. `src/components/FlushOnHide.tsx`, mounted below PowerSync, saves the fields, the open editors and an open locked note on `visibilitychange → hidden` and `pagehide`.

`beforeunload` alone would lose edits: it fires when a tab closes, but a phone puts an installed app in the background and may end it later with no such event. For a tab closed or reloaded on a desktop, the same component handles `beforeunload`: it starts the save and has the browser ask before leaving, only when something is unsaved (`hasPendingWrites`, `hasUnsavedBlockEdits`, `hasUnsavedLockedNotes`). It covers every screen, so no page needs a handler of its own.

**Picking up a deployment (web).** An installed app has no reload button, so Dash applies a new version itself. `src/app/sw.ts` sets `skipWaiting: false`: a new worker waits for a `SKIP_WAITING` message, and can't take over under a running page and leave it asking for JS files the new deployment doesn't have. All updates go through `applyUpdate` (`src/lib/shared/app-update.ts`), which saves waiting edits before it reloads. It runs in three ways:

- `AppUpdateWatcher` offers a toast when an update arrives while you use Dash
- It updates without asking when you come back after `AWAY_BEFORE_SILENT_UPDATE_MS` (10 minutes), unless a field is unsaved
- Settings has "Check for updates"

On the web, `viewport-fit=cover` (drawing under the notch) is not set. Only the Android build sets it.

## Motion System

Animation is standardized on the [Motion](https://motion.dev) library (`motion/react`) with one shared vocabulary so the whole app feels consistent (calm and subtle: short durations, one house easing curve, small offsets).

**Tokens (single source of truth):** `src/lib/shared/motion.ts` exports `DURATION` (`fast` 0.12 / `base` 0.2 / `slow` 0.4s), `EASE` (`standard` = the house curve `[0.2, 0.9, 0.2, 1]`, `exit`), `SPRING_SOFT` (micro-interactions), `STAGGER_STEP`, and reusable variants (`fadeSlideUp`, `staggerContainer`/`staggerItem`, `popoverPresence`). It is pure (no `motion/react` import) so it is unit-tested in the node project. The same values are mirrored as CSS custom properties (`--motion-duration-*`, `--motion-ease-*`, `--motion-stagger-step`) in `globals.css`, which the CSS animation utilities (`.animate-fade-slide-in`, `.animate-stagger`, `.transition-smooth`, …) consume.

**Primitives (`src/components/motion/`):** `Reveal` (scroll-triggered `whileInView`), `FadeIn` (mount entrance), and `AnimatedList` + `MotionListItem` (staggered enter/exit lists; pass `layout={false}` inside CSS `columns` containers where FLIP is unreliable, and `enter={false}` for a list that arrives with its screen and shouldn't make a second entrance). Prefer these over new bespoke animation code.

**From one screen to the next:** `src/app/template.tsx` wraps each screen in `ScreenTransition`, over React's `<ViewTransition>`. Next's React has that and the installed one doesn't, so `tests/setup/dom.ts` stands in for it. Apps fade into each other; a screen inside an app (`/day/<date>`, `/events/<id>`) comes in from the right and leaves that way.

The header, the app bar and the main button are each a `SharedPart`: named the same on both screens, so it stays put while the rest changes. `events/template.tsx` does the same between the list and one event; days slide by `day-prev`/`day-next`. The CSS is under "Smooth Transitions" in `globals.css`.

- A `SharedPart` is stacked above the screens (`z-index` on its group), or a screen with a background of its own would fade in over it.
- In the Android build a fetched page is kept for a week (`staleTimes` in `next.config.ts`): Next's five minutes would make the next visit wait while it is fetched again.
- The back button gets no such fade: React shows a page reached by `popstate` at once. What moves then is the content's own `.skeleton-settle-in`, so a new screen's scroller should carry it.
- The tracker keeps its views mounted, so there a tab or a week comes in from its own side by CSS (`.slide-in-side`, `--slide-from`).

**What answers an action:** `src/lib/shared/flourish.ts`. `move(element, name)` plays one short movement (`pop`, `star`, `shrink`, `round`, `paint`, …) and `mark(element, name)` draws one thing around it, which goes along if the element moves. Both run on the browser's own animations, so nothing renders again and a plain editor node can use them.

- Call them from the handler, never from an effect, so saved data loads quietly. `CaptureSaved` is the exception: it only ever appears in answer to a save.
- Each kind of action has its own helper and mark: `ticked` a green ring, `starred` four glints as the star turns upright, `felt` a halo in the mood's color, `logged` a line round the stopwatch as its hand goes round. Taking a tick or a star back gets `shrink` and no mark. Keep them quick, small and near what was pressed, with no bounce.
- `DrawnCheck` is the tick that draws itself. A ticked subtask or Today row stays up for a moment (`JUST_DONE_MS`, `TICKED_MS`) so the tick is seen; the second must stay under the write's 1s wait, or the row goes first. `.just-done` draws the stroke through a title.
- They move `scale`, `rotate` and `translate`; Motion owns `transform`.

**Lists:** `LeavingItems`/`LeavingItem` fade a deleted or filtered card out while the rest close up (bookmarks, quotes, events); `FoldingRows`/`FoldingRow` fold a row shut (trash).

**What scrolling must not pay for:** a loop that moves a background repaints every frame, even off screen, so `.skeleton` sweeps by `transform`. An observer that builds something early takes `nearScreen(px)`, because `rootMargin` alone counts for nothing where the page scrolls inside an element.

**Reduced motion:** every primitive gates on `useReducedMotion()` and renders a static element when reduced motion is preferred. `globals.css` also has a global `@media (prefers-reduced-motion: reduce)` block that neutralizes all CSS animations/transitions, so both mechanisms are covered.

**Where it's applied:** dashboard sections (`Reveal`), tasks added, removed or completed (`AnimatePresence` on the lists and `TaskCard`'s exit; the row is deleted at once and the card fades as it goes), toasts, the custom popovers (`PagePeekPopover`, `DayPopover`), and the line under the tracker's tabs and the pill of `ViewSwitch` (`layoutId`). The Base UI, vaul and cmdk overlays keep their own CSS for `data-open`/`data-closed`: they control when they mount, and Motion would fight that. An open note appears by CSS (`.note-arrive`), since `AnimatePresence` there would mount the Tiptap editor again.

**Testing:** DOM tests set `MotionGlobalConfig.skipAnimations = true` and stub what jsdom lacks (`matchMedia`, the two observers, `PointerEvent`) in `tests/setup/dom.ts` (wired via `setupFiles` in `vitest.dom.config.ts`) so `AnimatePresence` exits resolve synchronously and `useReducedMotion()` works under jsdom.

## Typography and Display Font

The type system has four roles, all wired through Tailwind v4 tokens in `src/app/globals.css` and loaded via `next/font` in `src/app/layout.tsx`:

- **Body** — Inter (`font-sans`), the default for the interface.
- **Display / heading** — user-selectable (`font-heading` → `--font-heading`): Fraunces (default), Hanken Grotesk, Lora, or Bricolage Grotesque. Applied to wordmarks, page titles, section headers, dialog titles, tabs, filter pills, and filled buttons.
- **Reading** — Lora (`font-serif`): the text of notes and the journal, greetings, empty states, and quiet lines such as counts and summaries.
- **Mono** — Geist Mono (`font-mono`): notes code/query blocks, math inputs, log viewer.

Tracker numerals additionally use `tabular-nums` so digits align in columns.

Display-font switching:

- Each candidate exposes its own next/font CSS var (`--font-fraunces`, `--font-hanken`, `--font-serif` for Lora, `--font-bricolage`), applied to `<body>`.
- `--font-heading` is defined on `body`, not `:root`, and overridden by `body[data-display-font="…"]` rules, because the per-font vars it reads are on `<body>`.
- `src/hooks/use-display-font.ts` (`useSyncExternalStore` + `localStorage`) writes the choice; a pre-paint inline script in the layout applies it before first paint to avoid a flash. Default (Fraunces) uses no attribute.
- Config and the `isDisplayFont` guard live in `src/lib/shared/display-font.ts`; the picker UI is the Display font section of `SettingsDialog`.
- One note can have its own font and text size (`src/lib/notes/note-text.ts`, `NoteTextDialog`), kept as `font` and `textSize` in its page properties. `.note-sheet` gets `data-font`, which sets both type variables under it, and `data-text-size`, which sets `--note-scale`. A text size in the note multiplies by that scale, and so does `--note-first-line`, which places the grips.

## PowerSync

- `src/components/powersync-provider.tsx` waits only for the local database before it shows the app. It also asks the browser to keep local storage (`navigator.storage.persist()`)
- Cloud sync happens after the app is already usable
- `src/lib/powersync/db.ts` exposes `initLocal()`, `connectCloud()`, `reconnectCloud()`, and `resetLocalDatabase()`. `initLocal` also opens the search index and builds it if needed (see [Search](#search)), starts the file reconciler, and watches for copies of locked notes to clear

This is one of the most important architectural choices in the codebase:

- local DB ready == UI may render
- cloud connected != required for first paint

## Debugging Entry Points

If you are debugging behavior in this repo, start from the narrowest owning surface:

- navigation or app shell issues: `AppHeader`, `src/components/shell/*`
- tasks editing issues: `TaskCard.tsx`, `TaskMetadataEditor.tsx`, `debounced-update.ts`
- activity/mood dialog issues: `ManageNamedColorItemsDialog.tsx` first, then the wrapper dialog file
- tag issues: `src/components/tags/*`, `src/lib/tags/*`
- hour grid behavior: `TimeGrid.tsx`, `use-hour-painting.ts`, `use-time-grid.ts`, then `TrackerWorkspace.tsx` or `DaySurface.tsx`
- sync/bootstrap issues: `powersync-provider.tsx`, `src/lib/powersync/db.ts`, `SupabaseConnector.ts`; setting up or changing sync: `src/lib/cloud-switch/*`
- locked notes: `src/components/notes/locked/*`, `src/lib/notes/locked/*`, `src/lib/encryption/*`
- widgets, reminders, background runs: `src/lib/shared/widget.ts`, `reminders.ts`, `background.ts`, and the Kotlin files named in [Android App](#android-app)
- links / backlinks / references (`[[ ]]`, chips, graph nodes): `src/lib/links/*`, `src/components/links/*`, `RefMenuLayer.tsx`, `use-note-graph.ts` (see [Cross-App Links & References](#cross-app-links--references))
- command palette / global search / ⌘K: `src/components/command/CommandPaletteProvider.tsx` (UI), `src/lib/search/*` (index + query; see [Search](#search))
- search index not building / stale results: `src/lib/search/search-index.ts` and its wiring in `src/lib/powersync/db.ts`

A few repo-specific patterns matter repeatedly:

- Notes edit as one ProseMirror document (`SingleBlockEditor`); a debounced persister writes block rows and reconciles remote PowerSync changes back into the open doc.
- Other views use optimistic local state on top of PowerSync query data.
- Route loading uses real header chrome where possible and skeletonizes only the content below it.
- Mobile dialogs launched from overflow menus are opened outside the dropdown subtree to avoid key input problems.
- The app intentionally favors local responsiveness over immediate cloud confirmation.

## Common Validation Commands

```bash
bun run dev
bun run build
bun run lint
bun run test
bunx tsc --noEmit
```

### Testing

Vitest runs in two layers: fast suites in Node, and jsdom suites (`*.dom.test.ts(x)`) for hooks and components. `tests/` has a folder per app or area, plus `tests/setup/` (the jsdom setup) and `tests/shared/` (shared helpers, and suites for `src/lib/shared`).

Primary commands:

- `bun run test` runs both layers: the node-based suites, then the jsdom-backed integration suites.
- `bun run test:node` runs only the node-based suites.
- `bun run test:dom` runs only the jsdom-backed integration suites.

Both layers are Vitest suites. `bun test` starts Bun's built-in runner instead, which does not support the `vi.mock` hoisting or the jsdom setup these files rely on; `bunfig.toml` stops it with that message before it reports false failures.

See [tests/README.md](../tests/README.md) for the current suite map.

### Project Organization

- `src/app/` — App Router routes for the dashboard, tasks, tracker, notes, quotes, bookmarks, events, day, year, tags, graph, trash, sign-in, share, the blank `/background` page, and two API routes (bookmark metadata and remote images)
- `src/components/` — shared shell UI (`shell/`, `ui/`) plus each app's own components
- `src/lib/<app>/`: each app's helpers: `tasks`, `tracker`, `notes`, `quotes`, `bookmarks`, `events`, `highlights`, `tags`, `dashboard`
- `src/lib/shared/`, `links/`, `search/`, `storage/`, `encryption/`, `backup/`, `cloud-switch/`, `web-fetch/`, `supabase/`: what the apps share
- `src/lib/powersync/` — local SQLite schema, database bootstrap, and sync connector
- `tests/` — Vitest suites grouped by app plus shared test helpers
- `docs/design/` — the design boards as plain HTML, with instructions; `docs/screenshots/` — the pictures in the README. Neither is part of the build

Feature entry points:

- `src/app/tasks/page.tsx` + `src/components/tasks/`
- `src/app/tracker/layout.tsx` + `src/app/tracker/[view]/` + `src/components/tracker/`
- `src/app/notes/layout.tsx` + `src/app/notes/[[...slug]]/` + `src/components/notes/page/` + `src/components/notes/editor/`
- `src/app/quotes/page.tsx` + `src/components/quotes/` + `src/lib/quotes/`
- `src/app/bookmarks/page.tsx` + `src/components/bookmarks/` + `src/lib/bookmarks/`
- `src/app/events/` + `src/components/events/` + `src/lib/events/`
- Tags: `src/app/tags/` + `src/components/tags/` + `src/lib/tags/`
- Day and Year: `src/app/day/` + `src/app/year/page.tsx` + `src/components/day/` + `src/lib/highlights/`
- Capture: `src/app/share/page.tsx` + `src/components/capture/` + `src/lib/shared/capture*.ts`

## When To Update This Document

Update this guide when any of the following changes:

- a route gets a major structural rewrite
- shared shell behavior changes
- data flow or sync behavior changes
- a reusable component becomes the main owner of a workflow
- optimistic update or loading-state patterns change