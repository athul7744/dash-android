import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.athul.dash.spike",
  appName: "Dash",
  webDir: "out",
  // The debug bridge logs every query result, which would put your data in the phone's log.
  loggingBehavior: "none",
  // The native project lives in its own folder beside this one.
  android: { path: "../dash-android/android" },
  plugins: { CapacitorSQLite: { androidIsEncryption: false } },
};

export default config;
