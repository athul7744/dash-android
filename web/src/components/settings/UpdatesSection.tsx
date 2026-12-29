"use client";

import { useEffect, useState } from "react";
import { BellRing, Download, RefreshCw, Sparkles } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { Switch } from "@/components/ui/switch";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { LATEST_RELEASE_URL } from "@/lib/shared/links";
import { logger } from "@/lib/shared/logger";
import { installedVersion, newerRelease, RELEASE_NOTICE_KEY } from "@/lib/shared/releases";

import { ROW, RowAction, Rows, RowText, SettingsSection } from "./rows";
import { VersionHistoryDialog } from "./VersionHistoryDialog";

const CHOICES = [{ value: "on" }, { value: "off" }] as const;

/** Android only: new versions come from GitHub, since no store brings them. */
export function UpdatesSection() {
  const [notice, setNotice] = useStoredChoice(RELEASE_NOTICE_KEY, CHOICES, "on");
  const [version, setVersion] = useState("");
  const [newer, setNewer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let active = true;
    installedVersion().then((now) => active && setVersion(now)).catch((error) => logger.warn("Reading the version failed:", error));
    return () => {
      active = false;
    };
  }, []);

  const check = async () => {
    setBusy(true);
    try {
      const found = await newerRelease();
      setNewer(found);
      if (!found) toast({ message: "You have the newest version." });
    } catch (error) {
      logger.warn("Looking for a new version failed:", error);
      toast({ kind: "failed", message: "Couldn't reach GitHub. Try again later." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection title="Updates">
      <Rows>
        <div className={ROW}>
          <RowText icon={BellRing} label="Tell me about new versions" hint="Dash asks GitHub once a day." />
          <Switch aria-label="Tell me about new versions" checked={notice === "on"} onCheckedChange={(on) => setNotice(on ? "on" : "off")} />
        </div>
        {newer ? (
          <RowAction icon={Download} label={`Get Dash ${newer}`} hint="Install it over this one. Your data stays." onClick={() => window.open(LATEST_RELEASE_URL, "_blank", "noopener")} />
        ) : (
          <RowAction icon={RefreshCw} busy={busy} label={busy ? "Checking…" : "Check for updates"} hint={version ? `You have ${version}.` : undefined} onClick={() => void check()} />
        )}
        <RowAction icon={Sparkles} label="What's new" hint="What each version brought." onClick={() => setIsHistoryOpen(true)} />
      </Rows>
      <VersionHistoryDialog open={isHistoryOpen} onOpenChange={setIsHistoryOpen} version={version} />
    </SettingsSection>
  );
}
