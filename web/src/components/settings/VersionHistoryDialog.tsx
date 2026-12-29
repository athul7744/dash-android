"use client";

import { format, parseISO } from "date-fns";
import { Sparkles } from "lucide-react";

import { FormHead } from "@/components/shell/FormHead";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FORM_TITLE } from "@/components/ui/form-rows";
import { isNewer } from "@/lib/shared/releases";
import { VERSION_HISTORY } from "@/lib/shared/version-history";

/** What each version brought, from the one on this phone back to the first. */
export function VersionHistoryDialog({ open, onOpenChange, version }: { open: boolean; onOpenChange: (open: boolean) => void; version: string }) {
  // A test build can carry notes for a version that isn't out yet.
  const history = VERSION_HISTORY.filter((notes) => !version || !isNewer(notes.version, version));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-app="tags" className="grid max-h-[88dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 sm:max-h-[80vh] sm:max-w-md">
        <FormHead mark={Sparkles} title={<DialogTitle className={FORM_TITLE}>What&rsquo;s new</DialogTitle>}>
          <p className="font-heading text-[27px] leading-[1.2] font-bold tracking-tight">{version ? `You have Dash ${version}` : "Dash, version by version"}</p>
        </FormHead>
        <ol tabIndex={0} aria-label="Versions" className="-mx-2 min-h-24 divide-y divide-border overflow-y-auto overscroll-contain px-2 outline-none">
          {history.map((notes) => (
            <li key={notes.version} className="py-5">
              <h3 className="flex items-baseline gap-2">
                <span className="font-heading text-[22px] leading-tight font-bold">{notes.version}</span>
                <time dateTime={notes.date} className="text-[13px] text-muted-foreground">{format(parseISO(notes.date), "d MMMM yyyy")}</time>
              </h3>
              <p className="mt-1.5 font-serif text-base leading-snug text-muted-foreground">{notes.summary}</p>
              <ul className="mt-3 space-y-2.5">
                {notes.changes.map((change) => (
                  <li key={change.name} className="text-[15px] leading-snug sm:text-sm">
                    <span className="block font-semibold">{change.name}</span>
                    <span className="text-muted-foreground">{change.text}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
