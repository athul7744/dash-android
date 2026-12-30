"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery } from "@powersync/react";

import { setScreenPrivate } from "@/lib/encryption/biometric";
import { closeSession, onBeforeClose, sessionKeys, subscribeSession, touchSession } from "@/lib/encryption/session";
import type { NoteBlockRow } from "@/hooks/use-notes";
import { keepFilesWith } from "@/lib/notes/editor/file-keeper";
import { flushAllBlockDocumentPersisters } from "@/lib/notes/editor/block-persister";
import { NOTE_KEYS, type LockedContent } from "@/lib/notes/locked/content";
import { flushLockedNotes, LockedNote, LockedNoteError, type OpenProblem } from "@/lib/notes/locked/open-note";
import type { NoteStore } from "@/lib/notes/note-store";
import { logger as log } from "@/lib/shared/logger";

/** An open locked note, in the shapes the note screen uses for any note. */
export interface OpenedNote {
  note: LockedNote;
  content: LockedContent;
  blocks: NoteBlockRow[];
  store: NoteStore;
  /** What its editor needs to encrypt the pictures put into it. */
  fileExtension: ReturnType<typeof keepFilesWith>;
}

export interface LockState {
  isLoading: boolean;
  isLocked: boolean;
  /** Null while it is locked up, or being read. */
  opened: OpenedNote | null;
  isOpening: boolean;
  problem: OpenProblem | null;
  /** How many plain blocks the page has. They are read apart from this, and can come later. */
  blockCount: number;
}

interface LockRow {
  locked: number | null;
  items: string | null;
  blocks: number;
}

// In one read: taking a lock off changes all three at once, and seeing them one by
// one would draw an empty note in between. A page with encrypted text counts as
// locked whatever it says, since an older Dash can write its properties back.
const LOCK_QUERY = `SELECT json_extract(p.properties, '$.encrypted') AS locked,
  (SELECT group_concat(id) FROM encrypted_items WHERE item_type = 'note' AND item_id = p.id) AS items,
  (SELECT count(*) FROM blocks WHERE page_id = p.id) AS blocks
FROM pages p WHERE p.id = ?`;

/** The note on screen, to tell going to another note from React mounting this one again. */
let onScreen: { pageId: string } | null = null;

export function useLockedNote(pageId: string): LockState {
  const { data = [], isLoading } = useQuery<LockRow>(LOCK_QUERY, [pageId]);
  const row = data[0];
  const items = row?.items ?? "";
  const isLocked = Boolean(row?.locked) || items !== "";
  const keys = useSyncExternalStore(subscribeSession, () => sessionKeys(NOTE_KEYS), () => null);

  const [result, setResult] = useState<{ keys: ReadonlyMap<string, CryptoKey>; note: LockedNote | null; problem: OpenProblem | null } | null>(null);
  const current = result && result.keys === keys ? result : null;
  // One that couldn't be read is tried again when its rows change.
  const attempt = current?.problem ? items : "";

  useEffect(() => {
    if (!isLocked || !keys) return;
    let left = false;
    let opened: LockedNote | null = null;
    LockedNote.open(pageId, keys).then(
      (note) => {
        if (left) return note.close();
        opened = note;
        setResult({ keys, note, problem: null });
      },
      (error: unknown) => {
        if (!(error instanceof LockedNoteError)) log.error("A locked note couldn't be opened", error);
        if (!left) setResult({ keys, note: null, problem: error instanceof LockedNoteError ? error.problem : "damaged" });
      },
    );
    return () => {
      left = true;
      const note = opened;
      if (note) void note.flush().catch(() => {}).finally(() => note.close());
    };
  }, [pageId, isLocked, keys, attempt]);

  const note = isLocked && current?.note?.pageId === pageId ? current.note : null;
  useEffect(() => {
    if (note && items) note.sync(items.split(","));
  }, [note, items]);

  // Leaving the note locks it again.
  useEffect(() => {
    const visit = { pageId };
    onScreen = visit;
    return () => {
      setTimeout(() => {
        if (onScreen === visit) onScreen = null;
        if (onScreen?.pageId !== pageId) void closeSession(NOTE_KEYS);
      }, 0);
    };
  }, [pageId]);

  const isOpen = note !== null;
  useEffect(() => {
    if (!isOpen) return;
    const stopSaving = onBeforeClose(NOTE_KEYS, async () => {
      await flushAllBlockDocumentPersisters();
      await flushLockedNotes();
    });
    const events = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const event of events) window.addEventListener(event, touchSession, { capture: true, passive: true });
    void setScreenPrivate(true).catch((error) => log.warn("The screen couldn't be kept private", error));
    return () => {
      stopSaving();
      for (const event of events) window.removeEventListener(event, touchSession, { capture: true });
      void setScreenPrivate(false).catch(() => {});
    };
  }, [isOpen]);

  const content = useSyncExternalStore(note?.subscribe ?? never, note?.getContent ?? none, none);
  const blocks = useMemo<NoteBlockRow[]>(
    () => [...(content?.blocks ?? [])].sort((a, b) => (a.sort_rank < b.sort_rank ? -1 : 1)).map((block) => ({ ...block, user_id: null, page_id: pageId, updated_at: null, deleted_at: null })),
    [content?.blocks, pageId],
  );
  const tools = useMemo(() => note && toolsOf(note), [note]);
  // The same object until something changes: the screen reports it upwards when it does,
  // and a new one on each render would have the two render each other for ever.
  const opened = useMemo(() => (note && content && tools ? { note, content, blocks, ...tools } : null), [note, content, blocks, tools]);

  return {
    isLoading,
    isLocked,
    opened,
    isOpening: isLocked && keys !== null && !current,
    problem: isLocked ? (current?.problem ?? null) : null,
    blockCount: row?.blocks ?? 0,
  };
}

const never = () => () => {};
const none = () => null;

function toolsOf(note: LockedNote): Pick<OpenedNote, "store" | "fileExtension"> {
  return {
    store: {
      setProperties: (_, changes) => note.setProperties(changes),
      setCustomValue: (_, definitionId, value) => note.setCustomValue(definitionId, value),
      attach: async (_, file, opts) => {
        const stored = await note.storeFile(file, opts, false);
        await note.recordFile(stored);
        return stored;
      },
      deleteFile: note.deleteFile,
    },
    fileExtension: keepFilesWith({
      store: (file, _blockId, opts) => note.storeFile(file, opts, true),
      record: note.recordFile,
      discard: note.discardFile,
      tidies: true,
    }),
  };
}
