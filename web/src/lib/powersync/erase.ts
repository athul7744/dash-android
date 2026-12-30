import type { AbstractPowerSyncDatabase } from "@powersync/web";

import { db } from "@/lib/powersync/db";
import { logger as log } from "@/lib/shared/logger";

/** From here on, a deleted row is overwritten in the file rather than left until its space is used again. */
export async function overwriteDeleted(database: Pick<AbstractPowerSyncDatabase, "execute"> = db): Promise<void> {
  await database.execute("PRAGMA secure_delete = ON");
}

/**
 * Rewrites the database file without what was deleted from it before, and empties
 * the log beside it. False when that failed: old copies may still be in the file.
 */
export async function eraseDeleted(database: Pick<AbstractPowerSyncDatabase, "execute"> = db): Promise<boolean> {
  try {
    await database.execute("VACUUM");
    await database.execute("PRAGMA wal_checkpoint(TRUNCATE)");
    return true;
  } catch (error) {
    log.warn("Couldn't clear deleted text from the database file", error);
    return false;
  }
}
