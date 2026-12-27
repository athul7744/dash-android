import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  preview: vi.fn(),
  apply: vi.fn(async () => {}),
  signIn: vi.fn(async () => ({ data: { user: { id: "u", email: "me@example.com" }, session: { access_token: "t" } }, error: null as { message: string } | null })),
  signOut: vi.fn(async () => {}),
  mode: "offline",
  session: null as unknown,
  bring: vi.fn(async () => 0),
}));
vi.mock("@/lib/cloud-switch/switch", () => ({ previewSwitch: h.preview, applySwitch: h.apply, bringFilesHere: h.bring }));
vi.mock("@/lib/shared/storage-mode", () => ({ IS_ANDROID_BUILD: true, storageMode: () => h.mode }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: h.session } }) } }),
  createTrialClient: () => ({ auth: { signInWithPassword: h.signIn, signOut: h.signOut, setSession: async () => ({ error: null }) } }),
}));

import { CloudSwitchDialog } from "@/components/settings/CloudSwitchDialog";

const summary = (extra = {}) => ({
  onDevice: 3,
  uploads: { tasks: 2, notes: 1, items: 0, journalDays: 0, hours: 0, ratings: 0, files: 0, tags: 0, activities: 0, moods: 0, properties: 0 },
  joined: { tags: [], activities: [], moods: 0, properties: [] },
  conflicts: { ratings: 0, hours: 0, items: 0 },
  sharedJournalDays: 0, renamedMoods: [], renamedNotes: [],
  ...extra,
});
const signIn = async () => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "me@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in and check" }));
};

const server = { supabaseUrl: "https://abc.supabase.co", publishableKey: "sb_publishable_x", powersyncUrl: "https://xyz.example" };
beforeEach(() => {
  vi.clearAllMocks();
  h.mode = "offline";
  h.session = null;
  localStorage.setItem("sync-server", JSON.stringify(server));
});

describe("turning on cloud sync", () => {
  it("asks for the server first, with links to the guides, and keeps it", async () => {
    localStorage.clear();
    render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "https://github.com/athul7744/dash/blob/main/SETUP.md", "https://github.com/athul7744/dash", "https://github.com/athul7744/dash-android",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getAllByRole("alert")).toHaveLength(3);
    fireEvent.change(screen.getByLabelText(/Supabase project URL/), { target: { value: "abc.supabase.co" } });
    fireEvent.change(screen.getByLabelText(/publishable key/), { target: { value: server.publishableKey } });
    fireEvent.change(screen.getByLabelText(/PowerSync/), { target: { value: server.powersyncUrl } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("abc.supabase.co")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("sync-server")!)).toEqual(server);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect((screen.getByLabelText(/Supabase project URL/) as HTMLInputElement).value).toBe(server.supabaseUrl);
  });

  it("says there are no issues when the account is empty, and waits for a yes", async () => {
    h.preview.mockResolvedValue({ kind: "merge", accountTotal: 0, summary: summary() });
    render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    expect(await screen.findByText(/No issues. Your account is empty, so everything here will upload: 2 tasks and 1 note\./)).toBeTruthy();
    expect(h.apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn on sync" }));
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ server, account: { id: "u", email: "me@example.com" } }), expect.anything(), "account"));
  });

  it("lists what merges and passes on who wins a conflict", async () => {
    h.preview.mockResolvedValue({ kind: "merge", accountTotal: 9, summary: summary({ joined: { tags: ["Travel"], activities: [], moods: 0, properties: [] }, conflicts: { ratings: 1, hours: 2, items: 4 } }) });
    render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    expect(await screen.findByText("1 tag with the same name will join: Travel.")).toBeTruthy();
    expect(screen.getByText(/1 day has a different mood, 2 hours have a different activity, 4 items differ/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Keep this device's"));
    fireEvent.click(screen.getByRole("button", { name: "Turn on sync" }));
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ server, account: { id: "u", email: "me@example.com" } }), expect.anything(), "device"));
  });

  it("reports a failed check, changes nothing, and can try again", async () => {
    h.preview.mockRejectedValueOnce(new Error("permission denied")).mockResolvedValueOnce({ kind: "merge", accountTotal: 0, summary: summary() });
    render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    expect(await screen.findByText("Nothing was changed")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("permission denied");
    expect(h.apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No issues/)).toBeTruthy();
  });

  it("gives a reason even when the server didn't", async () => {
    h.preview.mockRejectedValueOnce(new Error(""));
    render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    expect((await screen.findByRole("alert")).textContent).toMatch(/gave no reason/);
  });

  it("shows a wrong password and stays on the form", async () => {
    h.signIn.mockResolvedValueOnce({ data: { user: null as never, session: null as never }, error: { message: "Invalid login credentials" } });
    render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    expect((await screen.findByRole("alert")).textContent).toBe("Invalid login credentials");
    expect(h.preview).not.toHaveBeenCalled();
  });

  it("signs out again when backed out of, but not after switching", async () => {
    h.preview.mockResolvedValue({ kind: "merge", accountTotal: 0, summary: summary() });
    const first = render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    await screen.findByText(/No issues/);
    first.unmount();
    expect(h.signOut).toHaveBeenCalledTimes(1);

    const second = render(<CloudSwitchDialog open onOpenChange={() => {}} />);
    await signIn();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on sync" }));
    await waitFor(() => expect(h.apply).toHaveBeenCalled());
    second.unmount();
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });
});

describe("editing cloud sync", () => {
  const edit = (field: RegExp, value: string) => {
    render(<CloudSwitchDialog open editing onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText(field), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
  };
  beforeEach(() => {
    h.mode = "cloud";
    h.session = { access_token: "t", user: { id: "u", email: "me@example.com" } };
  });

  it("checks a new PowerSync address with the sign-in in use, and saves only after a yes", async () => {
    h.preview.mockResolvedValue({ kind: "same", waiting: 2, redownload: true });
    edit(/PowerSync/, "https://new.example");
    expect(await screen.findByText(/2 changes made here will upload first/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("sync-server")!)).toEqual(server);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ current: true, server: { ...server, powersyncUrl: "https://new.example" } }), expect.anything(), "account"));
    expect(h.signIn).not.toHaveBeenCalled();
  });

  it("never ends the sign-in in use when backed out of", async () => {
    h.preview.mockResolvedValue({ kind: "same", waiting: 0, redownload: false });
    edit(/publishable key/, "sb_publishable_y");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    cleanup();
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("gets the files before it leaves for another project, and says what stays", async () => {
    h.bring.mockResolvedValueOnce(1);
    h.preview.mockResolvedValue({ kind: "merge", accountTotal: 0, summary: summary(), leaving: { waiting: 3, filesLeft: 1, incomplete: false } });
    edit(/Supabase project URL/, "https://other.supabase.co");
    fireEvent.click(await screen.findByRole("button", { name: "Go on without" }));
    expect(screen.getByText("other.supabase.co")).toBeTruthy();
    await signIn();
    expect(await screen.findByText(/3 changes made here never reached it.*1 file stays there/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move and sync" })).toBeTruthy();
  });

  it("offers another account on the same project", async () => {
    render(<CloudSwitchDialog open editing onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Use another account" }));
    expect(await screen.findByLabelText("Email")).toBeTruthy();
    expect(h.bring).toHaveBeenCalled();
  });
});
