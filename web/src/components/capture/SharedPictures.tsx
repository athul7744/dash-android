"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlignLeft, Check, Search } from "lucide-react";

import { CaptureSaved } from "@/components/capture/CaptureSaved";
import { FormHead } from "@/components/shell/FormHead";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { FORM_HEADLINE, FORM_ICON, FORM_INPUT, FORM_ROW, FORM_SUBMIT, PILL, PILL_OFF, PILL_ON } from "@/components/ui/form-rows";
import { Skeleton } from "@/components/ui/skeleton";
import { useAllNotePages } from "@/hooks/use-notes";
import { addPicturesToNote } from "@/lib/notes/add-pictures";
import { isLocked, parsePageProperties } from "@/lib/notes/locked/content";
import { getApp } from "@/lib/shared/apps";
import { dropSharedPictures, readSharedPictures } from "@/lib/shared/shared-pictures";
import { cn } from "@/lib/shared/utils";

const LISTED = 6;

/** Pictures shared from another app: a note, new or old, takes them. Nothing is saved until the button is pressed. */
export function SharedPictures({ shareId, title: sharedTitle, text: sharedText }: { shareId: string; title: string; text: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [files, setFiles] = useState<File[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [existing, setExisting] = useState(false);
  const [title, setTitle] = useState(sharedTitle);
  const [text, setText] = useState(sharedText);
  const [search, setSearch] = useState("");
  const [noteId, setNoteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const { pages } = useAllNotePages();

  useEffect(() => {
    let left = false;
    readSharedPictures(shareId)
      .then((read) => {
        if (left) return;
        if (read?.length) setFiles(read);
        else setProblem(read ? "Dash couldn’t read those pictures." : "Those pictures are gone. Share them again.");
      })
      .catch(() => !left && setProblem("Dash couldn’t read those pictures."));
    return () => {
      left = true;
    };
  }, [shareId]);

  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    if (!files) return;
    const urls = files.map((file) => URL.createObjectURL(file));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an address lives as long as this effect
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  const found = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return pages.filter((page) => !isLocked(parsePageProperties(page.properties)) && (page.title ?? "").toLowerCase().includes(wanted));
  }, [pages, search]);
  const chosen = existing ? pages.find((page) => page.id === noteId) : undefined;

  const leave = () => {
    dropSharedPictures(shareId);
    router.replace("/");
  };

  const save = async () => {
    if (!files || saving || (existing && !chosen)) return;
    setSaving(true);
    try {
      const id = await addPicturesToNote(chosen ? { id: chosen.id } : { title: title.trim() || (files.length > 1 ? "Pictures" : "Picture") }, files, text);
      dropSharedPictures(shareId);
      setSavedId(id);
    } catch {
      toast({ message: "Couldn't save the pictures", kind: "failed" });
    } finally {
      setSaving(false);
    }
  };

  if (savedId) return <CaptureSaved result={{ appId: "notes", itemId: savedId }} replace onDone={() => router.replace("/")} />;

  if (problem) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <p role="alert" className="font-serif text-lg text-muted-foreground">{problem}</p>
        <Button variant="outline" onClick={leave}>Done</Button>
      </div>
    );
  }

  return (
    <form
      data-app="notes"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <FormHead mark={getApp("notes").icon} inset>
        <ul aria-label="Pictures" className="flex gap-2 overflow-x-auto">
          {files
            ? previews.map((url, i) => (
                <li key={url} className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a file on this phone */}
                  <img src={url} alt={files[i]?.name ?? ""} className="h-28 w-auto max-w-52 rounded-xl object-cover" />
                </li>
              ))
            : <li><Skeleton className="h-28 w-28 rounded-xl" /></li>}
        </ul>
        {existing ? (
          <p className={cn(FORM_HEADLINE, "truncate", !chosen && "text-foreground/55")}>{chosen ? chosen.title || "Untitled note" : "Pick a note"}</p>
        ) : (
          <input value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Note title" placeholder="Note title" className={FORM_HEADLINE} />
        )}
      </FormHead>

      <div role="group" aria-label="Which note" className="flex gap-2 pt-4 pb-1">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" aria-pressed={existing === value} onClick={() => setExisting(value)} className={cn(PILL, existing === value ? PILL_ON : PILL_OFF)}>
            {value ? "A note I have" : "New note"}
          </button>
        ))}
      </div>

      <div className="py-2">
        {existing ? (
          <>
            <div className={FORM_ROW}>
              <Search className={FORM_ICON} aria-hidden />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
                aria-label="Find a note"
                placeholder="Find a note"
                className={FORM_INPUT}
              />
            </div>
            <ul aria-label="Notes">
              {found.slice(0, LISTED).map((page) => (
                <li key={page.id} className="border-t border-border">
                  <button
                    type="button"
                    aria-pressed={page.id === noteId}
                    onClick={() => setNoteId(page.id)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-left text-base outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate">{page.title || "Untitled note"}</span>
                    {page.id === noteId ? <Check className="size-4 shrink-0 text-app" aria-hidden /> : null}
                  </button>
                </li>
              ))}
            </ul>
            {found.length === 0 ? <p className="py-2 text-sm text-muted-foreground">No note by that name.</p> : null}
            {found.length > LISTED ? <p className="py-2 text-[13px] text-muted-foreground">{found.length - LISTED} more. Type to narrow.</p> : null}
          </>
        ) : null}
        <div className={cn(FORM_ROW, "items-start py-3.5 sm:py-3")}>
          <AlignLeft className={cn(FORM_ICON, "mt-[3px]")} aria-hidden />
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={2}
            aria-label="Note text"
            placeholder="Write something… (optional)"
            className="field-sizing-content max-h-[40dvh] min-w-0 flex-1 resize-none bg-transparent font-serif text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
      </div>

      <Button type="submit" disabled={!files || saving || (existing && !chosen)} className={FORM_SUBMIT}>
        {saving ? "Saving…" : "Save to Notes"}
      </Button>
      <Button type="button" variant="ghost" onClick={leave} className="mt-2 w-full text-muted-foreground max-sm:h-11">
        Cancel
      </Button>
    </form>
  );
}
