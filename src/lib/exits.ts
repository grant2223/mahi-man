import { Capacitor } from "@capacitor/core";
import { go } from "./router";
import { sb } from "./supabase";
import { isBizApp } from "./app";

// The phone apps never leave the app (Grant, 31 Dec): no website, no admin, no console, no web page of any kind.
// The only ways out are the phone's own: call, text, email, maps directions, the App Store or Google Play, the share sheet.
const APP_BUILD = import.meta.env.VITE_TARGET === "app" || import.meta.env.VITE_APP === "business";
export const inPhoneApp = () => APP_BUILD || Capacitor.isNativePlatform();

// Store pages and maps directions: the only web addresses an app may hand to the phone.
const PHONE_OK = /^https:\/\/(apps\.apple\.com|itunes\.apple\.com|testflight\.apple\.com|play\.google\.com|maps\.apple\.com|maps\.google\.com|(www\.)?google\.com\/maps)(\/|\?|$)/;
export const phoneMayOpen = (url: string) => /^(tel|sms|mailto):/.test(url) || PHONE_OK.test(url);

// This app's own store page (an "update the app" link), from Admin settings.
async function storePage(biz: boolean) {
  const p = Capacitor.getPlatform();
  const key = p === "ios" ? (biz ? "biz_app_store_url" : "app_store_url") : p === "android" ? (biz ? "biz_play_store_url" : "play_store_url") : null;
  if (!key) return "";
  const { data } = await sb.from("settings").select("value").eq("key", key).maybeSingle();
  return typeof data?.value === "string" ? data.value : "";
}

// Opens a link from an alert, a push or any saved text. In the apps: a Mahi Man website address becomes the app's own
// screen (admin and console addresses land on home, App.tsx), a store page or map opens on the phone, anything else
// does nothing. On the website it opens as before.
export function openLink(url: string | null | undefined) {
  if (!url) return;
  if (url.startsWith("/")) { go(url); return; }
  if (!inPhoneApp()) { if (/^https?:\/\//.test(url)) window.open(url, "_blank"); else location.href = url; return; }
  if (phoneMayOpen(url)) { if (/^https:/.test(url)) window.open(url, "_blank"); else location.href = url; return; }
  const own = url.match(/^https:\/\/(?:www\.)?mahiman\.app(\/[^#]*)?/i);
  if (!own) return;
  const path = own[1] || "/";
  if (path.split("?")[0] === "/get") {
    void storePage(isBizApp || new URLSearchParams(path.split("?")[1] ?? "").get("app") === "business").then((s) => { if (s) window.open(s, "_blank"); });
    return;
  }
  go(path);
}
