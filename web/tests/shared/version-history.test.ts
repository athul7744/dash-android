/// <reference types="vitest/globals" />

/** The versions listed in Settings: every release has its notes, in order. */
import { readFileSync } from "node:fs";
import path from "node:path";

vi.mock("@/lib/shared/widget", () => ({ DashWidget: {} }));

import { isNewer } from "@/lib/shared/releases";
import { VERSION_HISTORY } from "@/lib/shared/version-history";

it("has notes for the version being built", () => {
  const gradle = readFileSync(path.resolve(__dirname, "../../../android/app/build.gradle"), "utf8");
  const building = /versionName\s*=?\s*"([^"]+)"/.exec(gradle)?.[1];
  expect(VERSION_HISTORY.map((notes) => notes.version)).toContain(building);
});

it("goes from the newest to the first", () => {
  VERSION_HISTORY.slice(1).forEach((notes, i) => {
    expect(isNewer(VERSION_HISTORY[i].version, notes.version)).toBe(true);
    expect(VERSION_HISTORY[i].date >= notes.date).toBe(true);
  });
});
