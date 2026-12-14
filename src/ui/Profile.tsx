import { useEffect, useRef, useState } from "react";
import { rpc, sb, type Profile, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { useArea, useHere } from "../lib/area";
import { currentPosition } from "../lib/trip";
import { DIAL_CODES, GENDERS, HEARD, NATIONALITIES, flag } from "../lib/people";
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
type Sub = { id: number; name: string; area: string; state: string; lat: number; lng: number; km: number | null };
const pad = (s: string) => (s.length === 1 ? `0${s}` : s);

/* Date of birth: tapping it opens the phone's own date picker (wheels on iPhone, a calendar on Android).
   Shown as "15 March 1992". Nobody under 18 can pick a date. */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function DobField({ day, month, year, onChange }: { day: string; month: string; year: string; onChange: (x: { day: string; month: string; year: string }) => void }) {
  const has = day && month && year.length === 4;
  const iso = has ? `${year}-${pad(month)}-${pad(day)}` : "";
  const take = (v: string) => { const [y, m, d] = v.split("-"); if (y && m && d) onChange({ day: d, month: m, year: y }); };
  const t = new Date(); const max = `${t.getFullYear() - 18}-${pad(String(t.getMonth() + 1))}-${pad(String(t.getDate()))}`;
  return (
    <label className="pf-pick">
      <span className="k">Date of birth</span>
      <span className={has ? "v" : "v ph"}>{has ? `${Number(day)} ${MONTHS[Number(month) - 1] ?? ""} ${year}` : "Choose your birthday"}</span>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="1.8" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></svg>
      {/* Empty, the picker opens on 1995 rather than today, so nobody scrolls back 30 years. */}
      <input type="date" value={iso || "1995-01-01"} max={max} min="1920-01-01" aria-label="Date of birth"
        onChange={(e) => take(e.target.value)} />
    </label>
  );
}

/* Gender: four buttons, tap one. */
function GenderChoice({ value, onChange }: { value: string; onChange: (g: string) => void }) {
  return (
    <div className="pf-gender" role="radiogroup" aria-label="Gender">
      <span className="k">Gender</span>
      <div>{GENDERS.map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{label}</button>)}</div>
    </div>
  );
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
    if (!f.gender) return setErr("Select your gender, or Prefer not to say");
    if (!f.nationality) return setErr("Select your nationality");
    if (!f.suburb) return setErr("Select your suburb");
    if (!f.heard) return setErr("Tell us how you heard about us");
    const dial = DIAL_CODES.find(([c]) => c === f.country)?.[2] ?? "";
    const digits = f.number.replace(/\D/g, "").replace(/^0+/, "");
    if (digits && (digits.length < 6 || dial.length + digits.length > 15)) return setErr("Check your mobile number");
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
      <NameFields value={f.name} onChange={(name) => set({ name })} />
      <h3 className="pf-h sh">About you</h3>
      <DobField day={f.day} month={f.month} year={f.year} onChange={set} />
      <GenderChoice value={f.gender} onChange={(gender) => set({ gender })} />
      <NationalityField value={f.nationality} onOpen={() => setPick("nationality")} />
      <PickRow k="Your suburb" v={subName} ph="Choose your suburb" onOpen={() => setPick("suburb")} />
      <PickRow k="How you heard about us" v={f.heard} ph="Choose one" onOpen={() => setPick("heard")} />
      <h3 className="pf-h sh">Mobile</h3>
      <div className="pf-mob">
        <button className="field sel" onClick={() => setPick("dial")}><span className="k">Country code</span><span className="v">{flag(dc[0])} +{dc[2]}</span></button>
        <label className="field"><span className="k">Number</span><input inputMode="tel" autoComplete="tel-national" value={f.number} placeholder="Mobile number" onChange={(e) => set({ number: e.target.value.replace(/[^\d ]/g, "").slice(0, 16) })} /></label>
      </div>
      <div className="pf-wa"><WaMark /><span>This number is on WhatsApp</span>
        <button className={f.whatsapp ? "on" : ""} role="switch" aria-checked={f.whatsapp} aria-label="This number is on WhatsApp" onClick={() => set({ whatsapp: !f.whatsapp })}><i /></button></div>
      <span className="small light muted" style={{ display: "block", marginTop: 10 }}>You need to be 18 or over. Only the Mahi Man team sees your date of birth, gender, nationality and mobile.</span>
      {err && <p className="err">{err}</p>}
      <button className="btn primary block" style={{ marginTop: 18 }} disabled={busy} onClick={save}>{busy ? "Saving…" : button}</button>

      {pick === "gender" && <SearchPicker title="Gender" placeholder="Search" value={[f.gender]} options={GENDERS.map(([id, label]) => ({ id, label }))} onClose={() => setPick(null)} onChange={(v) => set({ gender: String(v[0]) })} />}
      {pick === "nationality" && <SearchPicker title="Nationality" placeholder="Search nationalities" value={[f.nationality]} options={natOptions()} onClose={() => setPick(null)} onChange={(v) => set({ nationality: String(v[0]) })} />}
      {pick === "suburb" && <SuburbPicker value={f.suburb} onClose={() => setPick(null)} onPick={(s) => { setSubName(s.name); set({ suburb: s.id }); setPick(null); }} />}
      {pick === "dial" && <SearchPicker title="Country code" placeholder="Search countries" value={[f.country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(null)} onChange={(v) => set({ country: String(v[0]) })} />}
      {pick === "heard" && <SearchPicker title="How did you hear about us?" placeholder="Search" value={[f.heard]} options={HEARD.map((h) => ({ id: h, label: h }))} onClose={() => setPick(null)} onChange={(v) => set({ heard: String(v[0]) })} />}
    </>
  );
}

/* Sign-up, the short version: first and last name and mobile. Workers also give where they're based.
   Date of birth and nationality come from the ID check; gender and how they heard about us are asked later and never block. */
export function QuickProfileForm({ worker = false, button, onSaved }: { worker?: boolean; button: string; onSaved: () => void }) {
  const { session, reload } = useSession();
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
    sb.from("profiles").select("first_name,last_name").eq("id", session.user.id).maybeSingle().then(({ data }) => {
      if (data?.first_name) setFirst(String(data.first_name));
      if (data?.last_name) setLast(String(data.last_name));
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
    if (!first.trim()) return setErr("Add your first name");
    if (!last.trim()) return setErr("Add your last name");
    const dial = DIAL_CODES.find(([c]) => c === country)?.[2] ?? "";
    const digits = number.replace(/\D/g, "").replace(/^0+/, "");
    if (digits.length < 6 || dial.length + digits.length > 15) return setErr("Add your mobile number");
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
      <h3 className="qp-h sh">Your name</h3>
      <div className="qp-names">
        <label className="field big"><input placeholder="First name" value={first} onChange={(e) => { setFirst(e.target.value); setErr(""); }} autoComplete="given-name" autoCapitalize="words" /></label>
        <label className="field big"><input placeholder="Last name" value={last} onChange={(e) => { setLast(e.target.value); setErr(""); }} autoComplete="family-name" autoCapitalize="words" /></label>
      </div>
      <h3 className="qp-h sh">Mobile</h3>
      <div className="pf-mob">
        <button className="field big sel" onClick={() => setPick("dial")}><span className="v">{flag(dc[0])} +{dc[2]}</span></button>
        <label className="field big"><input inputMode="tel" autoComplete="tel-national" value={number} placeholder="Mobile number" onChange={(e) => { setNumber(e.target.value.replace(/[^\d ]/g, "").slice(0, 16)); setErr(""); }} /></label>
      </div>
      <p className="qp-why">{Icon.info("var(--emerald)")}<span>{worker ? "Customers see your first name. Only the customer you're working for and the Mahi Man team can see your mobile number." : "Your worker sees your first name. They can use your mobile number to reach you on the day of the job."}</span></p>
      {worker && <>
        <h3 className="pf-h sh">Where you're based</h3>
        <button className="btn primary block" disabled={locating} onClick={here}>{Icon.pin("#fff")}{locating ? "Finding you…" : "Use my current location"}</button>
        {locNote && <p className="qp-off">{locNote}</p>}
        <button className="field big sel qp-gap" onClick={() => setPick("suburb")}><span className={sub ? "v" : "v ph"}>{sub ? `${sub.name}, ${sub.state}` : "Suburb"}</span></button>
        <p className="qp-why">{Icon.info("var(--emerald)")}<span>We use this to show you jobs near you. You can change it at any time on your Profile, under Account.</span></p>
      </>}
      {err && <p className="err">{err}</p>}
      <button className="btn primary block" style={{ marginTop: 18 }} disabled={busy} onClick={save}>{busy ? "Saving…" : button}</button>
      {pick === "suburb" && <SuburbPicker value={sub?.id ?? null} onClose={() => setPick(null)} onPick={(s) => { setSub(s); setPick(null); setErr(""); }} />}
      {pick === "dial" && <SearchPicker title="Country code" placeholder="Search countries" value={[country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(null)} onChange={(v) => setCountry(String(v[0]))} />}
    </>
  );
}

/* Your account, Contact, Edit: only the mobile and the email. */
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
    if (digits && (digits.length < 6 || dial.length + digits.length > 15)) return setErr("Check your mobile number");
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
          <div className="pf-mob pe-mob">
            <button className="field sel" onClick={() => setPick(true)}><span className="k">Country code</span><span className="v">{flag(dc[0])} +{dc[2]}</span></button>
            <label className="field"><span className="k">Number</span><input inputMode="tel" autoComplete="tel-national" value={f.number} placeholder="Mobile number" onChange={(e) => set({ number: e.target.value.replace(/[^\d ]/g, "").slice(0, 16) })} /></label>
          </div>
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
    if (!f.gender) return setErr("Select your gender, or Prefer not to say");
    if (!f.nationality) return setErr("Select your nationality");
    if (!f.suburb) return setErr("Select your suburb");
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
    <Screen title="About you" onBack={onBack} why="Only your age can show on your profile. The Mahi Man team sees the rest. If you're 60 or over, you pay no booking fees.">
      <div className="screen-body pe-body">
        {d && (<>
          <DobField day={f.day} month={f.month} year={f.year} onChange={set} />
          <GenderChoice value={f.gender} onChange={(gender) => set({ gender })} />
          <NationalityField value={f.nationality} onOpen={() => setPick("nationality")} />
          {ask.suburb && <PickRow k="Your suburb" v={f.subName} ph="Choose your suburb" onOpen={() => setPick("suburb")} />}
          {ask.heard && <PickRow k="How you heard about us" v={f.heard} ph="Choose one" onOpen={() => setPick("heard")} />}
        </>)}
        {err && <p className="err">{err}</p>}
      </div>
      <div className="pe-foot"><button className="btn primary block" disabled={!d || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
      {pick === "gender" && <SearchPicker title="Gender" placeholder="Search" value={[f.gender]} options={GENDERS.map(([id, label]) => ({ id, label }))} onClose={() => setPick(null)} onChange={(v) => set({ gender: String(v[0]) })} />}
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
function SuburbPicker({ value, onClose, onPick }: { value: number | null; onClose: () => void; onPick: (s: Sub) => void }) {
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
    <Screen title="Your suburb" onBack={onClose} why="We use your suburb to show you jobs and help near you. Nobody sees your street.">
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
