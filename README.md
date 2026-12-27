# Dash for Android

The Android shell for [Dash](https://github.com/athul7744/dash): tasks, time tracking, notes, quotes, bookmarks and events in one app.

It works on its own. Everything stays on the phone, with no account and no server. If you want your data on more than one device, turn on cloud sync in **Settings → Storage** with your own Supabase and PowerSync projects.

## Set up sync (optional)

1. Follow sections 1 and 2 of Dash's [setup guide](https://github.com/athul7744/dash/blob/main/SETUP.md) to make the Supabase and PowerSync projects. You don't need Vercel or the push notifications section.
2. In the app, open **Settings → Storage → Set up cloud sync** and enter the Supabase project URL, the publishable key and the PowerSync instance URL. Never enter a secret key.
3. Sign in with the user you added in Supabase. The app shows what will happen to your data before it changes anything.

To change the server, key, PowerSync address or account later, use **Edit cloud sync** in the same place.

## Backup

Everything is under **Settings → Backup**:

- **Back up now** saves one zip where you choose: this phone, Google Drive or any other place Android lists.
- **Daily backup** keeps one file up to date, the first time you open Dash each day. Each backup replaces the last.
- **Restore a backup** puts one back, on this phone or a new one. It is off while cloud sync is on.

The zip isn't encrypted.

## Build

You need Bun, JDK 21 and the Android SDK (platform 36). `web/` holds Dash's web code, which the app bundles; `android/` is the native project.

```bash
cd web
bun install
bun run build:android
bunx cap sync android
cd ../android
./gradlew :app:assembleDebug
```

No addresses or keys go into the build.

## Test sync without a real account

`node scripts/fake-account.mjs` runs a stand-in account on this computer. Build with `./gradlew :app:assembleSwitchTest`, which installs beside the real app, and run `adb reverse tcp:4174 tcp:4174`. To try moving between two projects, start a second one as the script's first lines show. The script's first lines say what to enter.

## Bring in changes from Dash

`web/` is a copy of the [Dash](https://github.com/athul7744/dash) repo with the Android changes on top. To update it:

```bash
git subtree pull --prefix=web https://github.com/athul7744/dash.git main --squash
```

## License

[GPL-3.0](LICENSE)
