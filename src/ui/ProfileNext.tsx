import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { avatarUrl, firstPhoto, mediaUrls, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { money } from "../lib/format";
import { go } from "../lib/router";
import { Screen } from "./kit";
import { LEVELS, type WorkerHomeData } from "./ProfileHome";
import { VerifiedTick } from "../customer/Offers";
import { usePeople } from "../customer/People";
import { hoursLine, type Hours } from "../worker/WorkHours";
import { PlusPass } from "./LocalOffers";
import { SUPPORT_EMAIL } from "./Legal";

/* The Profile tab, rebuilt (Grant, 30 Dec). A worker's own dashboard, built from the work apps, not a guest app:
   Uber Driver (online switch, earnings, level), DoorDash Dasher (ratings), Fiverr seller and Uber documents (to-dos),
   Airtasker and hipages (where the work is), TaskRabbit (your work setup). Every block has one purpose and one action,
   carried by a figure, a picture or a real button, with as few words as possible. Dev server only until Grant okays it. */

export type Must = { key: "id" | "tax" | "pay"; name: string; done: boolean; line: string; open: () => void };
type Open = "money" | "work" | "skills" | "card" | "account" | "edit" | "history" | "people" | "setup" | "creds" | "hours" | "public" | "help";
export type FrontProps = {
  variant: string;
  photo: string | null; name: string; age: number | null; verified: boolean; place: string;
  worker: boolean; plus: boolean; plusPrice: number;
  wh: WorkerHomeData | null; recPct: number | null; reviewed: number; credit: number; jobsPosted: number; joined: string;
  payday: { on: string | null; cents: number | null } | null;
  online: boolean; onOnline: (on: boolean) => void; onlineBusy: boolean;
  must: Must[];
  open: (x: Open) => void;
  end: ReactNode;
};

const SHARE_HOST = "mahiman.app";
const DAY = 864e5;
type Past = { title: string; at: string; pic: string | null };

// Everything the dashboard reads about the worker's own work, in one go.
function useDash(on: boolean) {
  const { session } = useSession();
  const [d, setD] = useState<{ past: Past[]; pastN: number; weeks: number[]; paid: { v: number; t: number }[]; lastMonth: number; pending: number; direct: number; qr: string; hours: Hours | null; review: { comment: string; who: string } | null } | null>(null);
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
      rpc<{ sections: { reviews: { comment: string; who: string; at: string }[] }[] } | null>("worker_portfolio_v2", { p_worker: me, p_category: null }).catch(() => null),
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
      setD({ past, pastN: p.count ?? past.length, weeks, paid, lastMonth, pending, direct: inv.count ?? 0, qr, hours, review });
    });
  }, [on, session]);
  return d;
}

// A ring that fills to the score, the figure in the middle. "New" until there's a score.
function Gauge({ v }: { v: number | null }) {
  const c = 2 * Math.PI * 30, f = v == null ? 0 : (v / 100) * c;
  return (
    <span className="gauge"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" fill="none" stroke="#e4ebe8" strokeWidth="7" />
      {v != null && <circle cx="36" cy="36" r="30" fill="none" stroke="#12a26f" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${f} ${c}`} transform="rotate(-90 36 36)" />}</svg>
      <i>{v == null ? "New" : `${v}%`}</i></span>
  );
}

const chev = (c = "#98a2b3") => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;
const short = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

export function ProfileFront(p: FrontProps) {
  const d = useDash(p.worker);
  const { list: people } = usePeople();
  const [pass, setPass] = useState(false);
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

  // Level, the Uber Pro way: where you are and how many jobs to the next one.
  const li = Math.max(0, LEVELS.findLastIndex(([n]) => done >= n));
  const level = done >= LEVELS[0][0] ? LEVELS[li][1] : "New";
  const nextLv = LEVELS.find(([n]) => done < n);
  const lvPct = nextLv ? Math.round((done / nextLv[0]) * 100) : 100;

  // To-dos, Fiverr and Uber documents: what stops them getting paid or getting jobs, in order. One button for the next one.
  const lic = (w?.badges ?? []).filter((b) => b.status === "verified").length;
  const todos = p.worker ? [
    ...p.must.map((m) => ({ k: m.key, name: m.key === "id" ? "ID" : m.key === "tax" ? "Tax" : "Payment", done: m.done, open: m.open, act: m.key === "id" ? "Check your ID" : m.key === "tax" ? "Add your tax details" : "Add your payment details" })),
    { k: "photo", name: "Photo", done: !!p.photo, open: () => p.open("edit"), act: "Add your photo" },
    { k: "skills", name: "Skills", done: !!w?.does.length, open: () => p.open("skills"), act: "Add your skills" },
    { k: "hours", name: "Hours", done: !!d?.hours?.on, open: () => p.open("hours"), act: "Set your work hours" },
  ] : [];
  const left = todos.filter((t) => !t.done);
  const next = left[0];

  const pop = (w?.popular ?? []).filter((x) => !x.mine).sort((a, b) => b.n - a.n)[0];
  const nearN = w?.near.length ?? 0;
  const hrs = hoursLine(d?.hours ?? null);
  const days = new Set((d?.hours?.on ? d.hours.days : []).map((x) => x.day));

  return (<>
    {/* Who you are: photo, name, level. Settings behind the gear. */}
    <header className="pw-head">
      <button className="ava" onClick={() => p.open("edit")} aria-label="Edit your profile">{pic ? <img src={pic} alt="" /> : <i>{first[0]}</i>}</button>
      <span className="who">
        <b>{first}{p.verified && <VerifiedTick s={22} />}</b>
        {p.worker ? <span className="lv"><em>{level}</em>{nextLv && <span className="bar"><i style={{ width: `${Math.max(6, lvPct)}%` }} /></span>}{nextLv && <small>{nextLv[0] - done} to {nextLv[1]}</small>}</span>
          : p.place && <small>{p.place.split(",")[0]}</small>}
      </span>
      <button className="gear" onClick={() => p.open("account")} aria-label="Settings">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#101828" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
    </header>

    {p.worker && (<>

      {/* Getting set up: room to breathe. How far along as a bar, the next thing big, one full-width button. */}
      {next && (
        <section className="pw-todo">
          <span className="top"><small>Get set up for work</small><em>{todos.length - left.length} of {todos.length} done</em></span>
          <span className="seg" aria-hidden="true">{todos.map((t) => <i key={t.k} className={t.done ? "ok" : ""} />)}</span>
          <b>{next.act}</b>
          <button className="btn primary pw-go" onClick={next.open}>{next.k === "id" ? "Start" : "Add now"}</button>
        </section>
      )}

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
        {(d?.pending || p.payday?.on || p.credit > 0) ? (
          <span className="row2">
            {d && d.pending > 0 && <span><small>On its way</small><b>{money(d.pending)}</b></span>}
            {p.payday?.on && <span><small>Next pay</small><b>{new Date(p.payday.on).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}</b></span>}
            {p.credit > 0 && <span><small>Credit</small><b>{money(p.credit)}</b></span>}
          </span>
        ) : null}
      </section>

      {/* Ratings, DoorDash: two gauges customers judge you on, how many reviews, then what the last customer said. */}
      <h2 className="pw-h">Your ratings</h2>
      <section className="pw-rate">
        <span className="gauges">
          <button onClick={() => p.open("public")}><Gauge v={p.recPct} /><b>Recommend you</b><small>{p.reviewed} review{p.reviewed === 1 ? "" : "s"}</small></button>
          <button onClick={() => p.open("work")}><Gauge v={done >= 3 ? w?.turns_up ?? null : null} /><b>Turn up on time</b><small>{done >= 3 ? `Last ${Math.min(done, 20)} jobs` : "After 3 jobs"}</small></button>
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

    {!p.worker && (
      <button className="pw-start" onClick={() => go("/work")}><img src="/hero/home-help.jpg" alt="" /><span><b>Earn with Mahi Man</b><small>Jobs near you, keep 100%</small></span>{chev()}</button>
    )}

    {/* Plus: members get their pass, everyone else the gold band. */}
    {p.plus ? (
      <button className="plus-band p5-plus pw-plus" onClick={() => setPass(true)}>
        <i className="pb-glow" aria-hidden="true" />
        <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
        <span className="pb-t"><b>Your Plus<br />pass</b><small className="pb-price">Tap to show it</small></span>
      </button>
    ) : (
      <button className="plus-band p5-plus pw-plus" onClick={() => go("/plus")}>
        <i className="pb-glow" aria-hidden="true" />
        <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
        <span className="pb-t"><b>Get the best.<br />Go Plus.</b><small className="pb-price">{money(p.plusPrice)} a year</small><span className="go">Join Plus</span></span>
      </button>
    )}

    {/* Getting help: the people they've booked, and jobs they've posted. */}
    {(p.jobsPosted > 0 || (people?.length ?? 0) > 0) && (
      <button className="pw-people" onClick={() => p.open("people")}>
        <span className="faces">{(people ?? []).slice(0, 4).map((x) => { const u = avatarUrl(x.photo_path); return u ? <img key={x.worker_id} src={u} alt="" /> : <i key={x.worker_id}>{x.first[0]}</i>; })}</span>
        <span className="t"><b>Your people</b><small>{p.jobsPosted} job{p.jobsPosted === 1 ? "" : "s"} posted</small></span>{chev()}
      </button>
    )}

    {/* Help centre: guides that get workers more work and customers better help, and a way to reach us. */}
    <button className="pw-help" onClick={() => p.open("help")}>
      <img src="/mascot.png" alt="" />
      <span className="t"><b>Help centre</b><small>{p.worker ? "Get more work" : "Get better help"}</small></span>{chev()}
    </button>
    {p.end}
    {pass && <PlusPass onClose={() => setPass(false)} />}
  </>);
}

/* The Help centre. Two sets of short guides, each a photo and three steps with a button that does it,
   then Message us and the urgent line. Workers see Get more work first; customers see Get better help first. */
type Guide = { title: string; pic: string; steps: string[]; act?: { label: string; to: Open | string } };
const WORK: Guide[] = [
  { title: "A photo customers trust", pic: "/hero/home-help.jpg", steps: ["Face the camera and smile.", "Good light, no sunglasses or hat.", "Just you, nobody else in it."], act: { label: "Change your photo", to: "edit" } },
  { title: "Add every skill you have", pic: "/hero/assembly.jpg", steps: ["Jobs only reach you for skills you add.", "Add the small ones too, like moving a couch.", "Busy skills near you show on your Profile."], act: { label: "Add skills", to: "skills" } },
  { title: "Set your work hours", pic: "/hero/errands.jpg", steps: ["Pick the days and times you can work.", "You go online on time, every time.", "Jobs find you while you're on."], act: { label: "Set hours", to: "hours" } },
  { title: "Turn up on time", pic: "/hero/moving.jpg", steps: ["Your Turns up score is the first thing customers see.", "Tap On my way when you leave.", "Running late? Message before the start time."] },
  { title: "Share your QR card", pic: "/hero/cleaning.jpg", steps: ["Print it or save it to your phone.", "Customers who scan it book you direct.", "Leave it with every job you finish."], act: { label: "Your QR card", to: "card" } },
  { title: "Get great reviews", pic: "/how/done.jpg", steps: ["Add after photos when you finish.", "Ask the customer to confirm the job.", "Thank them in a message."] },
];
const HELP: Guide[] = [
  { title: "Post a job that gets keen workers", pic: "/how/post.jpg", steps: ["Add photos of the job.", "Say what done looks like.", "Pick a time that suits you."], act: { label: "Post a job", to: "/" } },
  { title: "Choose the right person", pic: "/how/choose.jpg", steps: ["Look at Turns up and reviews first.", "Check their ID tick.", "Open their profile to see past work."] },
  { title: "Pay safely", pic: "/how/paid.jpg", steps: ["Pay when the job is finished, never before.", "Bank transfer or cash, straight to the worker.", "Extra work only if you approve it."] },
  { title: "Book your favourites again", pic: "/how/keen.jpg", steps: ["Save people you liked.", "They show first next time.", "Book them again in one tap."], act: { label: "Your people", to: "people" } },
];

export function HelpCentre({ worker, onBack, open }: { worker: boolean; onBack: () => void; open: (x: Open) => void }) {
  const [tab, setTab] = useState<"work" | "help">(worker ? "work" : "help");
  const [g, setG] = useState<Guide | null>(null);
  const list = tab === "work" ? WORK : HELP;
  const doIt = (to: string) => { if (to.startsWith("/")) go(to); else { setG(null); open(to as Open); } };
  return (
    <Screen title="Help centre" onBack={onBack}>
      <div className="hc-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "work"} className={tab === "work" ? "on" : ""} onClick={() => setTab("work")}>Get more work</button>
        <button role="tab" aria-selected={tab === "help"} className={tab === "help" ? "on" : ""} onClick={() => setTab("help")}>Get better help</button>
      </div>
      <div className="hc-list">
        {list.map((x) => <button key={x.title} onClick={() => setG(x)}><img src={x.pic} alt="" /><b>{x.title}</b></button>)}
      </div>
      <a className="btn primary hc-msg" href={`mailto:${SUPPORT_EMAIL}?subject=Mahi%20Man%20help`}>Message us</a>
      <p className="hc-urgent">Urgent or unsafe? Call 000, then tap Report on the job.</p>
      {g && (
        <Screen title={g.title} onBack={() => setG(null)}>
          <img className="hc-hero" src={g.pic} alt="" />
          <ol className="hc-steps">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          {g.act && <div className="hc-act"><button className="btn primary" onClick={() => doIt(g.act!.to)}>{g.act.label}</button></div>}
        </Screen>
      )}
    </Screen>
  );
}
