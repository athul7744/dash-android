"use client";

import { type FormEvent, useState } from "react";
import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ANDROID_REPO_URL, DASH_REPO_URL, SYNC_GUIDE_URL } from "@/lib/shared/links";
import { readServerInput, type ServerConfig, type ServerErrors } from "@/lib/shared/server-config";

const FIELDS: { name: keyof ServerConfig; label: string; placeholder: string; url: boolean }[] = [
  { name: "supabaseUrl", label: "Supabase project URL", placeholder: "https://your-project.supabase.co", url: true },
  { name: "publishableKey", label: "Supabase publishable key", placeholder: "sb_publishable_…", url: false },
  { name: "powersyncUrl", label: "PowerSync instance URL", placeholder: "https://your-instance.powersync.journeyapps.com", url: true },
];

const LINKS = [
  { label: "How to set up sync", href: SYNC_GUIDE_URL },
  { label: "Dash for the web", href: DASH_REPO_URL },
  { label: "Dash for Android", href: ANDROID_REPO_URL },
];

/** Where to sync. Dash has no server of its own, so the user brings theirs. */
export function ServerForm({ server, editing, onNext, onOtherAccount }: { server: ServerConfig | null; editing?: boolean; onNext: (server: ServerConfig) => void; onOtherAccount?: () => void }) {
  const [input, setInput] = useState<ServerConfig>(() => server ?? { supabaseUrl: "", publishableKey: "", powersyncUrl: "" });
  const [errors, setErrors] = useState<ServerErrors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = readServerInput(input);
    if ("errors" in result) return setErrors(result.errors);
    onNext(result.config);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <DialogDescription>
        {editing
          ? "Nothing changes until Dash has checked the new details and you agree."
          : "Dash works fully without sync. To use it on more than one device, connect your own Supabase and PowerSync projects. The guide shows how to make them."}
      </DialogDescription>
      <ul className="flex flex-wrap gap-x-4">
        {LINKS.map(({ label, href }) => (
          <li key={href}>
            <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-app underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              {label}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      {FIELDS.map(({ name, label, placeholder, url }) => (
        <label key={name} className="flex flex-col gap-1.5 text-sm">
          <span className="px-1">{label}</span>
          <Input
            type="text"
            inputMode={url ? "url" : "text"}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={placeholder}
            value={input[name]}
            aria-invalid={errors[name] ? true : undefined}
            aria-describedby={errors[name] ? `${name}-error` : undefined}
            onChange={(event) => {
              setInput({ ...input, [name]: event.target.value });
              setErrors({ ...errors, [name]: undefined });
            }}
          />
          {errors[name] ? <span id={`${name}-error`} role="alert" className="px-1 text-destructive">{errors[name]}</span> : null}
        </label>
      ))}
      <div className="flex justify-end gap-2">
        {onOtherAccount ? <Button type="button" variant="ghost" onClick={onOtherAccount}>Use another account</Button> : null}
        <Button type="submit">{editing ? "Check" : "Next"}</Button>
      </div>
    </form>
  );
}
