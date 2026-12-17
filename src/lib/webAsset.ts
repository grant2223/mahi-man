import { Capacitor } from "@capacitor/core";

// Pictures used only on the website's sales pages (public/site, public/apps, public/how) are left out of the phone
// apps to keep the download small (scripts/trim-native.mjs). If one of those pages opens inside the app (Android's
// For business, For tradies), its pictures load from mahiman.app instead.
export const web = (p: string) => (Capacitor.isNativePlatform() ? `https://mahiman.app${p}` : p);
