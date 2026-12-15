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
  if (!quick) return profileComplete(p as Profile | null);
  const x = p as (Profile & { home_suburb_id?: number | null }) | null;
  const { data: c } = await sb.from("profile_contact").select("phone").eq("id", u.user.id).maybeSingle();
  return !!x?.first_name?.trim() && !!x?.last_name?.trim() && !!c?.phone && (quick !== "worker" || !!x?.home_suburb_id);
}

export function AuthScreen({ title, reason, need, onDone, onBack, askProfile = true, quick, nameTitle }: { title: string; reason: string; need?: string[]; onDone: () => void; onBack: () => void; askProfile?: boolean; quick?: "customer" | "worker" | "business"; nameTitle?: string }) {
  const [step, setStep] = useState<"start" | "code" | "name">("start");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  // What the busy line says: checking a code, or sending one.
  const [doing, setDoing] = useState<"check" | "send">("check");
  const codeRef = useRef<HTMLInputElement>(null);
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
  const finish = async () => { if (!askProfile || (await hasProfile(quick))) onDone(); else setStep("name"); };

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
    await finish();
  }); };

  const sendCode = () => { setDoing("send"); const again = step === "code"; return run(async () => {
    const e = cleanEmail(email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error("That email address doesn't look right. Please check it.");
    if (isReview(e)) { setCode(""); setStep("code"); window.setTimeout(() => codeRef.current?.focus(), 200); return; }
    const { error } = await sb.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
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
    await finish();
  }); };



  const back = step === "start" ? onBack : step === "name" ? onBack : () => { setStep("start"); setErr(""); setNote(""); };

  const heading = step === "code" ? "Enter the code" : step === "name" ? (nameTitle ?? "Your profile") : title;
  // The short sign-up looks like the posting steps that follow it: white, progress bars, the question as the title.
  const frame = quick ? (children: React.ReactNode) => (
    <div className="screen wk-auth" role="dialog" aria-label={heading}>
      <div className="wk-head">
        <div className="wk-auth-top">
          <button className="wk-auth-back" onClick={back} aria-label="Back">{Icon.back("var(--ink)")}</button>
          <div className="wk-prog" style={{ gridTemplateColumns: "repeat(3, 1fr)" }} aria-label={`Sign up, step ${step === "start" ? 1 : step === "code" ? 2 : 3} of 3`}>
            {[1, 2, 3].map((i) => <i key={i} className={i <= (step === "start" ? 1 : step === "code" ? 2 : 3) ? "on" : ""} />)}
          </div>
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
          {/* Mahi Man for Business: the sign-in opens on a work photo with the mascot, never a plain white form (BRAND.md 4). */}
          {isBizApp && <div className="au-art" aria-hidden="true"><img src="/mascot.png" alt="" /></div>}
          <p className="t17 light" style={{ margin: need ? "0 0 12px" : "0 0 20px", lineHeight: 1.4 }}>{reason}</p>
          {need && (
            <div className="stack" style={{ gap: 10, margin: "0 0 22px" }}>
              {need.map((n) => <div key={n} className="row" style={{ gap: 10, alignItems: "flex-start" }}><span style={{ flexShrink: 0, display: "flex", paddingTop: 1 }}>{Icon.tick("var(--emerald)", 20)}</span><span className="t15">{n}</span></div>)}
            </div>
          )}
          {appleReady() && <>
            <button className="btn apple block" disabled={busy} onClick={apple}><img className="apple-logo" src="/apple-logo.png" alt="" /> Continue with Apple</button>
            <div className="or-line"><span>or</span></div>
          </>}
          <label className={err ? "field bad" : "field"}><span className="k">Email</span>
            <input type="email" aria-invalid={!!err} value={email} onChange={(e) => { setEmail(e.target.value); setErr(""); }} autoComplete="email" inputMode="email"
              onKeyDown={(e) => { if (e.key === "Enter" && !busy) sendCode(); }} /></label>
          {err && <p className="err">{err}</p>}
          <button className="btn primary block" style={{ marginTop: 14 }} disabled={busy || !email.trim()} onClick={sendCode}>
            {busy && doing === "send" ? "Sending…" : "Email me a code"}
          </button>
          <p className="t14 muted" style={{ margin: "14px 0 0", lineHeight: 1.5 }}>New here? This creates your account. By continuing, you agree to the{" "}
            <a className="au-legal" href="/terms" onClick={(e) => { e.preventDefault(); go("/terms"); }}>Terms</a> and{" "}
            <a className="au-legal" href="/privacy" onClick={(e) => { e.preventDefault(); go("/privacy"); }}>Privacy policy</a>.</p>
        </>}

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
          <div className="auth-switch row between" style={{ alignItems: "center", gap: 12 }}><span>No email? Check your junk folder.</span><button className="btn stone small" disabled={busy} onClick={sendCode}>Send a new code</button></div>
        </>}

        {step === "name" && <>
          <p className="t17 light" style={{ margin: "0 0 20px", lineHeight: 1.4 }}>{quick === "worker" ? "This tells customers who is coming." : quick === "business" ? "This tells workers who they're working for." : quick ? "Add three details, then carry on with your job." : "This tells people who they're dealing with."}</p>
          {quick ? <QuickProfileForm worker={quick === "worker"} button={quick === "worker" ? "Done" : quick === "business" ? "Continue" : "Continue to your job"} onSaved={onDone} /> : <ProfileForm button="Continue" onSaved={onDone} />}
        </>}

    </>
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
