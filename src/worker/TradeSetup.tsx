import { useEffect, useRef, useState } from "react";
import { avatarUrl, rpc, sb, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { DIAL_CODES, flag } from "../lib/people";
import { Icon, Loading, Screen, SearchPicker, StepHero, useToast } from "../ui/kit";
import { VerifiedTick } from "../customer/Offers";
import { SuburbPicker } from "../ui/Profile";
import { YEARS, splitAddress } from "../lib/format";
import { useAreas } from "../lib/area";
import { areaSuburbs } from "../lib/suburbs";
import { AddCredential, latestCreds, lc, useCatalog, useMine } from "./Skills";

/* The business profile: sole trader or company, business details, services, licences and certificates, done.
   Opened from Are you a business? straight after sign-up, or Create Business Profile on their profile.
   Their ID is already checked at sign-up, so it isn't asked again. Everything is saved before they can quote.
   Once it's all done, it opens on a summary instead: one row per part, each opening that step, and saving comes back here.
   /work/trade?edit=kind|business|trades|area|licences opens one part straight away. */

type Kind = "sole" | "company";
interface Area { id: number; name: string; postcode: string | null }
interface Business { kind: Kind | null; abn: string | null; acn: string | null; gst: boolean | null; name: string | null; address: string | null; dial: string | null; phone: string | null; email: string | null; website: string | null; established: string | null }
const INSURANCE = "Public liability insurance";
// The parts of a finished business profile, by the step that edits each (6 is the area step).
const SECTIONS: Record<string, number> = { kind: 1, business: 2, trades: 3, area: 6, licences: 4 };
const spaced = (d: string, at: number[]) => { const x = d.replace(/\D/g, ""); let o = ""; [...x].forEach((c, i) => { if (at.includes(i)) o += " "; o += c; }); return o; };
const abnOk = (v: string) => {
  const d = v.replace(/\D/g, "");
  if (d.length !== 11) return false;
  const w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  return [...d].reduce((s, c, i) => s + (Number(c) - (i === 0 ? 1 : 0)) * w[i], 0) % 89 === 0;
};

export function TradeSetup({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { profile, session } = useSession();
  const toast = useToast();
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [step, setStep] = useState(1); // 0 is the summary, once setup is done
  // Opened from the summary: saving or going back returns there, not onward through the steps.
  const [editing, setEditing] = useState(false);
  const [badAt, setBadAt] = useState(""); // the field whose problem shows under it (BRAND.md 7a), after they tap Next
  const [b, setB] = useState<Business>({ kind: null, abn: "", acn: "", gst: null, name: "", address: "", dial: "AU", phone: "", email: "", website: "", established: "" });
  const [trades, setTrades] = useState<number[] | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<"gst" | "dial" | "doc" | "town" | "year" | null>(null);
  const [have, setHave] = useState<number[] | null>(null);
  const [add, setAdd] = useState<number | null>(null);
  // Licences taken off the list on the Licences step: they can add them later, before they quote on jobs that need them.
  const [dropped, setDropped] = useState<number[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Types of work under each service (metal roofs, tile roofs, gutters...). They tick what they do; only those jobs reach them.
  const [workTypes, setWorkTypes] = useState<{ id: number; skill_id: number; name: string; sort: number }[]>([]);
  const [myTypes, setMyTypes] = useState<number[] | null>(null);
  useEffect(() => {
    sb.from("skill_types").select("id,skill_id,name,sort").eq("active", true).order("sort").then(({ data }) => setWorkTypes((data ?? []) as { id: number; skill_id: number; name: string; sort: number }[]));
    rpc<number[]>("my_skill_types").then((x) => setMyTypes(x ?? [])).catch(() => setMyTypes([]));
  }, []);
  // Where they work: their radius, plus suburbs or whole postcodes added on top (the Tablelands, Kuranda...).
  const [areas, setAreas] = useState<{ radius_km: number; base: { name: string; postcode: string | null } | null; extra: Area[] } | null>(null);
  useEffect(() => { rpc<{ radius_km: number; base: { name: string; postcode: string | null } | null; extra: Area[] }>("my_areas").then(setAreas).catch(() => {}); }, []);

  // What they've saved before, so editing starts from it.
  const [bizLoaded, setBizLoaded] = useState(false);
  useEffect(() => {
    rpc<Business | null>("trade_business").then((x) => {
      setBizLoaded(true);
      if (x) {
        const dial = DIAL_CODES.find(([, , d]) => d === (x.dial ?? "61"))?.[0] ?? "AU";
        setB({ kind: x.kind, abn: x.abn ? spaced(x.abn, [2, 5, 8]) : "", acn: x.acn ? spaced(x.acn, [3, 6]) : "", gst: x.gst, name: x.name ?? "", address: x.address ?? "",
          dial, phone: x.phone ?? "", email: x.email ?? "", website: x.website ?? "", established: x.established ? String(x.established) : "" });
      }
      // No business phone or email yet: start them with the ones on their account.
      if (x?.phone && x?.email) return;
      const email = session?.user.email ?? "";
      sb.from("profile_contact").select("country,dial,phone").maybeSingle().then(({ data: c }) => {
        setB((v) => ({ ...v, email: v.email || email,
          ...(c?.phone && !v.phone ? { dial: c.country || "AU", phone: String(c.phone).replace(`+${c.dial}`, "").replace(/(\d{3})(?=\d{3,})/g, "$1 ") } : {}) }));
      });
    }).catch(() => setBizLoaded(true));
  }, []);
  const tradeSkills = (cat?.skills ?? []).filter((k) => (k as { trade?: boolean }).trade && k.kind === "skill").sort((x, y) => x.name.localeCompare(y.name));
  useEffect(() => { if (mine && cat && trades == null) setTrades(mine.skills.filter((id) => tradeSkills.some((k) => k.id === id))); }, [mine, cat]); // eslint-disable-line react-hooks/exhaustive-deps
  // Come back to the first step still to do, not "How do you trade?" again. Once, and only if they haven't moved yet.
  // A finished business profile opens on the summary instead.
  const resumed = useRef(false);
  const [ready, setReady] = useState(false);
  const latest = mine ? latestCreds(mine.creds) : new Map();
  const insurance = cat?.creds.find((c) => c.name === INSURANCE);
  useEffect(() => {
    if (resumed.current || !bizLoaded || trades == null) return;
    resumed.current = true; setReady(true);
    if (step !== 1 || !b.kind) return;
    const complete = abnOk(b.abn ?? "") && !!(b.name ?? "").trim() && trades.length > 0;
    if (!complete) { setStep(!abnOk(b.abn ?? "") || !(b.name ?? "").trim() ? 2 : !trades.length ? 3 : 4); return; }
    const want = SECTIONS[new URLSearchParams(location.search).get("edit") ?? ""];
    if (want) open(want); else setStep(0);
  }, [bizLoaded, trades]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mine || !cat || have != null) return;
    setHave([...new Set([...(insurance ? [insurance.id] : []), ...[...latestCreds(mine.creds).keys()]])]);
  }, [mine, cat]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (x: Partial<Business>) => { setErr(""); setB({ ...b, ...x }); };
  // What was saved when a part was opened from the summary, so going back without saving drops the changes.
  const [snap, setSnap] = useState<{ b: Business; trades: number[] | null; myTypes: number[] | null } | null>(null);
  const open = (n: number) => { setErr(""); setSnap({ b, trades, myTypes }); setEditing(true); setStep(n); };
  const toSummary = (saved: boolean) => {
    setErr(""); setPick(null);
    if (!saved && snap) { setB(snap.b); setTrades(snap.trades); if (snap.myTypes) setMyTypes(snap.myTypes); }
    setSnap(null); setEditing(false); setStep(0);
    if (saved) toast("Saved");
  };
  const back = () => {
    setErr("");
    if (editing) toSummary(false);
    else if (step === 4) setStep(6); else if (step === 6) setStep(3); else if (step > 1 && step < 6) setStep(step - 1); else onBack();
  };
  // A greyed Next still answers a tap: it says what's missing instead of doing nothing.
  const bar = (label: string, ok: boolean, go: () => void, why?: string, onWhy?: () => void) => (
    <div className="bottombar" style={{ justifyContent: "flex-end" }}>
      {err && <span className="err ts-err">{err}</span>}
      <button className="btn primary" disabled={busy} style={ok ? undefined : { opacity: 0.45 }} onClick={() => (ok ? go() : onWhy ? onWhy() : why && setErr(why))}>{busy ? "Saving…" : label} {!busy && Icon.arrow("#fff")}</button>
    </div>
  );
  const dc = DIAL_CODES.find(([c]) => c === b.dial) ?? DIAL_CODES[0];

  // Loading what they've saved, unless they're brand new (then How do you trade? shows straight away).
  if (!ready && !(bizLoaded && !b.kind)) return <div className="screen" style={{ background: "var(--card)" }}><Loading onRetry={load} /></div>;

  if (step === 0) {
    const chev = Icon.chevron("var(--faint)");
    const services = tradeSkills.filter((k) => (trades ?? []).includes(k.id)).map((k) => k.name);
    const ins = insurance ? latest.get(insurance.id) : undefined;
    const tradeCreds = new Set(tradeSkills.map((k) => k.credential_type_id).filter(Boolean) as number[]);
    const licences = [...latest.entries()].filter(([id, c]) => id !== insurance?.id && tradeCreds.has(id) && c.status !== "rejected").length;
    const extra = areas?.extra.length ?? 0;
    const area = !areas ? "" : areas.base ? `Within ${areas.radius_km} km of ${areas.base.name}${extra ? `, plus ${extra} suburb${extra === 1 ? "" : "s"}` : ""}`
      : extra ? `${extra} suburb${extra === 1 ? "" : "s"}` : "Add the areas you cover";
    const rows: [string, string, number][] = [
      ["How you trade", b.kind === "company" ? "Company" : "Sole trader", 1],
      ["Business details", `${b.name}, ABN ${b.abn}`, 2],
      ["Services", services.join(", ") || "Select your services", 3],
      ["Area you cover", area, 6],
      ["Licences and insurance", [ins?.status === "verified" ? "Insured" : "Insurance being checked", licences ? `${licences} licence${licences === 1 ? "" : "s"}` : ""].filter(Boolean).join(", "), 4],
    ];
    return (
      <Screen title="Business profile" onBack={onBack}>
        <div className="screen-body p5">
          <section className="p5-panel">
            {rows.map(([t, v, n]) => (
              <button key={t} className="p5-li" onClick={() => open(n)}>
                <span className="stack" style={{ gap: 2 }}><b>{t}</b>{v && <span className="small muted light">{v}</span>}</span>{chev}
              </button>
            ))}
          </section>
        </div>
      </Screen>
    );
  }

  if (step === 1) return (
    <div className="screen" style={{ background: "var(--card)" }}>
      <StepHero title="How do you trade?" onBack={back} />
      <div className="st-body">
        <button className={`st-big gold${b.kind === "sole" ? " on" : ""}`} onClick={() => { set({ kind: "sole" }); setStep(2); }}>
          {Icon.face("var(--emerald)")}
          <span><b>Sole trader</b><small>You trade under your own ABN</small></span></button>
        <button className={`st-big em${b.kind === "company" ? " on" : ""}`} onClick={() => { set({ kind: "company" }); setStep(2); }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21V5l8-2v18M12 9h8v12M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2" /></svg>
          <span><b>Company</b><small>A Pty Ltd company with an ACN</small></span></button>
      </div>
    </div>
  );

  if (step === 2) {
    const company = b.kind === "company";
    // The address is saved as one line, "street, town STATE": the street is typed, the town is picked from the list.
    const addr = splitAddress(b.address ?? "");
    const setAddr = (street: string, town: string) => set({ address: town ? `${street.trim()}, ${town}` : street });
    const [whyAt, why] = !abnOk(b.abn ?? "") ? ["abn", "Add your ABN"]
      : company && ![0, 9].includes((b.acn ?? "").replace(/\D/g, "").length) ? ["acn", "Check your ACN, or leave it blank"]
      : b.gst == null ? ["gst", "Choose whether you're registered for GST"]
      : (b.name ?? "").trim().length < 2 ? ["name", "Add your business name"]
      : addr.street.trim().length < 3 ? ["street", "Add your street address"]
      : !addr.town ? ["town", "Choose your town or suburb"]
      : (b.phone ?? "").replace(/\D/g, "").length < 8 ? ["phone", "Add your business phone number"]
      : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((b.email ?? "").trim()) ? ["email", "Check your business email"] : ["", ""];
    // The problem shows under its own field, which turns red; it goes as soon as that field is right.
    const bad = (k: string) => badAt === k && whyAt === k;
    const cls = (base: string, k: string) => bad(k) ? `${base} bad` : base;
    const msg = (k: string) => bad(k) ? <p className="pf-badmsg" role="alert">{why}</p> : null;
    const ok = !why;
    const save = async () => {
      setBusy(true); setErr("");
      try {
        // A new Mahi Man Biz account has no worker record yet, so saving said "Finish your sign-up first". Make it here,
        // the same as the console does; it's safe to repeat.
        await rpc("become_worker");
        await rpc("trade_save_business", { p: { kind: b.kind, abn: b.abn, acn: b.acn, gst: b.gst, name: b.name, address: b.address, dial: dc[2], phone: b.phone, email: b.email, website: b.website, established: b.established } });
        if (editing) toSummary(true); else setStep(3);
      } catch (e) { setErr(errText(e)); }
      setBusy(false);
    };
    const abnDigits = (b.abn ?? "").replace(/\D/g, "");
    return (
      <div className="screen" style={{ background: "var(--card)" }}>
        <StepHero title={company ? "Your company" : "Your business"} sub="Customers see your business name on every quote." onBack={back} />
        <div className="step-body ts-form">
          <div className="sec">
            <h2 className="sh">Registration</h2>
            <label className={cls("field", "abn")}><span className="k">ABN</span><input inputMode="numeric" value={b.abn ?? ""} placeholder="11 digits" onChange={(e) => set({ abn: spaced(e.target.value.slice(0, 14), [2, 5, 8]).slice(0, 14) })} /></label>{msg("abn")}
            {abnDigits.length === 11 && !abnOk(abnDigits) && <span className="ts-bad">That ABN isn't right. Check the numbers.</span>}
            {company && <label className={cls("field", "acn")}><span className="k">ACN <span className="ts-opt">optional</span></span><input inputMode="numeric" value={b.acn ?? ""} placeholder="9 digits" onChange={(e) => set({ acn: spaced(e.target.value, [3, 6]).slice(0, 11) })} /></label>}{msg("acn")}
            <button className={cls("field sel", "gst")} onClick={() => setPick("gst")}><span className="k">Registered for GST</span><span className={b.gst == null ? "v ph" : "v"}>{b.gst == null ? "Choose one" : b.gst ? "Yes" : "No"}</span></button>{msg("gst")}
          </div>
          <div className="sec">
            <h2 className="sh">Business</h2>
            <label className={cls("field", "name")}><span className="k">{company ? "Trading name" : "Business or trading name"}</span><input value={b.name ?? ""} placeholder="The name customers see" onChange={(e) => set({ name: e.target.value })} /></label>{msg("name")}
            <button className="field sel" onClick={() => setPick("year")}><span className="k">Year started <span className="ts-opt">optional</span></span><span className={b.established ? "v" : "v ph"}>{b.established || "Choose one"}</span></button>
            <label className={cls("field", "street")}><span className="k">Street address</span><input autoComplete="address-line1" value={addr.street} placeholder="For example, 12 Smith Street" onChange={(e) => setAddr(e.target.value.replace(/,/g, ""), addr.town)} /></label>{msg("street")}
            <button className={cls("field sel", "town")} onClick={() => setPick("town")}><span className="k">Town or suburb</span><span className={addr.town ? "v" : "v ph"}>{addr.town || "Choose one"}</span></button>{msg("town")}
            <div className="ts-phone">
              <button className="field sel" onClick={() => setPick("dial")}><span className="k">Code</span><span className="v">{flag(dc[0])} +{dc[2]}</span></button>
              <label className={cls("field", "phone")}><span className="k">Business phone</span><input inputMode="tel" autoComplete="tel-national" value={b.phone ?? ""} placeholder="Mobile or landline" onChange={(e) => set({ phone: e.target.value.replace(/[^\d ]/g, "").slice(0, 16) })} /></label>
            </div>{msg("phone")}
            <label className={cls("field", "email")}><span className="k">Business email</span><input type="email" inputMode="email" autoComplete="email" value={b.email ?? ""} placeholder="Email for customers" onChange={(e) => set({ email: e.target.value.trim() })} /></label>{msg("email")}
            <label className="field"><span className="k">Website <span className="ts-opt">optional</span></span><input inputMode="url" value={b.website ?? ""} placeholder="Your website" onChange={(e) => set({ website: e.target.value.trim() })} /></label>
          </div>
        </div>
        {bar(editing ? "Save" : "Next", ok, save, why, () => { setErr(""); setBadAt(whyAt); window.setTimeout(() => document.querySelector(".ts-form .bad")?.scrollIntoView({ block: "center", behavior: "smooth" }), 30); })}
        {pick === "gst" && <SearchPicker title="Registered for GST" value={b.gst == null ? [] : [b.gst ? 1 : 0]} options={[{ id: 1, label: "Yes" }, { id: 0, label: "No" }]}
          onClose={() => setPick(null)} onChange={(v) => set({ gst: v[0] === 1 })} />}
        {pick === "year" && <SearchPicker title="Year started" placeholder="Search years" value={b.established ? [Number(b.established)] : []}
          options={YEARS.map((y) => ({ id: y, label: String(y) }))} onClose={() => setPick(null)} onChange={(v) => set({ established: v.length ? String(v[0]) : "" })} />}
        {pick === "town" && <SuburbPicker title="Town or suburb" why="Where your business is. Customers see it on your business page." value={null}
          onClose={() => setPick(null)} onPick={(t) => { setAddr(addr.street, `${t.name} ${t.state}`); setPick(null); }} />}
        {pick === "dial" && <SearchPicker title="Country code" placeholder="Search countries" value={[b.dial ?? "AU"]}
          options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(null)} onChange={(v) => set({ dial: String(v[0]) })} />}
      </div>
    );
  }

  if (step === 3) {
    const sel = trades ?? [];
    const picked = myTypes ?? [];
    const shown = tradeSkills.filter((k) => k.name.toLowerCase().includes(q.trim().toLowerCase()));
    const typesOf = (id: number) => workTypes.filter((t) => t.skill_id === id);
    const save = async () => {
      const missing = tradeSkills.find((k) => sel.includes(k.id) && typesOf(k.id).length && !typesOf(k.id).some((t) => picked.includes(t.id)));
      if (missing) { setErr(`Tick the jobs you do in ${missing.name.toLowerCase()}.`); return; }
      setBusy(true); setErr("");
      try {
        await rpc("trade_set_trades", { p_skills: sel });
        for (const k of tradeSkills.filter((x) => typesOf(x.id).length)) {
          await rpc("save_skill_types", { p_skill: k.id, p_types: sel.includes(k.id) ? typesOf(k.id).filter((t) => picked.includes(t.id)).map((t) => t.id) : [] });
        }
        await load();
        // A new service can need a licence they haven't sent yet: that step comes next, then back to the summary.
        const lacking = tradeSkills.some((k) => sel.includes(k.id) && k.credential_type_id && !(latest.has(k.credential_type_id) && latest.get(k.credential_type_id).status !== "rejected"));
        if (editing && lacking) { setSnap({ b, trades: sel, myTypes }); setStep(4); } else if (editing) toSummary(true); else setStep(6);
      }
      catch (e) { setErr(errText(e)); }
      setBusy(false);
    };
    return (
      <div className="screen" style={{ background: "var(--card)" }}>
        <StepHero title="Your services" sub="Select every service you offer, then tick the jobs you do. You'll only get the jobs you tick." onBack={back} />
        <div className="ts-search"><label className="search">{Icon.search("var(--muted)")}<input autoCapitalize="none" autoCorrect="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search services" /></label></div>
        <div className="screen-body" style={{ background: "var(--card)" }}>
          {shown.map((k) => {
            const on = sel.includes(k.id);
            const needs = k.credential_type_id ? cat?.creds.find((c) => c.id === k.credential_type_id)?.name : null;
            const kinds = typesOf(k.id);
            return (
              <div key={k.id}>
                <button className="opt" onClick={() => { setErr(""); setTrades(on ? sel.filter((x) => x !== k.id) : [...sel, k.id]); }}>
                  <span className="stack" style={{ gap: 2 }}><b>{k.name}</b>{needs && <span className="small muted light">Needs your {lc(needs)}</span>}</span>
                  <span className="on" style={{ width: 22, display: "flex" }}>{on && Icon.tick("var(--emerald)")}</span>
                </button>
                {on && kinds.length > 0 && (
                  <div className="ts-kinds">
                    {kinds.map((t) => {
                      const tick = picked.includes(t.id);
                      return (
                        <button key={t.id} className={tick ? "on" : ""} onClick={() => { setErr(""); setMyTypes(tick ? picked.filter((x) => x !== t.id) : [...picked, t.id]); }}>
                          <i>{tick && Icon.tick("#fff", 14)}</i>{t.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {shown.length === 0 && <p className="muted" style={{ padding: 20 }}>Nothing matches "{q.trim()}". Try another word, like plumbing or roofing.</p>}
        </div>
        <div className="bottombar">
          <span className="small muted">{err ? <span className="err">{err}</span> : sel.length ? `${sel.length} selected` : ""}</span>
          <button className="btn primary" disabled={busy} style={sel.length ? undefined : { opacity: 0.45 }} onClick={() => (sel.length ? save() : setErr("Select at least one service."))}>{busy ? "Saving…" : editing ? "Save" : "Next"} {!busy && Icon.arrow("#fff")}</button>
        </div>
      </div>
    );
  }

  // Where they work: everything within their radius, plus suburbs or whole postcodes they add.
  if (step === 6) return (
    <AreasStep areas={areas} onBack={back} onSaved={(extra) => { setAreas(areas ? { ...areas, extra } : areas); if (editing) toSummary(true); else setStep(4); }} />
  );

  if (step === 4) {
    // Insurance, any licence their services need, and the other trade licences and tickets.
    const needed = new Set(tradeSkills.filter((k) => (trades ?? []).includes(k.id) && k.credential_type_id).map((k) => k.credential_type_id as number));
    // The licences their services need are always on the list: it was set before services were picked, so a plumber was never asked for a plumbing licence.
    const list = [...new Set([...(have ?? []), ...needed])].filter((id) => !dropped.includes(id) || latest.has(id));
    const tradeIds = new Set(tradeSkills.map((k) => k.credential_type_id).filter(Boolean) as number[]);
    const types = (cat?.creds ?? []).filter((c) => c.name === INSURANCE || needed.has(c.id) || tradeIds.has(c.id) || ["QBCC licence", "White Card", "First aid certificate"].includes(c.name));
    const allOk = list.every((id) => latest.has(id) && latest.get(id).status !== "rejected");
    return (
      <div className="screen" style={{ background: "var(--card)" }}>
        <StepHero title="Licences and certificates" why="Licensed jobs only go to tradies with the right licence. We check your licence, and customers see that it's verified." onBack={back} />
        <div className="step-body">
          {list.map((id) => {
            const t = types.find((x) => x.id === id) ?? cat?.creds.find((x) => x.id === id);
            const c = latest.get(id);
            return (
              <div key={id} className="ts-doc">
                <span className="ts-dt"><b>{t?.name ?? "Licence"}</b>{!c && (t?.name === INSURANCE ? <span className="ts-st">You need this to quote</span>
                  : needed.has(id) ? <span className="ts-st">You need this for {tradeSkills.filter((k) => k.credential_type_id === id && (trades ?? []).includes(k.id)).map((k) => k.name.toLowerCase()).join(", ")}</span> : null)}</span>
                {c?.status === "verified" ? <span className="ts-up">{Icon.tick("var(--emerald)", 20)}Verified</span>
                  : c?.status === "pending" ? <span className="ts-up">{Icon.tick("var(--emerald)", 20)}Uploaded</span>
                  : <button className="btn primary small" onClick={() => setAdd(id)}>{Icon.camera("#fff")} {c ? "Send again" : "Upload proof"}</button>}
                {!c && <button className="ts-rm" onClick={() => setDropped([...dropped, id])} aria-label={`Remove ${t?.name ?? "licence"}`}>{Icon.x("var(--muted)")}</button>}
              </div>
            );
          })}
          {/* What they must have comes first; anything extra they hold goes underneath. */}
          <button className="field sel" onClick={() => setPick("doc")}><span className="v">Add another licence or ticket</span></button>
        </div>
        {!allOk && <p className="ts-later">You can add these later. You need them before you quote on jobs that need them.</p>}
        {bar(editing ? "Done" : "Next", true, () => (editing ? toSummary(true) : setStep(5)))}
        {pick === "doc" && <SearchPicker title="What do you have?" multi placeholder="Search" value={list}
          options={types.map((t) => ({ id: t.id, label: t.name }))}
          onClose={() => setPick(null)} onChange={(v) => { setDropped(dropped.filter((d) => !v.map(Number).includes(d))); setHave([...new Set(v.map(Number))]); }} />}
        {add != null && cat && <AddCredential types={cat.creds} initial={add} onBack={() => setAdd(null)} onSaved={() => { setAdd(null); load(); toast("Sent for checking"); }} />}
      </div>
    );
  }

  const pic = avatarUrl(profile?.photo_path);
  const ins = insurance ? latest.get(insurance.id) : undefined;
  const services = tradeSkills.filter((k) => (trades ?? []).includes(k.id)).map((k) => k.name);
  // Insurance first, then the licence each of their services needs.
  const needIds = [...new Set([...(insurance ? [insurance.id] : []), ...tradeSkills.filter((k) => (trades ?? []).includes(k.id) && k.credential_type_id).map((k) => k.credential_type_id as number)])];
  const list4 = needIds.map((id) => ({ id, name: cat?.creds.find((c) => c.id === id)?.name ?? "Licence" }));
  const allChecked = profile?.id_status === "verified" && needIds.every((id) => latest.get(id)?.status === "verified");
  void ins;
  return (
    <div className="screen" style={{ background: "var(--card)" }}>
      <div className="ts-done">
        <div className="ts-hero" style={pic ? { backgroundImage: `url("${pic}")` } : undefined}>
          <button className="ts-back" onClick={back} aria-label="Back">{Icon.back("#fff")}</button>
          <span className="ts-name">{b.name} {profile?.id_status === "verified" && <VerifiedTick s={26} on="dark" />}</span>
          <span className="ts-sub">{profile?.full_name}</span>
        </div>
        {/* Every check on its own line with where it's at, so nothing reads as part of something else. */}
        <div className="ts-checks ts-list">
          <span>{Icon.tick("var(--emerald)", 20)}<b>ABN</b><em className="ok">Valid</em></span>
          <span>{profile?.id_status === "verified" ? Icon.tick("var(--emerald)", 20) : <i />}<b>Your ID</b>
            <em className={profile?.id_status === "verified" ? "ok" : "wait"}>{profile?.id_status === "verified" ? "Verified" : profile?.id_status === "pending" ? "Checking" : "Not verified yet"}</em></span>
          {list4.map(({ id, name }) => {
            const c = latest.get(id);
            return <span key={id}>{c?.status === "verified" ? Icon.tick("var(--emerald)", 20) : <i />}<b>{name}</b>
              <em className={c?.status === "verified" ? "ok" : "wait"}>{c?.status === "verified" ? "Verified" : c?.status === "rejected" ? "Send it again" : c ? "Checking" : "Not sent"}</em></span>;
          })}
        </div>
        <p className="ts-svc"><small>Your services</small>{services.join(", ")}</p>
        <p className="ts-next">{allChecked ? "You're all set. Trade jobs in your area come straight to you." : "We check these within a few hours. You can quote as soon as they're approved."}</p>
      </div>
      <div className="bottombar" style={{ justifyContent: "flex-end" }}><button className="btn primary" onClick={onDone}>Next {Icon.arrow("#fff")}</button></div>
    </div>
  );
}

/* Straight after sign-up, once: are they a business? Yes opens the business profile; No I am not goes to jobs.
   Later, Create Business Profile on their profile page opens the same steps. */
export function TradieAsk({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className="screen ta">
      <section className="hero ta-hero">
        <img className="mascot" src="/mascot.png" alt="" />
        <h1 className="mid">Are you a<br />business?</h1>
        <div className="ta-go">
          <button className="btn ta-yes" onClick={onYes}>Complete your business profile</button>
          <button className="btn ta-no" onClick={onNo}>No, I'm not</button>
        </div>
      </section>
    </div>
  );
}

// Where a business works: whole regions (Cairns, the Tablelands...), and single suburbs or postcodes on top.
// Nobody knows postcodes, so regions come first: one tap adds every suburb in it. Typing finds a region, a suburb or a postcode.
export function AreasStep({ areas, onBack, onSaved, title = "Where you work" }: {
  areas: { radius_km: number; base: { name: string; postcode: string | null } | null; extra: Area[] } | null;
  onBack: () => void; onSaved: (extra: Area[]) => void; title?: string;
}) {
  const [extra, setExtra] = useState<Area[]>(areas?.extra ?? []);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<(Area & { state: string; km: number | null })[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const regions = (useAreas() ?? []).filter((r) => r.active && r.country === "AU");
  // The suburbs in each region, loaded when it's tapped or already part of what they cover.
  const [inRegion, setInRegion] = useState<Record<number, Area[]>>({});
  const [loading, setLoading] = useState<number | null>(null);
  useEffect(() => { setExtra(areas?.extra ?? []); }, [areas]);
  // Which regions their saved suburbs belong to, so a whole region shows as one region, not 200 suburbs.
  useEffect(() => {
    const ids = (areas?.extra ?? []).map((a) => a.id);
    if (!ids.length) return;
    sb.from("suburbs").select("area_id").in("id", ids).then(async ({ data }) => {
      const rs = [...new Set((data ?? []).map((r: { area_id: number }) => r.area_id))];
      const got: Record<number, Area[]> = {};
      for (const r of rs) got[r] = await areaSuburbs<Area>(r, "id,name,postcode").catch(() => []);
      setInRegion((m) => ({ ...m, ...got }));
    });
  }, [areas]);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return; }
    const h = setTimeout(() => rpc<(Area & { state: string; km: number | null })[]>("area_find", { p_q: t }).then((x) => setHits(x ?? [])).catch(() => setHits([])), 200);
    return () => clearTimeout(h);
  }, [q]);
  const has = (id: number) => extra.some((a) => a.id === id);
  const add = (list: Area[]) => { setErr(""); setExtra((e) => [...e, ...list.filter((a) => !e.some((x) => x.id === a.id))]); setQ(""); };
  const whole = (r: number) => !!inRegion[r]?.length && inRegion[r].every((a) => has(a.id));
  const tapRegion = async (r: number) => {
    setErr("");
    const subs = inRegion[r] ?? await (async () => { setLoading(r); const x = await areaSuburbs<Area>(r, "id,name,postcode").catch(() => [] as Area[]); setLoading(null); setInRegion((m) => ({ ...m, [r]: x })); return x; })();
    if (!subs.length) { setErr("We couldn't load that region. Try again."); return; }
    if (whole(r)) { const ids = new Set(subs.map((a) => a.id)); setExtra((e) => e.filter((a) => !ids.has(a.id))); } else add(subs);
  };
  const pc = /^\d{4}$/.test(q.trim()) ? hits.filter((h) => h.postcode === q.trim()) : [];
  const t = q.trim().toLowerCase();
  const regionHits = t ? regions.filter((r) => r.name.toLowerCase().includes(t)) : [];
  const wholeRegions = regions.filter((r) => whole(r.id));
  const inWhole = new Set(wholeRegions.flatMap((r) => inRegion[r.id].map((a) => a.id)));
  const loose = extra.filter((a) => !inWhole.has(a.id));
  const byPostcode = loose.reduce<Record<string, Area[]>>((m, a) => { const k = a.postcode ?? "Other"; (m[k] = m[k] ?? []).push(a); return m; }, {});
  const save = async () => {
    setBusy(true); setErr("");
    try { await rpc("save_extra_areas", { p_suburbs: extra.map((a) => a.id) }); onSaved(extra); }
    catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const regionRow = (r: (typeof regions)[number]) => (
    <button key={r.id} className="opt" onClick={() => tapRegion(r.id)} disabled={loading === r.id}>
      <span className="stack" style={{ gap: 2 }}><b>{r.name} region</b><span className="small muted light">{loading === r.id ? "Adding…" : `${r.state}, every suburb`}</span></span>
      {whole(r.id) ? Icon.tick("var(--emerald)") : Icon.plus("var(--emerald)")}
    </button>
  );
  return (
    <div className="screen" style={{ background: "var(--card)" }}>
      <StepHero title={title} sub={areas?.base ? `You cover everything within ${areas.radius_km} km of ${areas.base.name}. Add whole regions or single suburbs.` : "Add the regions you work in. You can add single suburbs too."} onBack={onBack} />
      <div className="ts-search"><label className="search">{Icon.search("var(--muted)")}<input autoCapitalize="none" autoCorrect="off" spellCheck={false} value={q} inputMode="search" onChange={(e) => setQ(e.target.value)} placeholder="Region, town or suburb" /></label></div>
      <div className="screen-body" style={{ background: "var(--card)" }}>
        {regionHits.map(regionRow)}
        {pc.length > 0 && (
          <button className="opt" onClick={() => add(pc)}>
            <span className="stack" style={{ gap: 2 }}><b>Every suburb in {q.trim()}</b><span className="small muted light">{pc.map((h) => h.name).join(", ")}</span></span>
            {Icon.plus("var(--emerald)")}
          </button>
        )}
        {hits.filter((h) => !pc.includes(h)).map((h) => (
          <button key={h.id} className="opt" onClick={() => add([h])} disabled={has(h.id)}>
            <span className="stack" style={{ gap: 2 }}><b>{h.name} {h.postcode}</b><span className="small muted light">{h.state}{h.km != null ? `, ${h.km} km away` : ""}</span></span>
            {has(h.id) ? Icon.tick("var(--emerald)") : Icon.plus("var(--emerald)")}
          </button>
        ))}
        {!t && (extra.length > 0 && <>
          <h2 className="sh ar-h">You cover</h2>
          {wholeRegions.length > 0 && <div className="ar-pc"><b>Regions</b><div>{wholeRegions.map((r) => <button key={r.id} onClick={() => tapRegion(r.id)}>{r.name} region{Icon.x("currentColor")}</button>)}</div></div>}
          {Object.entries(byPostcode).map(([code, list]) => (
            <div key={code} className="ar-pc">
              <b>{code}</b>
              <div>{list.map((a) => <button key={a.id} onClick={() => setExtra(extra.filter((x) => x.id !== a.id))}>{a.name}{Icon.x("currentColor")}</button>)}</div>
            </div>
          ))}
        </>)}
        {!t && <><h2 className="sh ar-h">Regions</h2>{regions.filter((r) => !whole(r.id)).map(regionRow)}</>}
      </div>
      <div className="bottombar">
        <span className="small muted">{err ? <span className="err">{err}</span> : extra.length ? `${extra.length} suburb${extra.length === 1 ? "" : "s"}` : ""}</span>
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"} {!busy && Icon.arrow("#fff")}</button>
      </div>
    </div>
  );
}
