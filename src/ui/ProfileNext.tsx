import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { avatarUrl, firstPhoto, mediaUrls, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { showPhone } from "../lib/people";
import { money } from "../lib/format";
import { go } from "../lib/router";
import { type WorkerHomeData } from "./ProfileHome";
import { CUSTOMER_KEYS, WORKER_KEYS, type Scores } from "./Ratings";
import { VerifiedTick } from "../customer/Offers";
import { usePeople } from "../customer/People";
import { hoursLine, type Hours } from "../worker/WorkHours";
import { PlusPass } from "./LocalOffers";
import { MemberCard } from "./MemberCard";

/* The Profile tab, rebuilt (Grant, 30 Dec). A worker's own dashboard, built from the work apps, not a guest app:
   Uber Driver (online switch, earnings, level), DoorDash Dasher (ratings), Fiverr seller and Uber documents (to-dos),
   Airtasker and hipages (where the work is), TaskRabbit (your work setup). Every block has one purpose and one action,
   carried by a figure, a picture or a real button, with as few words as possible. Dev server only until Grant okays it. */

export type Must = { key: "id" | "tax" | "pay"; name: string; done: boolean; line: string; open: () => void };
type Open = "money" | "work" | "skills" | "card" | "account" | "edit" | "history" | "people" | "setup" | "creds" | "hours" | "public" | "help" | "password" | "verify" | "tax" | "contact" | "licence" | "helpc";
export type FrontProps = {
  variant: string;
  photo: string | null; name: string; age: number | null; verified: boolean; place: string;
  worker: boolean; plus: boolean; plusPrice: number;
  wh: WorkerHomeData | null; recPct: number | null; reviewed: number; credit: number; jobsPosted: number; joined: string;
  payday: { on: string | null; cents: number | null } | null;
  online: boolean; onOnline: (on: boolean) => void; onlineBusy: boolean;
  must: Must[];
  birthday: string | null; phone: string | null; email: string | null; licence: string | null;
  open: (x: Open) => void;
  end: ReactNode;
};

const SHARE_HOST = "mahiman.app";
const DAY = 864e5;
type Past = { title: string; at: string; pic: string | null };

// Everything the dashboard reads about the worker's own work, in one go.
function useDash(on: boolean) {
  const { session } = useSession();
  const [d, setD] = useState<{ past: Past[]; pastN: number; weeks: number[]; paid: { v: number; t: number }[]; lastMonth: number; pending: number; direct: number; qr: string; hours: Hours | null; review: { comment: string; who: string } | null; scores: Scores | null } | null>(null);
  useEffect(() => {
    if (!on || !session) return;
    const me = session.user.id;
    const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1), m1 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    Promise.all([
      sb.from("jobs").select("title, start_at, job_types(name), job_media(path,kind,sort)", { count: "exact" }).eq("worker_id", me).in("status", ["finished", "confirmed"]).order("accepted_at", { ascending: false }).limit(4),
      sb.from("jobs").select("price_cents,extra_cents,confirmed_at").eq("worker_id", me).eq("status", "confirmed").gte("confirmed_at", new Date(Date.now() - 366 * DAY).toISOString()),
      sb.from("jobs").select("price_cents,extra_cents").eq("worker_id", me).eq("status", "finished"),
      sb.from("jobs").select("id", { count: "exact", head: true }).contains("invited", [me]),
      rpc<string>("my_share_slug").then((s) => QRCode.toString(`https://${SHARE_HOST}/w/${s}`, { type: "svg", margin: 0, color: { dark: "#073f2f", light: "#ffffff00" } })).catch(() => ""),
      rpc<Hours | null>("my_work_hours").catch(() => null),
      rpc<{ scores: Scores | null; sections: { reviews: { comment: string; who: string; at: string }[] }[] } | null>("worker_portfolio_v2", { p_worker: me, p_category: null }).catch(() => null),
    ]).then(async ([p, c, f, inv, qr, hours, port]) => {
      const rows = (p.data ?? []) as unknown as { title: string | null; start_at: string; job_types: { name: string } | null; job_media: { path: string; kind: string; sort: number }[] }[];
      const paths = rows.map((r) => firstPhoto(r.job_media)).filter(Boolean) as string[];
      const urls = paths.length ? await mediaUrls(paths) : {};
      const past = rows.map((r) => { const ph = firstPhoto(r.job_media); return { title: r.title || r.job_types?.name || "Job", at: r.start_at, pic: ph ? urls[ph] ?? null : null }; });
      const weeks = Array(8).fill(0); let lastMonth = 0; const paid: { v: number; t: number }[] = [];
      for (const j of (c.data ?? []) as { price_cents: number; extra_cents: number | null; confirmed_at: string }[]) {
        const v = j.price_cents + (j.extra_cents ?? 0), t = new Date(j.confirmed_at);
        const i = 7 - Math.floor((Date.now() - t.getTime()) / (7 * DAY));
        if (i >= 0 && i < 8) weeks[i] += v;
        paid.push({ v, t: t.getTime() });
        if (t >= m1 && t < m0) lastMonth += v;
      }
      const pending = ((f.data ?? []) as { price_cents: number; extra_cents: number | null }[]).reduce((a, j) => a + j.price_cents + (j.extra_cents ?? 0), 0);
      const review = (port?.sections ?? []).flatMap((s) => s.reviews ?? []).filter((r) => r.comment).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
      setD({ past, pastN: p.count ?? past.length, weeks, paid, lastMonth, pending, direct: inv.count ?? 0, qr, hours, review, scores: port?.scores ?? null });
    });
  }, [on, session]);
  return d;
}

const chev = (c = "#98a2b3") => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
const short = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

export function ProfileFront(p: FrontProps) {
  const d = useDash(p.worker);
  const { list: people } = usePeople();
  const [pass, setPass] = useState(false);
  const isCust = p.jobsPosted > 0 || !p.worker;
  const both = p.worker && p.jobsPosted > 0;
  const [side, setSide] = useState<"w" | "c">(p.worker ? "w" : "c");
  const W = side === "w";
  // How workers rated them as a customer: the categories customers are rated on.
  const [cs, setCs] = useState<Scores | null>(null);
  // Mobile lives in profile_contact, the same place the Account page reads it.
  const { session } = useSession();
  const [mob, setMob] = useState<string | null | undefined>(undefined);
  useEffect(() => { if (session) sb.from("profile_contact").select("phone,dial").eq("id", session.user.id).maybeSingle().then(({ data }) => setMob(data?.phone ? showPhone(data.phone, data.dial) : null)); }, [session]);
  const pic = avatarUrl(p.photo);
  const first = p.name.split(" ")[0] || "You";
  const w = p.wh;
  const done = w?.done ?? 0;
  const [per, setPer] = useState<"Today" | "7 days" | "Month" | "6 months">("7 days");
  const earn = (() => {
    const paid = d?.paid ?? [], now = new Date(), sum = (a: number, b: number) => paid.filter((x) => x.t >= a && x.t < b).reduce((t, x) => t + x.v, 0);
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const bars: { v: number; l: string }[] = [];
    let cur = 0, before = 0, label = "";
    if (per === "Today") { cur = sum(day0, Infinity); before = sum(day0 - DAY, day0); label = "yesterday"; }
    else if (per === "7 days") {
      for (let i = 6; i >= 0; i--) { const a = day0 - i * DAY; bars.push({ v: sum(a, a + DAY), l: new Date(a).toLocaleDateString("en-AU", { weekday: "narrow" }) }); }
      cur = sum(day0 - 6 * DAY, Infinity); before = sum(day0 - 13 * DAY, day0 - 6 * DAY); label = "the week before";
    } else if (per === "Month") {
      for (let i = 3; i >= 0; i--) { const a = day0 - (i * 7 + 6) * DAY; bars.push({ v: sum(a, a + 7 * DAY), l: new Date(a).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) }); }
      cur = sum(day0 - 27 * DAY, Infinity); before = sum(day0 - 55 * DAY, day0 - 27 * DAY); label = "the month before";
    } else {
      for (let i = 5; i >= 0; i--) { const a = new Date(now.getFullYear(), now.getMonth() - i, 1).getTime(), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime(); bars.push({ v: sum(a, b), l: new Date(a).toLocaleDateString("en-AU", { month: "short" }) }); }
      const from = new Date(now.getFullYear(), now.getMonth() - 5, 1).getTime();
      cur = sum(from, Infinity); before = sum(new Date(now.getFullYear(), now.getMonth() - 11, 1).getTime(), from); label = "the 6 months before";
    }
    return { now: cur, before, label, bars, top: Math.max(1, ...bars.map((x) => x.v)) };
  })();

  // To-dos, Fiverr and Uber documents: what stops them getting paid or getting jobs, in order. One button for the next one.
  const lic = (w?.badges ?? []).filter((b) => b.status === "verified").length;
  const mustOf = (k: Must["key"]) => p.must.find((m) => m.key === k);
  const wTodos = [
    { k: "id", name: "ID check", done: !!mustOf("id")?.done, open: () => mustOf("id")?.open() },
    { k: "photo", name: "Photo", done: !!p.photo, open: () => p.open("edit") },
    { k: "pay", name: "Payment details", done: !!mustOf("pay")?.done, open: () => mustOf("pay")?.open() },
    { k: "skills", name: "Skills", done: !!w?.does.length, open: () => p.open("skills") },
    { k: "licence", name: "Driver licence", done: p.licence === "verified", open: () => p.open("licence") },
    ...(p.plus ? [
      { k: "tax", name: "Tax details", done: !!mustOf("tax")?.done, open: () => mustOf("tax")?.open() },
      { k: "hours", name: "Work hours", done: !!d?.hours?.on, open: () => p.open("hours") },
    ] : []),
  ];
  const cTodos = [
    { k: "photo", name: "Photo", done: !!p.photo, open: () => p.open("edit") },
    { k: "mobile", name: "Mobile", done: !!mob, open: () => p.open("contact") },
    { k: "id", name: "ID check", done: p.verified, open: () => p.open("verify") },
  ];
  const todos = W ? wTodos : cTodos;
  const left = todos.filter((t) => !t.done);

  useEffect(() => { if (isCust && session) rpc<Scores | null>("scores_of", { p_person: session.user.id, p_category: null }).then(setCs).catch(() => setCs(null)); }, [isCust, session]);
  const cAvgs = CUSTOMER_KEYS.map((k) => cs?.avg?.[k.k]).filter((v) => v != null).map(Number);
  const cAvg = cs?.reviewed && cAvgs.length ? cAvgs.reduce((a, b) => a + b, 0) / cAvgs.length : null;
  const avgs = WORKER_KEYS.map((k) => d?.scores?.avg?.[k.k]).filter((v) => v != null).map(Number);
  const avg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
  const { profile: me } = useSession();
  const pp = me as { plus_until?: string | null; created_at?: string; id?: string; full_name?: string; nationality?: string | null; id_status?: string | null } | null;

  const pop = (w?.popular ?? []).filter((x) => !x.mine).sort((a, b) => b.n - a.n)[0];
  const nearN = w?.near.length ?? 0;
  const hrs = hoursLine(d?.hours ?? null);
  const days = new Set((d?.hours?.on ? d.hours.days : []).map((x) => x.day));

  return (<>
    {/* Who you are: photo, name, where. Settings behind the gear. */}
    <header className={`pw-hero ${W ? "w" : "c"}`}>
      <button className="gear" onClick={() => p.open("account")} aria-label="Settings">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
      <button className="ava" onClick={() => p.open("edit")} aria-label="Change your photo">{pic ? <img src={pic} alt="" /> : <i>{first[0]}</i>}</button>
      <h1>{first}{p.verified && <VerifiedTick s={24} />}</h1>
      {p.place && <span className="where">{p.place}</span>}
      {W ? (
        <span className="figs">
          <button onClick={() => p.open("public")}><b>{avg != null ? avg.toFixed(1) : "New"}{avg != null && <em aria-hidden="true">★</em>}</b><small>Rating</small></button>
          <button onClick={() => p.open("history")}><b>{done}</b><small>{done === 1 ? "Job" : "Jobs"}</small></button>
          <button onClick={() => p.open("public")}><b>{p.recPct == null ? "New" : `${p.recPct}%`}</b><small>Recommend</small></button>
        </span>
      ) : (
        <span className="figs">
          <button onClick={() => go("/jobs")}><b>{cAvg != null ? cAvg.toFixed(1) : "New"}{cAvg != null && <em aria-hidden="true">★</em>}</b><small>Rating</small></button>
          <button onClick={() => go("/jobs")}><b>{p.jobsPosted}</b><small>{p.jobsPosted === 1 ? "Job posted" : "Jobs posted"}</small></button>
          <button onClick={() => p.open("people")}><b>{people?.length ?? 0}</b><small>People</small></button>
        </span>
      )}
      {both && (
        <span className="side" role="tablist">
          <button role="tab" aria-selected={W} className={W ? "on" : ""} onClick={() => setSide("w")}>Worker</button>
          <button role="tab" aria-selected={!W} className={!W ? "on" : ""} onClick={() => setSide("c")}>Customer</button>
        </span>
      )}
    </header>

    {/* Get set up: every item on its own, ticked or with a small Add. Gone once it's all done. */}
    {left.length > 0 && (
      <section className={`pw-set ${W ? "w" : "c"}`}>
        <h2>Get set up<em>{todos.length - left.length} of {todos.length}</em></h2>
        {left.map((t) => (
          <button key={t.k} className="miss" onClick={t.open}><i aria-hidden="true" /><span>{t.name}</span><em>Add</em></button>
        ))}
        <span className="grid">
          {todos.filter((t) => t.done).map((t) => (
            <button key={t.k} className="ok" onClick={t.open}>
              <i aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></i>
              <span>{t.name}</span>
            </button>
          ))}
        </span>
      </section>
    )}

    {W && (<>

      {/* Earnings, Uber and DoorDash: pick the time, see what you made against the time before, as bars. */}
      <section className="pw-money">
        <span className="tabs" role="tablist">{(["Today", "7 days", "Month", "6 months"] as const).map((x) => <button key={x} role="tab" aria-selected={per === x} className={per === x ? "on" : ""} onClick={() => setPer(x)}>{x}</button>)}</span>
        <button className="sum" onClick={() => p.open("money")}>
          <b>{money(earn.now)}</b>
          <span className={`vs${earn.now >= earn.before ? " up" : ""}`}>{earn.now === earn.before ? `Same as ${earn.label}` : `${earn.now > earn.before ? "+" : "−"}${money(Math.abs(earn.now - earn.before))} vs ${earn.label}`}</span>
        </button>
        {earn.bars.length > 1 && (
          <span className="bars" aria-hidden="true">{earn.bars.map((c, i) => <span key={i}><em>{c.v ? `$${Math.round(c.v / 100)}` : ""}</em><i className={i === earn.bars.length - 1 ? "on" : ""} style={{ height: `${c.v ? Math.max(10, (c.v / earn.top) * 100) : 4}%` }} /><small>{c.l}</small></span>)}</span>
        )}
        <span className="all"><button onClick={() => p.open("money")}>All earnings</button><button onClick={() => go("/payments")}>Payments and receipts</button></span>
        {(d?.pending || p.payday?.on || p.credit > 0) ? (
          <span className="row2">
            {d && d.pending > 0 && <span><small>On its way</small><b>{money(d.pending)}</b></span>}
            {p.payday?.on && <span><small>Next pay</small><b>{new Date(p.payday.on).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}</b></span>}
            {p.credit > 0 && <span><small>Credit</small><b>{money(p.credit)}</b></span>}
          </span>
        ) : null}
      </section>

      {/* Ratings: what customers rated you on after each job, one bar each, out of 5, and the latest review. */}
      <h2 className="pw-h pw-hl">Your ratings<button onClick={() => p.open("public")}>{p.reviewed} review{p.reviewed === 1 ? "" : "s"}</button></h2>
      <section className="pw-rate">
        <span className="cats">
          {WORKER_KEYS.map((k) => { const v = d?.scores?.avg?.[k.k] != null ? Number(d.scores.avg[k.k]) : null; return (
            <span key={k.k} className="cat"><span className="l">{k.label}</span><span className="bar"><i style={{ width: `${v ? (v / 5) * 100 : 0}%` }} /></span><b>{v != null ? v.toFixed(1) : "New"}</b></span>
          ); })}
        </span>
        {d?.review && <button className="quote" onClick={() => p.open("public")}><q>{d.review.comment}</q><small>{d.review.who}</small></button>}
      </section>

      {/* Where the work is, Airtasker and hipages: jobs near you now, and the skill you're missing that's busy. */}
      {(nearN > 0 || pop) && (<>
        <h2 className="pw-h">Work near you</h2>
        <div className="pw-near">
          <span className="map" aria-hidden="true">{(() => { const me = w?.me, pts = (w?.near ?? []).slice(0, 14); const far = me ? Math.max(0.005, ...pts.map((n) => Math.max(Math.abs(n.lat - me.lat), Math.abs(n.lng - me.lng)))) : 1;
            return pts.map((n, i) => { const x = me ? 50 + ((n.lng - me.lng) / far) * 40 : 20 + (i * 37) % 60; const y = me ? 50 - ((n.lat - me.lat) / far) * 40 : 20 + (i * 53) % 60; return <i key={i} style={{ left: `${x}%`, top: `${y}%` }} />; }); })()}<b className="me" /></span>
          <span className="t">
            <button onClick={() => go("/work")}><b>{nearN} job{nearN === 1 ? "" : "s"}</b><small>{w?.suburbs[0]?.name ? `Most in ${w.suburbs[0].name}` : "Open now"}</small></button>
            {pop && <button onClick={() => p.open("skills")}><b>{pop.name}</b><small>{pop.n} this week, add it</small></button>}
          </span>
        </div>
      </>)}

      {/* Your work setup, TaskRabbit: each tile shows its own state, so nobody has to open it to know. */}
      <h2 className="pw-h">Your setup</h2>
      <div className="pw-tiles">
        <button onClick={() => p.open("skills")}>
          <span className="art names">{(w?.does ?? []).slice(0, 3).map((s) => <i key={s.name}>{s.name}</i>)}{(w?.does.length ?? 0) > 3 && <i className="more">+{(w?.does.length ?? 0) - 3}</i>}{!w?.does.length && <i className="more">None yet</i>}</span>
          <b>Skills</b>
        </button>
        <button onClick={() => p.open("hours")}>
          <span className="art week">{["M", "T", "W", "T", "F", "S", "S"].map((l, i) => <i key={i} className={days.has(i + 1) ? "on" : ""}>{l}</i>)}</span>
          <b>{hrs ? "Work hours" : "Set hours"}</b>
        </button>
        <button onClick={() => p.open("card")}>
          <span className="art qr">{d?.qr ? <span dangerouslySetInnerHTML={{ __html: d.qr }} /> : null}</span>
          <b>{d?.direct ? `${d.direct} booked you` : "QR card"}</b>
        </button>
        <button onClick={() => p.open("creds")}>
          <span className="art lic"><b>{lic}</b></span>
          <b>{lic === 1 ? "Licence" : "Licences"}</b>
        </button>
      </div>

      {/* Past jobs, Uber trips: the last ones as photos, newest first. */}
      {d && d.past.length > 0 && (<>
        <h2 className="pw-h pw-hl">Past jobs<button onClick={() => p.open("history")}>See all {d.pastN}</button></h2>
        <div className="pw-past">
          {d.past.map((j, i) => <button key={i} onClick={() => p.open("history")}><span className="ph" style={j.pic ? { backgroundImage: `url("${j.pic}")` } : undefined} /><b>{j.title}</b><small>{short(j.at)}</small></button>)}
        </div>
      </>)}

      {/* What customers see. */}
      <button className="pw-see" onClick={() => p.open("public")}>
        <span className="mini">{pic ? <img src={pic} alt="" /> : <i>{first[0]}</i>}<span><b>{first}</b><small>{p.reviewed} review{p.reviewed === 1 ? "" : "s"}</small></span></span>
        <b>See what customers see</b>{chev()}
      </button>
    </>)}

    {!W && (<>
      {/* Your people: the ones you've booked, faces first, to book again. */}
      {(people?.length ?? 0) > 0 && (<>
        <h2 className="pw-h pw-hl">Your people<button onClick={() => p.open("people")}>See all</button></h2>
        <div className="pw-faces">
          {(people ?? []).slice(0, 8).map((x) => { const u = avatarUrl(x.photo_path); return (
            <button key={x.worker_id} onClick={() => p.open("people")}>{u ? <img src={u} alt="" /> : <i>{x.first[0]}</i>}<b>{x.first}</b></button>
          ); })}
        </div>
      </>)}

      {/* How workers rate you: the four things they rate customers on. */}
      {cs && cs.reviewed > 0 && (<>
        <h2 className="pw-h pw-hl">Your ratings<button onClick={() => go("/jobs")}>{cs.reviewed} review{cs.reviewed === 1 ? "" : "s"}</button></h2>
        <section className="pw-rate c">
          <span className="cats">
            {CUSTOMER_KEYS.map((k) => { const v = cs.avg?.[k.k] != null ? Number(cs.avg[k.k]) : null; return (
              <span key={k.k} className="cat"><span className="l">{k.short}</span><span className="bar"><i style={{ width: `${v ? (v / 5) * 100 : 0}%` }} /></span><b>{v != null ? v.toFixed(1) : "New"}</b></span>
            ); })}
          </span>
        </section>
      </>)}

      {!p.worker && (
        <button className="pw-start" onClick={() => go("/work")}><img src="/hero/home-help.jpg" alt="" /><span><b>Earn with Mahi Man</b><small>Jobs near you, keep 100%</small></span>{chev()}</button>
      )}
    </>)}

    {/* Your details, where people look for them: each one shows what's saved and opens to change it. */}
      <h2 className="pw-h pw-hl">Your details<button onClick={() => p.open("account")}>Settings</button></h2>
      <section className={`pw-det ${W ? "w" : "c"}`}>
        <button onClick={() => p.open("edit")}><small>Name</small><b>{p.name || "Add"}</b></button>
        <button onClick={() => p.open("edit")}><small>Birthday</small><b>{p.birthday ? new Date(p.birthday + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "Add"}</b></button>
        <button onClick={() => p.open("contact")}><small>Mobile</small><b>{mob === undefined ? "" : mob || "Add"}</b></button>
        <button onClick={() => p.open("edit")}><small>Email</small><b>{p.email || "Add"}</b></button>
        <button onClick={() => p.open("password")}><small>Password</small><b>Change</b></button>
        <button onClick={() => p.open(p.verified ? "account" : "verify")}><small>ID</small><b className={p.verified ? "ok" : "red"}>{p.verified ? "Checked" : "Check now"}</b></button>
        {W && <button onClick={() => p.open("creds")}><small>Licences</small><b>{lic ? `${lic} checked` : "Add"}</b></button>}
        {W && p.plus && <button onClick={() => p.open("tax")}><small>Tax details</small><b className={p.must.find((m) => m.key === "tax")?.done ? "ok" : "red"}>{p.must.find((m) => m.key === "tax")?.done ? "Done" : "Add"}</b></button>}
      </section>

    {/* Plus: members see their own card, like a wallet card; everyone else the gold band that sells it. */}
    {p.plus ? (
      <button className="pw-card" onClick={() => setPass(true)} aria-label="Open your Plus pass">
        <MemberCard kind="PLUS" name={pp?.full_name || p.name} photo={pic} no={(pp?.id ?? "").replace(/-/g, "").slice(0, 8).toUpperCase().replace(/(.{4})/, "$1 ")}
          issued={pp?.plus_until ? (() => { const x = new Date(pp.plus_until!); x.setFullYear(x.getFullYear() - 1); return x.toISOString(); })() : null}
          until={pp?.plus_until} live since={pp?.created_at ? new Date(pp.created_at).getFullYear() : null}
          nat={pp?.nationality && pp.nationality !== "Other" ? pp.nationality : null} verified={pp?.id_status === "verified"} />
      </button>
    ) : (
      <button className="plus-band p5-plus pw-plus" onClick={() => go("/plus")}>
        <i className="pb-glow" aria-hidden="true" />
        <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
        <span className="pb-t"><b>Get the best.<br />Go Plus.</b><small className="pb-price">{money(p.plusPrice)} a year</small><span className="go">Join Plus</span></span>
      </button>
    )}

    {/* Help centre: guides that get workers more work and customers better help, and a way to reach us. */}
    <button className={`pw-help ${W ? "w" : "c"}`} onClick={() => p.open(W ? "help" : "helpc")}>
      <img src="/mascot.png" alt="" />
      <span className="t"><b>{W ? "Get more work" : "Get the right help"}</b><small>Help and tips</small></span>{chev(W ? "#101828" : "#fff")}
    </button>
    {p.end}
    {pass && <PlusPass onClose={() => setPass(false)} />}
  </>);
}
