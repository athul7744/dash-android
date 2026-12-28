"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";

import { CaptureTriage } from "@/components/capture/CaptureTriage";
import { SharedPictures } from "@/components/capture/SharedPictures";
import { readIncomingSharePayload } from "@/lib/shared/share";

export default function SharePage() {
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const payload = useMemo(() => readIncomingSharePayload(searchParams), [searchParams]);

  return (
    <div data-app="home" className="min-h-full bg-background px-4 pt-[calc(env(safe-area-inset-top,0px)+2.5rem)] pb-10 sm:px-6 sm:py-14">
      <div className="mx-auto flex max-w-xl flex-col gap-5">
        <header className="space-y-2">
          <h1 className="app-dot font-heading text-[34px] leading-none font-bold tracking-tight text-foreground">Capture</h1>
          <p className="font-serif text-base text-muted-foreground">
            {payload.pictures ? "Pictures go into a note: a new one, or one you have." : "We\u2019ve guessed where this belongs. Change it if you like."}
          </p>
        </header>

        <section className="rounded-[18px] border border-border bg-card p-4 sm:p-6">
          {payload.pictures ? (
            <SharedPictures key={searchKey} shareId={payload.pictures} title={payload.title} text={payload.text} />
          ) : (
            <CaptureTriage key={searchKey} payload={payload} mode="page" />
          )}
        </section>
      </div>
    </div>
  );
}
