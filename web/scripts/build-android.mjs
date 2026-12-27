/**
 * Builds the static export the Android app bundles, into `out/`.
 *
 * On Windows, Next writes a page's prefetch data into nested folders
 * (`__next.tasks/__PAGE__.txt`), but the client asks for dotted names
 * (`__next.tasks.__PAGE__.txt`). The last step renames them.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

// Built for no server in particular: the user enters theirs in the app. Blank, not
// absent, or Next would fill these in from `.env.local`.
const env = {
  ...process.env,
  NEXT_PUBLIC_BUILD_TARGET: "android",
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
  NEXT_PUBLIC_POWERSYNC_URL: "",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
};
// Only the command line turns the guard on, never a setting that could be forgotten.
const demoGuard = process.argv.includes("--demo-guard");
env.NEXT_PUBLIC_DEMO_GUARD = demoGuard ? "1" : "0";

const build = spawnSync("bun", ["run", "build"], { stdio: "inherit", env });
if (build.status !== 0) process.exit(build.status ?? 1);

let renamed = 0;
function flatten(dir, target, prefix) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const name = `${prefix}.${entry.name}`;
    if (entry.isDirectory()) flatten(full, target, name);
    else {
      renameSync(full, path.join(target, name));
      renamed++;
    }
  }
}
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      flatten(full, dir, entry.name);
      rmSync(full, { recursive: true });
    } else if (entry.name !== "_next") walk(full);
  }
}
walk("out");
// The Android project reads this, and refuses to make a release from a guarded build.
writeFileSync("out/build-info.json", JSON.stringify({ demoGuard }));
console.log(`Renamed ${renamed} prefetch files. Demo guard: ${demoGuard ? "ON" : "off"}`);
