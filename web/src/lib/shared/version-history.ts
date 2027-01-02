/**
 * What each version of the Android app brought, newest first, for the person using
 * it. Kept in the app so it can be read with no connection. Every release adds its own.
 */
export interface VersionNotes {
  version: string;
  /** The day it came out, yyyy-MM-dd. */
  date: string;
  /** The version in one sentence. */
  summary: string;
  /** What changed: a short name, and what it does. */
  changes: readonly { name: string; text: string }[];
}

export const VERSION_HISTORY: readonly VersionNotes[] = [
  {
    version: "2.2",
    date: "2027-01-02",
    summary: "Reminders days before a task is due, and a slimmer task card.",
    changes: [
      { name: "Remind me ahead", text: "Press the bell on a task with a later date. Choose how many days before to start, whether to repeat until it is due, and the time." },
      { name: "Reminders for events", text: "Give an event's schedule reminders, and each task it makes comes with them." },
      { name: "A slimmer task card", text: "The date, tags and buttons share one line. The bell shows the day of the next reminder." },
      { name: "Edit inside the card", text: "A link or reminders open in the card itself, with an X to close. The trash icon is what removes a link." },
      { name: "Pickers slide up", text: "On a phone, dates, icons and colors slide up from the bottom, as tags do." },
      { name: "Update every device", text: "An older version of Dash that edits an event drops the reminders you gave it." },
    ],
  },
  {
    version: "2.1.1",
    date: "2027-01-02",
    summary: "Two fixes for setting up Dash on a new phone.",
    changes: [
      { name: "Straight to your dashboard", text: "Set up sync from the tour's first page, and Dash opens on your things. The tour used to come back." },
      { name: "A calmer start", text: "The dashboard no longer shows for a moment before the tour." },
    ],
  },
  {
    version: "2.1",
    date: "2027-01-02",
    summary: "A tour for anyone new, a guide to every part of Dash, and shorter Settings.",
    changes: [
      { name: "How Dash works", text: "A guide to what each app is for and how to put things in it. It's in the menu, and opens at the app you are in." },
      { name: "A first tour", text: "The first time Dash opens, it shows you around and offers a starter set. Then a list on the dashboard has one thing to try in each app." },
      { name: "Examples to try", text: "Add an example to each app, with a note that shows most of what a note can do. Settings, under Data, adds them, and removes them all at once." },
      { name: "Shorter Settings", text: "Settings is now a short menu, with a page for each part." },
      { name: "A new look for titles", text: "Titles are in Bricolage Grotesque, unless you have picked a font. Settings, under Appearance, has the others." },
      { name: "Cards in order", text: "On a wide screen, bookmarks, quotes and events read from left to right." },
    ],
  },
  {
    version: "2.0",
    date: "2027-01-01",
    summary: "Reminders for your tasks, a better Events, and bookmarks in the order you like.",
    changes: [
      { name: "Remind me at a time", text: "Give a task a time under its due date, and your phone tells you then. Tap Done, or In 1 hour to hear about it later." },
      { name: "Upcoming events", text: "See what is due next, soonest first, with anything late at the top." },
      { name: "Skip this time", text: "Pass over one round of an event, with nothing logged. The next one comes as usual." },
      { name: "Costs and distances", text: "Set what an event is measured in, such as ₹ or km, and each entry can hold an amount. Its page shows the last 12 months, the average and the total." },
      { name: "Late means late", text: "An event whose task is still open says how many days late it is. Events you log only now and then are no longer called overdue by mistake." },
      { name: "Sort your bookmarks", text: "Order them by date added, name, read or unread, or starred, either way round." },
      { name: "Bookmark dates", text: "Each bookmark shows the day you added it, and a small mark when it is saved offline." },
      { name: "One way back", text: "The back arrow works the same on every screen. In the graph, it closes an open group first." },
      { name: "Small fixes", text: "Notes open without waiting for their icons, a note shared as a picture has a margin, and the hours in the year view no longer touch." },
    ],
  },
  {
    version: "1.9",
    date: "2026-12-31",
    summary: "Read your bookmarks in Dash, sort them one by one, and put them in your notes.",
    changes: [
      { name: "Read in Dash", text: "A new bookmark keeps its page's text, to read with no connection. For one you have, choose Save offline in its menu, or save them all at once from the menu in Bookmarks. Videos and some sites have no text to keep." },
      { name: "Search inside articles", text: "Search finds a bookmark by any word in its saved text." },
      { name: "Sort one by one", text: "Clear a long list a card at a time: swipe right to keep, left to drop, or mark it read." },
      { name: "Save as quote", text: "Select a line in an article to keep it. The quote links back to its bookmark." },
      { name: "Bookmarks in notes", text: "Type /embed to add a link, or a bookmark you have. Press its picture to read it. An older link card can be made a bookmark from its menu." },
      { name: "Back where you were", text: "Come back to your bookmarks, or to a note, and it is as you left it." },
      { name: "Links that were refused", text: "Dash couldn't read sites whose names start with fc or fd, such as fcbarcelona.com. Now it can." },
    ],
  },
  {
    version: "1.8",
    date: "2026-12-31",
    summary: "Pictures stay safe when you use Dash on more than one device, and a round of fixes.",
    changes: [
      { name: "Pictures stay put", text: "A new picture could vanish if Dash was open on another device while it synced. Not any more, and one lost this way comes back from any device that still has it." },
      { name: "Faster sync", text: "Changes, pictures and backups take less time and less data. A photo you pick as a banner is kept at a sensible size." },
      { name: "No blank screen", text: "Notes, Tracker and Tags no longer go blank the first time you open them." },
      { name: "Bookmarks count", text: "Search or pick a tag, and the heading shows how many match." },
      { name: "Back from the Trash", text: "A finished task you restore stays finished." },
      { name: "Undo keeps tags", text: "Bring back a highlight you removed, and its tags come with it." },
      { name: "Note titles", text: "Letters with tails aren't cut off, and the dot stays beside the last word." },
      { name: "Safer sign-in", text: "A sign-in link can't send you on to another site." },
    ],
  },
  {
    version: "1.7",
    date: "2026-12-31",
    summary: "Folders for your notes, a password for the private ones, and a better import from Logseq.",
    changes: [
      { name: "Folders", text: "Put notes in folders, and folders in folders. Deleting a folder keeps its notes." },
      { name: "Lock with password", text: "Hide what is in a note behind a password, or your fingerprint or face. If you forget the password, no one can open those notes again. Backups made before you lock a note still have its text." },
      { name: "Make read-only", text: "The new name for Lock a note. It stops changes by accident, and anyone can still read the note." },
      { name: "Import from Logseq", text: "Pick a zip of your notes. Journal pages go to their days, and you can undo the whole import." },
      { name: "Your font, your size", text: "Each note can have its own font and text size." },
      { name: "Tidier notes", text: "One Add button under the title, and a shorter menu." },
      { name: "Sort tasks both ways", text: "Turn any order around, with a heading for each part." },
      { name: "Easier graph", text: "It stays steadier under your finger, and what you pick shows in a card." },
      { name: "Smoother screens", text: "Notes open without a blank moment, long links wrap, and widgets show your taps." },
      { name: "Copy as image", text: "It failed when a line ended with a link. Not any more." },
    ],
  },
  {
    version: "1.6",
    date: "2026-12-30",
    summary: "More colors and emojis, icons that show at once, and simpler links in notes.",
    changes: [
      { name: "Icons at once", text: "The icons on your notes show with the notes, not a moment later." },
      { name: "More emojis", text: "Search by name, pick a country's flag, or type any emoji you like." },
      { name: "More colors", text: "Nine new ones for tags, moods and activities. In notes, words, highlights and lines share one larger set." },
      { name: "Simpler links", text: "Press a link in a note to open, copy, edit or remove it. A link card keeps the same in one menu." },
      { name: "Calmer keyboard", text: "In a query, it opens only for cells you type in. The add button stays away while you type." },
      { name: "Open from a query", text: "Press a note's title in a query to go to it." },
      { name: "Copy as an image", text: "Some notes came out as a blank picture. They don't any more." },
    ],
  },
  {
    version: "1.5.1",
    date: "2026-12-30",
    summary: "Fixes for notes, queries, search, reminders and widgets.",
    changes: [
      { name: "Safer notes", text: "If a note can't be saved, Dash tries again. A task inside a quote or table is now safe to open in Dash on the web." },
      { name: "Better queries", text: "Notes in the trash stay out, dates follow your own days, and what you type in a cell is saved when you leave." },
      { name: "Search finds it all", text: "Something you changed while search was catching up could go missing from it. Not any more." },
      { name: "Locked means locked", text: "Undo no longer changes a locked note." },
      { name: "Undo in Tracker", text: "Pressing undo and redo quickly now keeps the steps in order." },
      { name: "Reminders and widgets", text: "One reminder that can't show no longer stops the next, and two quick taps on a widget both count." },
    ],
  },
  {
    version: "1.5",
    date: "2026-12-30",
    summary: "Notes can do much more, Dash has a new icon, and what you type is safe if the app closes.",
    changes: [
      { name: "Color in notes", text: "Color or highlight words, and set lines apart as a note, tip, warning or something important." },
      { name: "Tasks in notes", text: "Type /task to put a task in a note. It is the same task as in Tasks, and you can change all of it there." },
      { name: "Fold and find", text: "Fold away the parts you aren't reading, and find words in a long note. The heading you are under stays at the top." },
      { name: "Lock a note", text: "Lock one to read it without changing it by accident." },
      { name: "Mentioned, not linked", text: "See which notes name this one, and link them with one press." },
      { name: "Clearer menus", text: "Menus for lines, tables and queries now name what they do, and a query's filters are small chips." },
      { name: "Nothing lost", text: "Text you were typing is saved when you leave the app, even if your phone closes it." },
      { name: "A new look", text: "A new icon, the same colors in Tracker as in the widgets, and calmer animations." },
    ],
  },
  {
    version: "1.4",
    date: "2026-12-29",
    summary: "Take back a slip in Tracker, fill in a year of sleep at once, and open Notes without the jump.",
    changes: [
      { name: "Undo and redo in Tracker", text: "Painted the wrong hours or picked the wrong mood? Take it back, one stroke at a time." },
      { name: "Fill a year with sleep", text: "Pick your usual hours once, and Dash adds them to every day of the year. Hours you already tracked stay." },
      { name: "Steadier Notes", text: "The list and each note now appear in one go, with nothing sliding about as they open." },
      { name: "Simpler properties", text: "See what each property is for and how many notes use it, and press one to change it." },
      { name: "What's new", text: "This list, in Settings." },
    ],
  },
  {
    version: "1.3",
    date: "2026-12-29",
    summary: "Dash feels livelier, looks back at your past years, and shares with your other apps.",
    changes: [
      { name: "On this day", text: "A day's page shows what you wrote, felt and marked on the same date in earlier years." },
      { name: "Search your journal", text: "Search finds what you wrote on any day." },
      { name: "Quote of the day", text: "Get one of your saved quotes each day. Turn it on in Settings, under Reminders." },
      { name: "Shortcuts", text: "Press and hold the Dash icon for New task, New note, Capture and Track time." },
      { name: "Sharing", text: "Send pictures to a note, and send notes, quotes and bookmarks to other apps." },
      { name: "Copy a note", text: "As text, Markdown or an image." },
      { name: "More life", text: "Screens slide and fade as you move, ticks draw themselves, moods have faces and stars pop." },
      { name: "Smoother", text: "Week view scrolls without stutter, and screens you have opened come back at once." },
    ],
  },
  {
    version: "1.2",
    date: "2026-12-28",
    summary: "Tracker is easier to use on a phone, and the keyboard no longer hides what you type.",
    changes: [
      { name: "Tracker", text: "Every hour has its number, dates and activities stay in view, and a sideways swipe changes the week." },
      { name: "Keyboard", text: "The floating buttons step aside while you type, and your text stays above the keyboard." },
      { name: "Logs", text: "See or copy what Dash did, for when something goes wrong. Turn them on in Settings." },
      { name: "Vibration", text: "A short buzz when you tick a task, paint an hour or move something to the trash." },
    ],
  },
  {
    version: "1.1",
    date: "2026-12-27",
    summary: "Dash works while it is closed, and takes links and text from other apps.",
    changes: [
      { name: "Reminders", text: "Tasks due today, and a nudge to log your time. Turn them on in Settings." },
      { name: "Works while closed", text: "Dash syncs about every hour, and the daily backup no longer waits for you to open it." },
      { name: "Share to Dash", text: "Keep a link or text from any app as a bookmark, task, note or quote." },
      { name: "Faster widgets", text: "They follow your changes almost at once." },
      { name: "New version notice", text: "Dash looks once a day for a newer version." },
      { name: "Fixed", text: "You could be signed out of sync if Android closed Dash soon after you left it." },
    ],
  },
  {
    version: "1.0",
    date: "2026-12-27",
    summary: "The first release: tasks, time, notes, quotes, bookmarks and events, all kept on your phone.",
    changes: [
      { name: "No account needed", text: "Everything stays on your phone unless you choose otherwise." },
      { name: "Widgets", text: "Today's tasks, your day, mood, quote of the day and quick add." },
      { name: "Backup", text: "To your phone, Google Drive or anywhere Android can save, once or daily." },
      { name: "Sync", text: "Through your own Supabase and PowerSync projects, if you want it." },
    ],
  },
];
