import { AlertsBell } from "../ui/Alerts";
import { isBizApp, openBizApp } from "../lib/app";
import { CUSTOMER_KEYS, type Scores } from "../ui/Ratings";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, mediaUrls, rpc, sb, type IdStatus, type Job, myId, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { type PlusRule, usePlusRule } from "../lib/plusRule";
import { dayTimeCap, hours, money, pricePair } from "../lib/format";
import { AuthScreen } from "../ui/Auth";
import { Icon, Loading, Logo, SearchPicker, Tile, useNow, useToast } from "../ui/kit";
import { Sym, type SymName } from "../ui/Sym";
import { VerifiedTick } from "../customer/Offers";
import { ReportScreen } from "../ui/Report";
import { AbnStep, AreaStep, Signup, type Steps } from "./Signup";
import { AddDriverLicence, Credentials, JobsAndSkills } from "./Skills";
import { VerifyFlow } from "../ui/Verify";
import { TaxDetails } from "../ui/Tax";
import { TradeSetup, TradieAsk } from "./TradeSetup";
import { BusinessPage } from "./BusinessPage";
import { WorkerJob } from "./WorkerJob";
import { reviewSkipped } from "../ui/Completion";
import { AlertsAsk } from "../ui/AlertsAsk";
import { alertsState, askedFor } from "../lib/push";
import { SetSide } from "../ui/SideSwitch";
import { TabBar } from "../ui/TabBar";
import { Standby } from "./Standby";
import { Offline } from "./Offline";
import { Feed } from "../customer/Feed";
import { TopApply } from "./TopTradie";
import { FeeDue, LEVEL_NAME, feesBlocked, joined, PayFees, TradeFeed, TradeJob, TradeJoin, TradePlan, TradeQuotes, TradeWaiting, useTrade, WithdrawBar, QuoteClosed, closedWords } from "./Trade";
import { sellsBusiness } from "../ui/BusinessAccount";
import { UpsellScreen, upsellStatus, wantsPremiumUpsell, type UpsellStatus } from "../ui/Upsell";


interface WorkerStatus { steps: Steps; approved: boolean; suspended: boolean; pilot: boolean; id_status: IdStatus; id_note: string | null }

function BecomeWorker({ onDone }: { onDone: () => Promise<void> }) {
  const [err, setErr] = useState("");
  useEffect(() => {
    rpc("become_worker").then(onDone).catch((e) => setErr(errText(e)));
  }, []);
  return (
    <div className="app">
      <section className="hero short"><span className="brand"><Logo /> Mahi Man</span>
        {err && <><p className="lede" style={{ marginTop: 16 }}>{err}</p><button className="btn white" style={{ marginTop: 16, alignSelf: "flex-start" }} onClick={() => location.reload()}>Try again</button></>}
      </section>
      {!err && <Loading />}
    </div>
  );
}

export function Work() {
  const { session, profile, ready, reload } = useSession();
  const [status, setStatus] = useState<WorkerStatus | null>(null);
  const [current, setCurrent] = useState<Job | null | undefined>(undefined);
  const [wrapups, setWrapups] = useState<Job[]>([]);
  const [err, setErr] = useState("");

  const refresh = useCallback(async () => {
    if (!session) return;
    const uid = session.user.id;
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    // Everything at once. Back from Stripe, the edge function also re-checks payouts with Stripe.
    let back = location.search.includes("payouts=1");
    try { if (localStorage.getItem("mm-payouts")) { back = true; localStorage.removeItem("mm-payouts"); } } catch { /* private mode */ }
    const status = (back ? api<WorkerStatus>("worker_status") : rpc<WorkerStatus>("worker_status"))
      .then(setStatus).catch((e) => setErr(errText(e)));
    const [, cur, open, closed] = await Promise.all([
      status,
      sb.from("jobs").select("*").eq("worker_id", uid).in("status", ["accepted", "in_progress"]).order("accepted_at", { ascending: false }).limit(1).maybeSingle(),
      // Jobs still to wrap up: waiting on payment, in dispute, or closed in the last 7 days without my review.
      sb.from("jobs").select("*, job_types(name)").eq("worker_id", uid).in("status", ["finished", "disputed"]).order("finished_at", { ascending: false }).limit(10),
      sb.from("jobs").select("*, job_types(name)").eq("worker_id", uid).eq("status", "confirmed").gt("confirmed_at", since).order("confirmed_at", { ascending: false }).limit(10),
    ]);
    const ids = (closed.data ?? []).map((j) => j.id);
    const { data: mine } = ids.length ? await sb.from("reviews").select("job_id").eq("from_id", uid).in("job_id", ids) : { data: [] };
    const done = new Set((mine ?? []).map((r) => r.job_id));
    const list = [...((open.data ?? []) as Job[]), ...((closed.data ?? []) as Job[]).filter((j) => !done.has(j.id) && !reviewSkipped(j.id))];
    // The booked job opens by itself, but Back takes them to Do work: it waits at the top of Your jobs to open again.
    const live = cur.data as Job | null;
    setWrapups(live ? [live, ...list] : list);
    setCurrent((live && !isHidden(live.id) ? live : null) ?? list.find((j) => !isHidden(j.id)) ?? null);
  }, [session]);

  useEffect(() => {
    if (session && profile?.is_worker) refresh();
  }, [session, profile?.is_worker, refresh]);

  // Back in the app after setting up payouts in the browser.
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible" && session && profile?.is_worker) refresh(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [session, profile?.is_worker, refresh]);

  useEffect(() => {
    if (location.search.includes("payouts=1")) history.replaceState(null, "", "/work");
  }, []);

  const [setupOpen, setSetupOpen] = useState(false);
  // Just signed up: ask once whether they're a business.
  const [askTradie, setAskTradie] = useState(() => isBizApp && location.search.includes("asktradie"));
  if (!ready) return <div className="app"><section className="hero short"><span className="brand"><Logo /> Mahi Man</span></section><Loading /></div>;

  // Not a worker yet: straight into sign-up. The jobs feed already explains what's needed.
  if (!session) {
    return (
      <div className="app">
        <AuthScreen title="Earn with Mahi Man" reason="Here's what you need to start:"
          need={["A clear photo of yourself", "Your passport or national ID. We usually verify you within a few hours.", "Your PayID or bank account, if you want to be paid by bank transfer. You can also be paid in cash."]}
          onBack={() => (history.length > 1 ? history.back() : go("/"))}
          onDone={async () => { await rpc("become_worker"); if (isBizApp) setAskTradie(true); await reload(); }} />
      </div>
    );
  }
  if (!profile?.is_worker) return <BecomeWorker onDone={reload} />;
  if (askTradie) return <div className="app"><TradieAsk onYes={() => { setAskTradie(false); go("/work/trade"); }} onNo={() => { setAskTradie(false); go("/work", true); }} /></div>;
  // The business profile: from Are you a business? or Create Business Profile on their profile. Then licensed jobs.
  // Mahi Man has no trade screens (they live in Mahi Man for Business): an old link to one lands on Do work.
  if (!isBizApp && /^\/work\/(page|top|trade)$/.test(location.pathname)) { history.replaceState(null, "", "/work"); }
  if (location.pathname === "/work/page") return <div className="app"><BusinessPage onBack={() => (history.length > 1 ? history.back() : go("/work"))} onPhotos={() => go("/settings?skills=1")} /></div>;
  if (location.pathname === "/work/top") return <div className="app"><TopApply onBack={() => (history.length > 1 ? history.back() : go("/work"))} /></div>;
  if (location.pathname === "/work/trade") return <div className="app"><TradeSetup onBack={() => (history.length > 1 ? history.back() : go("/work"))} onDone={() => go("/work?trade=start", true)} /></div>;

  if (!status || current === undefined) return <div className="app"><section className="hero short"><span className="brand"><Logo /> Mahi Man</span></section><Loading failed={!!err} onRetry={() => { setErr(""); refresh(); }} /></div>;
  if (current) return <div className="app wk-job"><WorkerJob key={current.id} job={current} onChanged={refresh} onLeave={() => { hide(current.id); refresh(); }} /></div>;
  if (status.suspended) return (
    <div className="app"><section className="hero"><span className="brand"><Logo /> Mahi Man</span><h1 className="mid">Account paused</h1>
      <p className="lede">Your worker account is paused. Email hello@mahiman.app and we'll sort it out.</p></section></div>
  );
  // Still setting up: jobs first, so they can see what's on offer, and the checklist one tap away.
  if (!status.approved) {
    const done = Object.values(status.steps).filter(Boolean).length;
    // Back from the tradie steps (or Trade jobs on Profile): trade jobs need an approved worker, so carry on with their photo and ID, not a list they can't quote from.
    const tradeStart = isBizApp && location.search.includes("trade=start");
    return setupOpen || tradeStart
      ? <div className="app"><Signup steps={status.steps} pilot={status.pilot} idStatus={status.id_status} idNote={status.id_note} onChanged={refresh} onBack={() => { setSetupOpen(false); if (tradeStart) go("/work", true); }} /></div>
      : <Feed setup={{ done, total: Object.keys(status.steps).length, onFinish: () => setSetupOpen(true), onChanged: refresh,
          need: { photo: !status.steps.photo, id: status.id_status !== "verified" && status.id_status !== "pending", pay: false, jobs: !status.steps.jobs } }} />;
  }
  return <div className="app"><Home pilot={status.pilot} onTaken={refresh} wrapups={wrapups} onOpen={(j) => { unhide(j.id); setCurrent(j); }} /></div>;
}

const isHidden = (id: string) => { try { return sessionStorage.getItem(`mm-hide-${id}`) === "1"; } catch { return false; } };
const hide = (id: string) => { try { sessionStorage.setItem(`mm-hide-${id}`, "1"); } catch { /* fine */ } };
const unhide = (id: string) => { try { sessionStorage.removeItem(`mm-hide-${id}`); } catch { /* fine */ } };
const WRAP_LABEL: Record<string, string> = { accepted: "Booked", in_progress: "Working now", finished: "Get paid", disputed: "Under review", confirmed: "Leave a review" };

// Jobs this worker can reply to. A business's job carries the business name in place of the person who posted it.
export const availableJobs = () => rpc<Offer[]>("available_jobs_v2").then((x) => (x ?? []).map((o) => o.business_name ? { ...o, customer_name: o.business_name } : o));
// What to call the customer in a sentence: the business, or the person's first name.
export const callName = (o: { customer_name?: string | null; business_name?: string | null }) =>
  o.business_name || (o.customer_name ?? "").trim().split(" ")[0] || "The customer";

// Jobs of $100 or more need Plus: the server says so (plus_needed). The dev preview marks them from the price.
function plusNeeded(o: Offer, rule: PlusRule) {
  return !o.trade && (!!o.plus_needed || (!!rule.preview && o.earn_cents >= rule.from));
}

// Posted time (31 Dec, Grant): "Just now", "20 min ago", "3 hours ago" up to 24 hours, then "Yesterday", then the date.
const postedWhen = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 2) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) { const h = Math.round(m / 60); return `${h} hour${h === 1 ? "" : "s"} ago`; }
  const d = new Date(iso), y = new Date(); y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};

// When and where on a job (31 Dec, Grant chose option A): a calendar page for the day, the time and area beside it.
// A job wanted now gets a live "Now" page instead of a date: Mahi Man is mostly on demand.
function JobWhen({ at, now, suburb, km, sub, plus }: { at?: string | null; now: boolean; suburb: string; km?: number | null; sub?: string; plus?: React.ReactNode }) {
  const d = at ? new Date(at) : null;
  const live = now || !d;
  const time = d ? d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\s?(am|pm)/i, (m) => " " + m.trim().toLowerCase()) : "";
  const away = sub ?? (km == null ? "" : Number(km) < 1 ? "Nearby" : `${km} km away`);
  return (
    <div className="ova">
      {live
        ? <span className="ova-cal now" aria-hidden="true"><svg width="30" height="46" viewBox="0 0 20 32" fill="#fff"><path d="M13 0 1 18.5h7.2L6 32 19 12.6h-7.4L13 0z" /></svg></span>
        : <span className="ova-cal" aria-label={dayTimeCap(at!)}><small>{d.toLocaleDateString("en-AU", { weekday: "short" })}</small><b>{d.getDate()}</b><small>{d.toLocaleDateString("en-AU", { month: "short" })}</small></span>}
      <span className="ova-txt">
        {/* Now jobs: a bolt on the dark page (no words in a box), then Now and the area beside it, like a date's time and area. */}
        <b>{live ? "Wanted now" : time}</b><span>{suburb}{away && <em>{away}</em>}</span>
      </span>
      {plus}
    </div>
  );
}

export interface Offer {
  posted_at?: string | null;
  id: string; job_name: string; category: string | null; suburb: string; distance_km: number | null; earn_cents: number; max_hours: number;
  asap: boolean; start_at: string; details: string; included: string[]; excluded: string[]; cover_path: string | null; photo_count: number;
  video_path: string | null; customer_id: string; customer_name: string; customer_photo: string | null; customer_verified: boolean;
  customer_rating: number | null; customer_jobs: number; customer_since: string; others_keen: number; invited_me: boolean; customer_scores?: Scores | null;
  trade?: boolean;
  // Set when a business posted it: workers see the business ("Test Cafe"), not the staff member.
  business_name?: string | null;
  // What the price is for: fixed, or a rate an hour, a day or a visit, and about how many.
  price_unit?: string | null; unit_price_cents?: number | null; unit_qty?: number | null;
  urgent?: boolean; pay_method?: "cash" | "bank" | null;
  // Price vs quality: what the customer chose, how big the job is, getting in, and the typical price for this kind of work.
  priority?: "good" | "better" | "best"; locked?: boolean; women_only?: boolean; size?: string | null; access?: string | null; typical_cents?: number | null; gear?: boolean;
  // What the worker needs to bring (a trailer, a wheelbarrow, a ladder): its own section, so nobody turns up without it.
  bring?: string[] | null;
  // Ask for prices (Plus customers): no price set; each worker sends their own, fixed or by the hour.
  ask_price?: boolean;
  // Tradie leads: the customer's price range from the price guide, the types of work, and what the lead costs (null once theirs, or when leads are off).
  band?: [number, number] | null; types?: string[]; lead_cents?: number | null; full_cents?: number | null; premium_only?: boolean; big?: boolean; plus_needed?: boolean;
  // Quotes: how many are in against the cap, when the window closes, and whether this worker can reply (Best quality is proven workers only).
  quotes_in?: number; quote_cap?: number; closes_at?: string | null; can_reply?: boolean; cant_reason?: string | null;
  // Serious-customer signals, worked out from what they've done, never typed in.
  customer_card?: boolean; customer_paid_jobs?: number; customer_cancel_pct?: number | null; customer_reply_minutes?: number | null;
}

export interface MyOffer {
  job_id: string; title: string; category: string | null; icon: string; suburb: string; pay_cents: number; eta_minutes: number;
  expires_at: string; status: string; customer_name: string; trade?: boolean; created_at?: string | null; customer_photo?: string | null; can_come_at?: string | null; included?: string | null; cover_path?: string | null; pay_unit?: "fixed" | "hour" | null;
}

const startLabel = (o: Offer) => o.asap ? "Wanted now" : dayTimeCap(o.start_at);

function Home({ pilot, onTaken, wrapups, onOpen }: { pilot: boolean; onTaken: () => void; wrapups: Job[]; onOpen: (j: Job) => void }) {
  const toast = useToast();
  const [online, setOnline] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  // $$$$ jobs a business could quote on once it is a Top tradie: shown locked with Apply.
  const [locked, setLocked] = useState<Offer[]>([]);
  // Every job near them they can't take yet, each with the one thing to add (all_jobs_for_worker).
  const [reach, setReach] = useState<Reach[]>([]);
  // The screen open over a job to add what it needs; closing it checks the job again.
  const [fixing, setFixing] = useState<FixScreen | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  // Your jobs: each job's first photo (job id to its path), loaded with the other covers.
  const [jobPics, setJobPics] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = wrapups.map((j) => j.id).filter((id) => !(id in jobPics));
    if (!ids.length) return;
    void (async () => {
      const { data } = await sb.from("job_media").select("job_id,path").in("job_id", ids).eq("kind", "photo").order("sort");
      const first: Record<string, string> = {};
      for (const m of (data ?? []) as { job_id: string; path: string }[]) first[m.job_id] ??= m.path;
      setJobPics((p) => ({ ...p, ...Object.fromEntries(ids.map((id) => [id, first[id] ?? ""])) }));
      const need = Object.values(first).filter((x) => !covers[x]);
      if (need.length) { const urls = await mediaUrls(need); setCovers((c) => ({ ...c, ...urls })); }
    })();
  }, [wrapups]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<Offer | null>(null);
  const plus = usePlusRule();
  const [mine, setMine] = useState<MyOffer[]>([]);
  // Back from finishing set-up (sent there by I'm available): that job opens again.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("job");
    if (!id) return;
    history.replaceState(history.state, "", "/work");
    rpc<Offer | null>("job_preview", { p_job: id }).then((o) => { if (o && o.trade && !isBizApp) void openBizApp(); else if (o) setOpen(o); else toast("That job is no longer open. Try another one."); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [waiting, setWaiting] = useState<string | null>(null);
  const [view, setView] = useState<"jobs" | "quotes">("jobs");
  const tq = isBizApp ? mine.filter((m) => m.trade) : [];
  const waitingOn = mine.filter((m) => !m.trade && m.status === "pending" && new Date(m.expires_at).getTime() > Date.now());
  const tqWaiting = tq.filter((m) => m.status === "pending" && new Date(m.expires_at).getTime() > Date.now()).length;
  const seen = useRef<Set<string>>(new Set());
  const pending = useRef(0);
  // Trade work (quotes, leads, fees) is in Mahi Man for Business, so Mahi Man's Do work never shows it.
  const { trade: tradeAny, reload: reloadTrade } = useTrade();
  const trade = isBizApp ? tradeAny : null;
  const isTradie = joined(trade);
  const [tradeScreen, setTradeScreen] = useState<null | "join" | "plan" | "feed" | "premium" | "fees">(null);
  // Licensed jobs aren't on Do work. They open from the profile page or an alert: /work?trade=feed, plan, join, premium or start; /work?pay=fees from a fee invoice.
  const [tradeAsk] = useState(() => { const q = new URLSearchParams(location.search); return q.get("pay") === "fees" ? "fees" : q.get("trade"); });
  const tradeLeave = () => { setTradeScreen(null); if (tradeAsk) { history.replaceState(null, "", "/work"); go(isBizApp ? "/profile" : "/settings"); } };
  useEffect(() => {
    if (!tradeAsk || !trade) return;
    const t = tradeAsk === "start" ? (joined(trade) ? "feed" : "join") : tradeAsk;
    // How you pay, Premium and fees are for everyone; the licensed jobs feed needs the business set up first.
    if (t === "plan" || t === "premium" || t === "fees") setTradeScreen(t);
    else if (t === "feed" || t === "join") setTradeScreen(joined(trade) || t === "join" ? t : "join");
  }, [tradeAsk, !!trade]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tradeCreds, setTradeCreds] = useState(false);
  const ready = { onChanged: reloadTrade, onAbn: () => setNeedPay("trade"), onCreds: () => setTradeCreds(true) };
  const [tradeOpen, setTradeOpen] = useState<Offer | null>(null);
  const tradeJobs = [...offers.filter((o) => o.trade), ...locked];
  const blocked = feesBlocked(trade);
  // Once this month's jobs pass the Premium line: what they've paid in fees, and Premium. Once a month.
  const [upsell, setUpsell] = useState<UpsellStatus | null>(null);
  useEffect(() => { if (isBizApp) upsellStatus().then((s) => { if (wantsPremiumUpsell(s)) setUpsell(s); }).catch(() => {}); }, []);
  const jobs = offers.filter((o) => !o.trade);

  useEffect(() => {
    myId().then((uid) => sb.from("workers").select("online").eq("id", uid).maybeSingle()).then(({ data }) => setOnline(!!data?.online));
  }, []);

  const poll = useCallback(async () => {
    try {
      const [list, my, lk, all] = await Promise.all([availableJobs(), rpc<MyOffer[]>("my_offers"), isBizApp ? rpc<Offer[]>("locked_best_jobs").catch(() => [] as Offer[]) : Promise.resolve([] as Offer[]),
        rpc<Reach[]>("all_jobs_for_worker").catch(() => [] as Reach[])]);
      const can = new Set(list.map((o) => o.id));
      // Matched on type of work and area only: a job outside their area or kinds of work never shows. What's left is
      // only held back by a licence, ID, bank details and the like, which is what Unlock these is for.
      const offMatch = (o: Reach) => o.missing.some((m) => m.key === "area" || m.key === "skill" || m.key === "trade");
      setReach((all ?? []).filter((o) => !o.can_take && !can.has(o.id) && !!o.trade === isBizApp && o.missing?.length && !offMatch(o)));
      setLocked((lk ?? []).map((o) => ({ ...o, trade: true, locked: true })));
      list.forEach((o) => rememberAsap(o.id, o.asap));
      setOffers(list);
      setMine(my);
      // When a pending offer disappears the customer may have chosen us: refresh to open the job.
      const p = my.filter((x) => x.status === "pending").length;
      if (p < pending.current) onTaken();
      pending.current = p;
      const fresh = list.filter((o) => !seen.current.has(o.id));
      if (fresh.length) {
        fresh.forEach((o) => seen.current.add(o.id));
        if (seen.current.size > fresh.length) { try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ } }
      }
      const need = [...list.map((o) => o.cover_path), ...my.map((m) => m.cover_path), ...(lk ?? []).map((o) => o.cover_path), ...(all ?? []).map((o) => o.cover_path)].filter((p): p is string => !!p && !covers[p]);
      if (need.length) { const urls = await mediaUrls(need); setCovers((c) => ({ ...c, ...urls })); }
    } catch { /* keep last list */ }
  }, [covers, onTaken]);

  useEffect(() => {
    if (!online && !mine.length && !isTradie) return;
    poll();
    const t = window.setInterval(poll, 8000);
    return () => window.clearInterval(t);
  }, [online, poll, mine.length, isTradie]);

  useEffect(() => { rpc<MyOffer[]>("my_offers").then((m) => { setMine(m); pending.current = m.filter((x) => x.status === "pending").length; }).catch(() => {}); }, []);

  const [ask, setAsk] = useState(false);
  // No PayID or bank account yet: open Getting paid, then go online once it's saved.
  const [needPay, setNeedPay] = useState<null | "online" | "trade">(null);
  const needsPay = (e: unknown) => e instanceof Error && e.message.startsWith("Add your PayID");
  async function toggle() {
    if (!online && blocked) { setTradeScreen("fees"); return; }
    try {
      await rpc("set_online", { p_online: !online }); setOnline(!online); if (online) setOffers((x) => x.filter((o) => o.trade));
      if (!online && !askedFor("work") && (await alertsState()) === "prompt") setAsk(true);
    }
    catch (e) { if (needsPay(e)) setNeedPay("online"); else toast(errText(e), "err"); }
  }

  return (
    <>
      <section className="hero work-hero" style={{ paddingBottom: 40 }}>
        {/* The brand, and across from it the switch that says whether they're available for jobs (top corner, clear of the mascot). */}
        <div className="hero-top" style={{ position: "relative", zIndex: 1 }}>
          <button className="brand" onClick={() => go("/")}><Logo /> Mahi Man</button>
          <span className="hero-right">
          <AlertsBell />
          <button className="avail-sw" onClick={toggle} aria-label={online ? "Go offline" : "Go online"} aria-pressed={online}>
            <span>{online ? "Online" : "Offline"}</span>
            <span className={online ? "switch on" : "switch"} />
          </button>
          </span>
        </div>
        <SetSide side="work" />
        <img className="mascot" src="/mascot.png" alt="" style={{ top: "auto", bottom: 0, height: 122, right: -24 }} />
        <div className="title-row">
          <h1 className="mid" style={{ margin: "18px 0 8px" }}>{online ? <>Jobs<br />near you</> : <>You're<br />offline</>}</h1>
        </div>
      </section>

      {tq.length > 0 && (
        <div className="wk-tabs" role="tablist">
          <button role="tab" aria-selected={view === "jobs"} className={view === "jobs" ? "on" : ""} onClick={() => setView("jobs")}>{Icon.pin(view === "jobs" ? "var(--emerald)" : "var(--muted)")} Jobs</button>
          <button role="tab" aria-selected={view === "quotes"} className={view === "quotes" ? "on" : ""} onClick={() => setView("quotes")}>{Icon.doc(view === "quotes" ? "var(--emerald)" : "var(--muted)")} My quotes{tqWaiting > 0 && <span className="n">{tqWaiting}</span>}</button>
        </div>
      )}
      {view === "quotes" && tq.length > 0 ? <TradeQuotes quotes={tq} covers={covers} onOpen={setWaiting} /> : (<>
      {blocked && trade ? (
        <div className="wk-owe">
          <h2 className="sh">You owe {money(trade.owing_cents ?? 0)}</h2>
          <p>Pay it to keep taking jobs.</p>
          <button className="btn primary" onClick={() => setTradeScreen("fees")}>{Icon.card("#fff")}Pay now</button>
        </div>
      ) : trade && <FeeDue trade={trade} onPay={() => setTradeScreen("fees")} />}
      {wrapups.length > 0 && (
        <>
          {/* Your jobs as the job itself (29 Dec, Grant: "should actually show the job, not text"): the job's photo, its name
              and pay, then where it's at and when, in the same listing layout as Jobs near you. */}
          <h2 className="jl2-h">Your jobs</h2>
          <div className="jl2 yj">
            {wrapups.map((j) => {
              const pic = jobPics[j.id] && covers[jobPics[j.id]];
              const when = j.status === "accepted" || j.status === "in_progress"
                ? (j.asap && !j.start_at ? "As soon as they can" : dayTimeCap(j.start_at ?? j.created_at))
                : new Date(j.finished_at ?? j.created_at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
              return (
                <button key={j.id} className="jl2-job" onClick={() => onOpen(j)}>
                  {pic ? <span className="jl2-pic" style={{ backgroundImage: `url("${pic}")` }} /> : <span className="jl2-pic none"><img src="/mascot.png" alt="" /></span>}
                  <span className="jl2-top"><b>{j.title || (j as Job & { job_types?: { name: string } }).job_types?.name || "Job"}</b><span className="jl2-p">{money(j.price_cents + (j.extra_cents ?? 0))}</span></span>
                  <span className="jl2-sub"><strong className="yj-st">{WRAP_LABEL[j.status] ?? "Open"}</strong><b className="jl2-when">{when}</b></span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Pending jobs (28 Dec, Grant: "it's pending jobs", its own thing, never blended into the list). The screen's one
          dark card: each job they've said they're available for, who it's waiting on and the pay. */}
      {waitingOn.length > 0 && (
        <section className="pj" aria-label="Pending jobs">
          <div className="pj-head"><span className="pj-k"><i aria-hidden="true" />Pending</span><span className="pj-n">{waitingOn.length} job{waitingOn.length === 1 ? "" : "s"}</span></div>
          {waitingOn.map((m) => (
            <button key={m.job_id} className="pj-job" onClick={() => setWaiting(m.job_id)}>
              {m.cover_path && covers[m.cover_path] ? <span className="pj-pic" style={{ backgroundImage: `url("${covers[m.cover_path]}")` }} /> : <span className="pj-pic none"><img src="/mascot.png" alt="" /></span>}
              <span className="pj-t"><b>{m.title}</b><small>Waiting for {callName(m)} to choose</small></span>
              <span className="pj-p">{money(m.pay_cents)}</span>
            </button>
          ))}
        </section>
      )}

      {/* Jobs near you as listings (Airbnb's way): the job's photo big with its own rounded shape, then the name and pay,
          then where and when. Each its own item with space around it, never rows run together. */}
      {online && jobs.length > 0 && <SectionHead title={waitingOn.length ? "More you can take" : "Take one now"} sub={`${jobs.length} job${jobs.length === 1 ? "" : "s"} ready for you`}
        pics={jobs.map((o) => o.cover_path && covers[o.cover_path]).filter((x): x is string => !!x)} />}
      {online && jobs.length > 0 && (
        <div className="jl2">
          {jobs.map((o) => (
            <button key={o.id} className="jl2-job" onClick={() => setOpen(o)}>
              {o.cover_path && covers[o.cover_path]
                ? <span className="jl2-pic" style={{ backgroundImage: `url("${covers[o.cover_path]}")` }}>{o.video_path && <span className="vid"><svg width="10" height="10" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>Video</span>}</span>
                : <span className="jl2-pic none"><img src="/mascot.png" alt="" /></span>}
              <span className="jl2-top">
                <b>{o.job_name}</b>
                {(() => { const [p, w] = pricePair({ price_cents: o.earn_cents, price_unit: o.price_unit, unit_price_cents: o.unit_price_cents, ask_price: o.ask_price }); return <span className="jl2-p">{p}{w && <small>{w}</small>}</span>; })()}
              </span>
              <span className="jl2-sub"><b className="jl2-when">{startLabel(o)}</b><b className="jl2-where">{o.suburb}{o.distance_km != null ? `, ${o.distance_km} km` : ""}</b>{plusNeeded(o, plus) && <em className="jr-plus"><i>+</i>Plus</em>}</span>
            </button>
          ))}
        </div>
      )}
      {online && !jobs.length && !reach.length && <Standby />}

      {/* Every other job near them (2 Jan 2027): its own section, headed with what it is and how many, each job small with
          its photo and the one thing it needs. Tap opens the job, with what they need to take it at the top. */}
      {online && reach.length > 0 && (
        <section className="ur" aria-label="Jobs you can unlock">
          <SectionHead title="Unlock these" sub={`${reach.length} more job${reach.length === 1 ? "" : "s"} near you`} locked
            pics={reach.map((o) => o.cover_path && covers[o.cover_path]).filter((x): x is string => !!x)} />
          {/* The same big listing as the jobs above, with a caution mark beside the pay: tap the job to see what to add. */}
          <div className="jl2 ur-list">
            {reach.map((o) => (
              <button key={o.id} className="jl2-job" onClick={() => setOpen(o)} aria-label={`${o.job_name}: something to add before you can take it`}>
                {o.cover_path && covers[o.cover_path]
                  ? <span className="jl2-pic" style={{ backgroundImage: `url("${covers[o.cover_path]}")` }} />
                  : <span className="jl2-pic none"><img src="/mascot.png" alt="" /></span>}
                <span className="jl2-top">
                  <b>{o.job_name}</b>
                  {(() => { const [p, w] = pricePair({ price_cents: o.earn_cents, price_unit: o.price_unit, unit_price_cents: o.unit_price_cents, ask_price: o.ask_price }); return <span className="jl2-p ur-p">{Icon.warn("#dc6803")}{p}{w && <small>{w}</small>}</span>; })()}
                </span>
                <span className="jl2-sub"><b className="jl2-when">{startLabel(o)}</b><b className="jl2-where">{o.suburb}{o.distance_km != null ? `, ${o.distance_km} km` : ""}</b></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!online && <OfflineJobs onGoOnline={toggle} />}
      {!online && <Offline onOpen={(quote) => (quote && trade ? setTradeScreen(joined(trade) ? "feed" : "join") : toggle())} />}
      </>)}
      <TabBar on="work" />
      {open && <OfferScreen o={open} onFix={(m) => { const to = fixScreen(m); if (to.startsWith("/")) go(to); else setFixing(to as FixScreen); }} missing={(open as Reach).missing?.length && !(open as Reach).can_take ? (open as Reach).missing : undefined} pilot={pilot} trade={trade} onBack={() => setOpen(null)} onOwing={() => { setOpen(null); reloadTrade(); setTradeScreen("fees"); }}
        onPass={async () => { try { await rpc("pass_job", { p_job: open.id }); setOpen(null); poll(); } catch (e) { toast(errText(e), "err"); } }}
        onOffered={() => { const id = open.id; setOpen(null); setWaiting(id); poll(); }} onGone={() => { setOpen(null); poll(); }}
        // Offline and a helping-hand job: saying I'm available puts them online first (needs no second tap).
        beforeFirst={!online && !open.trade ? async () => {
          try { await rpc("set_online", { p_online: true }); setOnline(true); return false; }
          catch (e) { if (needsPay(e)) { setOpen(null); setNeedPay("online"); } else toast(errText(e), "err"); }
        } : undefined} />}
      {fixing && (() => {
        // Back on the job: look again. Nothing left to add and it's the normal job with I'm available.
        const done = async () => {
          setFixing(null);
          const id = open?.id;
          const [list, all] = await Promise.all([availableJobs().catch(() => [] as Offer[]), rpc<Reach[]>("all_jobs_for_worker").catch(() => [] as Reach[])]);
          const ready = list.find((o) => o.id === id), still = all.find((o) => o.id === id);
          if (ready) setOpen(ready); else if (still) setOpen(still);
          poll();
        };
        return fixing === "verify" ? <VerifyFlow onClose={done} />
          : fixing === "skills" ? <JobsAndSkills onBack={done} />
          : fixing === "bank" ? <AbnStep onBack={done} onSaved={() => { toast("Saved"); void done(); }} />
          : fixing === "licence" ? <AddDriverLicence onBack={done} onSaved={done} />
          : fixing === "area" ? <AreaStep onBack={done} onSaved={() => { toast("Saved"); void done(); }} />
          : fixing === "tax" ? <TaxDetails onBack={done} onBank={() => setFixing("bank")} />
          : <Credentials onBack={done} />;
      })()}
      {ask && <AlertsAsk role="work" onDone={() => setAsk(false)} />}
      {trade && tradeScreen === "join" && <TradeJoin trade={trade} onBack={() => (isTradie ? setTradeScreen("plan") : tradeLeave())}
        onJoined={(plan) => { reloadTrade(); poll(); setTradeScreen(plan === "premium" ? "plan" : "feed"); }} onNeedPay={() => setNeedPay("trade")} ready={ready} />}
      {trade && tradeScreen === "premium" && sellsBusiness && <TradeJoin trade={trade} joining={false} onBack={tradeLeave} onJoined={() => { reloadTrade(); setTradeScreen("plan"); }} />}
      {trade && tradeScreen === "fees" && <PayFees trade={trade} onBack={tradeLeave} onChanged={() => { reloadTrade(); tradeLeave(); }} />}
      {upsell && !tradeScreen && sellsBusiness && <UpsellScreen kind="premium" s={upsell} onSelect={() => { setUpsell(null); setTradeScreen("premium"); }} onLater={() => setUpsell(null)} />}
      {needPay && <AbnStep onBack={() => setNeedPay(null)} onSaved={() => { const was = needPay; setNeedPay(null); toast("Saved"); reloadTrade(); if (was === "online") toggle(); }} />}
      {trade && tradeScreen === "plan" && <TradePlan trade={trade} onBack={tradeLeave} onChanged={reloadTrade} onUpgrade={() => setTradeScreen("join")} ready={ready} />}
      {trade && tradeScreen === "feed" && <TradeFeed trade={trade} jobs={tradeJobs} quotes={mine.filter((m) => m.trade)} onQuote={setWaiting} covers={covers} onBack={tradeLeave} onOpen={(o) => (blocked ? setTradeScreen("fees") : setTradeOpen(o))} ready={ready} onPay={() => setTradeScreen("fees")} />}
      {tradeOpen && trade && <TradeJob o={tradeOpen} trade={trade} onBack={() => setTradeOpen(null)}
        onSent={() => { const id = tradeOpen.id; setTradeOpen(null); reloadTrade(); poll(); setWaiting(id); }} onGone={() => { setTradeOpen(null); poll(); }} onCreds={() => setTradeCreds(true)}
        onOwing={() => { setTradeOpen(null); reloadTrade(); setTradeScreen("fees"); }} />}
      {waiting && (() => {
        const m = mine.find((x) => x.job_id === waiting);
        if (m?.trade) return <TradeWaiting o={m} onWithdraw={async () => { await rpc("withdraw_offer", { p_job: m.job_id }); setWaiting(null); poll(); }} onClose={() => setWaiting(null)} />;
        return m ? <WaitingScreen o={m} asap={asapOf(m.job_id)} onWithdraw={async () => { await rpc("withdraw_offer", { p_job: m.job_id }); setWaiting(null); poll(); }}
          onClose={() => setWaiting(null)} /> : null;
      })()}
      {tradeCreds && <Credentials onBack={() => { setTradeCreds(false); reloadTrade(); }} />}
    </>
  );
}

// A section's heading on Do work (2 Jan 2027): the title big, how many under it, and the section's own job photos
// overlapping on the right, so a heading never reads like a job name.
function SectionHead({ title, sub, pics, locked }: { title: string; sub: string; pics: string[]; locked?: boolean }) {
  return (
    <div className={"wsh" + (locked ? " locked" : "")}>
      <span className="wsh-t"><h2>{title}</h2><small>{locked && lockIcon}{sub}</small></span>
      {pics.length > 0 && <span className="wsh-pics" aria-hidden="true">{pics.slice(0, 3).map((u) => <i key={u} style={{ backgroundImage: `url("${u}")` }} />)}</span>}
    </div>
  );
}

// A job they can't take yet, and what's missing (job_missing: key, label, fix).
type Missing = { key: string; label: string; fix: string };
type Reach = Offer & { can_take: boolean; missing: Missing[] };
// What to add, as a person would say it.
function needText(m: Missing) {
  const say: Record<string, string> = { setup: "Finish setting up to take it", id: "Verify your ID to take it", bank: "Add your bank details to take it",
    driver: "Add your driver licence to take it", vehicle: "Add your vehicle to take it", insurance: "Add your insurance to take it", abn: "Add your ABN to take it",
    business: "Add your business details to take it", tradie: "Join as a tradie to take it", area: "Widen your travel area to take it" };
  if (say[m.key]) return say[m.key];
  if (m.key.startsWith("cred:")) return `Add your ${m.label} to take it`;
  if (m.key === "skill") return `${m.label.replace(/ to the jobs you do$/, "")} to take it`;
  return `Add ${m.label.charAt(0).toLowerCase()}${m.label.slice(1)} to take it`;
}
// The thing itself, short: "Driver licence", "Gardening in your jobs".
function needShort(m: Missing) {
  const say: Record<string, string> = { setup: "Finish setting up", id: "ID check", bank: "Bank details", business: "Business details", tradie: "Join as a tradie", area: "Your travel area" };
  if (say[m.key]) return say[m.key];
  if (m.key === "skill") return m.label.replace(/^Add /, "").replace(/ to the jobs you do$/, " in your jobs");
  return m.label;
}
// A bare icon for each thing to add.
function needIcon(m: Missing) {
  const c = "#d2e34a";
  if (m.key === "insurance") return Icon.shieldTick(c);
  if (m.key === "bank") return Icon.card(c);
  if (m.key === "area") return Icon.pin(c);
  if (m.key === "skill") return Icon.spark(c);
  if (m.key === "setup") return Icon.person(c);
  if (m.key === "id") return Icon.face(c);
  return Icon.idcard(c);
}
// Where each thing is added: a screen that opens over the job, so Back lands on the job again.
type FixScreen = "verify" | "skills" | "bank" | "licence" | "area" | "creds" | "tax";
function fixScreen(m: Missing): FixScreen | string {
  const to: Record<string, FixScreen | string> = { id: "verify", skills: "skills", trades: "skills", bank: "bank", driver: "licence", vehicle: "area", area: "area",
    insurance: "creds", credentials: "creds", business: "tax", tradie: "/work/trade", setup: "/work" };
  return to[m.fix] ?? "creds";
}
const lockIcon = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#101828" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;

// Full-bleed job detail: everything a worker needs to decide before taking it.
// The customer in one plain sentence: jobs paid, card saved, and how often they cancel.
// Thin 2px line icons for the job screen's lists, the same weight as the ticks beside them.
const lineIcon = (d: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
const LI = {
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  job: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>',
  size: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  money: '<path d="M12 2.5v19"/><path d="M16.8 6.8c-.9-1.3-2.6-2.1-4.8-2.1-2.8 0-4.6 1.4-4.6 3.4 0 4.7 9.6 2.6 9.6 7.3 0 2.1-2 3.5-5 3.5-2.4 0-4.3-.9-5.1-2.6"/>',
  thumb: '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-7a2 2 0 0 1 3 1.7V9h5a2 2 0 0 1 2 2.3l-1.2 6.6A2.5 2.5 0 0 1 17.3 20H7"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  shield: '<path d="M12 3l7 2.6v5.6c0 4.4-2.9 7.7-7 9.8-4.1-2.1-7-5.4-7-9.8V5.6z"/><path d="M9 12l2 2 4-4"/>',
};

// One rating for the customer: the average of what workers scored them.
function scoreAvg(s: Scores) {
  const v = Object.values(s.avg ?? {}).filter((x) => x != null).map(Number);
  return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "New";
}

// The customer's full record, opened from their row on a job: overall stars, each score workers gave them, and what
// they've done on Mahi Man. Full screen (BRAND: every sheet is full screen).
function CustomerRecord({ o, onBack }: { o: Offer; onBack: () => void }) {
  const sc = o.customer_scores;
  const since = new Date(o.customer_since).toLocaleDateString("en-AU", { month: "short", year: "numeric" });
  // What workers actually wrote about them, latest first: what a worker wants to read, not a percentage.
  const [said, setSaid] = useState<{ comment: string; who: string; photo: string | null; job: string; score: number | null; at: string }[] | null>(null);
  useEffect(() => { rpc<typeof said>("customer_reviews", { p_customer: o.customer_id, p_limit: 5 }).then((r) => setSaid(r ?? [])).catch(() => setSaid([])); }, [o.customer_id]);
  return (
    <div className="screen" role="dialog" aria-label={`${callName(o)}'s reviews`}>
      <div className="screen-body crv-body" style={{ paddingBottom: 0 }}>
        <div className="of3-bar"><button className="of3-icon" onClick={onBack} aria-label="Back">{Icon.back("#101828")}</button></div>
        {/* Who they are, once: photo or logo, name, overall stars, how long they've been with us. On the lime, like the job. */}
        <div className="crv-hero">
          <span className="of3-face">
            <Tile name={o.customer_name} photo={o.customer_photo} size={68} />
            {o.customer_verified && <span className="of3-badge"><VerifiedTick s={22} /></span>}
          </span>
          <span>
            <b>{callName(o)}</b>
            <small>{sc?.reviewed ? <><i>★</i>{scoreAvg(sc)} from {sc.reviewed} worker{sc.reviewed === 1 ? "" : "s"}</> : "No reviews yet"}</small>
            <small>Customer since {since}</small>
          </span>
        </div>
        <div className="crv">
          {/* What a worker wants most: being paid. */}
          <div className="crv-key">
            <span><small>Pays on completion</small><b>{sc?.avg?.paid != null ? Number(sc.avg.paid).toFixed(1) : "New"}{sc?.avg?.paid != null && <i>★</i>}</b></span>
            <span className="crv-key-facts">
              <em><b>{o.customer_paid_jobs ?? 0}</b> job{(o.customer_paid_jobs ?? 0) === 1 ? "" : "s"} paid</em>
              <em><b>{o.customer_cancel_pct == null || o.customer_cancel_pct === 0 ? "0" : `${o.customer_cancel_pct}%`}</b> cancelled</em>
            </span>
          </div>
          {sc?.reviewed ? <>
            <h3 className="crv-h">Ratings</h3>
            <div className="crv-scores">
              {CUSTOMER_KEYS.filter((k) => k.k !== "paid").map((k) => {
                const v = sc.avg?.[k.k] != null ? Number(sc.avg[k.k]) : null;
                return (
                  <div key={k.k}>
                    <span>{k.label}</span>
                    <i><em style={{ width: `${v ? (v / 5) * 100 : 0}%` }} /></i>
                    <b>{v != null ? v.toFixed(1) : "–"}</b>
                  </div>
                );
              })}
            </div>
          </> : null}
          {said && said.length > 0 && <>
            <h3 className="crv-h">Reviews</h3>
            <div className="crv-said">
              {said.map((r) => (
                <div key={r.at}>
                  <div className="crv-who">
                    <Tile name={r.who} photo={r.photo} size={40} />
                    <span><b>{r.who}</b><small>{r.job}, {new Date(r.at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</small></span>
                    {r.score != null && <em><i>★</i>{Number(r.score).toFixed(1)}</em>}
                  </div>
                  <q>{r.comment}</q>
                </div>
              ))}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

// beforeFirst: a worker who hasn't done their photo, ID and getting paid yet. I'm available opens Before your first job instead.
export function OfferScreen({ o, missing, onFix, pilot, onBack, onPass, onOffered, onGone, onOwing, beforeFirst }: { o: Offer; missing?: Missing[]; onFix?: (m: Missing) => void; pilot: boolean; trade: ReturnType<typeof useTrade>["trade"]; onBack: () => void; onPass: () => void; onOffered: () => void; onGone: () => void; onOwing: () => void; beforeFirst?: () => boolean | void | Promise<boolean | void> }) {
  const toast = useToast();
  const [items, setItems] = useState<{ kind: string; url: string }[]>([]);
  const [idx, setIdx] = useState(0);
  const [eta, setEta] = useState(false);
  // Arrival time worked out from the distance (about 2 minutes a km plus 10 to get going). The customer set when they want it; the worker does not change it here.
  const guess = (() => { const raw = 10 + Math.ceil(Number(o.distance_km ?? 5) * 2); return [10, 15, 20, 30, 45, 60, 90].find((n) => n >= raw) ?? 90; })();
  const [mins, setMins] = useState<number | null>(o.asap ? guess : 30);
  const [report, setReport] = useState(false);
  // Ask for prices: the worker's price, typed right here on the job.
  const [unit, setUnit] = useState<"fixed" | "hour">("fixed");
  const [priceTxt, setPriceTxt] = useState("");
  const [priceErr, setPriceErr] = useState("");
  const sendPrice = () => {
    const c = Math.round(Number(priceTxt || 0) * 100);
    if (c < 2500) { setPriceErr("Your price needs to be $25 or more."); document.querySelector(".np-field input")?.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    setPriceErr("");
    void offer({ cents: c, unit });
  };
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<{ name: string; needs: string | null }[]>([]);
  const rule = usePlusRule();
  const needPlus = plusNeeded(o, rule);

  useEffect(() => {
    rpc<{ name: string; needs: string | null }[]>("job_skills", { p_job: o.id }).then((r) => setSkills(r ?? [])).catch(() => {});
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sb.from("job_media").select("path,kind,sort").eq("job_id", o.id).order("sort").then(async ({ data }) => {
      const rows = (data ?? []) as { path: string; kind: string }[];
      const urls = await mediaUrls(rows.map((r) => r.path));
      const list = rows.filter((r) => urls[r.path]).map((r) => ({ kind: r.kind, url: urls[r.path] }));
      list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "photo" ? -1 : 1));
      setItems(list);
    });
    return () => { document.body.style.overflow = prev; };
  }, [o.id]);

  async function offer(price?: { cents: number; unit: "fixed" | "hour" }) {
    // beforeFirst returns false when there turned out to be nothing in the way (their ID was approved meanwhile): carry on.
    if (beforeFirst && (await beforeFirst()) !== false) return;
    if (!mins) { setEta(true); return; }
    setBusy(true);
    rememberAsap(o.id, o.asap);
    try {
      await rpc("offer_job", price ? { p_job: o.id, p_eta_minutes: mins, p_price_cents: price.cents, p_price_unit: price.unit } : { p_job: o.id, p_eta_minutes: mins });
      toast(price ? `${callName(o)} can see your price` : `${callName(o)} can see you're available`); onOffered();
    }
    catch (e) {
      const m = errText(e);
      // Owing past the limit: straight to paying it.
      if (m.startsWith("PAY_FEES")) { onOwing(); return; }
      // Jobs of $100 or more are for Plus members: straight to Plus.
      if (m.startsWith("PLUS_NEEDED")) { go("/plus"); return; }
      // Taken, closed or full: the job is gone. Anything else (no signal, a step to finish) keeps it open to try again.
      if (price && /price/i.test(m)) { setPriceErr(m); return; }
      if (/been taken|have closed|replies it can take|not available to you|no longer open/i.test(m)) { toast(m, "err"); onGone(); }
      else toast(m, "err");
    } finally { setBusy(false); }
  }
  const at = (n: number) => new Date(Date.now() + n * 60000).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });

  const cur = items[idx];
  const [record, setRecord] = useState(false);
  const [viewing, setViewing] = useState(false);
  const cap = o.quote_cap ?? 5, inNow = o.quotes_in ?? 0, full = inNow >= cap;
  return (
    <div className="screen" role="dialog" aria-label={o.job_name}>
      <div className="screen-body of3-body" style={{ paddingBottom: 0 }}>
        {/* No big photo on top: workers care about the job. The photos sit with the job, in the Job tab. */}
        <div className="of3-bar">
          <button className="of3-icon" onClick={onBack} aria-label="Back">{Icon.back("#101828")}</button>
          <button className="of3-icon" onClick={() => setReport(true)} aria-label="More: report this job">{Icon.more("#101828")}</button>
        </div>
        {/* The job sheet Grant chose (16 Dec, version B with C's band): the job and its pay sit on the lime; a white sheet
            rises over it starting with the three facts in a lime-tint band (where, when, how long); then who posted it,
            which opens their full record. Mahi Man's own design, not copied from any one app. */}
        <div className="of3-hero">
          <h1 className="of3-name">{o.job_name}</h1>
          {(o.priority === "best" || o.women_only) && <small className="of3-marks">{[o.priority === "best" && LEVEL_NAME.best, o.women_only && "Women only"].filter(Boolean).join(", ")}</small>}
          {/* When and where (31 Dec, Grant chose option A): a calendar page for the day, the time and area beside it.
              A job wanted now gets a live "Now" page instead of a date: Mahi Man is mostly on demand. */}
          <JobWhen at={o.start_at} now={!!o.asap} suburb={o.suburb} km={o.distance_km}
            plus={needPlus && <span className="of3-pluscard" role="img" aria-label="Plus job"><img src="/mascot.png" alt="" /><i>Plus</i></span>} />
        </div>
        <div className="of3-card">
        </div>

        <div className="of3-tab">
            {o.ask_price && <>
              <h3 className="of3-h first">Your price</h3>
              <div className="px-pays px-kind" role="radiogroup" aria-label="How you charge">
                {([["fixed", "Fixed price", "receipt_long"], ["hour", "Hourly rate", "schedule"]] as const).map(([id, label, icon]) => (
                  <button key={id} role="radio" aria-checked={unit === id} className={unit === id ? "on" : ""} onClick={() => setUnit(id)}><Sym name={icon} size={26} /><b>{label}</b></button>
                ))}
              </div>
              <label className={"px-field np-field" + (priceErr ? " bad" : "")}>
                <span className="px-cur">$</span>
                <input inputMode="numeric" value={priceTxt} placeholder="0" aria-label="Your price" onChange={(e) => { setPriceErr(""); setPriceTxt(e.target.value.replace(/[^0-9]/g, "").slice(0, 5)); }} />
                <span className="px-unit">{unit === "hour" ? "an hour" : "for the job"}</span>
              </label>
              {priceErr && <p className="np-err">{priceErr}</p>}
            </>}
            {/* A job they can't take yet (2 Jan 2027): what they need to take it comes first, each one taps to where it's added. */}
            {/* The screen's one card (2 Jan 2027): what unlocks the job, each thing a bare lime icon with its name, side by side.
                Tap one to add it; the main button below adds the first. */}
            {missing && (
              <div className="unl">
                <div className="unl-h">{Icon.lock("#d2e34a")}<b>Unlock this job</b></div>
                <div className="unl-items">
                  {missing.map((m) => (
                    <button key={m.key} onClick={() => onFix?.(m)}>
                      {needIcon(m)}<b>{needShort(m)}</b><small>Add {Icon.arrow("#d2e34a")}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* Posted by, above what they need (31 Dec, Grant): who posted it and when, their rating on the right. Tap for their ratings. */}
            <button className="ofq-by" onClick={() => setRecord(true)} aria-label={`${callName(o)}'s ratings`}>
              <span className="of3-face">
                <Tile name={o.customer_name} photo={o.customer_photo} size={40} />
                {o.customer_verified && <span className="of3-badge"><VerifiedTick s={14} /></span>}
              </span>
              <span className="ofq-who"><b>Posted by {callName(o)}</b>{o.posted_at && <small>{postedWhen(o.posted_at)}</small>}</span>
              {o.customer_scores?.reviewed ? <span className="ofq-score"><i>★</i>{scoreAvg(o.customer_scores)} ({o.customer_scores.reviewed})</span> : <span className="ofq-score">New</span>}
            </button>
            <h3 className="of3-h">What they need</h3>
            <p className="of3-text">{o.details}</p>
            {/* Photos and videos explain the job, so they sit with what they need and every worker who sees the job sees them
                (31 Dec, Grant). No heading, no lock note. */}
            {items.length > 0 && (
              <div className="of3-pics">
                {items.map((it, k) => (
                  <button key={it.url} onClick={() => { setIdx(k); setViewing(true); }} aria-label={it.kind === "video" ? "Play video" : `Photo ${k + 1}`}>
                    {it.kind === "video" ? <><video src={it.url} muted playsInline preload="metadata" /><i className="of3-play" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M7 4l13 8-13 8z" /></svg></i></> : <img src={it.url} alt="" />}
                  </button>
                ))}
              </div>
            )}

            {!!o.bring?.length && <>
              <h3 className="of3-h">Bring with you</h3>
              <div className="of3-ticks of3-bring">{o.bring.map((x) => <span key={x}>{lineIcon(LI.tools)}<span>{x}</span></span>)}</div>
            </>}


            {o.included.length > 0 && <>
              <h3 className="of3-h">Included</h3>
              <div className="of3-ticks">{o.included.map((x) => <span key={x}>{Icon.tick("var(--emerald)", 20)}<span>{x}</span></span>)}</div>
            </>}
            {o.excluded.length > 0 && <>
              <h3 className="of3-h">Not included</h3>
              <div className="of3-ticks no">{o.excluded.map((x) => <span key={x}>{Icon.cross("var(--faint)")}<span>{x}</span></span>)}</div>
            </>}

            {skills.length > 0 && <>
              <h3 className="of3-h">Skills needed</h3>
              <p className="of3-text">{skills.map((k) => k.name).join(", ")}</p>
            </>}

            {(o.size || o.access || o.gear) && <>
              <h3 className="of3-h">Good to know</h3>
              <div className="of3-kv">
                {o.size && <span><small>Size</small><b>{o.size}</b></span>}
                {o.access && <span><small>Getting in</small><b>{o.access}</b></span>}
                {o.gear && <span><small>Tools</small><b>Bring your own</b></span>}
              </div>
            </>}

            {!o.trade && <p className="of3-note last">{lineIcon(LI.lock)}The street address shows once you're picked.</p>}
          </div>
      </div>
      <div className="bottombar of-bar">
        {o.can_reply === false && o.cant_reason && <span className="of-cant">{o.cant_reason}</span>}
        <div className="of-btns of-btns-pay">
          {/* Pay sits beside the button that takes the job (31 Dec, Grant), like a price beside Reserve: amount, then how it's paid. */}
          {(() => {
            const [p, u] = o.trade || o.ask_price ? ["", ""] : pricePair({ price_cents: o.earn_cents, price_unit: o.price_unit, unit_price_cents: o.unit_price_cents, ask_price: o.ask_price });
            // Payment option as one short word with its icon (31 Dec, Grant): Cash, Bank, Card, Quote.
            const [ic, word]: [SymName, string] = o.trade ? ["request_quote", "Quote"] : o.pay_method === "cash" ? ["payments", "Cash"] : o.pay_method === "bank" ? ["account_balance", "Bank"] : pilot ? ["payments", "Customer"] : ["credit_card", "Card"];
            return <span className="of-paybar"><b>{o.trade ? "Quote" : o.ask_price ? "Your price" : <>{p}{u && <em> {u}</em>}</>}</b>{!o.trade && <small><Sym name={ic} size={16} color="#475467" />{word}</small>}</span>;
          })()}
          <button className="btn of-pass" onClick={onPass}>Pass</button>
          {missing ? <button className="btn primary" onClick={() => onFix?.(missing[0])}>{needText(missing[0]).replace(/ to take it$/, "")}</button> :
          o.trade ? <button className="btn primary" disabled={full || o.can_reply === false} onClick={() => (isBizApp ? go("/work/trade") : void openBizApp())}>{full ? "Full" : o.can_reply === false ? "Closed" : isBizApp ? "Quote on this job" : "Open the Business app"}</button> :
          needPlus && !full && o.can_reply !== false
            ? <button className="btn of-gold" onClick={() => go("/plus")}><span>Join Plus to accept</span><small>{money(rule.year)} a year</small></button>
            : o.ask_price && !full && o.can_reply !== false ? <button className="btn primary" disabled={busy} onClick={sendPrice}>{busy ? "Sending…" : "Send my price"}</button>
            : <button className="btn primary" disabled={busy || full || o.can_reply === false} onClick={() => void offer()}>{busy ? "Sending…" : full ? "Full" : o.can_reply === false ? "Closed" : <>{Icon.tick("#fff", 20)}I'm available</>}</button>}
        </div>
      </div>
      {eta && <SearchPicker title="When can you be there?" value={mins ? [mins] : []} options={[10, 15, 20, 30, 45, 60, 90].map((n) => ({ id: n, label: `In ${n} minutes`, hint: at(n) }))}
        onChange={(v) => setMins(Number(v[0]))} onClose={() => setEta(false)} />}
      {record && <CustomerRecord o={o} onBack={() => setRecord(false)} />}
      {viewing && cur && (
        <div className="of3-view" role="dialog" aria-label="Photos">
          <div className="of3-vbar"><button className="of3-close" onClick={() => setViewing(false)} aria-label="Close">{Icon.x("#fff", 22)}<span>Close</span></button></div>
          <div className="of3-stage">{cur.kind === "video" ? <video src={cur.url} controls autoPlay playsInline /> : <img src={cur.url} alt="" />}</div>
          {items.length > 1 && <div className="of3-dots">{items.map((it, k) => <button key={it.url} className={k === idx ? "on" : ""} onClick={() => setIdx(k)} aria-label={`Photo ${k + 1}`} />)}</div>}
        </div>
      )}
      {report && <ReportScreen name={o.customer_name} userId={o.customer_id} jobId={o.id} onBack={() => setReport(false)} onDone={() => { setReport(false); onGone(); }} />}
    </div>
  );
}

// After saying "I'm available": they stay on the customer's list until the customer chooses, the job closes, or they withdraw.
// Whether a job you said you're available for starts now: my_offers doesn't say, so it's kept from the job list.
const asapJobs = new Map<string, boolean>();
const rememberAsap = (id: string, asap: boolean) => { asapJobs.set(id, asap); };
const asapOf = (id: string) => asapJobs.get(id);

export function WaitingScreen({ o, asap, onWithdraw, onClose }: { o: MyOffer; asap?: boolean; onWithdraw: () => void; onClose: () => void }) {
  const now = useNow(30000);
  // The job has closed: nothing left to wait for.
  const left = Math.max(0, new Date(o.expires_at).getTime() - now);
  useEffect(() => { if (left <= 0) onClose(); }, [left, onClose]);
  const [pic, setPic] = useState<string | null>(null);
  useEffect(() => { if (o.cover_path) mediaUrls([o.cover_path]).then((u) => setPic(u[o.cover_path!] ?? null)).catch(() => {}); }, [o.cover_path]);
  if (o.status !== "pending") return <QuoteClosed o={o} words={closedWords(o, 1)} onClose={onClose} />;
  const who = callName(o);
  const said = new Date(o.created_at ?? Date.now()).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  return (
    <div className="screen" role="dialog" aria-label="Job pending">
      {/* Job pending (28 Dec, Grant: no title beside the logo, no "Your reply", no countdown, sections that don't blend).
          The same sheet as the job screen: the job and its pay on the lime, the three facts, the customer. Then where it's
          at as a tracker, like a delivery: you're available (done), they choose (now), the job starts. */}
      <div className="screen-body of3-body" style={{ paddingBottom: 0 }}>
        <div className="of3-bar">
          <button className="of3-icon" onClick={onClose} aria-label="Back">{Icon.back("#101828")}</button>
        </div>
        <div className="of3-hero">
          <span className="wt2-state"><i aria-hidden="true" />Job pending</span>
          <div className="of3-top wt2-top">
            {pic && <span className="of3-pic"><img src={pic} alt="" /></span>}
            <h1 className="of3-name">{o.title}</h1>
          </div>
          {/* Same when and where as the job screen (31 Dec, Grant), then the pay. */}
          <JobWhen at={o.can_come_at} now={!!asap} suburb={o.suburb} sub={asap && o.eta_minutes ? `You're ${o.eta_minutes} min away` : undefined} />
          <div className="of3-pay wt2-pay"><b>{money(o.pay_cents)}</b>{o.pay_unit === "hour" && <small> an hour</small>}</div>
        </div>
        <div className="of3-card">
          <div className="of3-by wt2-by">
            <span className="of3-face"><Tile name={o.customer_name} photo={o.customer_photo ?? null} size={40} /></span>
            <b>{who}</b>
            <span className="of3-stars"><em>Choosing now</em></span>
          </div>
        </div>
        <div className="of3-tab">
          <h3 className="of3-h first">Where it's at</h3>
          <ol className="wt2-track">
            <li className="done"><i aria-hidden="true">{Icon.tick("#fff", 16)}</i><span><b>You're available</b><small>Sent at {said}</small></span></li>
            <li className="now"><i aria-hidden="true" /><span><b>{who} chooses</b><small>You stay on the list until they pick someone, or you withdraw.</small></span></li>
            <li><i aria-hidden="true" /><span><b>The job starts</b><small>If it's you, the job and your chat with {who} open straight away.</small></span></li>
          </ol>
        </div>
      </div>
      <WithdrawBar name={o.customer_name} label="Withdraw" onWithdraw={onWithdraw}>
        <button className="btn primary" style={{ flex: 1 }} onClick={onClose}>See other jobs</button>
      </WithdrawBar>
    </div>
  );
}

export { hours };

// Offline: the jobs they could take right now, so there's a reason to go online. Tapping one goes online.
function OfflineJobs({ onGoOnline }: { onGoOnline: () => void }) {
  const [jobs, setJobs] = useState<{ id: string; job_name: string; category: string | null; suburb: string; distance_km: number | null; earn_cents: number; asap: boolean; start_at: string; cover_path: string | null; price_unit?: string | null; unit_price_cents?: number | null }[] | null>(null);
  const [pics, setPics] = useState<Record<string, string>>({});
  useEffect(() => {
    rpc<NonNullable<typeof jobs>>("jobs_if_online").then((r) => {
      setJobs(r ?? []);
      const need = (r ?? []).map((j) => j.cover_path).filter((x): x is string => !!x);
      if (need.length) mediaUrls(need).then(setPics);
    }).catch(() => setJobs([]));
  }, []);
  if (!jobs?.length) return null;
  const when = (j: (typeof jobs)[number]) => j.asap ? "Now" : dayTimeCap(j.start_at);
  return (
    <div className="seg seg-pad ofj">
      <h2 className="sh">{jobs.length} job{jobs.length === 1 ? "" : "s"} near you now</h2>
      <p className="ofj-sub">Go online to say you're free for one of them.</p>
      {jobs.map((j) => (
        <button key={j.id} className="ofj-row" onClick={onGoOnline}>
          <span className="pic" style={j.cover_path && pics[j.cover_path] ? { backgroundImage: `url("${pics[j.cover_path]}")` } : undefined} />
          <span className="t">{j.category && <i>{j.category}</i>}<b>{j.job_name}</b><small>{j.suburb}{j.distance_km != null ? `, ${j.distance_km} km away` : ""}. {when(j)}</small></span>
          {(() => { const [p, w] = pricePair({ price_cents: j.earn_cents, price_unit: j.price_unit, unit_price_cents: j.unit_price_cents }); return <span className="p">{p}{w && <small className="pu">{w}</small>}</span>; })()}
        </button>
      ))}
    </div>
  );
}
