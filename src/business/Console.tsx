import { tradePhoto } from "../lib/catPhotos";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, mediaUrls, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { AuthScreen } from "../ui/Auth";
import { Icon, Loading, SearchPicker, useToast } from "../ui/kit";
import { loadMapKit } from "../ui/LiveMap";
import { AddCredential, latestCreds, useCatalog, useMine } from "../worker/Skills";
import type { MyOffer, Offer } from "../worker/Work";
import { comeTimes, type TradeStatus } from "../worker/Trade";
import { BankPay, claimArgs } from "../ui/Payments";
import { Details, StaffList, StatementView, type Mine } from "../ui/BusinessAccount";

/* The business console: Mahi Man on a desktop for a business that takes tradie leads (a roofing company's office, say).
   Leads on one page: New (jobs near them for the work they tick, with what the lead costs) and Yours (leads they've got:
   the customer's phone, email and address, the job, and messages). Billing: one bill a month for leads. Your business: the
   profile customers see, licences and insurance, and the leads they get (the jobs they tick, where they work).
   How they run the job after that (visits, quotes, their own software) is up to them. */

type Page = "home" | "leads" | "billing" | "business";
interface Biz { kind: string | null; abn: string | null; name: string | null; address: string | null; dial: string | null; phone: string | null; email: string | null; website: string | null; established: number | null }
interface LeadJob { id: string; title: string; details: string | null; customer: string; suburb: string | null; postcode: string | null; got_at: string; cents: number; status: string;
  size: string | null; access: string | null; asap: boolean; start_at: string | null; band: [number, number] | null; priority: string | null; types: string[]; photos: string[]; won: boolean }
interface Contact { name: string; first: string; phone: string | null; email: string | null; address: string | null; suburb: string | null; postcode: string | null; got_at: string; cents: number }
interface Leads { on: boolean; month_cents: number; month_count: number; prices: { upto: number | null; cents: number }[];
  bills: { id: number; note: string | null; cents: number; count: number; status: string; at: string }[];
  items: { at: string; cents: number; job: string; suburb: string | null; billed: boolean }[] }
interface Area { id: number; name: string; postcode: string | null }

const $ = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const $k = (c: number) => (c >= 100000 ? "$" + Math.round(c / 100000) + "k" : $(c));
const ago = (iso: string | null | undefined) => {
  if (!iso) return "";
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} minute${m === 1 ? "" : "s"} ago` : m < 1440 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? "" : "s"} ago` : `${Math.round(m / 1440)} days ago`;
};
const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date();
  return d.toDateString() === t.toDateString() ? "Today" : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};
const whenText = (asap: boolean, at: string | null) => asap ? "As soon as possible" : at ? new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) : "Flexible";
const nextMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); };
const thisMonth = () => new Date().toLocaleString("en-AU", { month: "long" });

export function Console() {
  const { session, profile, ready } = useSession();
  const [page, setPage] = useState<Page>(() => (new URLSearchParams(location.search).get("p") as Page) || "home");
  const [biz, setBiz] = useState<Biz | null>(null);
  const [isWorker, setIsWorker] = useState<boolean | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [bizTab, setBizTab] = useState<"profile" | "leads">("profile");
  const [trades, setTrades] = useState<number | null>(null);
  const [insured, setInsured] = useState<boolean | null>(null);
  // Leads (pay to quote) or quotes (a share of the job when selected): the live setting decides which the console shows.
  const [leadsOn, setLeadsOn] = useState<boolean | null>(null);
  const [ts, setTs] = useState<TradeStatus | null>(null);
  // A Mahi Man for Business account (customers who book work: staff, statement), if they have one.
  const [bm, setBm] = useState<Mine | null>(null);
  const loadStatus = () => {
    if (!session) return;
    rpc<{ on: boolean }>("my_leads").then((x) => setLeadsOn(!!x?.on)).catch(() => setLeadsOn(false));
    rpc<TradeStatus>("trade_status").then(setTs).catch(() => {});
    rpc<Mine>("business_mine").then(setBm).catch(() => setBm(null));
    rpc<Biz | null>("trade_business").then((b) => { setBiz(b); setIsWorker(true); }).catch(() => setIsWorker(false));
    rpc<{ trades?: number[] }>("trade_status").then((t) => setTrades(t?.trades?.length ?? 0)).catch(() => setTrades(0));
    sb.from("worker_credentials").select("id,credential_types!inner(name)").eq("worker_id", session.user.id).eq("credential_types.name", INSURANCE).neq("status", "rejected").limit(1)
      .then(({ data }) => setInsured(!!data?.length));
  };
  useEffect(loadStatus, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // New leads for Home and the menu badge, once they're taking leads.
  const live0 = !!(biz?.kind && biz?.abn && biz?.name && biz?.address) && (trades ?? 0) > 0 && !!insured;
  useEffect(() => {
    if (!live0) return;
    const f = () => rpc<Offer[]>("available_jobs_v2").then((x) => setNewCount((x ?? []).filter((o) => (o as Offer & { trade?: boolean }).trade !== false && o.can_reply !== false).length)).catch(() => {});
    f(); const t = setInterval(f, 60000); return () => clearInterval(t);
  }, [live0]);
  if (!ready) return null;
  if (!session) return <div className="bz-auth"><AuthScreen title="Business sign in" reason="Sign in with your Mahi Man business account." askProfile={false} onBack={() => go("/")} onDone={() => {}} /></div>;
  if (isWorker === null || leadsOn === null) return <div className="bz-auth"><Loading /></div>;
  // A business that books work (a cafe, an office) and doesn't quote as a tradie: their own console.
  if (bm?.account && !biz?.name) return <BookerConsole m={bm} name={profile?.full_name ?? ""} onChanged={loadStatus} />;
  // Set up means: sign-in (always done here), business details, at least one trade, and insurance sent in.
  const details = !!(biz?.kind && biz?.abn && biz?.name && biz?.address);
  const steps = { details, trades: (trades ?? 0) > 0, licences: !!insured };
  const done = 1 + Object.values(steps).filter(Boolean).length;
  const live = done === 4;
  const open = (p: Page, tab?: "profile" | "leads") => { setPage(p); if (tab) setBizTab(tab); history.replaceState(null, "", `/console?p=${p}`); window.scrollTo(0, 0); };
  const nav: [Page, string, (c: string) => React.ReactNode][] = [["home", "Home", (c) => Icon.home(c)], ["leads", leadsOn ? "Leads" : "Jobs", (c) => Icon.msg(c)], ["billing", "Billing", (c) => Icon.doc(c)], ["business", "Your business", (c) => bizIcon(c)]];
  return (
    <div className="bz">
      <aside className="bz-side">
        <span className="bz-brand"><img src="/mascot.png" alt="" />Mahi Man</span>
        <span className="bz-biz"><b>{biz?.name || profile?.full_name || "Your business"}</b>{biz?.address && <small>{biz.address.split(",").slice(-1)[0]?.trim()}</small>}
          <em className={live ? "live" : ""}>{live ? "Taking leads" : `Setting up, ${done} of 4`}</em></span>
        <nav>
          {nav.map(([k, l, ic]) => <button key={k} className={page === k ? "on" : ""} onClick={() => open(k)}>{ic(page === k ? "#fff" : "var(--ink)")}<span>{l}</span>{k === "leads" && newCount > 0 && <i>{newCount}</i>}</button>)}
        </nav>
        <div className="bz-foot">
          <a href="mailto:hello@mahiman.app">{Icon.help("var(--ink)")}<span>Help</span></a>
          <button onClick={() => sb.auth.signOut()}>{outIcon("var(--ink)")}<span>Sign out</span></button>
        </div>
      </aside>
      <main className="bz-main">
        {page === "home" ? <Home leadsOn={leadsOn} ts={ts} first={(profile?.full_name ?? "").split(" ")[0]} email={session.user.email ?? ""} name={profile?.full_name ?? ""} steps={steps} done={done} newCount={newCount} onOpen={open} />
          : page === "leads" ? (live ? <LeadsPage leadsOn={leadsOn} ts={ts} onCount={setNewCount} onSettings={() => open("business", "leads")} /> : <LeadsLocked leadsOn={leadsOn} done={done} onSetUp={() => open("home")} />)
          : page === "billing" ? (leadsOn ? <Billing /> : <FeesBilling ts={ts} onChanged={loadStatus} />)
          : <Business biz={biz} tab={bizTab} setTab={setBizTab} onSaved={(b) => { setBiz(b); loadStatus(); }} />}
      </main>
    </div>
  );
}

const INSURANCE = "Public liability insurance";
const bizIcon = (c: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 20.5h17M5 20.5V9l7-5 7 5v11.5M10 20.5v-5h4v5" /></svg>;
const outIcon = (c: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4.5H5.5v15H14M10 12h10M16.5 8.5 20 12l-3.5 3.5" /></svg>;
const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

// ---------- Home: the set-up guide, the numbers, and how leads work ----------
function Home({ leadsOn, ts, first, email, name, steps, done, newCount, onOpen }: { leadsOn: boolean; ts: TradeStatus | null; first: string; email: string; name: string; steps: { details: boolean; trades: boolean; licences: boolean }; done: number; newCount: number;
  onOpen: (p: Page, tab?: "profile" | "leads") => void }) {
  const [l, setL] = useState<Leads | null>(null);
  useEffect(() => { rpc<Leads>("my_leads").then(setL).catch(() => {}); }, []);
  const rows: [string, string, boolean, string, () => void][] = [
    ["Your sign-in", [name, email].filter(Boolean).join(", "), true, "", () => {}],
    ["Business details", "Sole trader or company, ABN, name and address. Customers see your business name on every quote.", steps.details, "Add details", () => onOpen("business", "profile")],
    ["Trades you take", "Pick your trades and tick the jobs you do. You only get leads for those.", steps.trades, "Pick trades", () => onOpen("business", "leads")],
    ["Licences and insurance", "Public liability, plus the licence for licensed trades. We check them before you quote.", steps.licences, "Upload", () => onOpen("business", "profile")],
  ];
  const at = rows.findIndex((r) => !r[2]);
  return (
    <div className="bz-home">
      <h1>{greet()}{first ? `, ${first}` : ""}</h1>
      <p className="bz-sub">{at === -1 ? "You're set up and taking leads" : `${4 - done} step${4 - done === 1 ? "" : "s"} and you start getting leads`}</p>
      <div className="bz-hgrid">
        <div>
          {at !== -1 && (
            <section className="bz-pn bz-guide">
              <div className="gh"><b>Set up your business</b><span>{done} of 4 done</span></div>
              <div className="bz-prog"><u style={{ width: `${(done / 4) * 100}%` }} /></div>
              {rows.map(([t, sub, ok, btn, act], i) => (
                <div key={t} className={`bz-gstep${ok ? " done" : i === at ? " now" : ""}`}>
                  <span className="n">{ok ? Icon.tick("#fff", 16) : i + 1}</span>
                  <span className="t"><b>{t}</b><small>{sub}</small></span>
                  {!ok && <button className={`btn ${i === at ? "primary" : "stone"} small`} onClick={act}>{btn}{i === at && Icon.arrow("#fff")}</button>}
                </div>
              ))}
            </section>
          )}
          <div className="bz-kpis3">
            <button className="bz-pn" onClick={() => onOpen("leads")}><small>{leadsOn ? "New leads" : "New jobs"}</small><b>{newCount}</b><span>{at === -1 ? "Jobs in your trades now" : "Start once you're set up"}</span></button>
            {leadsOn ? <>
              <button className="bz-pn g" onClick={() => onOpen("billing")}><small>Leads this month</small><b>{l?.month_count ?? 0}</b><span>Jobs you paid to quote on</span></button>
              <button className="bz-pn b" onClick={() => onOpen("billing")}><small>{thisMonth()} bill</small><b>{$(l?.month_cents ?? 0)}</b><span>Billed {nextMonth()}</span></button>
            </> : <>
              <button className="bz-pn g" onClick={() => onOpen("leads")}><small>Jobs won this month</small><b>{ts?.won_this_month ?? 0}</b><span>Customers who selected your quote</span></button>
              <button className="bz-pn b" onClick={() => onOpen("billing")}><small>Fees to pay</small><b>{$(ts?.owing_cents ?? 0)}</b><span>{ts?.plan?.premium ? "On Premium, no fees" : feeLine(ts)}</span></button>
            </>}
          </div>
        </div>
        <aside><h2 className="bz-h2">{leadsOn ? "How leads work" : "How quoting works"}</h2><Tour leadsOn={leadsOn} feeText={feeLine(ts)} from={l?.prices[0]?.cents ?? null} /></aside>
      </div>
    </div>
  );
}

// How leads work, as a tap-through of the real screens: customer side first, then the tradie's.
function Tour({ from, leadsOn, feeText }: { from: number | null; leadsOn: boolean; feeText: string }) {
  const [i, setI] = useState(0);
  const fee = from != null ? $(from) : "the lead fee";
  const lock = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#6b6960" strokeWidth="2"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
  const slides: [string, string, string, React.ReactNode][] = [
    ["Customer", "A customer posts a job", "They describe it, add photos and post it in the Mahi Man app.",
      <div className="bz-tphone"><div className="hd">Post a job</div><div className="ph" /><div className="r"><b>Replace 2 power points</b><small>Kitchen, both stopped working</small></div><div className="r"><small>Edge Hill, this week</small></div><div className="go">Post job</div></div>],
    ["You", "You get an alert", "Only for jobs in your trades and your area. Nothing else.",
      <div className="bz-tphone lock"><div className="time">9:41</div><div className="note"><b><img src="/mascot.png" alt="" />Mahi Man</b><br />New electrical job in Edge Hill: Replace 2 power points</div></div>],
    ["You", "See the whole job, free", "Photos, details, size and timing. Contact details stay hidden until you're selected.",
      <div className="bz-tcard"><div className="ph" /><div className="bd"><b>Replace 2 power points</b><small>Electrical, posted 5 minutes ago</small>
        <div className="f"><span>Job size</span><span>Up to $5k</span></div><div className="f"><span>Where</span><span>Edge Hill</span></div><div className="f"><span>When</span><span>This week</span></div>
        <div className="lk">{lock}<span>Name <i>Sarah K</i>, phone <i>0400 000</i></span></div></div></div>],
    ["You", "Want to quote? Pay the lead fee", "Set by the size of the job, added to your monthly bill.",
      <div className="bz-tcard"><div className="bd pad"><b className="big">Pay {fee} to quote this job?</b><small>Replace 2 power points, Edge Hill</small>
        <div className="f"><span>Lead fee</span><span><b>{fee}</b></span></div><div className="go">Yes, quote this job</div></div></div>],
    ["You", "Call them and send your quote", "Their name, phone and address open straight away.",
      <div className="bz-tcard"><div className="bd pad"><b>Sarah K</b><small>Replace 2 power points</small><div className="f"><span>Phone</span><span>0400 000 000</span></div>
        <div className="f"><span>Address</span><span>12 Example St, Edge Hill</span></div><div className="ok">Contact details open</div><div className="go">Call Sarah</div></div></div>],
  ];
  // Quoting (leads off): no fee to quote, the customer's details open when they select you, and the fee is a share of the job.
  if (!leadsOn) {
    slides.splice(3, 2,
      ["You", "Send your quote", "Your price, when you can come and what's included. Sending a quote is free.",
        <div className="bz-tcard"><div className="bd pad"><b className="big">Your quote</b><small>Replace 2 power points, Edge Hill</small>
          <div className="f"><span>Price</span><span><b>$280</b></span></div><div className="f"><span>Can come</span><span>Thu 9 am</span></div><div className="go">Send quote</div></div></div>],
      ["You", "They select you", `Their name, phone and address open. ${feeText}`,
        <div className="bz-tcard"><div className="bd pad"><b>Sarah K selected you</b><small>Replace 2 power points</small><div className="f"><span>Phone</span><span>0400 000 000</span></div>
          <div className="f"><span>Address</span><span>12 Example St, Edge Hill</span></div><div className="ok">Job won</div><div className="go">Call Sarah</div></div></div>]);
  }
  const [who, t, sub, vis] = slides[i];
  return (
    <section className="bz-pn bz-tour">
      <div className="vis">{vis}</div>
      <div className="tx">
        <small>Step {i + 1} of {slides.length}. {who}</small><b>{t}</b><span>{sub}</span>
        <div className="nav">
          <div className="dots">{slides.map((_, j) => <i key={j} className={j === i ? "on" : ""} onClick={() => setI(j)} />)}</div>
          <button className="arr" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Back">{Icon.back("currentColor")}</button>
          <button className="arr" disabled={i === slides.length - 1} onClick={() => setI(i + 1)} aria-label="Next">{Icon.chevron("currentColor")}</button>
        </div>
      </div>
    </section>
  );
}

// Lead prices, set by the size of the job (from settings).
function Prices({ prices }: { prices: Leads["prices"] }) {
  return <div className="bz-prices">{prices.map((p, n) => <div key={n}><span>{p.upto ? `Jobs up to ${$k(p.upto)}` : `Jobs over ${$k(prices[n - 1]?.upto ?? 0)}`}</span><b>{$(p.cents)}</b></div>)}</div>;
}

// Leads before set-up: its own page, saying plainly when leads start and how far along they are.
function LeadsLocked({ leadsOn, done, onSetUp }: { leadsOn: boolean; done: number; onSetUp: () => void }) {
  const [l, setL] = useState<Leads | null>(null);
  useEffect(() => { rpc<Leads>("my_leads").then(setL).catch(() => {}); }, []);
  return (
    <div>
      <h1>Leads</h1>
      <p className="bz-sub">Jobs near you in your trades</p>
      <section className="bz-pn bz-locked">
        <div className="im" />
        <div className="tx">
          <h2>Leads start once you're set up</h2>
          <p>{leadsOn ? "Finish your business details, trades and licences. Then jobs in your trades show here the moment they're posted. See every job free, and pay the lead fee only when you want to quote."
            : "Finish your business details, trades and licences. Then jobs in your trades show here the moment they're posted. See every job and send quotes free."}</p>
          <div className="bz-prog"><u style={{ width: `${(done / 4) * 100}%` }} /></div>
          <small>{done} of 4 done</small>
          <button className="btn primary" onClick={onSetUp}>Finish setting up {Icon.arrow("#fff")}</button>
        </div>
      </section>
      {l && leadsOn && <section className="bz-pn bz-box" style={{ maxWidth: 560 }}><h2 className="bz-h2">What a lead costs</h2><p className="bz-meta">Paid only when you choose to quote. Added to one bill a month.</p><Prices prices={l.prices} /></section>}
    </div>
  );
}

// ---------- Leads: New and Yours on one page ----------
function LeadsPage({ leadsOn, ts, onCount, onSettings }: { leadsOn: boolean; ts: TradeStatus | null; onCount: (n: number) => void; onSettings: () => void }) {
  const [tab, setTab] = useState<"new" | "yours">("new");
  const [fresh, setFresh] = useState<Offer[] | null>(null);
  const [mine, setMine] = useState<LeadJob[] | null>(null);
  // Quoting (leads off): Yours is the quotes they've sent, and the jobs they've won.
  const [quotes, setQuotes] = useState<MyOffer[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const load = () => {
    rpc<Offer[]>("available_jobs_v2").then((x) => {
      const list = (x ?? []).filter((o) => (o as Offer & { trade?: boolean }).trade !== false && o.can_reply !== false);
      setFresh(list); onCount(list.length);
      const paths = list.map((o) => (o as Offer & { cover_path?: string | null }).cover_path).filter((p): p is string => !!p);
      if (paths.length) mediaUrls(paths).then((u) => setCovers((c) => ({ ...c, ...u })));
    }).catch(() => setFresh([]));
    if (!leadsOn) rpc<MyOffer[]>("my_offers").then((x) => {
      const q = (x ?? []).filter((o) => o.trade !== false);
      setQuotes(q);
      const paths = q.map((o) => o.cover_path).filter((p): p is string => !!p);
      if (paths.length) mediaUrls(paths).then((u) => setCovers((c) => ({ ...c, ...u })));
    }).catch(() => setQuotes([]));
    rpc<LeadJob[]>("my_lead_jobs").then((x) => {
      setMine(x ?? []);
      const paths = (x ?? []).map((j) => j.photos[0]).filter(Boolean);
      if (paths.length) mediaUrls(paths).then((u) => setCovers((c) => ({ ...c, ...u })));
    }).catch(() => setMine([]));
  };
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const qs = (quotes ?? []).map((q) => ({ ...q, id: q.job_id }));
  const list = tab === "new" ? fresh : leadsOn ? mine : quotes ? qs : null;
  useEffect(() => { if (list && list.length && !list.some((x) => x.id === sel)) setSel(list[0].id); if (list && !list.length) setSel(null); }, [tab, list?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const got = (id: string) => { setTab("yours"); setSel(id); load(); };
  return (
    <div className="bz-leads">
      <div className="bz-head">
        <h1>{leadsOn ? "Leads" : "Jobs"}</h1>
        <div className="bz-tabs">
          <button className={tab === "new" ? "on" : ""} onClick={() => setTab("new")}>New {fresh?.length ?? ""}</button>
          <button className={tab === "yours" ? "on" : ""} onClick={() => setTab("yours")}>{leadsOn ? `Yours ${mine?.length ?? ""}` : `Your quotes ${quotes?.length ?? ""}`}</button>
        </div>
        <button className="btn stone bz-change" onClick={onSettings}>{Icon.filter("var(--ink)")}{leadsOn ? "Change the leads I get" : "Change the jobs I get"}</button>
      </div>
      {!list ? <Loading /> : !list.length ? (
        <div className="bz-empty">{tab === "new" ? "No new jobs in your trades right now. They show here the moment they're posted, and you get an alert." : leadsOn ? "Jobs you paid to quote on show here, with the customer's name, phone and address." : "Quotes you send show here. When a customer selects yours, their name, phone and address open."}</div>
      ) : (
        <div className={tab === "new" || !leadsOn ? "bz-split" : "bz-split three"}>
          <div className="bz-list">
            {tab === "new" ? (fresh ?? []).map((o) => {
              const cover = covers[(o as Offer & { cover_path?: string | null }).cover_path ?? ""];
              return (
                <button key={o.id} className={sel === o.id ? "on" : ""} onClick={() => setSel(o.id)}>
                  <span className="ph" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
                  <span className="t"><b>{o.job_name}</b><small>{o.suburb}</small></span>
                  <span className="r">{o.lead_cents != null && <b>{$(o.lead_cents)}</b>}</span>
                </button>
              );
            }) : !leadsOn ? qs.map((q) => {
              const cover = covers[q.cover_path ?? ""];
              return (
                <button key={q.id} className={sel === q.id ? "on" : ""} onClick={() => setSel(q.id)}>
                  <span className="ph" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
                  <span className="t"><b>{q.title}</b><small>{q.suburb}, {QUOTE_STATE[q.status] ?? q.status}</small></span>
                  <span className="r"><b>{$(q.pay_cents)}</b></span>
                </button>
              );
            }) : (mine ?? []).map((j) => (
              <button key={j.id} className={sel === j.id ? "on" : ""} onClick={() => setSel(j.id)}>
                <span className="ph" style={covers[j.photos[0]] ? { backgroundImage: `url("${covers[j.photos[0]]}")` } : undefined} />
                <span className="t"><b>{j.customer}</b><small>{j.title}{j.suburb ? `, ${j.suburb}` : ""}</small></span>
                <span className="r"><small>{dayLabel(j.got_at)}</small></span>
              </button>
            ))}
          </div>
          {tab === "new" && sel && fresh?.find((o) => o.id === sel) && <NewLead o={fresh.find((o) => o.id === sel)!} ts={ts} onGot={got} onGone={load} />}
          {tab === "yours" && leadsOn && sel && mine?.find((j) => j.id === sel) && <YourLead j={mine.find((j) => j.id === sel)!} />}
          {tab === "yours" && !leadsOn && sel && qs.find((q) => q.id === sel) && <YourQuote q={qs.find((q) => q.id === sel)!} ts={ts} />}
        </div>
      )}
    </div>
  );
}

function Photos({ jobId, paths }: { jobId?: string; paths?: string[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
    const go2 = (p: string[]) => mediaUrls(p).then((u) => setUrls(p.map((x) => u[x]).filter(Boolean)));
    if (paths) { go2(paths); return; }
    if (jobId) sb.from("job_media").select("path,sort").eq("job_id", jobId).eq("kind", "photo").order("sort").then(({ data }) => go2(((data ?? []) as { path: string }[]).map((r) => r.path)));
  }, [jobId, paths?.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!urls.length) return <div className="bz-pic empty" />;
  return (
    <div className="bz-pic" style={{ backgroundImage: `url("${urls[i]}")` }}>
      {urls.length > 1 && <>
        <button className="l" onClick={() => setI((i + urls.length - 1) % urls.length)} aria-label="Previous photo">{Icon.back("var(--ink)")}</button>
        <button className="r" onClick={() => setI((i + 1) % urls.length)} aria-label="Next photo">{Icon.chevron("var(--ink)")}</button>
        <span>{i + 1} of {urls.length}</span>
      </>}
    </div>
  );
}

function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  return <div className="bz-facts">{rows.filter(([, v]) => v).map(([k, v]) => <span key={k}><small>{k}</small><b>{v}</b></span>)}</div>;
}

function NewLead({ o, ts, onGot, onGone }: { o: Offer; ts: TradeStatus | null; onGot: (id: string) => void; onGone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [bill, setBill] = useState<number | null>(null);
  useEffect(() => { setSure(false); setErr(""); }, [o.id]);
  useEffect(() => { rpc<Leads>("my_leads").then((x) => setBill(x.month_cents)).catch(() => {}); }, [o.id]);
  const x = o as Offer & { searching_at?: string; customer_card?: boolean; customer_paid_jobs?: number; trade_name?: string };
  const get = async () => {
    setBusy(true); setErr("");
    try { await rpc("get_lead", { p_job: o.id }); onGot(o.id); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setErr(m.replace(/^PAY_FEES: /, "")); if (/taken|not available|closed|all the tradies/i.test(m)) onGone(); }
    setBusy(false);
  };
  if (sure && o.lead_cents != null) return (
    <div className="bz-detail bz-confirm">
      <h2>Pay {$(o.lead_cents)} to quote this job?</h2>
      <div className="bz-cjob"><b>{o.job_name}</b><small>{o.suburb}{o.band ? `, ${$k(o.band[0])} to ${$k(o.band[1])}` : ""}</small></div>
      <div className="bz-sum">
        <span><small>Lead fee</small><b>{$(o.lead_cents)}</b></span>
        <span><small>{thisMonth()} bill so far</small><b>{$((bill ?? 0) + o.lead_cents)}</b></span>
      </div>
      <p className="bz-fine">You get their name, phone and address straight away. Billed on {nextMonth()}. The fee can't be refunded once you have their details.</p>
      {err && <p className="err">{err}</p>}
      <div className="bz-btns">
        <button className="btn stone" onClick={() => setSure(false)}>{Icon.back("var(--ink)")}Back</button>
        <button className="btn primary" disabled={busy} onClick={get}>{Icon.tick("#fff")}{busy ? "Paying" : "Yes, quote this job"}</button>
      </div>
    </div>
  );
  return (
    <div className="bz-detail">
      <Photos jobId={o.id} />
      <div className="bz-dbody">
        <h2>{o.job_name}</h2>
        <span className="bz-meta">{[o.types?.join(", "), x.searching_at ? `Posted ${ago(x.searching_at)}` : ""].filter(Boolean).join(". ")}</span>
        <Facts rows={[["Job size", o.band ? `${$k(o.band[0])} to ${$k(o.band[1])}` : null], ["How big", o.size], ["When", whenText(o.asap, o.start_at)], ["Where", o.suburb], ["Access", o.access]]} />
        {o.details && <p className="bz-quote">"{o.details}"</p>}
        <div className="bz-ticks">
          {o.customer_verified && <span>{Icon.tick("var(--emerald)", 16)}ID checked</span>}
          {x.customer_card && <span>{Icon.tick("var(--emerald)", 16)}Card on file</span>}
          {!!x.customer_paid_jobs && <span>{Icon.tick("var(--emerald)", 16)}{x.customer_paid_jobs} jobs done on Mahi Man</span>}
        </div>
        <span className="bz-lock">{Icon.lock("var(--muted)")}Name, phone and street address open {o.lead_cents != null ? "when you pay to quote" : "when they select your quote"}</span>
      </div>
      {o.lead_cents == null ? <QuoteForm o={o} ts={ts} onSent={() => onGot(o.id)} onGone={onGone} /> : <div className="bz-buy">
        {o.lead_cents != null ? <b>{$(o.lead_cents)}</b> : <b className="off">Leads open soon</b>}
        <span>Lead fee to quote. Goes on your {thisMonth()} bill</span>
        <button className="btn primary" disabled={o.lead_cents == null} onClick={() => setSure(true)}>Quote this job{o.lead_cents != null ? `, ${$(o.lead_cents)}` : ""} {Icon.arrow("#fff")}</button>
      </div>}
      {err && <p className="err" style={{ padding: "0 28px 20px" }}>{err}</p>}
    </div>
  );
}

function YourLead({ j }: { j: LeadJob }) {
  const [c, setC] = useState<Contact | null>(null);
  useEffect(() => { setC(null); rpc<Contact>("lead_contact", { p_job: j.id }).then(setC).catch(() => {}); }, [j.id]);
  return (
    <>
      <div className="bz-detail bz-contact">
        <h2>{j.customer}</h2>
        <span className="bz-meta">{j.title}. You got this lead {dayLabel(j.got_at).toLowerCase() === "today" ? "today" : `on ${dayLabel(j.got_at)}`} at {new Date(j.got_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>
        <dl>
          <dt>Phone</dt><dd>{c?.phone ?? "–"}</dd>
          <dt>Email</dt><dd>{c?.email ?? "–"}</dd>
          <dt>Address</dt><dd>{[c?.address, c?.suburb && `${c.suburb} ${c.postcode ?? ""}`].filter(Boolean).join(", ") || "–"}</dd>
        </dl>
        <div className="bz-btns">
          <a className="btn primary" href={c?.phone ? `tel:${c.phone.replace(/\s/g, "")}` : undefined}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" /></svg>Call</a>
          <a className="btn stone" href={c?.email ? `mailto:${c.email}` : undefined}>{Icon.mail("var(--ink)")}Email</a>
        </div>
        <Thumbs paths={j.photos} />
        <Facts rows={[["Job", j.types.join(", ") || null], ["Job size", j.band ? `${$k(j.band[0])} to ${$k(j.band[1])}` : null], ["How big", j.size], ["When", whenText(j.asap, j.start_at)]]} />
        {j.details && <p className="bz-quote">"{j.details}"</p>}
      </div>
      <Messages jobId={j.id} first={j.customer.split(" ")[0]} />
    </>
  );
}

function Thumbs({ paths }: { paths: string[] }) {
  const [u, setU] = useState<Record<string, string>>({});
  useEffect(() => { if (paths.length) mediaUrls(paths).then(setU); }, [paths.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths.length) return null;
  return <div className="bz-thumbs">{paths.slice(0, 3).map((p) => <span key={p} style={u[p] ? { backgroundImage: `url("${u[p]}")` } : undefined} />)}</div>;
}

// Messages with the customer: they read and answer in their Mahi Man app.
function Messages({ jobId, first }: { jobId: string; first: string }) {
  const { session } = useSession();
  const me = session?.user.id ?? "";
  const [msgs, setMsgs] = useState<{ id: string; sender_id: string; body: string; created_at: string }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = () => sb.from("messages").select("id,sender_id,body,created_at").eq("job_id", jobId).eq("thread_worker", me).order("created_at").then(({ data }) => setMsgs((data ?? []) as typeof msgs));
  useEffect(() => {
    load();
    const ch = sb.channel(`bz-${jobId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `job_id=eq.${jobId}` }, () => load()).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    const { error } = await sb.from("messages").insert({ job_id: jobId, sender_id: me, body, thread_worker: me });
    setBusy(false);
    if (!error) { setText(""); load(); }
  };
  return (
    <div className="bz-detail bz-msgs">
      <h2>Messages</h2>
      <span className="bz-meta">{first} sees these in the Mahi Man app</span>
      <div className="bz-thread">
        {msgs.map((m) => (
          <div key={m.id} className={m.sender_id === me ? "me" : "them"}>
            <p>{m.body}</p><small>{new Date(m.created_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="bz-send">
        <input value={text} placeholder="Write a message" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{Icon.arrow("#fff")}Send</button>
      </div>
    </div>
  );
}

// ---------- Billing: one bill a month for leads ----------
function Billing() {
  const [l, setL] = useState<Leads | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); rpc<Leads>("my_leads").then(setL).catch(() => setFailed(true)); };
  useEffect(load, []);
  if (!l) return <Loading failed={failed} onRetry={load} />;
  const open = l.items.filter((i) => !i.billed);
  return (
    <div className="bz-billing">
      <h1>Billing</h1>
      <p className="bz-sub">One bill a month for the jobs you paid to quote on</p>
      <div className="bz-kpis3">
        <div className="bz-pn"><small>{thisMonth()} so far</small><b>{$(l.month_cents)}</b><span>{l.month_count} lead{l.month_count === 1 ? "" : "s"}</span></div>
        <div className="bz-pn g"><small>Billed on</small><b>{nextMonth()}</b><span>Emailed with the bank details</span></div>
        <div className="bz-pn b"><small>Due</small><b>14 days</b><span>After the bill is sent</span></div>
      </div>
      <div className="bz-cols">
        <section className="bz-pn bz-box">
          <h2 className="bz-h2">This month</h2><p className="bz-meta">Each job you paid to quote on, with the price</p>
          {open.length ? <div className="bz-prices">{open.map((i, n) => <div key={n}><span>{new Date(i.at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}, {i.job}{i.suburb ? `, ${i.suburb}` : ""}</span><b>{$(i.cents)}</b></div>)}</div>
            : <div className="bz-none">No leads yet this month</div>}
        </section>
        <section className="bz-pn bz-box">
          <h2 className="bz-h2">Lead prices</h2><p className="bz-meta">Set by the size of the job</p>
          <Prices prices={l.prices} />
          <h2 className="bz-h2" style={{ marginTop: 22 }}>Past bills</h2>
          {l.bills.length ? <div className="bz-prices">{l.bills.map((b) => <div key={b.id}><span>{b.note ?? "Leads"}</span><b>{$(b.cents)}, {b.status === "paid" ? "paid" : b.status === "claimed" ? "checking payment" : "to pay"}</b></div>)}</div>
            : <div className="bz-none">Your bills show here</div>}
        </section>
      </div>
    </div>
  );
}

// ---------- Your business: the profile, and the leads they get ----------
function Business({ biz, tab, setTab, onSaved }: { biz: Biz | null; tab: "profile" | "leads"; setTab: (t: "profile" | "leads") => void; onSaved: (b: Biz) => void }) {
  return (
    <div className="bz-business">
      <h1>Your business</h1>
      <p className="bz-sub">What customers see, and the leads you get</p>
      <div className="bz-seg2">
        <button className={tab === "profile" ? "on" : ""} onClick={() => setTab("profile")}>Details and licences</button>
        <button className={tab === "leads" ? "on" : ""} onClick={() => setTab("leads")}>Trades and area</button>
      </div>
      {tab === "profile" ? <Profile biz={biz} onSaved={onSaved} /> : <LeadsYouGet />}
    </div>
  );
}

function Saved({ on }: { on: boolean }) { return on ? <div className="bz-saved">{Icon.tick("#fff", 18)}Saved</div> : null; }

function Profile({ biz, onSaved }: { biz: Biz | null; onSaved: (b: Biz) => void }) {
  const [b, setB] = useState({ kind: biz?.kind ?? "", abn: biz?.abn ?? "", acn: "", gst: false, name: biz?.name ?? "", address: biz?.address ?? "", dial: biz?.dial ?? "61", phone: biz?.phone ?? "", email: biz?.email ?? "", website: biz?.website ?? "", established: biz?.established ? String(biz.established) : "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [add, setAdd] = useState(false);
  useEffect(() => { rpc<{ acn: string | null; gst: boolean | null }>("trade_business").then((x) => x && setB((o) => ({ ...o, acn: x.acn ?? "", gst: !!x.gst }))).catch(() => {}); }, []);
  const set = (x: Partial<typeof b>) => { setErr(""); setB({ ...b, ...x }); };
  const save = async () => {
    setBusy(true); setErr("");
    try {
      await rpc("trade_save_business", { p: { ...b, kind: b.kind || null } });
      const x = await rpc<Biz>("trade_business"); onSaved(x);
      setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const latest = mine ? latestCreds(mine.creds) : new Map();
  const credName = (id: number) => cat?.creds.find((c) => c.id === id)?.name ?? "Licence";
  return (
    <>
      <Saved on={saved} />
      <div className="bz-cols">
        <section className="bz-card">
          <h2>Details</h2>
          <div className="bz-seg">{(["sole", "company"] as const).map((k) => <button key={k} className={b.kind === k ? "on" : ""} onClick={() => set({ kind: k })}>{k === "sole" ? "Sole trader" : "Company"}</button>)}</div>
          <label className="bz-f"><span>Business name</span><input value={b.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="bz-f"><span>ABN</span><input value={b.abn} inputMode="numeric" onChange={(e) => set({ abn: e.target.value })} /></label>
          {b.kind === "company" && <label className="bz-f"><span>ACN</span><input value={b.acn} inputMode="numeric" onChange={(e) => set({ acn: e.target.value })} /></label>}
          <div className="bz-seg">{([true, false] as const).map((g) => <button key={String(g)} className={b.gst === g ? "on" : ""} onClick={() => set({ gst: g })}>{g ? "Registered for GST" : "Not registered for GST"}</button>)}</div>
          <div className="bz-phone">
            <label className="bz-f"><span>Code</span><input value={"+" + b.dial} onChange={(e) => set({ dial: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></label>
            <label className="bz-f"><span>Phone</span><input value={b.phone} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} /></label>
          </div>
          <label className="bz-f"><span>Email</span><input value={b.email} inputMode="email" onChange={(e) => set({ email: e.target.value })} /></label>
          <label className="bz-f"><span>Address</span><input value={b.address} onChange={(e) => set({ address: e.target.value })} /></label>
          <label className="bz-f"><span>Website</span><input value={b.website} onChange={(e) => set({ website: e.target.value })} placeholder="Optional" /></label>
          <label className="bz-f"><span>Year started</span><input value={b.established} inputMode="numeric" onChange={(e) => set({ established: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="Optional" /></label>
        </section>
        <section className="bz-card">
          <h2>Licences and insurance</h2>
          <p className="bz-meta">Leads pause if one runs out. We remind you 30 and 7 days before.</p>
          {[...latest.values()].map((c) => (
            <div key={c.id} className="bz-lic">
              <span><b>{credName(c.credential_type_id)}{c.number ? ` ${c.number}` : ""}</b><small>{c.expiry ? `Ends ${new Date(c.expiry).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : ""}</small></span>
              <em className={c.status}>{c.status === "verified" ? <>{Icon.tick("var(--emerald)", 14)}Checked</> : c.status === "pending" ? "Checking" : "Not accepted"}</em>
            </div>
          ))}
          {!latest.size && <p className="bz-empty">Nothing added yet.</p>}
          <button className="btn primary" onClick={() => setAdd(true)}>{Icon.plus("#fff")}Upload a licence or insurance</button>
        </section>
      </div>
      <div className="bz-savebar">{err && <span className="err">{err}</span>}<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("#fff")}{busy ? "Saving" : "Save"}</button></div>
      {add && cat && <div className="bz-overlay"><AddCredential types={cat.creds} initial={null} onBack={() => setAdd(false)} onSaved={() => { setAdd(false); load(); }} /></div>}
    </>
  );
}

function LeadsYouGet() {
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [types, setTypes] = useState<{ id: number; skill_id: number; name: string; sort: number }[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [trades, setTrades] = useState<number[] | null>(null);
  const [areas, setAreas] = useState<{ radius_km: number; base: { id: number; name: string; postcode: string | null } | null; extra: Area[] } | null>(null);
  const [radius, setRadius] = useState(30);
  const [extra, setExtra] = useState<Area[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<(Area & { state: string; km: number | null })[]>([]);
  const [addTrade, setAddTrade] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    sb.from("skill_types").select("id,skill_id,name,sort").eq("active", true).order("sort").then(({ data }) => setTypes((data ?? []) as typeof types));
    rpc<number[]>("my_skill_types").then((x) => setPicked(x ?? [])).catch(() => setPicked([]));
    rpc<typeof areas>("my_areas").then((a) => { setAreas(a); if (a) { setRadius(a.radius_km); setExtra(a.extra); } }).catch(() => {});
  }, []);
  const tradeSkills = useMemo(() => (cat?.skills ?? []).filter((k) => (k as { trade?: boolean }).trade && k.kind === "skill"), [cat]);
  useEffect(() => { if (mine && cat && trades == null) setTrades(mine.skills.filter((id) => tradeSkills.some((k) => k.id === id))); }, [mine, cat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return; }
    const h = setTimeout(() => rpc<typeof hits>("area_find", { p_q: t }).then((x) => setHits(x ?? [])).catch(() => setHits([])), 200);
    return () => clearTimeout(h);
  }, [q]);
  if (!cat || !picked || trades == null) return <Loading />;
  const mineTrades = tradeSkills.filter((k) => trades.includes(k.id));
  const has = (id: number) => extra.some((a) => a.id === id);
  const addAreas = (list: Area[]) => { setExtra([...extra, ...list.filter((a) => !has(a.id))]); setQ(""); };
  const pc = /^\d{4}$/.test(q.trim()) ? hits.filter((h) => h.postcode === q.trim()) : [];
  const codes = [...new Set(extra.map((a) => a.postcode ?? "Other"))];
  const save = async () => {
    const missing = mineTrades.find((k) => types.some((t) => t.skill_id === k.id) && !types.some((t) => t.skill_id === k.id && picked.includes(t.id)));
    if (missing) { setErr(`Tick what you do in ${missing.name.toLowerCase()}`); return; }
    setBusy(true); setErr("");
    try {
      await rpc("trade_set_trades", { p_skills: trades });
      for (const k of tradeSkills.filter((x) => types.some((t) => t.skill_id === x.id))) {
        await rpc("save_skill_types", { p_skill: k.id, p_types: trades.includes(k.id) ? types.filter((t) => t.skill_id === k.id && picked.includes(t.id)).map((t) => t.id) : [] });
      }
      if (areas?.base && radius !== areas.radius_km) await api("worker_save", { base_suburb_id: areas.base.id, radius_km: radius });
      await rpc("save_extra_areas", { p_suburbs: extra.map((a) => a.id) });
      await load();
      setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  return (
    <>
      <Saved on={saved} />
      <div className="bz-cols">
        <section className="bz-pn bz-box bz-trades">
          <h2 className="bz-h2">Trades you take</h2>
          <p className="bz-meta">You only get leads for the trades and jobs you tick</p>
          {mineTrades.map((k) => {
            const list = types.filter((t) => t.skill_id === k.id);
            const photo = tradePhoto(k.name);
            return (
              <div key={k.id} className="bz-trade">
                <div className="h"><i style={photo ? { backgroundImage: `url(${photo})` } : undefined} /><span><b>{k.name}</b><small>{list.length ? `${list.filter((t) => picked.includes(t.id)).length} of ${list.length} jobs ticked` : `All ${k.name.toLowerCase()} jobs come to you`}</small></span>
                  <button className="btn stone small" onClick={() => setTrades(trades.filter((x) => x !== k.id))}>Remove</button></div>
                {list.length > 0 && <div className="bz-ticks2">{list.map((t) => {
                  const on = picked.includes(t.id);
                  return <button key={t.id} className={`bz-check${on ? " on" : ""}`} onClick={() => { setErr(""); setPicked(on ? picked.filter((x) => x !== t.id) : [...picked, t.id]); }}><i>{on && Icon.tick("#fff", 14)}</i>{t.name}</button>;
                })}</div>}
              </div>
            );
          })}
          {!mineTrades.length && <div className="bz-none left">Add every trade you do. Each one gets its own list of jobs to tick.</div>}
          <button className="btn primary bz-addtrade" onClick={() => setAddTrade(true)}>{Icon.plus("#fff")}{mineTrades.length ? "Add another trade" : "Add a trade"}</button>
        </section>
        <section className="bz-pn bz-box">
          <h2 className="bz-h2">Where you work</h2>
          <p className="bz-meta">Distance from your base, plus any suburbs or postcodes further out</p>
          {areas?.base && <AreaMap suburb={areas.base.id} km={radius} />}
          <div className="bz-radius"><b>{radius} km</b><input type="range" min={5} max={150} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /><small>from {areas?.base ? `${areas.base.name} ${areas.base.postcode ?? ""}` : "your base"}</small></div>
          <div className="bz-codes">{codes.map((c) => <button key={c} onClick={() => setExtra(extra.filter((a) => (a.postcode ?? "Other") !== c))}>{c} {extra.filter((a) => (a.postcode ?? "Other") === c).map((a) => a.name).slice(0, 2).join(", ")}{extra.filter((a) => (a.postcode ?? "Other") === c).length > 2 ? "…" : ""}{Icon.x("#fff", 14)}</button>)}</div>
          <label className="bz-f"><span>Add a suburb or postcode further out</span><input value={q} placeholder="Suburb or postcode" onChange={(e) => setQ(e.target.value)} /></label>
          {(pc.length > 0 || hits.length > 0) && (
            <div className="bz-hits">
              {pc.length > 0 && <button onClick={() => addAreas(pc)}><b>All of {q.trim()}</b><small>{pc.map((h) => h.name).join(", ")}</small></button>}
              {hits.filter((h) => !pc.includes(h)).map((h) => <button key={h.id} disabled={has(h.id)} onClick={() => addAreas([h])}><b>{h.name} {h.postcode}</b><small>{h.state}{h.km != null ? `, ${h.km} km away` : ""}</small></button>)}
            </div>
          )}
        </section>
      </div>
      <div className="bz-savebar">{err && <span className="err">{err}</span>}<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("#fff")}{busy ? "Saving" : "Save"}</button></div>
      {addTrade && <SearchPicker title="Add a trade" placeholder="Search trades" value={trades} multi options={tradeSkills.map((k) => ({ id: k.id, label: k.name }))}
        onClose={() => setAddTrade(false)} onChange={(v) => setTrades(v.map(Number))} />}
    </>
  );
}

// A trade's photo, where we have one.

// Where you work on a real map: the base suburb and the distance as a circle. No map loads, nothing shows.
function AreaMap({ suburb, km }: { suburb: number; km: number }) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ mk: any; map: any; circle: any; at: any } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [shown, setShown] = useState(true);
  useEffect(() => {
    let dead = false;
    Promise.all([loadMapKit(), sb.from("suburbs").select("lat,lng").eq("id", suburb).maybeSingle()]).then(([mk, { data }]) => {
      if (dead || !box.current) return;
      if (!mk || !data?.lat) { setShown(false); return; }
      const at = new mk.Coordinate(data.lat, data.lng);
      const map = new mk.Map(box.current, { showsCompass: mk.FeatureVisibility.Hidden, showsMapTypeControl: false, showsZoomControl: false, showsUserLocationControl: false, isRotationEnabled: false, isScrollEnabled: false, isZoomEnabled: false });
      map.addAnnotation(new mk.MarkerAnnotation(at, { color: "#0b6b4f" }));
      st.current = { mk, map, circle: null, at };
      draw(km);
    });
    return () => { dead = true; st.current?.map?.destroy?.(); st.current = null; };
  }, [suburb]); // eslint-disable-line react-hooks/exhaustive-deps
  const draw = (r: number) => {
    const c = st.current; if (!c) return;
    if (c.circle) c.map.removeOverlay(c.circle);
    c.circle = new c.mk.CircleOverlay(c.at, r * 1000, { style: new c.mk.Style({ fillColor: "#0b6b4f", fillOpacity: 0.14, strokeColor: "#0b6b4f", lineWidth: 2 }) });
    c.map.addOverlay(c.circle);
    const d = (r * 2.3) / 111;
    c.map.region = new c.mk.CoordinateRegion(c.at, new c.mk.CoordinateSpan(d, d));
  };
  useEffect(() => { draw(km); }, [km]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown ? <div className="bz-map" ref={box} /> : null;
}

// ---------- Quoting, while pay-per-lead is off: send a quote free, pay a share of the job only when selected ----------
const QUOTE_STATE: Record<string, string> = { pending: "waiting for the customer", accepted: "you won the job", declined: "they chose someone else", expired: "closed", withdrawn: "you took it back" };
// The fee line, from the live prices: "Mahi Man's fee is 10% of your price, up to $100." Premium keeps 100%.
function feeLine(ts: TradeStatus | null) {
  if (!ts) return "";
  if (ts.plan?.premium) return "You're on Premium, so there's no fee.";
  const pct = ts.prices.fee_pct ?? ts.prices.win_pct_bp / 100;
  return `Mahi Man's fee is ${pct}% of your price, up to ${$(ts.prices.win_max_cents)}, only if they select you.`;
}

function QuoteForm({ o, ts, onSent, onGone }: { o: Offer; ts: TradeStatus | null; onSent: () => void; onGone: () => void }) {
  const toast = useToast();
  const times = useMemo(() => [...(o.start_at && !o.asap && new Date(o.start_at).getTime() > Date.now() ? [{ id: o.start_at, label: "Their time: " + new Date(o.start_at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) }] : []), ...comeTimes()], [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [price, setPrice] = useState("");
  const [at, setAt] = useState(times[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [pick, setPick] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setPrice(""); setNote(""); setSure(false); setErr(""); setAt(times[0]?.id ?? ""); }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cents = Math.round(Number(price.replace(/[^\d.]/g, "")) * 100);
  const pct = ts ? (ts.prices.fee_pct ?? ts.prices.win_pct_bp / 100) : 0;
  const fee = !ts || ts.plan?.premium ? 0 : Math.min(Math.round((cents * pct) / 100), ts.prices.win_max_cents);
  const send = async () => {
    if (!cents) return setErr("Add your price.");
    if (!at) return setErr("Select when you can come.");
    if (!sure) { setErr(""); setSure(true); return; }
    setBusy(true); setErr("");
    try { await rpc("offer_job", { p_job: o.id, p_price_cents: cents, p_included: note.trim() || null, p_can_come_at: at }); toast(`Quote sent to ${o.customer_name.split(" ")[0]}`); onSent(); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setErr(m.replace(/^PAY_FEES: /, "")); if (/taken|not available|all the quotes|closed/i.test(m)) onGone(); }
    setBusy(false);
  };
  return (
    <div className="bz-quoteform">
      <h3>Your quote</h3>
      <div className="bz-qrow">
        <label className="field big"><span className="k">Your price, including GST</span><input inputMode="decimal" value={price} placeholder="$" onChange={(e) => { setPrice(e.target.value); setSure(false); }} /></label>
        <button className="field big sel" onClick={() => setPick(true)}><span className="k">When you can come</span><span className="v">{times.find((t) => t.id === at)?.label ?? "Select"}</span></button>
      </div>
      <label className="field big"><span className="k">What's included (optional)</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Like: parts and labour, rubbish taken away" /></label>
      {sure && cents > 0 && <p className="bz-fine">{fee ? `If they select you, Mahi Man's fee is ${$(fee)} (${pct}% of ${$(cents)}, up to ${$(ts!.prices.win_max_cents)}).` : "No fee on this job: you're on Premium."} Sending a quote is free.</p>}
      {err && <p className="err">{err}</p>}
      <button className="btn primary" disabled={busy} onClick={send}>{busy ? "Sending" : sure ? <>{Icon.tick("#fff")}Yes, send {cents ? $(cents) : ""}</> : <>Send quote {Icon.arrow("#fff")}</>}</button>
      {pick && <SearchPicker title="When you can come" value={at ? [at] : []} options={times} onClose={() => setPick(false)} onChange={(v) => { setAt(String(v[0])); setPick(false); setSure(false); }} />}
    </div>
  );
}

function YourQuote({ q, ts }: { q: MyOffer & { id: string }; ts: TradeStatus | null }) {
  const won = q.status === "accepted";
  return (
    <div className="bz-detail">
      <Photos jobId={q.job_id} />
      <div className="bz-dbody">
        <h2>{q.title}</h2>
        <span className="bz-meta">{q.suburb}. {QUOTE_STATE[q.status] ? QUOTE_STATE[q.status].replace(/^./, (c) => c.toUpperCase()) : q.status}</span>
        <Facts rows={[["Your price", $(q.pay_cents)], ["You can come", q.can_come_at ? new Date(q.can_come_at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null], ["Included", q.included], ["Customer", won ? q.customer_name : q.customer_name.split(" ")[0]]]} />
        {won ? <Messages jobId={q.job_id} first={q.customer_name.split(" ")[0]} /> : <span className="bz-lock">{Icon.lock("var(--muted)")}Name, phone and street address open when they select your quote. {feeLine(ts)}</span>}
      </div>
    </div>
  );
}

// Billing while quoting: the fee on each job won (or none on Premium), what's owing, and paying it by bank transfer.
function FeesBilling({ ts, onChanged }: { ts: TradeStatus | null; onChanged: () => void }) {
  const toast = useToast();
  const [paying, setPaying] = useState(false);
  if (!ts) return <Loading />;
  const due = ts.owed.filter((x) => x.status !== "claimed");
  const dueCents = due.reduce((t, x) => t + x.amount_cents, 0);
  const pct = ts.prices.fee_pct ?? ts.prices.win_pct_bp / 100;
  if (paying && due.length) return (
    <div className="bz-billing bz-pay">
      <button className="btn stone small" onClick={() => setPaying(false)}>{Icon.back("var(--ink)")}Back</button>
      <BankPay title={due.length === 1 ? `Fee for ${due[0].job}` : `${due.length} Mahi Man fees`} sub={due.map((x) => x.reference).join(", ")} amount={dueCents} pay={ts.pay} reference={due[0].reference}
        note="We check your payment within 24 hours."
        onConfirm={async (c) => { for (const x of due) await rpc("trade_claim_paid", { p_id: x.id, ...claimArgs(c) }); setPaying(false); toast("Thanks. We're checking your payment."); onChanged(); }} />
    </div>
  );
  return (
    <div className="bz-billing">
      <h1>Billing</h1>
      <p className="bz-sub">{ts.plan?.premium ? "You're on Premium: no fee on any job you win" : `Sending quotes is free. When a customer selects you, the fee is ${pct}% of your price, up to ${$(ts.prices.win_max_cents)}`}</p>
      <div className="bz-kpis3">
        <div className="bz-pn"><small>Fees to pay</small><b>{$(ts.owing_cents ?? 0)}</b><span>{ts.owed.length ? `${ts.owed.length} job${ts.owed.length === 1 ? "" : "s"}` : "Nothing owing"}</span></div>
        <div className="bz-pn g"><small>Jobs won this month</small><b>{ts.won_this_month}</b><span>Customers who selected you</span></div>
        <div className="bz-pn b"><small>Your plan</small><b>{ts.plan?.premium ? "Premium" : "Pay per job"}</b><span>{ts.plan?.premium ? (ts.plan.renews_at ? `Renews ${new Date(ts.plan.renews_at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : "Active") : `Premium is ${$(ts.prices.month_cents)} a month, no fees`}</span></div>
      </div>
      <section className="bz-pn bz-box" style={{ maxWidth: 720 }}>
        <h2 className="bz-h2">Fees</h2><p className="bz-meta">One for each job you won, paid by bank transfer within 7 days</p>
        {ts.owed.length ? <div className="bz-prices">{ts.owed.map((x) => <div key={x.id}><span>{x.job}, {x.reference}</span><b>{$(x.amount_cents)}{x.status === "claimed" ? ", checking payment" : ""}</b></div>)}</div>
          : <div className="bz-none">No fees to pay</div>}
        {dueCents > 0 && <button className="btn primary" style={{ marginTop: 16 }} onClick={() => setPaying(true)}>Pay {$(dueCents)} {Icon.arrow("#fff")}</button>}
      </section>
    </div>
  );
}

// ---------- A business that books work (Mahi Man for Business): post jobs, staff, the monthly statement ----------
function BookerConsole({ m, name, onChanged }: { m: Mine; name: string; onChanged: () => void }) {
  const a = m.account!;
  const [page, setPage] = useState<"home" | "staff" | "statement" | "business">("home");
  const toast = useToast();
  const nav: [typeof page, string, (c: string) => React.ReactNode][] = [["home", "Home", (c) => Icon.home(c)], ["statement", "Statement", (c) => Icon.doc(c)], ["staff", "Staff", (c) => Icon.person(c)], ["business", "Your business", (c) => bizIcon(c)]];
  return (
    <div className="bz">
      <aside className="bz-side">
        <span className="bz-brand"><img src="/mascot.png" alt="" />Mahi Man</span>
        <span className="bz-biz"><b>{a.name || name || "Your business"}</b><em className={a.active ? "live" : ""}>{a.active ? "Business plan" : "Plan not active"}</em></span>
        <nav>{nav.map(([k, l, ic]) => (a.owner || k === "home") && <button key={k} className={page === k ? "on" : ""} onClick={() => setPage(k)}>{ic(page === k ? "#fff" : "var(--ink)")}<span>{l}</span></button>)}</nav>
        <div className="bz-foot">
          <a href="mailto:hello@mahiman.app">{Icon.help("var(--ink)")}<span>Help</span></a>
          <button onClick={() => sb.auth.signOut()}>{outIcon("var(--ink)")}<span>Sign out</span></button>
        </div>
      </aside>
      <main className="bz-main bz-booker">
        {page === "home" && <>
          <h1>{greet()}{name ? `, ${name.split(" ")[0]}` : ""}</h1>
          <p className="bz-sub">{a.active ? (a.until ? `${a.name} is on Business until ${new Date(a.until).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : "") : "Your Business plan isn't active. Pay for the year in the Mahi Man app, under Settings."}</p>
          <div className="bz-kpis3">
            <a className="bz-pn" href="/post"><small>Post a job</small><b>{Icon.plus("var(--emerald)")}</b><span>No booking fee{a.active ? "" : " once your plan is on"}</span></a>
            {a.owner && <button className="bz-pn g" onClick={() => setPage("statement")}><small>Statement</small><b>{Icon.doc("var(--emerald)")}</b><span>Every job and every worker's ABN</span></button>}
            {a.owner && <button className="bz-pn b" onClick={() => setPage("staff")}><small>Staff</small><b>{a.staff.length + 1}</b><span>of {m.seats} on your plan</span></button>}
          </div>
        </>}
        {page === "statement" && <div className="bz-bk"><h1>Statement</h1><StatementView /></div>}
        {page === "staff" && <div className="bz-bk"><h1>Staff</h1><StaffList a={a} seats={m.seats} onChanged={onChanged} /></div>}
        {page === "business" && <div className="bz-bk"><h1>Your business</h1><Details a={a} paid={a.active} onSaved={async () => { onChanged(); toast("Saved"); }} /></div>}
      </main>
    </div>
  );
}
