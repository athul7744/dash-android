import { LexoRank } from "lexorank";
import { v4 as uuidv4 } from "uuid";

import { createNoteBlocks, createUniqueNotePage } from "@/lib/notes/notes";
import { createNoteDocumentFromText } from "@/lib/notes/notes-content";
import { db } from "@/lib/powersync/db";
import { discardStoredBytes, insertAttachmentRow, storeFileBytes, type StoredBytes } from "@/lib/storage/attachments";

async function isLockedPage(pageId: string): Promise<boolean> {
  const row = await db.getOptional<{ locked: number | null }>("SELECT json_extract(properties, '$.locked') AS locked FROM pages WHERE id = ?", [pageId]);
  return Boolean(row?.locked);
}

/** The rank after a note's last top-level block. */
async function endRank(pageId: string): Promise<LexoRank> {
  const last = await db.getOptional<{ sort_rank: string }>(
    "SELECT sort_rank FROM blocks WHERE page_id = ? AND parent_block_id IS NULL ORDER BY sort_rank DESC LIMIT 1",
    [pageId],
  );
  try {
    return last?.sort_rank ? LexoRank.parse(last.sort_rank).genNext() : LexoRank.middle();
  } catch {
    return LexoRank.middle();
  }
}

/**
 * Puts words, then pictures, at the end of a note that no editor has open. A
 * string names a new note. Returns the note's id.
 *
 * The order is `insertImageFiles`' own: bytes, then blocks, then each file's row,
 * because the server refuses a file whose block it hasn't seen.
 */
export async function addPicturesToNote(note: { id: string } | { title: string }, files: readonly File[], text: string): Promise<string> {
  const stored: { blockId: string; bytes: StoredBytes }[] = [];
  try {
    for (const file of files) {
      const blockId = uuidv4();
      stored.push({ blockId, bytes: await storeFileBytes(file, { blockId }) });
    }
    // Checked here too: these would be stored as they are, in a note that promises otherwise.
    if ("id" in note && (await isLockedPage(note.id))) throw new Error("That note is locked");
    const pageId = "id" in note ? note.id : await createUniqueNotePage(note.title);
    let rank = await endRank(pageId);
    const blocks = [
      ...(text.trim() ? [{ id: uuidv4(), content: createNoteDocumentFromText(text.trim()) }] : []),
      ...stored.map(({ blockId, bytes }) => ({ id: blockId, content: { type: "doc", content: [{ type: "image", attrs: { attachmentId: bytes.id } }] } })),
    ].map((block) => {
      const placed = { ...block, pageId, type: "text", sortRank: rank.format() };
      rank = rank.genNext();
      return placed;
    });
    await createNoteBlocks(blocks);
    for (const { bytes } of stored) await insertAttachmentRow(bytes);
    return pageId;
  } catch (error) {
    await Promise.all(stored.map(({ bytes }) => discardStoredBytes(bytes)));
    throw error;
  }
}
