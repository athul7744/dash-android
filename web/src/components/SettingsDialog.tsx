"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, BookOpen, ChevronRight, Cloud, Database, HardDriveUpload, Info, Palette, Smartphone, Trash2, UserRound, type LucideIcon } from "lucide-react";

import { AccountSection } from "@/components/settings/AccountSection";
import { AppearanceSections } from "@/components/settings/AppearanceSections";
import { BackupSection, useBackupHint } from "@/components/settings/BackupSection";
import { DataSections } from "@/components/settings/DataSections";
import { LogsSection } from "@/components/settings/LogsSection";
import { NotificationsSection } from "@/components/settings/NotificationsSection";
import { RejectedUploadsRow } from "@/components/settings/RejectedUploads";
import { RemindersSection } from "@/components/settings/RemindersSection";
import { ROW_ACTION, Rows, RowText } from "@/components/settings/rows";
import { StorageSection } from "@/components/settings/StorageSection";
import { UpdatesSection } from "@/components/settings/UpdatesSection";
import { WebUpdateSection } from "@/components/settings/WebUpdateSection";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { guideApp } from "@/lib/shared/destinations";
import { IS_ANDROID_BUILD } from "@/lib/shared/storage-mode";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens the Logseq importer. Omitted where no host mounts it. */
  onImportLogseq?: () => void;
}

const TITLES = {
  appearance: "Appearance",
  reminders: IS_ANDROID_BUILD ? "Reminders" : "Notifications",
  storage: "Storage",
  backup: "Backup",
  data: "Data",
  about: "About",
  account: "Account",
};
type Page = keyof typeof TITLES;

/** Settings: a short menu, and a page for each part of it. A sheet on a phone, a centered dialog on a desktop. */
export function SettingsDialog({ open, onOpenChange, onImportLogseq }: SettingsDialogProps) {
  const [{ page, from }, setPlace] = useState<{ page: Page | null; from: Page | null }>({ page: null, from: null });
  const [wasOpen, setWasOpen] = useState(open);
  // It opens on the menu. Set on opening, so the page holds still while it closes.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPlace({ page: null, from: null });
  }
  const onClose = () => onOpenChange(false);
  const back = () => setPlace({ page: null, from: page });

  return (
    <Dialog
      open={open}
      onOpenChange={(next, { reason }) => {
        // Android's Back presses Escape too.
        if (page && reason === "escape-key") back();
        else onOpenChange(next);
      }}
    >
      {/* Only the page scrolls, so the title, the handle and Close stay put. */}
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)] max-sm:min-h-[68dvh] max-sm:overflow-hidden max-sm:pb-0 sm:h-[min(85dvh,35rem)] sm:max-w-lg">
        <div className="flex items-center gap-1.5">
          {page ? (
            <Button autoFocus variant="ghost" size="icon" onClick={back} aria-label="All settings" className="-my-1.5 -ml-2.5">
              <ArrowLeft className="size-5" aria-hidden />
            </Button>
          ) : null}
          <DialogTitle>{page ? TITLES[page] : "Settings"}</DialogTitle>
          <DialogDescription className="sr-only">How Dash looks, what it reminds you of, and where your data is.</DialogDescription>
        </div>
        <div
          key={page ?? "menu"}
          style={{ "--slide-from": page ? 1 : -1 } as CSSProperties}
          className={`-mx-1 flex min-h-0 flex-col gap-6 overflow-y-auto overscroll-contain px-1 pb-1 max-sm:pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] ${page || from ? "slide-in-side" : ""}`}
        >
          {page === null ? <Menu from={from} onOpen={(next) => setPlace({ page: next, from: null })} onClose={onClose} /> : null}
          {page === "appearance" ? <AppearanceSections /> : null}
          {page === "reminders" ? IS_ANDROID_BUILD ? <RemindersSection /> : <NotificationsSection /> : null}
          {page === "storage" ? <StorageSection /> : null}
          {page === "backup" ? <BackupSection /> : null}
          {page === "data" ? <DataSections onClose={onClose} onImportLogseq={onImportLogseq} /> : null}
          {page === "about" ? <>{IS_ANDROID_BUILD ? <UpdatesSection /> : <WebUpdateSection />}<LogsSection /></> : null}
          {page === "account" ? <AccountSection onClose={onClose} /> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The way in to each page, with how things stand where that is worth knowing. `from` is the page just left. */
function Menu({ from, onOpen, onClose }: { from: Page | null; onOpen: (page: Page) => void; onClose: () => void }) {
  const mode = useStorageMode();
  const backup = useBackupHint();
  const row = (page: Page, icon: LucideIcon, hint: string) => (
    <button type="button" autoFocus={page === from} onClick={() => onOpen(page)} className={ROW_ACTION}>
      <RowText icon={icon} label={TITLES[page]} hint={hint} />
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
  const link = (href: string, icon: LucideIcon, label: string) => (
    <Link href={href} onClick={onClose} className={ROW_ACTION}>
      <RowText icon={icon} label={label} />
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );

  return (
    <div className="flex flex-col gap-3.5">
      <Rows>
        {/* Nothing unless there are some, and then first: they need an answer. */}
        <RejectedUploadsRow />
        {row("appearance", Palette, "Theme, font and motion.")}
        {row("reminders", Bell, IS_ANDROID_BUILD ? "Tasks, your time and the daily quote." : "Tracker reminders and daily task summaries.")}
      </Rows>
      <Rows>
        {IS_ANDROID_BUILD ? (
          <>
            {row("storage", mode === "cloud" ? Cloud : Smartphone, mode === "cloud" ? "Cloud sync is on." : "On this device only.")}
            {row("backup", HardDriveUpload, backup)}
          </>
        ) : null}
        {row("data", Database, "Starter set and import.")}
        {link("/trash", Trash2, "Trash")}
      </Rows>
      <Rows>
        {link(guideApp.href, BookOpen, guideApp.name)}
        {row("about", Info, "Updates and logs.")}
        {IS_ANDROID_BUILD ? null : row("account", UserRound, "Who is signed in.")}
      </Rows>
    </div>
  );
}
