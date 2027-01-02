import { useEffect, useRef, useState } from "react";
import { rpc, sb, type Profile, errText, avatarUrl, confirmWrite } from "../lib/supabase";
import { shrinkImage } from "../lib/format";
import { useSession } from "../lib/session";
import { useArea, useHere } from "../lib/area";
import { currentPosition } from "../lib/trip";
import { DIAL_CODES, GENDERS, HEARD, NATIONALITIES, badMobile, flag } from "../lib/people";
import { loadMapKit } from "./LiveMap";
import { Icon, NameFields, Screen, SearchPicker, useToast, type NameParts } from "./kit";
// The latest birthday that is 18 today. The server checks the same rule (save_profile); this says it before the rest of the form.
const adultCutoff = () => { const n = new Date(); return new Date(Date.UTC(n.getFullYear() - 18, n.getMonth(), n.getDate())); };

/* Your profile: name, date of birth, gender, nationality, suburb and how they heard about us.
   Asked at sign-up, editable under Your account. Verifying an ID is its own step. */

type P = Profile & { birth_date?: string | null; gender?: string | null; nationality?: string | null; home_suburb_id?: number | null; heard_from?: string | null };
export const profileComplete = (p: Profile | null) => {
  const x = p as P | null;
  return !!x && !!x.first_name?.trim() && !!x.last_name?.trim() && !!x.birth_date && !!x.gender && !!x.nationality && !!x.home_suburb_id && !!x.heard_from;
};

type Form = { name: NameParts; day: string; month: string; year: string; gender: string; nationality: string; suburb: number | null; heard: string;
  country: string; number: string; whatsapp: boolean };
export type Sub = { id: number; name: string; area: string; state: string; lat: number; lng: number; km: number | null };
const pad = (s: string) => (s.length === 1 ? `0${s}` : s);

/* Date of birth: type it as DD / MM / YYYY (the slashes go in as they type), or tap the calendar to pick it.
   The calendar opens on 1995 when it's empty. */
function DobField({ day, month, year, onChange }: { day: string; month: string; year: string; onChange: (x: { day: string; month: string; year: string }) => void }) {
  const shown = [day, month, year].filter(Boolean).join(" / ");
  const has = day.length === 2 && month.length === 2 && year.length === 4;
  const iso = has ? `${year}-${month}-${day}` : "";
  const t = new Date(); const max = `${t.getFullYear() - 18}-${pad(String(t.getMonth() + 1))}-${pad(String(t.getDate()))}`;
  return (
    <div className="pf-pick pf-dob">
      <span className="k">Date of birth</span>
      <input className="v" inputMode="numeric" autoComplete="bday" value={shown} placeholder="DD / MM / YYYY" aria-label="Date of birth"
        onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 8); onChange({ day: d.slice(0, 2), month: d.slice(2, 4), year: d.slice(4) }); }} />
      <label className="pf-cal" aria-label="Pick from a calendar">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="1.8" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></svg>
        <input type="date" value={iso || "1995-01-01"} max={max} min="1920-01-01" tabIndex={-1}
          onChange={(e) => { const [y, m, d] = e.target.value.split("-"); if (y && m && d) onChange({ day: d, month: m, year: y }); }} />
      </label>
    </div>
  );
}

/* Gender: one row; tapping opens the short list. */
function GenderChoice({ value, onOpen }: { value: string; onOpen: () => void }) {
  return <PickRow k="Gender" v={GENDERS.find(([k]) => k === value)?.[1] ?? ""} ph="Choose" onOpen={onOpen} />;
}

/* Nationality: its flag and name; tapping opens the searchable list with flags. */
const natFlag = (n: string) => { const i = NATIONALITIES.indexOf(n); return i >= 0 && DIAL_CODES[i] ? flag(DIAL_CODES[i][0]) : ""; };
export const natOptions = () => NATIONALITIES.map((n) => ({ id: n, label: natFlag(n) ? `${natFlag(n)}  ${n}` : n }));
function PickRow({ k, v, ph, onOpen }: { k: string; v: string; ph: string; onOpen: () => void }) {
  return <button type="button" className="pf-pick" onClick={onOpen}><span className="k">{k}</span><span className={v ? "v" : "v ph"}>{v || ph}</span>{Icon.chevron("var(--emerald)")}</button>;
}
function NationalityField({ value, onOpen }: { value: string; onOpen: () => void }) {
  return (
    <button type="button" className="pf-pick" onClick={onOpen}>
      <span className="k">Nationality</span>
      <span className={value ? "v" : "v ph"}>{value ? `${natFlag(value)} ${value}`.trim() : "Choose your nationality"}</span>
      {Icon.chevron("var(--emerald)")}
    </button>
  );
}

// The fields and the Continue/Save button. Used inside the sign-in screen and on its own screen.
export function ProfileForm({ button, onSaved }: { button: string; onSaved: () => void }) {
  const { session, profile, reload } = useSession();
  const p = profile as P | null;
  const [f, setF] = useState<Form | null>(null);
  const [subName, setSubName] = useState("");
  const contactWas = useRef<string | null>(null);
  const [pick, setPick] = useState<"gender" | "nationality" | "suburb" | "heard" | "dial" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Start from what's saved, so editing shows their details and sign-up fills in a name Apple already gave us.
  useEffect(() => {
    if (!session || f) return;
    Promise.all([
      sb.from("profiles").select("first_name,middle_names,last_name,birth_date,gender,nationality,home_suburb_id,heard_from,suburbs:home_suburb_id(name)").eq("id", session.user.id).single(),
      sb.from("profile_contact").select("country,dial,phone,whatsapp").eq("id", session.user.id).maybeSingle(),
    ]).then(([{ data }, { data: c, error: ce }]) => {
      // What was saved, so Save only touches the phone when it was read and then changed. A failed read showed an
      // empty number, and saving that deleted the phone (save_contact deletes on an empty number).
      contactWas.current = ce ? null : c ? `${c.country}|${String(c.phone)}|${!!c.whatsapp}` : "";
      const d = (data ?? {}) as Record<string, unknown>;
      const [y, m, dd] = String(d.birth_date ?? "").split("-");
      setSubName((d.suburbs as { name: string } | null)?.name ?? "");
      setF({ name: { first: String(d.first_name ?? ""), middle: String(d.middle_names ?? ""), last: String(d.last_name ?? "") },
        day: dd ? String(Number(dd)) : "", month: m ? String(Number(m)) : "", year: y ?? "",
        gender: String(d.gender ?? ""), nationality: String(d.nationality ?? ""), suburb: (d.home_suburb_id as number | null) ?? null, heard: String(d.heard_from ?? ""),
        country: c?.country || "AU", number: c ? String(c.phone).replace(`+${c.dial}`, "").replace(/(\d{3})(?=\d{3,})/g, "$1 ") : "", whatsapp: !!c?.whatsapp });
    });
  }, [session?.user.id, p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The button is at the bottom: bring the field with the problem into view so the red line is seen.
  useEffect(() => { if (err) document.querySelector(".pf-badmsg, .pf-bad, p.err")?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [err]);
  if (!f) return null;
  const set = (x: Partial<Form>) => { setErr(""); setF({ ...f, ...x }); };
  const save = async () => {
    setErr("");
    if (!f.name.first.trim()) return setErr("Add your first name");
    if (!f.name.last.trim()) return setErr("Add your last name");
    const d = Number(f.day), m = Number(f.month), y = Number(f.year);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (!f.day && !f.month && !f.year) return setErr("Add your date of birth");
    if (!d || !m || f.year.length !== 4 || dt.getUTCDate() !== d || dt.getUTCMonth() !== m - 1) return setErr("Check your date of birth");
    if (dt > adultCutoff()) return setErr("You need to be 18 or over to use Mahi Man");
    if (!f.gender) return setErr("Choose your gender, or Prefer not to say");
    if (!f.nationality) return setErr("Choose your nationality");
    if (!f.suburb) return setErr("Choose your suburb");
    if (!f.heard) return setErr("Tell us how you heard about us");
    const dial = DIAL_CODES.find(([c]) => c === f.country)?.[2] ?? "";
    const digits = f.number.replace(/\D/g, "").replace(/^0+/, "");
    if (digits && badMobile(f.country, digits)) return setErr("Check your mobile number");
    setBusy(true);
    try {
      await rpc("save_profile", { p_first: f.name.first, p_middle: f.name.middle, p_last: f.name.last, p_birth: `${f.year}-${pad(f.month)}-${pad(f.day)}`,
        p_gender: f.gender, p_nationality: f.nationality, p_suburb: f.suburb, p_heard: f.heard });
      const now = digits ? `${f.country}|+${dial}${digits}|${!!f.whatsapp}` : "";
      if (contactWas.current !== null && now !== contactWas.current) await rpc("save_contact", { p_country: f.country, p_dial: dial, p_number: digits, p_whatsapp: !!digits && f.whatsapp });
      await reload();
      onSaved();
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const dc = DIAL_CODES.find(([c]) => c === f.country) ?? DIAL_CODES[0];
  return (
    <>
      <NameFields value={f.name} onChange={(name) => set({ name })} bad={errKey(err) === "first" ? "first" : errKey(err) === "last" ? "last" : null} msg={err} />
      <h3 className="pf-h sh">About you</h3>
      <Fld k="dob" err={err}><DobField day={f.day} month={f.month} year={f.year} onChange={set} /></Fld>
      <Fld k="gender" err={err}><GenderChoice value={f.gender} onOpen={() => setPick("gender")} /></Fld>
      <Fld k="nationality" err={err}><NationalityField value={f.nationality} onOpen={() => setPick("nationality")} /></Fld>
      <Fld k="suburb" err={err}><PickRow k="Your suburb" v={subName} ph="Choose your suburb" onOpen={() => setPick("suburb")} /></Fld>
      <Fld k="heard" err={err}><PickRow k="How you heard about us" v={f.heard} ph="Choose one" onOpen={() => setPick("heard")} /></Fld>
      <h3 className="pf-h sh">Mobile</h3>
      <Fld k="phone" err={err}><PhoneField dc={dc} number={f.number} onPick={() => setPick("dial")} onNumber={(n) => set({ number: n })} /></Fld>
      <div className="pf-wa"><WaMark /><span>This number is on WhatsApp</span>
        <button className={f.whatsapp ? "on" : ""} role="switch" aria-checked={f.whatsapp} aria-label="This number is on WhatsApp" onClick={() => set({ whatsapp: !f.whatsapp })}><i /></button></div>
      <span className="small light muted" style={{ display: "block", marginTop: 10 }}>You need to be 18 or over. Only the Mahi Man team sees your date of birth, gender, nationality and mobile.</span>
      {err && !errKey(err) && <p className="err">{err}</p>}
      <button className="btn primary block" style={{ marginTop: 18 }} disabled={busy} onClick={save}>{busy ? "Saving…" : button}</button>

      {pick === "gender" && <SearchPicker title="Gender" search={false} value={[f.gender]} options={GENDERS.map(([id, label]) => ({ id, label }))} onClose={() => setPick(null)} onChange={(v) => set({ gender: String(v[0]) })} />}
      {pick === "nationality" && <SearchPicker title="Nationality" placeholder="Search nationalities" value={[f.nationality]} options={natOptions()} onClose={() => setPick(null)} onChange={(v) => set({ nationality: String(v[0]) })} />}
      {pick === "suburb" && <SuburbPicker value={f.suburb} onClose={() => setPick(null)} onPick={(s) => { setSubName(s.name); set({ suburb: s.id }); setPick(null); }} />}
      {pick === "dial" && <SearchPicker title="Country code" placeholder="Search countries" value={[f.country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(null)} onChange={(v) => set({ country: String(v[0]) })} />}
      {pick === "heard" && <SearchPicker title="How did you hear about us?" placeholder="Search" value={[f.heard]} options={HEARD.map((h) => ({ id: h, label: h }))} onClose={() => setPick(null)} onChange={(v) => set({ heard: String(v[0]) })} />}
    </>
  );
}

/* Sign-up, the short version: a photo of them, first and last name and mobile. Workers also give where they're based.
   Nobody gets in without a name and a photo (Grant, 24 Dec), so every account is a real person.
   Date of birth and nationality come from the ID check; gender and how they heard about us are asked later and never block. */
export function QuickProfileForm({ worker = false, button, onSaved }: { worker?: boolean; button: string; onSaved: () => void }) {
  const { session, profile, reload } = useSession();
  const [photo, setPhoto] = useState<string | null>(profile?.photo_path ?? null);
  const [upping, setUpping] = useState(false);
  useEffect(() => { if (profile?.photo_path) setPhoto((p) => p ?? profile.photo_path); }, [profile?.photo_path]);
  const pickPhoto = async (f: File | undefined) => {
    if (!f || !session) return;
    setErr(""); setUpping(true);
    try {
      const blob = await shrinkImage(f, 800);
      const path = `${session.user.id}/face-${Date.now()}.jpg`;
      const up = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      await confirmWrite(sb.from("profiles").update({ photo_path: path }).eq("id", session.user.id).select("id"));
      setPhoto(path);
    } catch (e) { setErr(errText(e, "We couldn't save your photo. Try again.")); }
    setUpping(false);
  };
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [country, setCountry] = useState("AU");
  const [number, setNumber] = useState("");
  const [sub, setSub] = useState<Sub | null>(null);
  const [pick, setPick] = useState<"dial" | "suburb" | null>(null);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!session) return;
    sb.from("profiles").select("first_name,last_name,home_suburb_id").eq("id", session.user.id).maybeSingle().then(({ data }) => {
      if (data?.first_name) setFirst(String(data.first_name));
      if (data?.last_name) setLast(String(data.last_name));
      if (data?.home_suburb_id) sb.from("suburbs").select("id,name").eq("id", data.home_suburb_id).maybeSingle().then(({ data: x }) => {
        if (x) setSub((s0) => s0 ?? ({ id: Number(x.id), name: String(x.name), state: "", area: "", lat: 0, lng: 0, km: null }));
      });
    });
    // Already gave a mobile (an older account only missing its photo): it's filled in, not asked again.
    sb.from("profile_contact").select("country,dial,phone").eq("id", session.user.id).maybeSingle().then(({ data: c }) => {
      if (!c?.phone) return;
      if (c.country) setCountry(String(c.country));
      setNumber(String(c.phone).replace(`+${c.dial}`, ""));
    });
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = async () => {
    setLocNote(""); setLocating(true);
    const p = await currentPosition();
    const s = p ? await near(p.lat, p.lng).catch(() => null) : null;
    setLocating(false);
    if (s) { setSub(s); setErr(""); } else setLocNote("Location is off for Mahi Man. Select your suburb instead, or turn on location in your phone's Settings.");
  };
  const save = async () => {
    setErr("");
    if (!photo) return setErr("Add a photo of you");
    if (!first.trim()) return setErr("Add your first name");
    if (!last.trim()) return setErr("Add your last name");
    const dial = DIAL_CODES.find(([c]) => c === country)?.[2] ?? "";
    const digits = number.replace(/\D/g, "").replace(/^0+/, "");
    if (!digits) return setErr("Add your mobile number");
    if (badMobile(country, digits)) return setErr("That mobile number doesn't look right. Check the digits.");
    if (worker && !sub) return setErr("Add where you're based");
    setBusy(true);
    try {
      await rpc("save_basics", { p_first: first.trim(), p_last: last.trim(), p_suburb: sub?.id ?? null });
      await rpc("save_contact", { p_country: country, p_dial: dial, p_number: digits, p_whatsapp: false });
      await reload();
      onSaved();
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const dc = DIAL_CODES.find(([c]) => c === country) ?? DIAL_CODES[0];
  return (
    <>
      <label className={photo ? "qp-photo has" : "qp-photo"}>
        <span className="qp-ring">{photo ? <img src={avatarUrl(photo)!} alt="Your photo" /> : <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h4l2-3h6l2 3h4v12H3z" /><circle cx="12" cy="13.5" r="3.8" /></svg>}</span>
        <span className="qp-pt">{upping ? "Saving your photo…" : photo ? "Change photo" : "Add a photo of you"}</span>
        <span className="qp-face">Show your face clearly. It builds trust.</span>
        <input type="file" accept="image/*" disabled={upping} onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <h3 className="qp-h sh">Your name</h3>
      <div className="qp-names">
        <label className="field big"><input placeholder="First name" value={first} onChange={(e) => { setFirst(e.target.value); setErr(""); }} autoComplete="given-name" autoCapitalize="words" /></label>
        <label className="field big"><input placeholder="Last name" value={last} onChange={(e) => { setLast(e.target.value); setErr(""); }} autoComplete="family-name" autoCapitalize="words" /></label>
      </div>
      <h3 className="qp-h sh">Mobile</h3>
      <PhoneField dc={dc} number={number} onPick={() => setPick("dial")} onNumber={(n) => { setNumber(n); setErr(""); }} />
      <p className="qp-why">{Icon.info("var(--emerald)")}<span>{worker ? "Customers see your first name. Only the Mahi Man team sees your mobile number. You and your customer talk in Messages." : "Your worker sees your first name. For trade jobs, the tradies who take your job get your mobile so they can call you."}</span></p>
      {worker && <>
        <h3 className="pf-h sh">Where you're based</h3>
        <button className="btn primary block" disabled={locating} onClick={here}>{Icon.pin("#fff")}{locating ? "Finding you…" : "Use my current location"}</button>
        {locNote && <p className="qp-off">{locNote}</p>}
        <button className="field big sel qp-gap" onClick={() => setPick("suburb")}><span className={sub ? "v" : "v ph"}>{sub ? (sub.state ? `${sub.name}, ${sub.state}` : sub.name) : "Suburb"}</span></button>
        <p className="qp-why">{Icon.info("var(--emerald)")}<span>We use this to show you jobs near you. You can change it at any time on your Profile, under Account.</span></p>
      </>}
      {err && <p className="err">{err}</p>}
      <button className="btn primary block" style={{ marginTop: 18 }} disabled={busy || upping} onClick={save}>{busy ? "Saving…" : button}</button>
      {pick === "suburb" && <SuburbPicker value={sub?.id ?? null} onClose={() => setPick(null)} onPick={(s) => { setSub(s); setPick(null); setErr(""); }} />}
      {pick === "dial" && <SearchPicker title="Country code" placeholder="Search countries" value={[country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(null)} onChange={(v) => setCountry(String(v[0]))} />}
    </>
  );
}

/* Your account, Contact, Edit: only the mobile and the email. */
// The one phone field (BRAND.md 7a): flag, code and a small down chevron, a thin divider, then the number, all in one field.
// Tapping the code opens the full-screen country picker.
export function PhoneField({ dc, number, onPick, onNumber, label }: { dc: readonly [string, string, string]; number: string; onPick: () => void; onNumber: (n: string) => void; label?: string }) {
  return (
    <div className={`field ph1${label ? " ph1-k" : ""}`}>
      {label && <span className="k">{label}</span>}
      <span className="ph1-row">
        <button type="button" className="ph1-cc" onClick={onPick} aria-label={`Country code, ${dc[1]}`}><span className="ph1-flag">{flag(dc[0])}</span>+{dc[2]}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
        <input inputMode="tel" autoComplete="tel-national" aria-label="Mobile number" value={number} placeholder="Mobile number" onChange={(e) => onNumber(e.target.value.replace(/[^\d ]/g, "").slice(0, 16))} />
      </span>
    </div>
  );
}

export function ContactEdit({ onBack, onDone }: { onBack: () => void; onDone: (msg: string) => void }) {
  const { session } = useSession();
  const [f, setF] = useState<{ country: string; number: string; whatsapp: boolean; email: string } | null>(null);
  const contactWas = useRef<string | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!session) return;
    sb.from("profile_contact").select("country,dial,phone,whatsapp").eq("id", session.user.id).maybeSingle().then(({ data: c, error: ce }) => {
      if (ce) { setErr("Your number didn't load. Go back and open this again."); return; }
      contactWas.current = c ? `${c.country}|${String(c.phone)}|${!!c.whatsapp}` : "";
      setF({ country: c?.country || "AU", number: c ? String(c.phone).replace(`+${c.dial}`, "").replace(/(\d{3})(?=\d{3,})/g, "$1 ") : "",
        whatsapp: !!c?.whatsapp, email: session.user.email ?? "" });
    });
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x: Partial<NonNullable<typeof f>>) => { setErr(""); setF((v) => (v ? { ...v, ...x } : v)); };
  const save = async () => {
    if (!f || !session) return;
    const dial = DIAL_CODES.find(([c]) => c === f.country)?.[2] ?? "";
    const digits = f.number.replace(/\D/g, "").replace(/^0+/, "");
    if (digits && badMobile(f.country, digits)) return setErr("Check your mobile number");
    const email = f.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr("Check your email");
    setBusy(true);
    try {
      const now = digits ? `${f.country}|+${dial}${digits}|${!!f.whatsapp}` : "";
      if (contactWas.current !== null && now !== contactWas.current) await rpc("save_contact", { p_country: f.country, p_dial: dial, p_number: digits, p_whatsapp: !!digits && f.whatsapp });
      const newEmail = email !== (session.user.email ?? "").toLowerCase();
      if (newEmail) { const { error } = await sb.auth.updateUser({ email }); if (error) throw error; }
      onDone(newEmail ? `Saved. Open the link we sent to ${email} to confirm your new email.` : "Saved");
    } catch (e) { setErr(errText(e)); setBusy(false); }
  };
  const dc = f ? DIAL_CODES.find(([c]) => c === f.country) ?? DIAL_CODES[0] : DIAL_CODES[0];
  return (
    <Screen title="Contact" onBack={onBack} why="The Mahi Man team uses these to reach you about a job. Nobody else sees them.">
      <div className="screen-body pe-body">
        {f && (<>
          <PhoneField label="Mobile" dc={dc} number={f.number} onPick={() => setPick(true)} onNumber={(n) => set({ number: n })} />
          <div className="pf-wa"><span>This number is on WhatsApp</span>
            <button className={f.whatsapp ? "on" : ""} role="switch" aria-checked={f.whatsapp} aria-label="This number is on WhatsApp" onClick={() => set({ whatsapp: !f.whatsapp })}><i /></button></div>
          <label className="field pe-gap"><span className="k">Email</span><input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
        </>)}
        {err && <p className="err">{err}</p>}
      </div>
      <div className="pe-foot"><button className="btn primary block" disabled={!f || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
      {pick && f && <SearchPicker title="Country code" placeholder="Search countries" value={[f.country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(false)} onChange={(v) => set({ country: String(v[0]) })} />}
    </Screen>
  );
}

/* Your name: first and last. save_basics with no suburb changes only the name (full name follows on the server).
   Used by Your account in the app and by Your account in the business console. */
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
export const nameProblem = (first: string, last: string) =>
  letters(first) < 2 ? "Add your first name, at least 2 letters" : letters(last) < 2 ? "Add your last name, at least 2 letters" : "";
export const saveName = (first: string, last: string) => rpc("save_basics", { p_first: first.trim(), p_last: last.trim(), p_suburb: null });

export function NameEdit({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { session, profile, reload } = useSession();
  const [f, setF] = useState<{ first: string; last: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!session) return;
    sb.from("profiles").select("first_name,last_name").eq("id", session.user.id).single().then(({ data, error }) => {
      if (error || !data) { setErr("Your name didn't load. Go back and open this again."); return; }
      setF({ first: String(data.first_name ?? ""), last: String(data.last_name ?? "") });
    });
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x: Partial<NonNullable<typeof f>>) => { setErr(""); setF((v) => (v ? { ...v, ...x } : v)); };
  const save = async () => {
    if (!f) return;
    const bad = nameProblem(f.first, f.last);
    if (bad) return setErr(bad);
    setBusy(true);
    try { await saveName(f.first, f.last); await reload(); onDone(); }
    catch (e) { setErr(errText(e)); setBusy(false); }
  };
  return (
    <Screen title="Your name" onBack={onBack} why="People you work with see your first name and the first letter of your last name.">
      <div className="screen-body pe-body">
        {f && (<>
          <label className="field"><span className="k">First name</span><input autoComplete="given-name" value={f.first} onChange={(e) => set({ first: e.target.value.slice(0, 60) })} /></label>
          <label className="field pe-gap"><span className="k">Last name</span><input autoComplete="family-name" value={f.last} onChange={(e) => set({ last: e.target.value.slice(0, 60) })} /></label>
          {profile?.id_status === "verified" && <p className="muted small" style={{ margin: "10px 0 0" }}>Use the name on your ID.</p>}
        </>)}
        {err && <p className="err">{err}</p>}
      </div>
      <div className="pe-foot"><button className="btn primary block" disabled={!f || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
    </Screen>
  );
}

/* Your account, About you, Edit: only birthday, gender and nationality. Everything else saved is sent back unchanged. */
// Which field a problem belongs to, so the message shows right under that field (BRAND.md 7a).
function errKey(e: string): string | null {
  if (/date of birth|18 or over/i.test(e)) return "dob";
  if (/gender/i.test(e)) return "gender";
  if (/nationality/i.test(e)) return "nationality";
  if (/suburb/i.test(e)) return "suburb";
  if (/heard about/i.test(e)) return "heard";
  if (/mobile/i.test(e)) return "phone";
  if (/first name/i.test(e)) return "first";
  if (/last name/i.test(e)) return "last";
  return null;
}
function Fld({ k, err, children }: { k: string; err: string; children: React.ReactNode }) {
  const on = !!err && errKey(err) === k;
  return <div className={on ? "pf-fld pf-bad" : "pf-fld"}>{children}{on && <p className="pf-badmsg" role="alert">{err}</p>}</div>;
}

export function AboutEdit({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { session, reload } = useSession();
  const [d, setD] = useState<Record<string, unknown> | null>(null);
  const [f, setF] = useState({ day: "", month: "", year: "", gender: "", nationality: "", heard: "", suburb: null as number | null, subName: "" });
  const [pick, setPick] = useState<"gender" | "nationality" | "heard" | "suburb" | null>(null);
  // The short sign-up skips suburb (customers) and how they heard about us, but the server needs both to save this,
  // so they're asked here, only while they're missing.
  const [ask, setAsk] = useState({ heard: false, suburb: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!session) return;
    sb.from("profiles").select("first_name,middle_names,last_name,birth_date,gender,nationality,home_suburb_id,heard_from").eq("id", session.user.id).single().then(({ data, error }) => {
      if (error || !data) { setErr("Your details didn't load. Go back and open this again."); return; }
      const x = data as Record<string, unknown>;
      const [y, m, dd] = String(x.birth_date ?? "").split("-");
      setD(x);
      setF({ day: dd ? pad(String(Number(dd))) : "", month: m ? pad(String(Number(m))) : "", year: y ?? "", gender: String(x.gender ?? ""), nationality: String(x.nationality ?? ""),
        heard: String(x.heard_from ?? ""), suburb: (x.home_suburb_id as number | null) ?? null, subName: "" });
      setAsk({ heard: !x.heard_from, suburb: !x.home_suburb_id });
    });
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x: Partial<typeof f>) => { setErr(""); setF((v) => ({ ...v, ...x })); };
  const save = async () => {
    if (!d) return;
    const dd = Number(f.day), m = Number(f.month), y = Number(f.year);
    const dt = new Date(Date.UTC(y, m - 1, dd));
    if (!f.day && !f.month && !f.year) return setErr("Add your date of birth");
    if (!dd || !m || f.year.length !== 4 || dt.getUTCDate() !== dd || dt.getUTCMonth() !== m - 1) return setErr("Check your date of birth");
    if (dt > adultCutoff()) return setErr("You need to be 18 or over to use Mahi Man");
    if (!f.gender) return setErr("Choose your gender, or Prefer not to say");
    if (!f.nationality) return setErr("Choose your nationality");
    if (!f.suburb) return setErr("Choose your suburb");
    if (!f.heard) return setErr("Tell us how you heard about us");
    setBusy(true);
    try {
      await rpc("save_profile", { p_first: d.first_name ?? "", p_middle: d.middle_names ?? "", p_last: d.last_name ?? "", p_birth: `${f.year}-${pad(f.month)}-${pad(f.day)}`,
        p_gender: f.gender, p_nationality: f.nationality, p_suburb: f.suburb, p_heard: f.heard });
      await reload();
      onDone();
    } catch (e) { setErr(errText(e)); setBusy(false); }
  };
  return (
    <Screen title="About you" onBack={onBack} why="Only your age can show on your profile. The Mahi Man team sees the rest. If you're 60 or over, Plus is free.">
      <div className="screen-body pe-body">
        {d && (<>
          <Fld k="dob" err={err}><DobField day={f.day} month={f.month} year={f.year} onChange={set} /></Fld>
          <Fld k="gender" err={err}><GenderChoice value={f.gender} onOpen={() => setPick("gender")} /></Fld>
          <Fld k="nationality" err={err}><NationalityField value={f.nationality} onOpen={() => setPick("nationality")} /></Fld>
          {ask.suburb && <Fld k="suburb" err={err}><PickRow k="Your suburb" v={f.subName} ph="Choose your suburb" onOpen={() => setPick("suburb")} /></Fld>}
          {ask.heard && <Fld k="heard" err={err}><PickRow k="How you heard about us" v={f.heard} ph="Choose one" onOpen={() => setPick("heard")} /></Fld>}
        </>)}
        {err && !errKey(err) && <p className="err">{err}</p>}
      </div>
      <div className="pe-foot"><button className="btn primary block" disabled={!d || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
      {pick === "gender" && <SearchPicker title="Gender" search={false} value={[f.gender]} options={GENDERS.map(([id, label]) => ({ id, label }))} onClose={() => setPick(null)} onChange={(v) => set({ gender: String(v[0]) })} />}
      {pick === "nationality" && <SearchPicker title="Nationality" placeholder="Search nationalities" value={[f.nationality]} options={natOptions()} onClose={() => setPick(null)} onChange={(v) => set({ nationality: String(v[0]) })} />}
      {pick === "heard" && <SearchPicker title="How did you hear about us?" placeholder="Search" value={[f.heard]} options={HEARD.map((h) => ({ id: h, label: h }))} onClose={() => setPick(null)} onChange={(v) => set({ heard: String(v[0]) })} />}
      {pick === "suburb" && <SuburbPicker value={f.suburb} onClose={() => setPick(null)} onPick={(s) => { set({ suburb: s.id, subName: s.name }); setPick(null); }} />}
    </Screen>
  );
}

/* Your account, Your area: change your suburb. The area moves with it on the server. */
export function SuburbEdit({ value, onBack, onDone }: { value: number | null; onBack: () => void; onDone: () => void }) {
  const { session, reload } = useSession();
  const toast = useToast();
  const saving = useRef(false);
  return <SuburbPicker value={value} onClose={onBack} onPick={async (sub) => {
    if (!session || saving.current) return;
    saving.current = true;
    try {
      const { data, error } = await sb.from("profiles").select("first_name,last_name").eq("id", session.user.id).single();
      if (error) throw error;
      const x = (data ?? {}) as Record<string, unknown>;
      // save_basics changes only the name and suburb. save_profile also needs birthday, gender and how they heard,
      // which the short sign-up never asks, so it refused the change for those accounts.
      await rpc("save_basics", { p_first: x.first_name ?? "", p_last: x.last_name ?? "", p_suburb: sub.id });
      await reload();
      onDone();
    } catch (e) { toast(errText(e), "err"); } finally { saving.current = false; }
  }} />;
}

// Signed in without a name or a photo: the short profile, full screen, before anything else in the app.
// Back signs out, since there's no way in without them.
export function FinishProfile({ worker }: { worker: boolean }) {
  return (
    <div className="screen wk-auth" role="dialog" aria-label="Your profile">
      <div className="wk-head">
        <div className="wk-auth-top">
          <button className="wk-auth-back" onClick={() => { void sb.auth.signOut(); }} aria-label="Back">{Icon.back("var(--ink)")}</button>
          <span />
          <span />
        </div>
        <h1>Your profile</h1>
      </div>
      <div className="screen-body" style={{ padding: "14px 20px 24px" }}>
        <p className="t17 light" style={{ margin: "0 0 18px", lineHeight: 1.4 }}>{worker ? "Add your photo and name so customers know who is coming." : "Add your photo and name so workers know who they're helping."}</p>
        <QuickProfileForm worker={worker} button="Done" onSaved={() => {}} />
      </div>
    </div>
  );
}

// Its own full screen: finishing a profile from before these details were asked, or editing it from Your account.
export function ProfileScreen({ mode, onDone, onBack }: { mode: "finish" | "edit"; onDone: () => void; onBack?: () => void }) {
  return (
    <Screen title="Your profile" onBack={onBack ?? (() => {})}>
      <div className="screen-body" style={{ padding: "20px 16px" }}>
        <p className="t17 light" style={{ margin: "0 0 20px", lineHeight: 1.4 }}>{mode === "finish" ? "Add a few details to finish your profile." : "These details help people know who they're dealing with."}</p>
        <ProfileForm button={mode === "finish" ? "Continue" : "Save"} onSaved={onDone} />
      </div>
    </Screen>
  );
}

const WaMark = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1a9c4a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M4 20l1.4-4A8 8 0 1 1 8 18.6z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z" fill="#1a9c4a" stroke="none" /></svg>;
const ic = (d: React.ReactNode) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>{d}</svg>;
const locIcon = () => ic(<><circle cx="12" cy="12" r="7" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="2" fill="var(--emerald)" /></>);
const mapIcon = () => ic(<><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></>);
const near = (lat: number, lng: number) => rpc<Sub[]>("suburb_find", { p_q: null, p_lat: lat, p_lng: lng, p_limit: 1 }).then((r) => r?.[0] ?? null);

/* Your suburb, based on where they are: the phone's location, or their area if location is off.
   The list and search only show suburbs within 80 km. A search with nothing nearby shows the rest under "Further away". */
const NEAR_KM = 80;
export function SuburbPicker({ value, onClose, onPick, title = "Your suburb", why = "We use your suburb to show you jobs and help near you. Nobody sees your street." }: { value: number | null; onClose: () => void; onPick: (s: Sub) => void; title?: string; why?: string }) {
  const { area } = useArea();
  const phone = useHere();
  const [q, setQ] = useState("");
  const [list, setList] = useState<Sub[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [far, setFar] = useState(false);
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [map, setMap] = useState(false);
  const [hasMap, setHasMap] = useState(false);
  const centre = phone ?? (area ? { lat: area.lat, lng: area.lng } : { lat: -16.92, lng: 145.77 });
  useEffect(() => { loadMapKit().then((mk) => setHasMap(!!mk)); }, []);
  useEffect(() => {
    const t = q.trim();
    let live = true;
    const find = (km: number | null) => rpc<Sub[]>("suburb_find", { p_q: t || null, p_lat: centre.lat, p_lng: centre.lng, p_limit: 60, p_km: km }).then((r) => r ?? []);
    const id = window.setTimeout(async () => {
      let bad = false;
      const nearby = await find(NEAR_KM).catch(() => { bad = true; return [] as Sub[]; });
      if (nearby.length || !t || bad) { if (live) { setFailed(bad); setFar(false); setList(nearby); } return; }
      const rest = await find(null).catch(() => { bad = true; return [] as Sub[]; });
      if (live) { setFailed(bad); setFar(rest.length > 0); setList(rest); }
    }, t ? 220 : 0);
    return () => { live = false; window.clearTimeout(id); };
  }, [q, centre.lat, centre.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = async () => {
    setNote(""); setLocating(true);
    const p = await currentPosition();
    const s = p ? await near(p.lat, p.lng).catch(() => null) : null;
    setLocating(false);
    if (s) onPick(s); else setNote("We couldn't get your location. Search for your suburb or use the map.");
  };
  const many = far || (list ? new Set(list.map((s) => s.area)).size > 1 : false);
  return (
    <Screen title={title} onBack={onClose} why={why}>
      <div style={{ background: "var(--card)" }}>
        <label className="search">{Icon.search("var(--muted)")}<input autoCapitalize="none" autoCorrect="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search suburbs" /></label>
      </div>
      <div className="screen-body" style={{ background: "var(--card)" }}>
        {!q.trim() && (
          <div className="sp-acts hb-rows">
            <button disabled={locating} onClick={here}>{locIcon()}<span>{locating ? "Finding you…" : "Use my location"}</span></button>
            {hasMap && <button onClick={() => setMap(true)}>{mapIcon()}<span>Select on the map</span>{Icon.chevron("var(--faint)")}</button>}
          </div>
        )}
        {note && <p className="sp-note">{note}</p>}
        {far && <h3 className="sp-far sh">Further away</h3>}
        <div className="sp-list">
          {(list ?? []).map((s) => (
            <button key={s.id} onClick={() => onPick(s)}>
              <span><b>{s.name}</b>{many && <small>{s.area}, {s.state}</small>}</span>
              {s.id === value && Icon.tick("var(--emerald)")}
            </button>
          ))}
        </div>
        {list && list.length === 0 && <p className="sp-note">{failed ? "We couldn't load suburbs. Check your connection and try again." : q.trim() ? `No suburbs match "${q.trim()}".` : "No suburbs found near you. Search for yours."}</p>}
      </div>
      {map && <MapPick start={centre} onBack={() => setMap(false)} onPick={onPick} />}
    </Screen>
  );
}

// Full screen Apple map. Move it under the pin; the suburb at the pin shows at the bottom.
function MapPick({ start, onBack, onPick }: { start: { lat: number; lng: number }; onBack: () => void; onPick: (s: Sub) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const st = useRef<{ mk: any; map: any } | null>(null);
  const [sub, setSub] = useState<Sub | null>(null);
  const seq = useRef(0);
  const look = (lat: number, lng: number) => { const n = ++seq.current; near(lat, lng).then((s) => { if (n === seq.current) setSub(s); }).catch(() => {}); };
  useEffect(() => {
    let dead = false;
    loadMapKit().then((mk) => {
      if (dead || !mk || !box.current) return;
      const map = new mk.Map(box.current, { showsCompass: mk.FeatureVisibility.Hidden, showsMapTypeControl: false, showsZoomControl: false, showsUserLocationControl: false, isRotationEnabled: false,
        region: new mk.CoordinateRegion(new mk.Coordinate(start.lat, start.lng), new mk.CoordinateSpan(0.06, 0.06)) });
      map.addEventListener("region-change-end", () => look(map.center.latitude, map.center.longitude));
      st.current = { mk, map };
      look(start.lat, start.lng);
    });
    return () => { dead = true; st.current?.map?.destroy?.(); st.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const here = async () => {
    const p = await currentPosition();
    const s = st.current;
    if (p && s) s.map.setCenterAnimated(new s.mk.Coordinate(p.lat, p.lng));
  };
  return (
    <div className="sp-map" role="dialog" aria-label="Select on the map">
      <div className="m" ref={box} />
      <span className="pin"><svg width="44" height="56" viewBox="0 0 24 30" aria-hidden="true"><path d="M12 29s9-9.5 9-17A9 9 0 0 0 3 12c0 7.5 9 17 9 17z" fill="#0b6b4f" /><circle cx="12" cy="12" r="3.5" fill="#fff" /></svg></span>
      <button className="fab l" onClick={onBack} aria-label="Back">{Icon.back("var(--ink)")}</button>
      <button className="fab r" onClick={here} aria-label="Use my location">{locIcon()}</button>
      <div className="bar">
        <span><small>Your suburb</small><b>{sub?.name ?? "…"}</b></span>
        <button className="btn primary" disabled={!sub} onClick={() => sub && onPick(sub)}>Select</button>
      </div>
    </div>
  );
}

/* Edit profile (Grant, 2 Jan 2027): every detail is a field you type into right here, not a row that opens another screen.
   Photo big at the top, then Name, Contact, About you and Where you live, one Save that shows once something changes. */
export function EditProfileForm({ worker, onPhoto, pic, onSaved }: { worker: boolean; onPhoto: () => void; pic: string | null; onSaved: (msg: string) => void }) {
  const { session, profile, reload } = useSession();
  type F = { first: string; last: string; country: string; number: string; whatsapp: boolean; email: string; day: string; month: string; year: string;
    gender: string; nationality: string; suburb: number | null; subName: string; heard: string };
  const [f, setF] = useState<F | null>(null);
  const was = useRef<F | null>(null);
  const [pick, setPick] = useState<null | "cc" | "nationality" | "suburb" | "heard">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!session) return;
    Promise.all([
      sb.from("profiles").select("first_name,last_name,birth_date,gender,nationality,home_suburb_id,heard_from").eq("id", session.user.id).single(),
      sb.from("profile_contact").select("country,dial,phone,whatsapp").eq("id", session.user.id).maybeSingle(),
    ]).then(async ([{ data: p }, { data: c }]) => {
      const x = (p ?? {}) as Record<string, unknown>;
      const [y, m, d] = String(x.birth_date ?? "").split("-");
      let subName = "";
      if (x.home_suburb_id) { const { data: s } = await sb.from("suburbs").select("name").eq("id", x.home_suburb_id as number).maybeSingle(); subName = s?.name ?? ""; }
      const v: F = { first: String(x.first_name ?? ""), last: String(x.last_name ?? ""), country: c?.country || "AU",
        number: c ? String(c.phone).replace(`+${c.dial}`, "").replace(/(\d{3})(?=\d{3,})/g, "$1 ") : "", whatsapp: !!c?.whatsapp, email: session.user.email ?? "",
        day: d ? pad(String(Number(d))) : "", month: m ? pad(String(Number(m))) : "", year: y ?? "", gender: String(x.gender ?? ""), nationality: String(x.nationality ?? ""),
        suburb: (x.home_suburb_id as number | null) ?? null, subName, heard: String(x.heard_from ?? "") };
      was.current = v; setF(v);
    });
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f || !session) return <div className="pe2-wait" />;
  const set = (x: Partial<F>) => { setErr(""); setF((v) => (v ? { ...v, ...x } : v)); };
  const w = was.current!;
  const ch = (...k: (keyof F)[]) => k.some((x) => f[x] !== w[x]);
  const dirty = ch("first", "last", "country", "number", "whatsapp", "email", "day", "month", "year", "gender", "nationality", "suburb", "heard");
  const dc = DIAL_CODES.find(([c]) => c === f.country) ?? DIAL_CODES[0];
  const idLocked = profile?.id_status === "verified";
  const save = async () => {
    const bad = nameProblem(f.first, f.last); if (bad) return setErr(bad);
    const digits = f.number.replace(/\D/g, "").replace(/^0+/, "");
    if (digits && badMobile(f.country, digits)) return setErr("Check your mobile number");
    const email = f.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr("Check your email");
    const aboutCh = ch("day", "month", "year", "gender", "nationality", "heard");
    if (aboutCh) {
      const dd = Number(f.day), mm = Number(f.month), yy = Number(f.year), dt = new Date(Date.UTC(yy, mm - 1, dd));
      if (!dd || !mm || f.year.length !== 4 || dt.getUTCDate() !== dd || dt.getUTCMonth() !== mm - 1) return setErr("Check your date of birth");
      if (dt > adultCutoff()) return setErr("You need to be 18 or over to use Mahi Man");
      if (!f.gender) return setErr("Choose your gender, or Prefer not to say");
      if (!f.nationality) return setErr("Choose your nationality");
      if (!f.suburb) return setErr("Choose your suburb");
      if (!f.heard) return setErr("Tell us how you heard about us");
    }
    setBusy(true);
    try {
      if (ch("first", "last", "suburb")) await rpc("save_basics", { p_first: f.first.trim(), p_last: f.last.trim(), p_suburb: f.suburb });
      if (aboutCh) await rpc("save_profile", { p_first: f.first.trim(), p_middle: "", p_last: f.last.trim(), p_birth: `${f.year}-${pad(f.month)}-${pad(f.day)}`,
        p_gender: f.gender, p_nationality: f.nationality, p_suburb: f.suburb, p_heard: f.heard });
      if (ch("country", "number", "whatsapp")) await rpc("save_contact", { p_country: f.country, p_dial: dc[2], p_number: digits, p_whatsapp: !!digits && f.whatsapp });
      const newEmail = email !== (session.user.email ?? "").toLowerCase();
      if (newEmail) { const { error } = await sb.auth.updateUser({ email }); if (error) throw error; }
      await reload(); was.current = f; setBusy(false);
      onSaved(newEmail ? `Saved. Open the link we sent to ${email} to confirm it.` : "Saved");
    } catch (e) { setErr(errText(e)); setBusy(false); }
  };
  return (
    <div className={`pe2${worker ? "" : " c"}`}>
      <div className="pe2-photo">
        <button className="ava" onClick={onPhoto} aria-label="Change your photo">{pic ? <img src={pic} alt="" /> : <i>{(f.first || "?")[0]}</i>}</button>
        <button className="pe2-link" onClick={onPhoto}>Change photo</button>
      </div>

      <h2 className="pe2-h">Your name</h2>
      <div className="pe2-two">
        <label className="field"><span className="k">First name</span><input autoComplete="given-name" value={f.first} onChange={(e) => set({ first: e.target.value.slice(0, 60) })} /></label>
        <label className="field"><span className="k">Last name</span><input autoComplete="family-name" value={f.last} onChange={(e) => set({ last: e.target.value.slice(0, 60) })} /></label>
      </div>
      <p className="pe2-note">{idLocked ? "Use the name on your ID. " : ""}{worker ? "Customers see your first name and last initial." : "Workers see your first name and last initial."}</p>

      <h2 className="pe2-h">How we reach you</h2>
      <PhoneField label="Mobile" dc={dc} number={f.number} onPick={() => setPick("cc")} onNumber={(n) => set({ number: n })} />
      <button type="button" className={`pe2-tog${f.whatsapp ? " on" : ""}`} role="switch" aria-checked={f.whatsapp} onClick={() => set({ whatsapp: !f.whatsapp })}><span>This number is on WhatsApp</span><i /></button>
      <label className="field"><span className="k">Email</span><input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>

      <h2 className="pe2-h">About you</h2>
      <DobField day={f.day} month={f.month} year={f.year} onChange={set} />
      <span className="pe2-k">Gender</span>
      <div className="pe2-seg" role="radiogroup" aria-label="Gender">
        {GENDERS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.gender === k} className={f.gender === k ? "on" : ""} onClick={() => set({ gender: k })}>{l}</button>)}
      </div>
      <NationalityField value={f.nationality} onOpen={() => setPick("nationality")} />
      {!w.heard && <PickRow k="How you heard about us" v={f.heard} ph="Choose one" onOpen={() => setPick("heard")} />}

      <h2 className="pe2-h">Where you live</h2>
      <PickRow k="Home suburb" v={f.subName} ph="Choose your suburb" onOpen={() => setPick("suburb")} />
      <p className="pe2-note">{worker ? "Jobs near here come to you first. Nobody sees your street." : "Help near here comes to you first. Nobody sees your street."}</p>

      {err && <p className="err">{err}</p>}
      {dirty && <div className="pe2-save"><button className="btn primary block" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button></div>}

      {pick === "cc" && <SearchPicker title="Country code" placeholder="Search countries" value={[f.country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(null)} onChange={(v) => set({ country: String(v[0]) })} />}
      {pick === "nationality" && <SearchPicker title="Nationality" placeholder="Search nationalities" value={[f.nationality]} options={natOptions()} onClose={() => setPick(null)} onChange={(v) => set({ nationality: String(v[0]) })} />}
      {pick === "heard" && <SearchPicker title="How did you hear about us?" placeholder="Search" value={[f.heard]} options={HEARD.map((h) => ({ id: h, label: h }))} onClose={() => setPick(null)} onChange={(v) => set({ heard: String(v[0]) })} />}
      {pick === "suburb" && <SuburbPicker value={f.suburb} onClose={() => setPick(null)} onPick={(s) => { set({ suburb: s.id, subName: s.name }); setPick(null); }} />}
    </div>
  );
}
