import type { CapacitorConfig } from "@capacitor/cli";

// Two apps from one codebase (docs/two-apps.md). CAP_APP=business points Capacitor at Mahi Man for Business:
// its own app id, name, web build (dist-business) and native projects in apps/business. Without it, Mahi Man.
const biz = process.env.CAP_APP === "business";

const config: CapacitorConfig = {
  appId: biz ? "com.mahiman.business" : "com.mahiman.app",
  appName: biz ? "Mahi Man for Business" : "Mahi Man",
  webDir: biz ? "dist-business" : "dist",
  backgroundColor: biz ? "#101828" : "#0B6B4F",
  ios: {
    ...(biz ? { path: "apps/business/ios" } : {}),
    contentInset: "never",
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    ...(biz ? { path: "apps/business/android" } : {}),
    // Keeps trip location updates flowing while the worker drives with Maps in front (background-geolocation plugin).
    useLegacyBridge: true,
  },
  plugins: {
    // The app shrinks above the keyboard instead of sliding under the status bar.
    Keyboard: { resize: "native", resizeOnFullScreen: true },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
