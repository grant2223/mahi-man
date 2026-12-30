import { signOutScope } from "./faceid";
import { Capacitor } from "@capacitor/core";
import { rpc, sb } from "./supabase";
import { go } from "./router";
import { APP, isBizApp } from "./app";

// Phone alerts in the iPhone and Android apps (Apple's push service and Firebase). The website never asks.
const KEY = "mm-push-token";
const platform = () => Capacitor.getPlatform() as "ios" | "android" | "web";
// Mahi Man for Business on Android has no Firebase set-up yet, so register() there would fail: alerts stay off for now.
// TODO: lift this once google-services.json for com.mahiman.business is in apps/business/android/app/.
const bizAndroidNoFirebase = () => isBizApp && platform() === "android";
export const pushSupported = () => Capacitor.isNativePlatform() && platform() !== "web" && !bizAndroidNoFirebase();

// Android shows alerts in a named channel people can see in Settings. "jobs" matches the send-push function.
async function androidChannel() {
  if (platform() !== "android") return;
  await (await plugin()).P.createChannel({ id: "jobs", name: "Jobs, offers and messages", importance: 5, visibility: 1, vibration: true }).catch(() => {});
}

type State = "granted" | "prompt" | "denied" | "unsupported";

// Wrapped in an object: returning the plugin itself from an async function makes Android look for a "then" method on it.
async function plugin() {
  return { P: (await import("@capacitor/push-notifications")).PushNotifications };
}

export async function alertsState(): Promise<State> {
  if (!pushSupported()) return "unsupported";
  const p = await (await plugin()).P.checkPermissions();
  return p.receive === "granted" ? "granted" : p.receive === "denied" ? "denied" : "prompt";
}

// Shows the phone's own permission box, then registers this phone.
export async function turnOnAlerts(): Promise<State> {
  if (!pushSupported()) return "unsupported";
  const { P } = await plugin();
  let p = await P.checkPermissions();
  if (p.receive !== "granted") p = await P.requestPermissions();
  if (p.receive === "granted") { await androidChannel(); await P.register(); return "granted"; }
  return "denied";
}

// Asked once per role ("post" for customers, "work" for workers), never again after a yes or a no.
export const askedFor = (role: "post" | "work") => { try { return localStorage.getItem(`mm-alerts-${role}`) === "1"; } catch { return true; } };
export const markAsked = (role: "post" | "work") => { try { localStorage.setItem(`mm-alerts-${role}`, "1"); } catch { /* ignore */ } };

// The installed app's version and build number (null on the website).
async function appInfo(): Promise<{ version: string | null; build: number | null }> {
  try {
    const { App } = await import("@capacitor/app");
    const i = await App.getInfo();
    return { version: i.version || null, build: Number(i.build) || null };
  } catch { return { version: null, build: null }; }
}

let started = false;
// Runs once at start-up: saves this phone against the signed-in account and opens the right screen when an alert is tapped.
export async function startPush() {
  if (started || !pushSupported()) return;
  started = true;
  const { P } = await plugin();
  await P.addListener("registration", async ({ value }) => {
    try { localStorage.setItem(KEY, value); } catch { /* ignore */ }
    const { data } = await sb.auth.getUser();
    // Each token says which app it came from (Mahi Man or Mahi Man for Business), so send-push routes alerts to the right app.
    // It also says which version it runs, so only phones behind the newest store release are told to update.
    const v = await appInfo();
    if (data.user) await sb.from("push_tokens").upsert({ token: value, user_id: data.user.id, platform: platform(), app: APP, app_version: v.version, app_build: v.build, updated_at: new Date().toISOString() }, { onConflict: "token" });
  });
  await P.addListener("pushNotificationActionPerformed", async ({ actionId, notification }) => {
    const d = (notification.data ?? {}) as { url?: string; job?: string; worker?: string; broadcast?: string };
    // A broadcast counts as opened when its alert is tapped.
    if (d.broadcast) rpc("broadcast_opened", { p_broadcast: Number(d.broadcast) }).catch(() => {});
    if (actionId === "CHOOSE" && d.job && d.worker) {
      try { await rpc("choose_offer", { p_job: d.job, p_worker: d.worker }); } catch { /* the job screen shows what happened */ }
    } else if (actionId === "CONFIRM" && d.job) {
      try { await rpc("confirm_tomorrow", { p_job: d.job }); } catch { /* the job screen shows what happened */ }
    }
    // "Can't make it" and "Ignore" open the job instead of acting straight away: both ask "Are you sure?" in the app first.
    if (d.url && d.url.startsWith("/")) go(d.url);
    else if (d.url && d.url.startsWith("https://")) window.open(d.url, "_blank");
  });
  // Already allowed: make sure this phone is registered to whoever is signed in.
  if ((await P.checkPermissions()).receive === "granted") { await androidChannel(); await P.register(); }
  sb.auth.onAuthStateChange(async (e) => {
    if (e === "SIGNED_IN" && (await P.checkPermissions()).receive === "granted") await P.register();
  });
}

// Before signing out: this phone stops getting that account's alerts.
export async function forgetThisPhone() {
  if (!pushSupported()) return;
  let t: string | null = null;
  try { t = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (t) await sb.from("push_tokens").delete().eq("token", t);
}

export async function signOut() {
  await forgetThisPhone().catch(() => {});
  await sb.auth.signOut({ scope: signOutScope() });
}
