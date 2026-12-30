import { Capacitor } from "@capacitor/core";
import { isBizApp } from "./app";
import { rpc, sb } from "./supabase";

/* Which screens people open (Grant, 30 Dec), so designs come from what workers and customers really use.
   Only the screen's name, the side (w = worker, c = customer) and the time. Never anything typed, never an id or a place.
   Views are held and sent together every 15 seconds, when 20 build up, or when the app goes to the background. */
type V = { s: string; side?: "w" | "c"; t: string };
let q: V[] = [];
let last = "";
let timer: number | undefined;

// "/job/6f1c…/chat?x=1" -> "job/id/chat". Ids and numbers never leave the phone.
export function screenName(path: string) {
  const p = path.split(/[?#]/)[0].toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "id")
    .replace(/\/\d+(?=\/|$)/g, "/id")
    .replace(/[^a-z0-9/_-]/g, "")
    .replace(/^\/+|\/+$/g, "");
  if (!p) return "home";
  if (p === "settings") return "profile";
  if (p === "work") return "do-work";
  return p.slice(0, 60);
}

async function flush() {
  window.clearTimeout(timer); timer = undefined;
  if (!q.length) return;
  const { data } = await sb.auth.getSession();
  if (!data.session) { q = []; return; }
  const batch = q.splice(0, 50);
  rpc("screen_view", { p_views: batch, p_app: isBizApp ? "business" : "mahi-man", p_platform: Capacitor.getPlatform() }).catch(() => {});
}

export function track(screen: string, side?: "w" | "c") {
  const s = screenName(screen.startsWith("/") ? screen : `/${screen}`);
  const key = `${s}|${side ?? ""}`;
  if (key === last) return; // the same screen again (a re-render) isn't a new view
  last = key;
  q.push({ s, side, t: new Date().toISOString() });
  if (q.length >= 20) flush();
  else if (!timer) timer = window.setTimeout(flush, 15000);
}

export function startScreens() {
  const side = (p: string) => (p.startsWith("/work") ? "w" : undefined);
  const on = () => { const p = location.pathname; if (p !== "/settings") track(p, side(p)); };
  on();
  window.addEventListener("popstate", on);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  if (Capacitor.isNativePlatform()) import("@capacitor/app").then(({ App }) => App.addListener("appStateChange", ({ isActive }) => { if (!isActive) flush(); else last = ""; }));
}
