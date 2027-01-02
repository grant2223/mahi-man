import { useEffect, useMemo, useState } from "react";
import { avatarUrl, rpc, sb } from "../lib/supabase";
import { Screen, SearchPicker, useToast, type Option } from "../ui/kit";
import { groupEmail } from "../../supabase/functions/send-group-email/group.ts";
import { fmt } from "./Users";

/* Email a group (Broadcast > Email a group): pick who, write a headline, a few short lines and one button, see the real
   email as it arrives (drawn by the same code that sends it), send a test to yourself, then send it. Test accounts are
   left out unless you pick "Test accounts only"; so is anyone who turned off Mahi Man emails. */

type F = { people?: string; stage?: "approved" | "setup"; area?: number; skill?: number; last_in?: string };
type Msg = { subject: string; headline: string; hello: string; cardTitle: string; cardSub: string; body: string; button: string; url: string; photo: string };
type Sent = { id: number; subject: string; audience: string | null; reached: number; at: string };
const PEOPLE: [string, string][] = [["workers", "Workers"], ["trade", "Mahi Man for Business"], ["customers", "Customers"], ["everyone", "Everyone"], ["test", "Test accounts only"]];
const LAST_IN: [string, string][] = [["1", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["not30", "Not in 30 days"]];
const OPENS: [string, string][] = [["/work", "Do work: jobs near you"], ["/billing", "Credit and Premium"], ["/", "Get help: post a job"], ["/plus", "Plus"], ["/offers", "Local offers"], ["/jobs", "My jobs"]];
const PHOTOS: [string, string][] = [["hero/electrical.jpg", "Electrician"], ["hero/plumbing.jpg", "Plumber"], ["hero/moving.jpg", "Moving"], ["hero/cleaning.jpg", "Cleaning"],
  ["hero/assembly.jpg", "Flat-pack"], ["hero/home-help.jpg", "Help at home"], ["hero/mechanic.jpg", "Mechanic"], ["", "No photo"]];
// Emails written before, to start from.
const STARTS: { name: string; f: F; m: Msg }[] = [{
  name: "Premium is on us (Mahi Man for Business)", f: { people: "trade", stage: "approved" },
  m: { subject: "Welcome to Mahi Man. Premium is on us.", headline: "Premium is on us", hello: "Thanks for joining, {first}.",
    cardTitle: "Premium, free", cardSub: "Your first 5 quotes on $1,000+ jobs", button: "See jobs near you", url: "/work", photo: "hero/electrical.jpg",
    body: "Leads are free on jobs under $1,000. Jobs of $1,000 and up are for Premium, and your first 5 quotes on them are on us. No top-ups and no commission.\n\n"
      + "Every job near you is in the app, with what you still need to add to take it." },
}, {
  name: "Premium is on us, finish setting up (Mahi Man for Business)", f: { people: "trade", stage: "setup" },
  m: { subject: "Premium is on us. Finish setting up.", headline: "Premium is on us", hello: "Thanks for joining, {first}.",
    cardTitle: "Premium, free", cardSub: "Your first 5 quotes on $1,000+ jobs", button: "Finish setting up", url: "/work", photo: "hero/electrical.jpg",
    body: "Leads are free on jobs under $1,000. Jobs of $1,000 and up are for Premium, and your first 5 quotes on them are on us. No top-ups and no commission.\n\n"
      + "Verify your ID and finish your profile, and jobs near you start coming to your phone." },
}];
const ppl = (c: number) => `${fmt(c)} ${c === 1 ? "person" : "people"}`;

export function GroupEmail({ tabs }: { tabs: React.ReactNode }) {
  const toast = useToast();
  const [f, setF] = useState<F>(STARTS[0].f);
  const [m, setM] = useState<Msg>(STARTS[0].m);
  const [count, setCount] = useState<{ sendable: number; left_out: number } | null>(null);
  const [areas, setAreas] = useState<{ id: number; name: string }[]>([]);
  const [skills, setSkills] = useState<{ id: number; name: string }[]>([]);
  const [pick, setPick] = useState<"people" | "area" | "skill" | "last_in" | "opens" | "photo" | "start" | null>(null);
  const [seeWho, setSeeWho] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"" | "test" | "send">("");
  const [sent, setSent] = useState<Sent[]>([]);
  const loadSent = () => rpc<Sent[]>("admin_group_emails").then((r) => setSent(r ?? [])).catch(() => {});
  useEffect(() => {
    sb.from("areas").select("id,name").eq("active", true).order("sort").then(({ data }) => setAreas((data ?? []) as { id: number; name: string }[]));
    sb.from("skills").select("id,name").eq("kind", "skill").eq("active", true).order("name").then(({ data }) => setSkills((data ?? []) as { id: number; name: string }[]));
    loadSent();
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => rpc<{ sendable: number; left_out: number }>("admin_group_email_count", { p_filters: f }).then(setCount).catch((e) => toast((e as Error).message, "err")), 300);
    return () => window.clearTimeout(t);
  }, [f, toast]);

  const paras = m.body.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const data = { headline: m.headline.trim(), hello: m.hello.trim() || undefined, body: paras.join("\n\n"), button: m.button.trim(), url: m.url, photo: m.photo,
    card: m.cardTitle.trim() ? { title: m.cardTitle.trim(), sub: m.cardSub.trim() } : undefined, biz: f.people === "trade" || undefined };
  const side = f.people === "customers" ? "help" : "work";
  // The real email, drawn by the code that sends it, for a sample person.
  const html = useMemo(() => groupEmail({ ...data, subject: m.subject, side, first: "Sam", token: "preview" },
    { site: "https://mahiman.app", social: {} }).html, [m, side, f.people]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = PEOPLE.find(([k]) => k === (f.people ?? "everyone"))?.[1] ?? "Everyone";
  const audience = [f.people === "workers" && f.stage ? (f.stage === "approved" ? "Approved workers" : "Workers still setting up") : people, f.area && areas.find((a) => a.id === f.area)?.name,
    f.skill && skills.find((s) => s.id === f.skill)?.name, f.last_in && `In the app ${LAST_IN.find(([k]) => k === f.last_in)?.[1].toLowerCase()}`].filter(Boolean).join(", ");
  const n = count?.sendable ?? 0;
  const ready = m.subject.trim().length >= 3 && m.headline.trim().length >= 3 && paras.length > 0 && m.button.trim().length >= 2;
  const test = async () => {
    setBusy("test");
    try { const to = await rpc<string>("admin_group_email_test", { p_subject: m.subject.trim(), p_data: data }); toast(`Sent to ${to}`); }
    catch (e) { toast((e as Error).message, "err"); } finally { setBusy(""); }
  };
  const send = async () => {
    setBusy("send");
    try { const r = await rpc<number>("admin_group_email_send", { p_subject: m.subject.trim(), p_data: data, p_filters: f, p_audience: audience }); toast(`Sent to ${ppl(r)}`); setConfirm(false); loadSent(); }
    catch (e) { toast((e as Error).message, "err"); } finally { setBusy(""); }
  };
  const opts = (k: "people" | "area" | "skill" | "last_in"): Option[] => {
    const any: Option = { id: "", label: "Any" };
    if (k === "people") return PEOPLE.map(([id, label]) => ({ id, label }));
    if (k === "area") return [any, ...areas.map((a) => ({ id: a.id, label: a.name }))];
    if (k === "skill") return [any, ...skills.map((s) => ({ id: s.id, label: s.name }))];
    return [any, ...LAST_IN.map(([id, label]) => ({ id, label }))];
  };
  const val = (k: "area" | "skill" | "last_in") => {
    const v = f[k]; if (v == null || v === "") return "Any";
    return k === "area" ? areas.find((a) => a.id === v)?.name ?? "Any" : k === "skill" ? skills.find((s) => s.id === v)?.name ?? "Any" : LAST_IN.find(([x]) => x === v)?.[1] ?? "Any";
  };

  return (
    <>
      <div className="ov-top"><h1>Broadcast</h1></div>
      {tabs}
      <div className="mb-grid">
        <div className="mb-form">
          <section className="mb-step">
            <div className="row between"><h2 className="sh">Who gets it</h2><button className="btn stone small" onClick={() => setPick("start")}>Start from an email</button></div>
            <div className="mb-fields">
              <button className="field sel" onClick={() => setPick("people")}><span className="k">People</span><span className="v">{people}</span></button>
              <button className="field sel" onClick={() => setPick("area")}><span className="k">City</span><span className="v">{val("area")}</span></button>
              <button className="field sel" onClick={() => setPick("skill")}><span className="k">Skill</span><span className="v">{val("skill")}</span></button>
              <button className="field sel" onClick={() => setPick("last_in")}><span className="k">Last in the app</span><span className="v">{val("last_in")}</span></button>
            </div>
            {f.people === "workers" && <div className="mb-kind">
              {([[undefined, "All workers", "Approved or not"], ["approved", "Approved", "Ready to take jobs"], ["setup", "Still setting up", "Not approved yet"]] as const).map(([k, t, sub]) =>
                <button key={t} className={f.stage === k ? "on" : ""} onClick={() => setF({ ...f, stage: k })}><b>{t}</b><span>{sub}</span></button>)}
            </div>}
            <div className="mb-reach">
              <b>{count ? ppl(n) : "…"}</b>
              <span>{count ? (count.left_out ? `${fmt(count.left_out)} left out: test accounts, no email, or emails turned off` : "Everyone in this group gets it") : "Counting"}</span>
              {n > 0 && <button className="btn stone small" onClick={() => setSeeWho(true)}>See who</button>}
            </div>
          </section>

          <section className="mb-step">
            <h2 className="sh">The email</h2>
            <label className="field"><span className="k">Subject, what the inbox shows</span><input value={m.subject} maxLength={70} onChange={(e) => setM({ ...m, subject: e.target.value })} /></label>
            <label className="field"><span className="k">Headline, three or four words</span><input value={m.headline} maxLength={32} onChange={(e) => setM({ ...m, headline: e.target.value })} /></label>
            <label className="field"><span className="k">Hello line, {"{first}"} is their first name</span><input value={m.hello} maxLength={50} onChange={(e) => setM({ ...m, hello: e.target.value })} /></label>
            <div className="mb-fields two">
              <label className="field"><span className="k">Offer card, if there is one</span><input value={m.cardTitle} maxLength={28} onChange={(e) => setM({ ...m, cardTitle: e.target.value })} /></label>
              <label className="field"><span className="k">Under it</span><input value={m.cardSub} maxLength={44} onChange={(e) => setM({ ...m, cardSub: e.target.value })} /></label>
            </div>
            <label className="field mb-body"><span className="k">What you want to say, a blank line between paragraphs</span><textarea rows={6} value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} /></label>
            <div className="mb-fields two">
              <label className="field"><span className="k">Button</span><input value={m.button} maxLength={28} onChange={(e) => setM({ ...m, button: e.target.value })} /></label>
              <button className="field sel" onClick={() => setPick("opens")}><span className="k">The button opens</span><span className="v">{OPENS.find(([u]) => u === m.url)?.[1] ?? m.url}</span></button>
              <button className="field sel" onClick={() => setPick("photo")}><span className="k">Photo</span><span className="v">{PHOTOS.find(([p]) => p === m.photo)?.[1] ?? "Photo"}</span></button>
            </div>
          </section>

          <section className="mb-step">
            <div className="mb-when">
              <span style={{ flex: 1 }} />
              <button className="btn stone" disabled={!ready || !!busy} onClick={test}>{busy === "test" ? "Sending…" : "Send a test to me"}</button>
              <button className="btn primary" disabled={!ready || !n || !!busy} onClick={() => setConfirm(true)}>{`Send to ${ppl(n)}`}</button>
            </div>
          </section>

          {sent.length > 0 && <section className="mb-step">
            <h2 className="sh">Sent before</h2>
            {sent.map((s) => <div key={s.id} className="mb-who"><span className="stack" style={{ gap: 1, flex: 1 }}><span className="w5">{s.subject}</span>
              <span className="small muted light">{s.audience}, {new Date(s.at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></span>
              <span className="w5">{ppl(s.reached)}</span></div>)}
          </section>}
        </div>

        <aside className="mb-preview">
          <span className="mb-pl">What they'll get</span>
          <div className="ge-inbox"><b>Mahi Man</b><span className="t">{m.subject || "Subject"}</span><span className="s">{paras[0] ?? ""}</span></div>
          <iframe className="ge-frame" title="Email preview" srcDoc={html} />
        </aside>
      </div>

      {pick === "people" || pick === "area" || pick === "skill" || pick === "last_in" ? (
        <SearchPicker title={{ people: "People", area: "City", skill: "Skill", last_in: "Last in the app" }[pick]} placeholder="Search"
          value={[(f[pick] as string | number | undefined) ?? (pick === "people" ? "everyone" : "")]} options={opts(pick)} onClose={() => setPick(null)}
          onChange={(v) => { const x = v[0]; setF({ ...f, [pick]: x === "" ? undefined : pick === "area" || pick === "skill" ? Number(x) : String(x), ...(pick === "people" && x !== "workers" ? { stage: undefined } : {}) }); }} />
      ) : null}
      {pick === "opens" && <SearchPicker title="The button opens" placeholder="Search" value={[m.url]} options={OPENS.map(([id, label]) => ({ id, label }))} onClose={() => setPick(null)} onChange={(v) => setM({ ...m, url: String(v[0]) })} />}
      {pick === "photo" && <SearchPicker title="Photo" placeholder="Search" value={[m.photo]} options={PHOTOS.map(([id, label]) => ({ id, label }))} onClose={() => setPick(null)} onChange={(v) => setM({ ...m, photo: String(v[0]) })} />}
      {pick === "start" && <SearchPicker title="Start from an email" placeholder="Search" value={[]} options={STARTS.map((s, i) => ({ id: i, label: s.name }))} onClose={() => setPick(null)}
        onChange={(v) => { const s = STARTS[Number(v[0])]; if (s) { setF(s.f); setM(s.m); } }} />}
      {seeWho && <SeeWho filters={f} onClose={() => setSeeWho(false)} />}
      {confirm && (
        <Screen title="Send this email" onBack={() => setConfirm(false)}>
          <div className="screen-body" style={{ padding: "24px 16px" }}>
            <p className="t17 light" style={{ margin: "0 0 6px" }}>Right now, to</p>
            <p className="mb-big">{ppl(n)}</p>
            <p className="t15 light muted" style={{ margin: "0 0 24px" }}>{audience}</p>
            <p className="t17" style={{ margin: "0 0 28px" }}><b className="w5">{m.subject}</b></p>
            <p className="t14 muted" style={{ margin: "0 0 18px" }}>Once it's sent it can't be taken back.</p>
            <button className="btn primary" disabled={!!busy} onClick={send}>{busy === "send" ? "Sending…" : `Send to ${ppl(n)}`}</button>
          </div>
        </Screen>
      )}
    </>
  );
}

function SeeWho({ filters, onClose }: { filters: F; onClose: () => void }) {
  const [rows, setRows] = useState<{ id: string; full_name: string; email: string; photo_path: string | null; is_worker: boolean }[] | null>(null);
  const [failed, setFailed] = useState("");
  useEffect(() => { rpc<typeof rows>("admin_group_email_people", { p_filters: filters }).then((r) => setRows(r ?? [])).catch((e) => setFailed((e as Error).message || "We couldn't load the list.")); }, [filters]);
  return (
    <Screen title={rows ? ppl(rows.length) : "Who"} onBack={onClose}>
      <div className="screen-body">
        {failed && <p className="err" style={{ padding: "16px" }}>{failed}</p>}
        {(rows ?? []).map((r) => (
          <div key={r.id} className="mb-who">
            {r.photo_path ? <img className="u-pic" src={avatarUrl(r.photo_path)!} alt="" /> : <span className="u-pic none">{(r.full_name || r.email).slice(0, 1).toUpperCase()}</span>}
            <span className="stack" style={{ gap: 1, flex: 1 }}><span className="w5">{r.full_name || "No name yet"}</span><span className="small muted light">{r.email}</span></span>
            <span className={r.is_worker ? "badge g" : "badge"}>{r.is_worker ? "Worker" : "Customer"}</span>
          </div>
        ))}
      </div>
    </Screen>
  );
}
