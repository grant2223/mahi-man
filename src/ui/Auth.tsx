import { bioAsked, bioInfo, bioOff, bioOn, bioSaved, bioSetAsked, bioSignIn, type Bio } from "../lib/faceid";
import { go } from "../lib/router";
import { isBizApp } from "../lib/app";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { sb, confirmWrite, errText, isOffline, OFFLINE, plain } from "../lib/supabase";
import { Icon, Screen } from "./kit";
import { ProfileForm, QuickProfileForm, profileComplete } from "./Profile";
import type { Profile } from "../lib/supabase";

// Full-bleed sign in. Shown only when an action needs an account (so nobody signs up
// before they've seen prices), and the action carries on as soon as they're in.
// Apple on iPhone, or a 6-digit code by email. No passwords to make up.

/* App Store and Google Play reviewers can't read our email, so this one review account skips the email and its
   6-digit code is a fixed password (kept in ~/Mahi Man Android Keys, given to the stores only). */
const REVIEW = "review@mahiman.app";
// The address as typed, made ready to send: no spaces, no full stop at the end (iPhone adds one after a double space),
// lower case. Sending and checking the code both use this, so they always name the same account.
const cleanEmail = (e: string) => e.trim().replace(/\.+$/, "").toLowerCase();
const isReview = (e: string) => cleanEmail(e) === REVIEW;
const appleReady = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";

async function sha256(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function nameIfBlank(first: string, last: string) {
  const { data: u } = await sb.auth.getUser();
  if (!u.user || !first.trim() || !last.trim()) return;
  const { data: p } = await sb.from("profiles").select("first_name,last_name").eq("id", u.user.id).single();
  if (!p?.first_name?.trim() || !p?.last_name?.trim()) await confirmWrite(sb.from("profiles").update({ first_name: first.trim(), last_name: last.trim() }).eq("id", u.user.id).select("id"));
}

// Signed in: carry on if the profile is complete, otherwise fill it in first.
async function hasProfile(quick?: "customer" | "worker" | "business") {
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return false;
  const { data: p } = await sb.from("profiles").select("*").eq("id", u.user.id).single();
  // No one goes on without a name and a photo of them (Grant, 24 Dec).
  if (!(p as Profile | null)?.photo_path) return false;
  if (!quick) return profileComplete(p as Profile | null);
  const x = p as (Profile & { home_suburb_id?: number | null }) | null;
  const { data: c } = await sb.from("profile_contact").select("phone").eq("id", u.user.id).maybeSingle();
  return !!x?.first_name?.trim() && !!x?.last_name?.trim() && !!c?.phone && (quick !== "worker" || !!x?.home_suburb_id);
}

// Show or hide what's typed in a password field. A bare line eye, no box behind it (BRAND.md 4).
const eye = (open: boolean) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#667085" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!open && <path d="M4 4l16 16" />}
  </svg>
);
export function PasswordField({ label, value, onChange, err, autoComplete, onEnter, hint }: { label: string; value: string; onChange: (v: string) => void; err?: string; autoComplete: "current-password" | "new-password"; onEnter?: () => void; hint?: string }) {
  const [show, setShow] = useState(false);
  return <>
    <label className={err ? "field pw-field bad" : "field pw-field"}><span className="k">{label}</span>
      <span className="ph1-row pw-in">
        <input type={show ? "text" : "password"} aria-invalid={!!err} value={value} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false}
          onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") onEnter?.(); }} />
        <button type="button" className="pw-eye" aria-label={show ? "Hide password" : "Show password"} onClick={(e) => { e.preventDefault(); setShow(!show); }}>{eye(!show)}</button>
      </span>
    </label>
    {err ? <p className="err">{err}</p> : hint ? <p className="pw-hint">{hint}</p> : null}
  </>;
}
const pwProblem = (pw: string) => (pw.length < 8 ? "Use at least 8 characters" : pw.length > 72 ? "Use 72 characters or fewer" : "");
// Saves a password on the signed-in account and remembers that it has one, so the "Set a password" step isn't asked again.
export async function savePassword(pw: string) {
  const { error } = await sb.auth.updateUser({ password: pw, data: { has_password: true } });
  if (!error) return;
  if (/different from the old/i.test(error.message)) throw new Error("That's your current password. Choose a new one.");
  if (/weak|pwned|leaked|known/i.test(error.message)) throw new Error("That password is too easy to guess. Choose another.");
  throw new Error(plain(error.message));
}

// How many sign-in screens are open right now, for the app's "Your profile" screen (App.tsx).
let openAuth = 0;
const authOpen = (d: number) => { openAuth += d; window.dispatchEvent(new CustomEvent("mm-auth", { detail: openAuth })); };
export const signingIn = () => openAuth > 0;

const faceIcon = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2M9 9v1.5M15 9v1.5M12 9v4.5h-1M9.5 16.5a4 4 0 0 0 5 0" /></svg>;

export function AuthScreen({ title, reason, need, onDone, onBack, askProfile = true, quick, nameTitle, password = true, start = "in", signup = true }: { title: string; reason: string; need?: string[]; onDone: () => void; onBack: () => void; askProfile?: boolean; quick?: "customer" | "worker" | "business"; nameTitle?: string;
  /* Email and password first everywhere, with an emailed code as the other way in. */
  password?: boolean;
  /** The admin site: sign in only, no new accounts. */
  signup?: boolean;
  /** Business sign-in: open on Sign in or on Create account. Each is its own screen, with one link to swap. */
  start?: "in" | "up" }) {
  const [step, setStep] = useState<"start" | "code" | "name" | "forgot" | "setpw" | "faceid">("start");
  // Face ID: what this phone has (Face ID, Touch ID, fingerprint) and whether a sign-in is saved on it.
  const [bio, setBio] = useState<Bio>({ ok: false, name: "" });
  useEffect(() => { bioInfo().then(setBio); }, []);
  // Business sign-in has two ways in, side by side: Sign in (email and password) and Sign up (email, code, then a password).
  const [mode, setMode] = useState<"in" | "up">(start);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [tries, setTries] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  // Came through "Forgot password?": after the code they must choose a new password.
  const [resetting, setResetting] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  // What the busy line says: checking a code, or sending one.
  const [doing, setDoing] = useState<"check" | "send">("check");
  const codeRef = useRef<HTMLInputElement>(null);
  // While this screen is open it asks for the profile itself, so the app's own "Your profile" screen stays out of the way.
  useEffect(() => { authOpen(1); return () => authOpen(-1); }, []);
  // "Wait a minute" goes away once the minute is up, so it doesn't look like it's still blocked.
  useEffect(() => {
    if (!/^Wait a minute/.test(err)) return;
    const t = window.setTimeout(() => setErr((e) => (/^Wait a minute/.test(e) ? "" : e)), 60000);
    return () => window.clearTimeout(t);
  }, [err]);

  const run = async (f: () => Promise<void>) => {
    setErr(""); setNote(""); setBusy(true);
    try { await f(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  // Missing only the photo (the rest of the profile is done): the short form, with their name and mobile already in.
  const [photoOnly, setPhotoOnly] = useState(false);
  // Once, after their first sign-in on this phone: "Use Face ID next time?" (Grant, 30 Dec).
  const finish = async () => {
    if (bio.ok && !bioSaved() && !bioAsked()) { setStep("faceid"); return; }
    await finish0();
  };
  const faceSignIn = () => { setDoing("check"); return run(async () => {
    const r = await bioSignIn(bio.name);
    if (r === "gone") throw new Error(`${bio.name} sign-in has ended. Sign in with your email, then turn it on again.`);
    if (r === "ok") await finish0();
  }); };
  const finish0 = async () => {
    if (!askProfile || (await hasProfile(quick))) return onDone();
    if (!quick) { const { data: u } = await sb.auth.getUser(); const { data: p } = await sb.from("profiles").select("*").eq("id", u.user?.id ?? "").maybeSingle(); setPhotoOnly(profileComplete(p as Profile | null)); }
    setStep("name");
  };
  // Signed in with a code or Apple: in the business apps everyone must have a password before they go on (Grant, 16 Dec),
  // and after "Forgot password?" they must choose a new one. The store review account keeps its fixed code as its password.
  const afterCode = async () => {
    if (password && !isReview(email)) {
      const { data } = await sb.auth.getUser();
      const has = !!data.user?.user_metadata?.has_password;
      if (resetting || !has) { setPw(""); setPwErr(""); setStep("setpw"); return; }
    }
    await finish();
  };
  const emailOk = () => {
    const e = cleanEmail(email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { setEmailErr(e ? "That email address doesn't look right. Please check it." : "Add your email"); return null; }
    return e;
  };
  const signInPw = () => { setDoing("check"); return run(async () => {
    setPwErr(""); setEmailErr("");
    const e = emailOk();
    if (!e) return;
    if (!pw) { setPwErr("Add your password"); return; }
    if (Date.now() < lockedUntil) { setPwErr("Too many tries. Choose Forgot password?, or wait 5 minutes and try again."); return; }
    const { error } = await sb.auth.signInWithPassword({ email: e, password: pw });
    if (error && isOffline(`${error.name} ${error.message}`)) throw new Error(OFFLINE);
    if (error) {
      const n = tries + 1;
      setTries(n);
      if (n >= 5 || /rate|too many/i.test(error.message)) { setLockedUntil(Date.now() + 5 * 60000); setPwErr("Too many tries. Choose Forgot password?, or wait 5 minutes and try again."); }
      else setPwErr("That email and password don't match. Try again, or choose Forgot password?");
      return;
    }
    await finish();
  }); };
  const savePw = () => { setDoing("check"); return run(async () => {
    const bad = pwProblem(pw) || (pw2 !== pw ? "The two passwords don't match" : "");
    if (bad) { setPwErr(bad); return; }
    try { await savePassword(pw); } catch (e) { setPwErr((e as Error).message); return; }
    setResetting(false);
    await finish();
  }); };
  // Leaving the password step without a password signs them out: no way in to the business side without one.
  const leavePw = () => { setStep("start"); setResetting(false); setPw(""); setPwErr(""); void sb.auth.signOut(); };

  const apple = () => { setDoing("check"); return run(async () => {
    const raw = crypto.randomUUID();
    const { SignInWithApple } = await import("@capacitor-community/apple-sign-in");
    let r;
    try {
      r = await SignInWithApple.authorize({ clientId: isBizApp ? "com.mahiman.business" : "com.mahiman.app", redirectURI: "https://srcbzszaiorjztprleux.supabase.co/auth/v1/callback", scopes: "email name", nonce: await sha256(raw) });
    } catch { return; } // they closed the Apple sheet
    const { error } = await sb.auth.signInWithIdToken({ provider: "apple", token: r.response.identityToken, nonce: raw });
    if (error) throw error;
    // Apple only shares the name the first time; it fills first and last, and they confirm it below if anything's missing.
    if (r.response.givenName && r.response.familyName) await nameIfBlank(r.response.givenName, r.response.familyName);
    await afterCode();
  }); };

  const sendCode = (forgot = false) => { setDoing("send"); const again = step === "code"; return run(async () => {
    const e = cleanEmail(email);
    if (password && step !== "code") { setEmailErr(""); setPwErr(""); if (!emailOk()) return; }
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error("That email address doesn't look right. Please check it.");
    setResetting(forgot || (step === "code" && resetting));
    if (isReview(e)) { setCode(""); setStep("code"); window.setTimeout(() => codeRef.current?.focus(), 200); return; }
    const reset = forgot || (step === "code" && resetting);
    const { error } = await sb.auth.signInWithOtp({ email: e, options: { shouldCreateUser: !reset && signup } });
    if (error && reset && /signups? not allowed|not found|user/i.test(error.message)) throw new Error("We couldn't find an account with that email. Check it, or choose Create an account.");
    if (error) throw new Error(/rate|seconds/i.test(error.message) ? "Wait a minute, then send the code again." : /validate email|invalid format|email address/i.test(error.message) ? "That email address doesn't look right. Please check it." : error.message);
    setCode(""); setStep("code");
    if (again) setNote("We sent a new code. Use the newest email.");
    window.setTimeout(() => codeRef.current?.focus(), 200);
  }); };

  const verify = (c: string) => { setDoing("check"); return run(async () => {
    const { error } = isReview(email)
      ? await sb.auth.signInWithPassword({ email: REVIEW, password: c })
      : await sb.auth.verifyOtp({ email: cleanEmail(email), token: c, type: "email" });
    // Offline isn't a wrong code: keep what they typed so they can try again once they're back online.
    if (error && isOffline(`${error.name} ${error.message}`)) throw new Error(OFFLINE);
    if (error) { setCode(""); throw new Error("That code didn't work. Check it, or send a new one."); }
    await afterCode();
  }); };

  const back = step === "faceid" ? () => run(async () => { bioSetAsked(); await finish0(); }) : step === "start" ? onBack : step === "name" ? onBack : step === "setpw" ? leavePw : () => { setStep("start"); setErr(""); setNote(""); setEmailErr(""); setPwErr(""); };

  const heading = step === "faceid" ? "Faster sign-in" : step === "start" && password ? (mode === "up" ? "Create account" : "Sign in") : step === "code" ? "Enter the code" : step === "name" ? (nameTitle ?? "Your profile") : step === "forgot" ? "Reset your password" : step === "setpw" ? (resetting ? "Choose a new password" : "Set a password") : title;
  const stepNo = step === "start" ? 1 : step === "code" || step === "forgot" ? 2 : 3;
  // The short sign-up looks like the posting steps that follow it: white, progress bars, the question as the title.
  const frame = quick ? (children: React.ReactNode) => (
    <div className="screen wk-auth" role="dialog" aria-label={heading}>
      <div className="wk-head">
        <div className="wk-auth-top">
          <button className="wk-auth-back" onClick={back} aria-label="Back">{Icon.back("var(--ink)")}</button>
          {/* Signing in is not a set of steps: no step bar (Grant, 29 Dec). Creating an account keeps it. */}
          {password && mode === "in" ? <div /> : <div className="wk-prog" style={{ gridTemplateColumns: "repeat(3, 1fr)" }} aria-label={`Sign up, step ${stepNo} of 3`}>
            {[1, 2, 3].map((i) => <i key={i} className={i <= stepNo ? "on" : ""} />)}
          </div>}
          <button className="wk-auth-back" onClick={() => go("/support")} aria-label="Help">{Icon.help("var(--ink)", 22)}</button>
        </div>
        <h1>{heading}</h1>
      </div>
      <div className="screen-body" style={{ padding: "14px 20px 24px" }}>{children}</div>
    </div>
  ) : (children: React.ReactNode) => (
    <Screen title={heading} onBack={back} right={<button className="of-i" onClick={() => go("/support")} aria-label="Help">{Icon.help("#fff", 22)}</button>}>
      <div className="screen-body" style={{ padding: "20px 16px" }}>{children}</div>
    </Screen>
  );
  return frame(
    <>
        {step === "start" && <>
          {/* No photo on the sign-in (Grant, 29 Dec: "It's a sign-in page. It's not about photos and pictures"). */}
          <p className="t17 light" style={{ margin: need ? "0 0 12px" : "0 0 20px", lineHeight: 1.4 }}>{password && mode === "up" && /^(Sign in|Already use)/.test(reason) ? "One account for Mahi Man and Mahi Man for Business." : reason}</p>
          {need && (
            <div className="stack" style={{ gap: 10, margin: "0 0 22px" }}>
              {need.map((n) => <div key={n} className="row" style={{ gap: 10, alignItems: "flex-start" }}><span style={{ flexShrink: 0, display: "flex", paddingTop: 1 }}>{Icon.tick("var(--emerald)", 20)}</span><span className="t15">{n}</span></div>)}
            </div>
          )}
          {bio.ok && bioSaved() && mode === "in" && <>
            <button className="btn primary block au-face" disabled={busy} onClick={faceSignIn}>{faceIcon}{busy && doing === "check" ? "Signing in…" : `Sign in with ${bio.name}`}</button>
            <div className="or-line"><span>or</span></div>
          </>}
          {appleReady() && <>
            <button className="btn apple block" disabled={busy} onClick={apple}><img className="apple-logo" src="/apple-logo.png" alt="" /> Continue with Apple</button>
            <div className="or-line"><span>or</span></div>
          </>}
          {password && mode === "up" ? <>
            <label className={emailErr || err ? "field bad" : "field"}><span className="k">Email</span>
              <input type="email" aria-invalid={!!(emailErr || err)} value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(""); setErr(""); }} autoComplete="username" inputMode="email" autoCapitalize="none"
                placeholder={isBizApp || quick === "business" ? "For example, sam@business.com.au" : "For example, sam@gmail.com"} onKeyDown={(e) => { if (e.key === "Enter" && !busy) sendCode(); }} /></label>
            {(emailErr || err) && <p className="err">{emailErr || err}</p>}
            <p className="t15 muted" style={{ margin: "10px 0 0", lineHeight: 1.45 }}>We'll email you a 6-digit code. Then you choose a password.</p>
            <button className="btn primary block" style={{ marginTop: 20 }} disabled={busy} onClick={() => sendCode()}>
              {busy && doing === "send" ? "Sending…" : "Create account"}
            </button>
          </> : password ? <>
            <label className={emailErr ? "field bad" : "field"}><span className="k">Email</span>
              <input type="email" aria-invalid={!!emailErr} value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(""); setErr(""); }} autoComplete="username" inputMode="email" autoCapitalize="none" enterKeyHint="next"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget.closest(".screen-body")?.querySelector("input[autocomplete=current-password]") as HTMLInputElement | null)?.focus(); } }}
                placeholder={isBizApp || quick === "business" ? "For example, sam@business.com.au" : "For example, sam@gmail.com"} /></label>
            {emailErr && <p className="err">{emailErr}</p>}
            <PasswordField label="Password" value={pw} onChange={(v) => { setPw(v); setPwErr(""); }} err={pwErr} autoComplete="current-password" onEnter={() => { if (!busy) signInPw(); }} />
            {err && <p className="err">{err}</p>}
            <button className="btn primary block" style={{ marginTop: 20 }} disabled={busy} onClick={signInPw}>
              {busy && doing === "check" ? "Signing in…" : "Sign in"}
            </button>
            <div className="pw-links">
              <button className="link" disabled={busy} onClick={() => { setErr(""); setPwErr(""); setEmailErr(""); setStep("forgot"); }}>Forgot password?</button>
              <button className="link" disabled={busy} onClick={() => { setErr(""); setPwErr(""); sendCode(); }}>{busy && doing === "send" ? "Sending…" : "Email me a code"}</button>
            </div>
          </> : <>
          <label className={err ? "field bad" : "field"}><span className="k">Email</span>
            <input type="email" aria-invalid={!!err} value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} autoComplete="email" inputMode="email"
              onKeyDown={(e) => { if (e.key === "Enter" && !busy) sendCode(); }} /></label>
          {err && <p className="err">{err}</p>}
          <button className="btn primary block" style={{ marginTop: 14 }} disabled={busy || !email.trim()} onClick={() => sendCode()}>
            {busy && doing === "send" ? "Sending…" : "Email me a code"}
          </button>
          </>}
          {password && signup && <p className="au-swap">{mode === "up" ? "Already have an account?" : "New to Mahi Man?"}{" "}
            <button className="link" disabled={busy} onClick={() => { setMode(mode === "up" ? "in" : "up"); setErr(""); setPwErr(""); setEmailErr(""); }}>{mode === "up" ? "Sign in" : "Create an account"}</button></p>}
          <p className="t14 muted" style={{ margin: "14px 0 0", lineHeight: 1.5 }}>{password ? "" : "New here? This creates your account. "}By continuing, you agree to the{" "}
            <a className="au-legal" href="/terms" onClick={(e) => { e.preventDefault(); go("/terms"); }}>Terms</a> and{" "}
            <a className="au-legal" href="/privacy" onClick={(e) => { e.preventDefault(); go("/privacy"); }}>Privacy policy</a>.</p>
        </>}

        {step === "faceid" && <div className="au-faceid">
          <span className="ic" aria-hidden="true">{faceIcon}</span>
          <h2>Sign in with {bio.name} next time?</h2>
          <button className="btn primary block" disabled={busy} onClick={() => run(async () => { await bioOn(); await finish0(); })}>Use {bio.name}</button>
          <button className="btn ghost block" disabled={busy} onClick={() => run(async () => { bioSetAsked(); await finish0(); })}>Not now</button>
        </div>}

        {step === "code" && <>
          <p className="t17 light" style={{ margin: "0 0 20px", lineHeight: 1.4 }}>We sent a 6-digit code to <b>{cleanEmail(email)}</b>.</p>
          {quick ? (
            <label className={err ? "code6 bad" : "code6"}>
              {Array.from({ length: 6 }, (_, i) => <span key={i} className={i === code.length ? "cur" : ""}>{code[i] ?? ""}</span>)}
              <input ref={codeRef} value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="6-digit code"
                onChange={(e) => { const c = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(c); setErr(""); if (c.length === 6) verify(c); }} />
            </label>
          ) : (
          <label className="field"><span className="k">Code</span>
            <input ref={codeRef} value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="code-in"
              onChange={(e) => { const c = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(c); setErr(""); if (c.length === 6) verify(c); }} /></label>
          )}
          {err && <p className="err">{err}</p>}
          {busy && <p className="t15 muted">{doing === "send" ? "Sending a new code…" : "Checking the code…"}</p>}
          {!busy && !err && note && <p className="t15 ok-note" role="status">{note}</p>}
          <div className="auth-switch row between" style={{ alignItems: "center", gap: 12 }}><span>No email? Check your junk folder.</span><button className="btn stone small" disabled={busy} onClick={() => sendCode()}>Send a new code</button></div>
        </>}

        {step === "forgot" && <>
          <p className="t17 light" style={{ margin: "0 0 20px", lineHeight: 1.4 }}>We'll email you a 6-digit code. Enter it, then choose a new password.</p>
          <label className={emailErr || err ? "field bad" : "field"}><span className="k">Email</span>
            <input type="email" aria-invalid={!!(emailErr || err)} value={email} onChange={(e) => { setEmail(e.target.value); setEmailErr(""); setErr(""); }} autoComplete="username" inputMode="email" autoCapitalize="none"
              placeholder={isBizApp || quick === "business" ? "For example, sam@business.com.au" : "For example, sam@gmail.com"} onKeyDown={(e) => { if (e.key === "Enter" && !busy) sendCode(true); }} /></label>
          {(emailErr || err) && <p className="err">{emailErr || err}</p>}
          <button className="btn primary block" style={{ marginTop: 20 }} disabled={busy} onClick={() => sendCode(true)}>{busy ? "Sending…" : "Email me a code"}</button>
        </>}

        {step === "setpw" && <>
          <p className="t17 light" style={{ margin: "0 0 20px", lineHeight: 1.4 }}>{resetting ? "You're signed in. Choose a new password for next time." : "Choose a password. You'll use it with your email to sign in to Mahi Man and Mahi Man for Business."}</p>
          <PasswordField label={resetting ? "New password" : "Password"} value={pw} onChange={(v) => { setPw(v); setPwErr(""); }} autoComplete="new-password" hint="At least 8 characters" />
          <PasswordField label="Confirm password" value={pw2} onChange={(v) => { setPw2(v); setPwErr(""); }} err={pwErr} autoComplete="new-password" onEnter={() => { if (!busy) savePw(); }} />
          <button className="btn primary block" style={{ marginTop: 20 }} disabled={busy} onClick={savePw}>{busy ? "Saving…" : "Save password"}</button>
        </>}

        {step === "name" && <>
          <p className="t17 light" style={{ margin: "0 0 20px", lineHeight: 1.4 }}>{quick === "worker" ? "This tells customers who is coming." : quick === "business" ? "This tells workers who they're working for." : quick ? "Add three details, then carry on with your job." : "This tells people who they're dealing with."}</p>
          {quick ? <QuickProfileForm worker={quick === "worker"} button={quick === "worker" ? "Done" : quick === "business" ? "Continue" : "Continue to your job"} onSaved={onDone} /> : photoOnly ? <QuickProfileForm button="Continue" onSaved={onDone} /> : <ProfileForm button="Continue" onSaved={onDone} />}
        </>}

    </>
  );
}


// Account settings, business side: set or change the password. "Password" heading, one line, then the field once opened.
export function PasswordSettings({ email, onSaved }: { email: string; onSaved?: (msg: string) => void }) {
  const [has, setHas] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { sb.auth.getUser().then(({ data }) => setHas(!!data.user?.user_metadata?.has_password)); }, []);
  if (has === null) return null;
  const save = async () => {
    const bad = pwProblem(pw) || (pw2 !== pw ? "The two passwords don't match" : "");
    if (bad) return setErr(bad);
    setBusy(true);
    try { await savePassword(pw); setHas(true); setOpen(false); setPw(""); setPw2(""); onSaved?.(has ? "Password changed" : "Password saved"); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="ba-sec pw-sec">
      <h2 className="cx-h2 sh">Password</h2>
      <p className="ba-why">{has ? `You sign in with ${email} and this password, in Mahi Man and Mahi Man for Business. Change it here and it changes in both.` : "Add a password to sign in without waiting for an emailed code."}</p>
      {open ? <>
        <PasswordField label={has ? "New password" : "Password"} value={pw} onChange={(v) => { setPw(v); setErr(""); }} autoComplete="new-password" hint="At least 8 characters" />
        <PasswordField label="Confirm password" value={pw2} onChange={(v) => { setPw2(v); setErr(""); }} err={err} autoComplete="new-password" onEnter={() => { if (!busy) void save(); }} />
        <div className="row" style={{ gap: 10, marginTop: 16 }}>
          <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save password"}</button>
          <button className="btn stone" disabled={busy} onClick={() => { setOpen(false); setPw(""); setPw2(""); setErr(""); }}>Cancel</button>
        </div>
      </> : <button className="btn stone" onClick={() => setOpen(true)}>{has ? "Change password" : "Set a password"}</button>}
    </section>
  );
}

// The phone's Password page (Mahi Man for Business, Profile). Same steps as the console's Password section.
export function PasswordPage({ onBack }: { onBack: () => void }) {
  const [has, setHas] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  // Face ID sign-in on this phone: on or off.
  const [bio, setBio] = useState<Bio>({ ok: false, name: "" });
  const [bioOnNow, setBioOnNow] = useState(bioSaved());
  useEffect(() => { bioInfo().then(setBio); }, []);
  useEffect(() => { sb.auth.getUser().then(({ data }) => { setHas(!!data.user?.user_metadata?.has_password); setEmail(data.user?.email ?? ""); }); }, []);
  const save = async () => {
    const bad = pwProblem(pw) || (pw2 !== pw ? "The two passwords don't match" : "");
    if (bad) return setErr(bad);
    setBusy(true);
    try { await savePassword(pw); setDone(has ? "Password changed." : "Password saved."); setHas(true); setPw(""); setPw2(""); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Screen title="Password" onBack={onBack}>
      <div className="screen-body pw-page">
        {has === null ? null : <>
          <p className="pw-lead">{has ? `You sign in with ${email} and this password, in Mahi Man and Mahi Man for Business. Change it here and it changes in both.` : `Add a password to sign in with ${email} in Mahi Man and Mahi Man for Business.`}</p>
          {done ? <p className="pw-done" role="status">{done}</p> : null}
          <PasswordField label={has ? "New password" : "Password"} value={pw} onChange={(v) => { setPw(v); setErr(""); setDone(""); }} autoComplete="new-password" hint="At least 8 characters" />
          <PasswordField label="Confirm password" value={pw2} onChange={(v) => { setPw2(v); setErr(""); setDone(""); }} err={err} autoComplete="new-password" onEnter={() => { if (!busy) void save(); }} />
          <button className="btn primary block" disabled={busy || !pw || !pw2} onClick={save}>{busy ? "Saving…" : has ? "Change password" : "Save password"}</button>
          {bio.ok && (
            <div className="au-bio">
              <span className="ic" aria-hidden="true">{faceIcon}</span>
              <b>Sign in with {bio.name}</b>
              <button role="switch" aria-checked={bioOnNow} aria-label={`Sign in with ${bio.name}`} className={`ax-sw${bioOnNow ? " on" : ""}`}
                onClick={async () => { if (bioOnNow) { await bioOff(); setBioOnNow(false); } else setBioOnNow(await bioOn()); }}><i /></button>
            </div>
          )}
        </>}
      </div>
    </Screen>
  );
}

export function ResetPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Screen title="New password" onBack={onDone}>
      <div className="screen-body" style={{ padding: "20px 16px" }}>
        <label className="field"><span className="k">New password</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
        {err && <p className="err">{err}</p>}
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 20 }}>
          <button className="btn primary" disabled={busy} onClick={async () => {
            if (pw.length < 8) return setErr("Use at least 8 characters.");
            setBusy(true); setErr("");
            try {
              const { error } = await sb.auth.updateUser({ password: pw });
              if (error) return setErr(plain(error.message));
              onDone();
            } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
          }}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Screen>
  );
}
