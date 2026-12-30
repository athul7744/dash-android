# Folders and locked notes

Replaces `plans/notes-folders.md` in the Dash repo, checked against the code as of version 1.4.

## 1. Folders

Kept from the old plan: a `folders` table (`name`, `color`, `parent_id`, `sort_rank`), an indexed `pages.folder_id`, one folder per note, `?folder=<id>` and `?folder=unfiled` in the address. Deleting a folder moves its subfolders up to where it was and leaves its notes unfiled; it never deletes notes.

Folders nest at most 5 levels; a top-level folder is level 1. Creating or moving one past that is refused, and says why; a move counts the deepest folder inside the one moved. The limit is one constant in the app (`MAX_FOLDER_LEVELS`), not a database rule. Two devices moving folders offline can still pass it: those folders show as normal, and only adding more depth is refused.

An open folder lists its subfolders, then only the notes directly in it. The count beside a folder includes the notes further in.

What changed:

| Old plan | Now |
| --- | --- |
| `NotesNavigationRail` | `NotesPagesPanel`: a Folders group above Tags |
| `NotesDetailsRail` | A folder chip in `NoteHead`, and "Move to folder" in the note's menu |
| Breadcrumb under the search field | A folder row in `NotesListBar`: the path, then the folders inside |
| Foreign keys tidy up on delete | The app does it too, in one transaction: with no server there are no foreign keys |
| `ManageFoldersDialog` over the named-color dialog | A folder editor sheet like `TagEditor` (name, color, parent, delete), as the shared dialog can't show a tree |

Also needed, and not in the old plan:

- `SYNCED_TABLES`, `planMerge`, `PUT_TABLE_ORDER`, `DELETE_TABLE_ORDER` and `PARENTS` learn the new tables, so backup, restore and the cloud switch carry them. `folders` goes before `pages`.
- Two devices can each move a folder into the other, which makes a loop. The tree builder shows such folders at the top level rather than losing them.
- A server without the new tables would hold up every upload. With sync on, the app asks the server first and says what to run.

## 2. Locked notes

The encryption, the keys, the unlocking and the fingerprint prompt live in `lib/encryption`, which knows nothing about notes. Notes code calls them. Journal entries, tasks, bookmarks, events and backup files could use them later; only locked notes are built.

### Keys

- One password for all locked notes.
- One random 256-bit key encrypts them with AES-GCM: a fresh nonce for each write, with the item's type and id bound in, so text can't be moved between notes.
- The password never encrypts a note. Argon2id turns it into a key that wraps the first one. Changing the password only wraps it again.
- Two devices that each lock a note before their first sync make a key each. Both keep working, each with its own password.
- On the phone, an Android Keystore key that needs a class 3 biometric for each use wraps it too. That copy stays on the phone. No strong biometric, or changed fingerprints: password only.

### Storage

- `encryption_keys`: `purpose` (`notes`), the wrapped key, its salt and settings.
- `encrypted_items`: `item_type`, `item_id`, `key_id`, `version` (the format), `data`. `item_id` has no foreign key, so the app deletes the rows when the item is deleted for good.
- `pages.properties.encrypted = true` marks the page. (`locked` was taken: Dash 1.5 stores a read-only note so.) Its `blocks` and `edges` rows go.
- Each save adds a new `encrypted_items` row and deletes the one it was based on. Two devices editing at once then leave two rows, and both texts are shown on the next unlock, so neither is lost.
- Each save encrypts and uploads the whole note, so saves wait for a pause in typing, as other notes do.
- If the server refuses an encrypted row, uploading stops until that is put right: the deletes behind it would remove the plain text it replaces.

### What stays visible

| Visible | Encrypted |
| --- | --- |
| Title, icon, tags, folder, favorite, dates, events logged against it, links from other notes to it | Text, checkboxes, queries, summary, custom properties, banner, links from it to others, images and files with their names |

### Where plain text could be left

| Place | What happens |
| --- | --- |
| `blocks`, `edges`, `attachments` | Deleted in the locking transaction |
| Upload queue, set-aside uploads | Entries for this note removed or emptied |
| Search index | Only the title and tags are indexed again |
| Free pages of the database file | Overwritten (`secure_delete`, then `VACUUM`) |
| The same two places on your other devices, and PowerSync's downloaded copies | Cleared the same way once the deletes have synced |
| Files | Encrypted under new ids; the old bytes are deleted |
| Graph, linked from, peek, query blocks, previews | They read the rows above, so they have nothing to show |
| Widgets | They never read notes |
| App switcher | `FLAG_SECURE` while a locked note is open |
| Supabase | The rows are deleted on the next sync. The project's own backups may keep them for some days |
| Backups made earlier | They still hold the plain note. The dialog says so |

### Locking again

When you leave the note, after 5 minutes without a touch, and on the phone as soon as Dash goes to the background (except for a file picker Dash opened). Unsaved edits are encrypted first.

### Other versions of Dash

An older one shows the title and an empty note, and can't harm the encrypted text. Anything typed there is added to the note at the next unlock.

The Dash web app will get this with the password only.

## 3. Speed

`node scripts/note-speed.mjs` (from `web/`) times these on 20,000 made-up notes, 177 MB, in a throwaway database. These are desktop numbers with native SQLite; the phone still has to be measured.

| | Median |
| --- | --- |
| Open a folder (it uses its index) | 0.6 ms |
| Folder counts and tree | 45 ms |
| Unlock with the password | 211 ms |
| Save a 2 KB note / a 1 MB note, in the web app's SQLite | 1 ms / 81 ms |
| Read a 2 KB note / a 1 MB note, the same | 0.4 ms / 67 ms |
| Clear the search index after locking | 236 ms |
| `VACUUM`, once for each lock | 1.6 s |
