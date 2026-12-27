# Setup

## Build

You need:

- [Bun](https://bun.sh)
- JDK 21, with `JAVA_HOME` set to it
- The Android SDK with platform 36, named in `ANDROID_HOME` or in `android/local.properties` (`sdk.dir=...`)

```bash
cd web
bun install
bun run build:android
bunx cap sync android
cd ../android
./gradlew :app:assembleDebug
```

Run the first `cd web` steps again after any change in `web/`. No addresses or keys go into the build.

## Install

Turn on USB debugging on the phone, connect it, then from `android/`:

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

`-r` keeps the app's data. This is a debug build. A release build needs your own signing key, which this repo doesn't set up.

## Cloud sync (optional)

The app needs none of this to run.

1. Follow sections 1 and 2 of [Dash's setup guide](web/SETUP.md) to make the Supabase and PowerSync projects. You don't need Vercel or the push notifications section.
2. In the app, open **Settings → Storage → Set up cloud sync** and enter:

   | Field | Where to find it |
   | --- | --- |
   | Supabase project URL | Supabase → Settings → API |
   | Supabase publishable key | Supabase → Settings → API. Never the secret key |
   | PowerSync instance URL | Your PowerSync instance |

3. Sign in with the user you added in Supabase. The app shows what will happen to your data before it changes anything.

To change the server, key, PowerSync address or account later, use **Edit cloud sync** in the same place.

## Test

```bash
cd web
bun run test
bun run lint
bunx tsc --noEmit
cd ../android
./gradlew :app:testDebugUnitTest
```

### Sync without a real account

`node scripts/fake-account.mjs` runs a stand-in account on this computer. Build with `./gradlew :app:assembleSwitchTest`, which installs beside the real app, and run `adb reverse tcp:4174 tcp:4174`. The script's first lines say what to enter, and how to start a second one to try moving between two projects.

### The web export in a browser

`node scripts/preview-export.mjs web/out 4173` serves the built app at `http://localhost:4173`.

## Bring in changes from Dash

`web/` is a copy of the [Dash](https://github.com/athul7744/dash) repo with the Android changes on top. To update it:

```bash
git subtree pull --prefix=web https://github.com/athul7744/dash.git main --squash
```
