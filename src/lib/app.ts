import { Capacitor } from "@capacitor/core";
import { sb } from "./supabase";
// Which app this build is. One codebase, two apps on one backend (docs/two-apps.md):
// "mahiman" is Mahi Man (customers and casual workers); "business" is Mahi Man for Business (tradies and companies).
// Store builds set VITE_APP. On the dev server, ?app=business or ?app=mahiman switches and is remembered.
function pick(): "mahiman" | "business" {
  if (import.meta.env.VITE_APP === "business") return "business";
  if (import.meta.env.DEV) {
    try {
      const q = new URLSearchParams(location.search).get("app");
      if (q === "business" || q === "mahiman") localStorage.setItem("mm-app", q);
      return localStorage.getItem("mm-app") === "business" ? "business" : "mahiman";
    } catch { /* storage off */ }
  }
  return "mahiman";
}
export const APP = pick();
export const isBizApp = APP === "business";

// The Business app's store page for this phone, from Admin settings; empty until it is in that store.
export async function bizAppUrl() {
  const p = Capacitor.getPlatform();
  const key = p === "ios" ? "biz_app_store_url" : p === "android" ? "biz_play_store_url" : null;
  if (!key) return "";
  const { data } = await sb.from("settings").select("value").eq("key", key).maybeSingle();
  return typeof data?.value === "string" ? data.value : "";
}
export async function openBizApp() {
  // The phone app only ever opens the store page, never the website or the console.
  const url = await bizAppUrl();
  if (url) window.open(url, "_blank");
}

// Lets the stylesheet tell the two apps apart (the business app's status bar strip is dark ink, not green).
if (isBizApp && typeof document !== "undefined") document.documentElement.classList.add("biz");
