import { registerPlugin } from "@capacitor/core";

import { db } from "@/lib/powersync/db";
import { logger } from "@/lib/shared/logger";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

const DashWidget = registerPlugin<{ refresh(): Promise<void> }>("DashWidget");

/** Redraws the home-screen widget when a task changes. Android only. */
export function watchTasksForWidget(): void {
  if (!IS_ANDROID_BUILD) return;
  const refresh = () => void DashWidget.refresh().catch((e) => logger.warn("Widget refresh failed", e));
  refresh();
  db.onChangeWithCallback({ onChange: refresh }, { tables: ["tasks"], throttleMs: 500 });
}
