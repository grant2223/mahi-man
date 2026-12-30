import { Capacitor } from "@capacitor/core";
import { BiometryType, NativeBiometric } from "@capgo/capacitor-native-biometric";
import { sb } from "./supabase";

/* Sign in with Face ID (or Touch ID / fingerprint), in Mahi Man and Mahi Man for Business (Grant, 30 Dec).
   After any sign-in (password, emailed code or Apple) they're asked once: "Use Face ID next time?". If yes, the phone keeps
   the sign-in key in its own secure store (iOS Keychain, Android Keystore) behind Face ID, and the key stays fresh as the
   app renews it. Signing out then only signs out this phone, so next time one look signs them back in.
   Nothing leaves the phone, and Mahi Man never sees the face. */
const SERVER = "app.mahiman.signin";
const FLAG = "mm-faceid";
const ASKED = "mm-faceid-asked";

export type Bio = { ok: boolean; name: string };
export async function bioInfo(): Promise<Bio> {
  if (!Capacitor.isNativePlatform()) return { ok: false, name: "" };
  try {
    const r = await NativeBiometric.isAvailable();
    if (!r.isAvailable) return { ok: false, name: "" };
    const name = r.biometryType === BiometryType.FACE_ID ? "Face ID" : r.biometryType === BiometryType.TOUCH_ID ? "Touch ID"
      : r.biometryType === BiometryType.FACE_AUTHENTICATION ? "face unlock" : "fingerprint";
    return { ok: true, name };
  } catch { return { ok: false, name: "" }; }
}

const ls = (k: string, v?: string | null) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
export const bioSaved = () => ls(FLAG) === "1";
export const bioAsked = () => ls(ASKED) === "1";
export const bioSetAsked = () => { ls(ASKED, "1"); };

async function store(email: string, token: string) {
  await NativeBiometric.setCredentials({ server: SERVER, username: email, password: token });
}

// Turn it on with the session they have now.
export async function bioOn() {
  const { data } = await sb.auth.getSession();
  const s = data.session;
  if (!s) return false;
  try { await store(s.user.email ?? "", s.refresh_token); ls(FLAG, "1"); bioSetAsked(); return true; } catch { return false; }
}

export async function bioOff() {
  try { await NativeBiometric.deleteCredentials({ server: SERVER }); } catch { /* nothing saved */ }
  ls(FLAG, null);
}

// One look, then signed in. "cancel" when they back out, "gone" when the saved sign-in no longer works.
export async function bioSignIn(name: string): Promise<"ok" | "cancel" | "gone"> {
  try {
    await NativeBiometric.verifyIdentity({ reason: "Sign in to Mahi Man", title: "Sign in", subtitle: `Use ${name}`, negativeButtonText: "Cancel" });
  } catch { return "cancel"; }
  try {
    const c = await NativeBiometric.getCredentials({ server: SERVER });
    const { error } = await sb.auth.refreshSession({ refresh_token: c.password });
    if (error) { await bioOff(); return "gone"; }
    return "ok";
  } catch { await bioOff(); return "gone"; }
}

// Keep the saved key fresh as the app renews it, so it still works next time.
export function startFaceId() {
  if (!Capacitor.isNativePlatform()) return;
  sb.auth.onAuthStateChange((e, s) => {
    if (bioSaved() && s && (e === "TOKEN_REFRESHED" || e === "SIGNED_IN")) store(s.user.email ?? "", s.refresh_token).catch(() => {});
  });
}

// Sign out: with Face ID on, only this phone signs out, so Face ID can sign them back in.
export const signOutScope = (): "local" | "global" => (bioSaved() ? "local" : "global");
