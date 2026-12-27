"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, Settings2, Smartphone } from "lucide-react";

import { useStorageMode } from "@/hooks/use-storage-mode";
import { serverHost } from "@/lib/shared/server-config";
import { createClient } from "@/lib/supabase/client";

import { CloudSwitchDialog } from "./CloudSwitchDialog";
import { ROW, RowAction, Rows, RowText, SettingsSection } from "./rows";
import { StopSyncDialog } from "./StopSyncDialog";

/** Android only: where the data is, and the way to the other place. */
export function StorageSection() {
  const mode = useStorageMode();
  const [starting, setStarting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [stopping, setStopping] = useState(false);
  // Undefined while asking, null when signed out.
  const [email, setEmail] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void createClient().auth.getSession().then(({ data }) => {
      if (active) setEmail(data.session?.user.email ?? null);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <SettingsSection title="Storage">
      <Rows>
        {mode === "offline" ? (
          <>
            <div className={ROW}><RowText icon={Smartphone} label="On this device only" hint="Uninstalling Dash deletes everything." /></div>
            <RowAction icon={Cloud} label="Set up cloud sync" hint="Optional. Uses your own Supabase and PowerSync." onClick={() => setStarting(true)} />
          </>
        ) : (
          <>
            <div className={ROW}><RowText icon={Cloud} label="Cloud sync is on" hint={email === null ? "Signed out, so nothing syncs." : email ? `${email}, ${serverHost()}` : undefined} /></div>
            {email === null ? <RowAction icon={Cloud} label="Sign in again" onClick={() => setStarting(true)} /> : null}
            <RowAction icon={Settings2} label="Edit cloud sync" hint="Change the server, key, PowerSync or account." onClick={() => setEditing(true)} />
            <RowAction icon={CloudOff} label="Turn off cloud sync" hint="Keeps everything on this device." onClick={() => setStopping(true)} />
          </>
        )}
      </Rows>
      <CloudSwitchDialog open={starting || editing} editing={editing} onOpenChange={(open) => { setStarting(open && !editing); setEditing(open && editing); }} />
      <StopSyncDialog open={stopping} onOpenChange={setStopping} />
    </SettingsSection>
  );
}
