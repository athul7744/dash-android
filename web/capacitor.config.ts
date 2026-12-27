import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.athul.dash",
  appName: "Dash",
  webDir: "out",
  // The debug bridge logs every query result, which would put your data in the phone's log.
  loggingBehavior: "none",
  // The native project sits beside this folder.
  android: { path: "../android" },
  plugins: {
    CapacitorSQLite: { androidIsEncryption: false },
    // Matches the page's viewport, so the layout doesn't jump at start.
    SystemBars: { initialViewportFitValueHint: "cover" },
  },
};

export default config;
