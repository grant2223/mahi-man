import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { avatarUrl, confirmWrite, errText, firstPhoto, mediaUrls, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { showPhone } from "../lib/people";
import { money, shrinkImage } from "../lib/format";
import { useToast } from "./kit";
import { go } from "../lib/router";
import { type WorkerHomeData } from "./ProfileHome";
import { CUSTOMER_KEYS, WORKER_KEYS, type Scores } from "./Ratings";
import { VerifiedTick } from "../customer/Offers";
import { usePeople } from "../customer/People";
import { hoursLine, type Hours } from "../worker/WorkHours";
import { PlusPass } from "./LocalOffers";
import { MemberCard } from "./MemberCard";
import { P } from "./ProfileV5";
import { track } from "../lib/track";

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
  const [side, setSide] = useState<"w" | "c">(p.worker && p.jobsPosted === 0 ? "w" : "c");
  const W = side === "w";
  useEffect(() => { track("profile", side); }, [side]);
  // How workers rated them as a customer: the categories customers are rated on.
  const [cs, setCs] = useState<Scores | null>(null);
  // Mobile lives in profile_contact, the same place the Account page reads it.
  const { session, reload } = useSession();
  const toast = useToast();
  // The photo changes straight from here: tap it, pick one, saved (Grant, 2 Jan 2027: no Settings, then Edit, then Photo).
  const picIn = useRef<HTMLInputElement>(null);
  const pickPhoto = () => picIn.current?.click();
  const savePhoto = async (f: File | undefined) => {
    if (!f || !session) return;
    try {
      const blob = await shrinkImage(f, 800);
      const path = `${session.user.id}/face-${Date.now()}.jpg`;
      const up = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      await confirmWrite(sb.from("profiles").update({ photo_path: path }).eq("id", session.user.id).select("id"));
      await reload(); toast("Photo saved");
    } catch (e) { toast(errText(e, "We couldn't save your photo."), "err"); }
  };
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
  const mustOf = (k: Must["key"]) => p.must.find((m) => m.key === k);
  // Every item carries its own bare icon and where it stands, never a line of text on white (BRAND.md 4).
  const IC: Record<string, ReactNode> = {
    id: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2.3" /><path d="M5.8 16c.7-1.6 1.8-2.4 3.2-2.4s2.5.8 3.2 2.4M14.5 10h4M14.5 13h3" /></>,
    photo: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
    pay: P.money, skills: P.work, licence: P.car, tax: P.jobs,
    hours: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    mobile: <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" />,
  };
  const lineOf: Record<string, string> = {
    id: "Checked by Mahi Man", photo: "Customers see it on your jobs", pay: mustOf("pay")?.line ?? "", tax: mustOf("tax")?.line ?? "",
    skills: w?.does.length ? `${w.does.length} kind${w.does.length === 1 ? "" : "s"} of work` : "Add what you do",
    licence: p.licence === "verified" ? "Licensed" : p.licence === "pending" ? "Being checked" : "For driving jobs",
    hours: hoursLine(d?.hours ?? null) || "Go online on a schedule", mobile: mob ?? "For job alerts",
  };
  const wTodos = [
    { k: "id", name: "ID check", done: !!mustOf("id")?.done, open: () => mustOf("id")?.open(), fixed: true },
    { k: "photo", name: "Photo", done: !!p.photo, open: pickPhoto },
    { k: "pay", name: "Payment details", done: !!mustOf("pay")?.done, open: () => mustOf("pay")?.open() },
    { k: "skills", name: "Skills", done: !!w?.does.length, open: () => p.open("skills") },
    { k: "licence", name: "Driver licence", done: p.licence === "verified", open: () => p.open("licence") },
    ...(p.plus ? [
      { k: "tax", name: "Tax details", done: !!mustOf("tax")?.done, open: () => mustOf("tax")?.open() },
      { k: "hours", name: "Work hours", done: !!d?.hours?.on, open: () => p.open("hours") },
    ] : []),
  ];
  const cTodos = [
    { k: "photo", name: "Photo", done: !!p.photo, open: pickPhoto },
    { k: "mobile", name: "Mobile", done: !!mob, open: () => p.open("contact") },
    { k: "id", name: "ID check", done: p.verified, open: () => p.open("verify"), fixed: true },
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


  return (<>
    {/* Who you are: photo, name, where. Settings behind the gear. */}
    <header className={`pw-hero ${W ? "w" : "c"}`}>
      <button className="gear" onClick={() => p.open("account")} aria-label="Settings">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
      {both && (
        <button className="swap" onClick={() => setSide(W ? "c" : "w")}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
          {W ? "Switch to customer" : "Switch to worker"}
        </button>
      )}
      <button className="ava" onClick={pickPhoto} aria-label="Change your photo">{pic ? <img src={pic} alt="" /> : <i>{first[0]}</i>}<span className="pen" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="m13.5 6.5 4 4" /></svg></span></button>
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
    </header>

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

    {/* Get set up, then Your details once it's all done. Every item opens straight to its own edit screen: missing ones
        say Add, done ones say Edit (Grant, 2 Jan 2027). A checked ID can't be changed, so it just says Verified. */}
    <section className={`pw-set ${W ? "w" : "c"}`}>
      <h2>{left.length ? "Get set up" : "Your details"}{left.length > 0 && <em>{todos.length - left.length} of {todos.length}</em>}</h2>
      <span className="list">
        {[...left, ...todos.filter((t) => t.done)].map((t) => {
          const icon = <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[t.k]}</svg>;
          const body = <span className="t"><b>{t.name}</b><small className={t.done ? "" : "need"}>{t.done ? lineOf[t.k] : t.k === "id" ? "Needed before you take jobs" : "Not added yet"}</small></span>;
          return "fixed" in t && t.fixed && t.done
            ? <span key={t.k} className="it">{icon}{body}<em className="ok">Verified</em></span>
            : <button key={t.k} className={t.done ? "it" : "it need"} onClick={t.open}>{icon}{body}<em>{t.done ? "Edit" : "Add"}</em></button>;
        })}
      </span>
      <input ref={picIn} type="file" accept="image/*" hidden onChange={(e) => { void savePhoto(e.target.files?.[0]); e.target.value = ""; }} />
    </section>

    {W && (<>

      {/* Ways in: the four places a worker goes from here. Each shows where it's at. */}
      <nav className="pw-ways w">
        <button onClick={() => p.open("money")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P.iWallet}</svg><b>Money</b></button>
        <button onClick={() => p.open("work")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P.iWork}</svg><b>Your work</b></button>
        <button onClick={() => p.open("card")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></svg><b>QR card</b></button>
        <button onClick={() => p.open("public")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P.iPage}</svg><b>Your page</b></button>
      </nav>

      {/* Earnings, Uber and DoorDash: pick the time, see what you made against the time before, as bars. */}
      <section className="pw-money">
        <span className="tabs" role="tablist">{(["Today", "7 days", "Month", "6 months"] as const).map((x) => <button key={x} role="tab" aria-selected={per === x} className={per === x ? "on" : ""} onClick={() => setPer(x)}>{x}</button>)}</span>
        <button className="sum" onClick={() => p.open("money")}>
          <b>{money(earn.now)}</b>
          <span className={`vs${earn.now >= earn.before ? " up" : ""}`}>{earn.now === earn.before ? `Same as ${earn.label}` : `${earn.now > earn.before ? "+" : "−"}${money(Math.abs(earn.now - earn.before))} vs ${earn.label}`}</span>
        </button>
        {earn.bars.length > 1 && (
          <span className="bars" aria-hidden="true">{earn.bars.map((c, i) => <span key={i}><em>{c.v ? `$${Math.round(c.v / 100)}` : ""}</em><span className="col"><i className={i === earn.bars.length - 1 ? "on" : ""} style={{ height: `${c.v ? Math.max(10, (c.v / earn.top) * 100) : 4}%` }} /></span><small>{c.l}</small></span>)}</span>
        )}
        <span className="all"><button onClick={() => p.open("money")}>All earnings</button><button onClick={() => go("/payments")}>Receipts</button></span>
        {(d?.pending || p.payday?.on || p.credit > 0) ? (
          <span className="row2">
            {d && d.pending > 0 && <span><small>On its way</small><b>{money(d.pending)}</b></span>}
            {p.payday?.on && <span><small>Next pay</small><b>{new Date(p.payday.on).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}</b></span>}
            {p.credit > 0 && <span><small>Credit</small><b>{money(p.credit)}</b></span>}
          </span>
        ) : null}
      </section>

      {/* Ratings: what customers rated you on after each job, one bar each, out of 5, and the latest review. */}
      <h2 className={`pw-h pw-hl ${W ? "w" : "c"}`}>Your ratings<button onClick={() => p.open("public")}>Reviews</button></h2>
      <section className="pw-rate">
        <span className="cats">
          {WORKER_KEYS.map((k) => { const v = d?.scores?.avg?.[k.k] != null ? Number(d.scores.avg[k.k]) : null; return (
            <span key={k.k} className="cat"><span className="l">{k.label}</span><span className="bar"><i style={{ width: `${v ? (v / 5) * 100 : 0}%` }} /></span><b>{v != null ? v.toFixed(1) : "New"}</b></span>
          ); })}
        </span>
        {d?.review && <button className="quote" onClick={() => p.open("public")}><q>{d.review.comment}</q><small>{d.review.who}</small></button>}
      </section>

      {/* Past jobs, Uber trips: the last ones as photos, newest first. */}
      {d && d.past.length > 0 && (<>
        <h2 className={`pw-h pw-hl ${W ? "w" : "c"}`}>Past jobs<button onClick={() => p.open("history")}>See all</button></h2>
        <div className="pw-past">
          {d.past.map((j, i) => <button key={i} onClick={() => p.open("history")}><span className="ph" style={j.pic ? { backgroundImage: `url("${j.pic}")` } : undefined} /><b>{j.title}</b><small>{short(j.at)}</small></button>)}
        </div>
      </>)}

    </>)}

    {!W && (<>
      {/* Ways in for a customer: their jobs, their money, their people. */}
      <nav className="pw-ways c">
        <button onClick={() => go("/jobs")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P.iJobs}</svg><b>Your jobs</b></button>
        <button onClick={() => p.open("money")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P.iWallet}</svg><b>Money</b></button>
        <button onClick={() => p.open("people")}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P.iUser}</svg><b>Your people</b></button>
      </nav>
      {/* Your people: the ones you've booked, faces first, to book again. */}
      {(people?.length ?? 0) > 0 && (<>
        <h2 className={`pw-h pw-hl ${W ? "w" : "c"}`}>Your people<button onClick={() => p.open("people")}>See all</button></h2>
        <div className="pw-faces">
          {(people ?? []).slice(0, 8).map((x) => { const u = avatarUrl(x.photo_path); return (
            <button key={x.worker_id} onClick={() => p.open("people")}>{u ? <img src={u} alt="" /> : <i>{x.first[0]}</i>}<b>{x.first}</b></button>
          ); })}
        </div>
      </>)}

      {/* How workers rate you: the four things they rate customers on. */}
      {cs && cs.reviewed > 0 && (<>
        <h2 className={`pw-h pw-hl ${W ? "w" : "c"}`}>Your ratings<button onClick={() => go("/jobs")}>Reviews</button></h2>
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

    {/* Help centre: guides that get workers more work and customers better help, and a way to reach us. */}
    <section className={`pw-help2 ${W ? "w" : "c"}`}>
      <img src="/mascot.png" alt="" />
      <h2>{W ? <>Get more<br />work</> : <>Get the right<br />help</>}</h2>
      <button className="btn" onClick={() => p.open(W ? "help" : "helpc")}>See tips</button>
    </section>
    {p.end}
    {pass && <PlusPass onClose={() => setPass(false)} />}
  </>);
}
