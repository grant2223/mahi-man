import { tradePhoto } from "../lib/catPhotos";
import { AlertsBell } from "../ui/Alerts";
import { isBizApp, openBizApp } from "../lib/app";
import { recLine, ScoreStrip, type Scores } from "../ui/Ratings";
import { endsAnotherDay, quotesLine, timeLeft } from "../lib/quotes";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { api, mediaUrls, rpc, sb, type IdStatus, type Job, myId, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { hours, money, priceAbout, pricePair } from "../lib/format";
import { AuthScreen } from "../ui/Auth";
import { Icon, Loading, Logo, SearchPicker, Tile, useNow, useToast } from "../ui/kit";
import { ReportScreen } from "../ui/Report";
import { AbnStep, Signup, type Steps } from "./Signup";
import { Credentials } from "./Skills";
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
import { FeeDue, LEVEL_NAME, feesBlocked, joined, PayFees, premium, winFee, TradeFeed, TradeJob, TradeJoin, TradePlan, TradeQuotes, TradeWaiting, useTrade, WithdrawBar, QuoteClosed, closedWords } from "./Trade";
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
    setWrapups(list);
    setCurrent((cur.data as Job | null) ?? list.find((j) => !isHidden(j.id)) ?? null);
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
const WRAP_LABEL: Record<string, string> = { finished: "Get paid", disputed: "Under review", confirmed: "Leave a review" };

// Jobs this worker can reply to. A business's job carries the business name in place of the person who posted it.
export const availableJobs = () => rpc<Offer[]>("available_jobs_v2").then((x) => (x ?? []).map((o) => o.business_name ? { ...o, customer_name: o.business_name } : o));
// What to call the customer in a sentence: the business, or the person's first name.
export const callName = (o: { customer_name?: string | null; business_name?: string | null }) =>
  o.business_name || (o.customer_name ?? "").trim().split(" ")[0] || "The customer";

export interface Offer {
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
  // Tradie leads: the customer's price range from the price guide, the types of work, and what the lead costs (null once theirs, or when leads are off).
  band?: [number, number] | null; types?: string[]; lead_cents?: number | null; premium_only?: boolean;
  // Quotes: how many are in against the cap, when the window closes, and whether this worker can reply (Best quality is proven workers only).
  quotes_in?: number; quote_cap?: number; closes_at?: string | null; can_reply?: boolean; cant_reason?: string | null;
  // Serious-customer signals, worked out from what they've done, never typed in.
  customer_card?: boolean; customer_paid_jobs?: number; customer_cancel_pct?: number | null; customer_reply_minutes?: number | null;
}

export interface MyOffer {
  job_id: string; title: string; category: string | null; icon: string; suburb: string; pay_cents: number; eta_minutes: number;
  expires_at: string; status: string; customer_name: string; trade?: boolean; can_come_at?: string | null; included?: string | null; cover_path?: string | null;
}

const startLabel = (o: Offer) => o.asap ? "Now" : new Date(o.start_at).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" });

function Home({ pilot, onTaken, wrapups, onOpen }: { pilot: boolean; onTaken: () => void; wrapups: Job[]; onOpen: (j: Job) => void }) {
  const toast = useToast();
  const [online, setOnline] = useState(false);
  const [offers, setOffers] = useState<Offer[]>([]);
  // $$$$ jobs a business could quote on once it is a Top tradie: shown locked with Apply.
  const [locked, setLocked] = useState<Offer[]>([]);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Offer | null>(null);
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
  const tradeLeave = () => { setTradeScreen(null); if (tradeAsk) { history.replaceState(null, "", "/work"); go("/settings"); } };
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
      const [list, my, lk] = await Promise.all([availableJobs(), rpc<MyOffer[]>("my_offers"), isBizApp ? rpc<Offer[]>("locked_best_jobs").catch(() => [] as Offer[]) : Promise.resolve([] as Offer[])]);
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
      const need = [...list.map((o) => o.cover_path), ...my.map((m) => m.cover_path), ...(lk ?? []).map((o) => o.cover_path)].filter((p): p is string => !!p && !covers[p]);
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
        {view === "jobs" && online && jobs.length > 0 && <p className="lede" style={{ position: "relative", maxWidth: 210 }}>Which job could you help with?</p>}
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
        <div className="seg seg-pad wrap-list">
          <h2 className="sh">To finish</h2>
          {wrapups.map((j) => (
            <button key={j.id} className="wrap-row" onClick={() => onOpen(j)}>
              <span className="t"><b>{WRAP_LABEL[j.status] ?? "Open"}</b><span>{j.title || (j as Job & { job_types?: { name: string } }).job_types?.name || "Job"}, {money(j.price_cents + (j.extra_cents ?? 0))}, {new Date(j.finished_at ?? j.created_at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}</span></span>
              {Icon.chevron("var(--faint)")}
            </button>
          ))}
        </div>
      )}

      {mine.filter((m) => !m.trade && m.status === "pending" && new Date(m.expires_at).getTime() > Date.now()).length > 0 && (
        <div className="seg seg-pad wrap-list">
          <h2 className="sh">Waiting to hear back</h2>
          {mine.filter((m) => !m.trade && m.status === "pending" && new Date(m.expires_at).getTime() > Date.now()).map((m) => (
            <button key={m.job_id} className="wrap-row" onClick={() => setWaiting(m.job_id)}>
              <span className="t"><b>Waiting for {m.customer_name}</b><span>{m.title}, {money(m.pay_cents)}, {`open until ${new Date(m.expires_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`}</span></span>
              {Icon.chevron("var(--faint)")}
            </button>
          ))}
        </div>
      )}

      {online && jobs.map((o) => (<Fragment key={o.id}>
        <button className="job-row" onClick={() => setOpen(o)}>
          <span className={`pic ${o.cover_path && covers[o.cover_path] ? "" : "ph-0"}`} style={o.cover_path && covers[o.cover_path] ? { backgroundImage: `url("${covers[o.cover_path]}")` } : undefined}>
            {o.video_path && <span className="vid"><svg width="10" height="10" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>Video</span>}
          </span>
          <span className="t">
            {o.invited_me ? <span className="ver" style={{ fontWeight: 500 }}>Sent to you</span> : o.priority === "best" ? <span className="ver" style={{ fontWeight: 600 }}>{Icon.star("var(--emerald)", true)}{LEVEL_NAME.best}</span> : null}
            <b>{o.job_name}</b>
            <span>{o.suburb}{o.distance_km != null ? `, ${o.distance_km} km away` : ""}</span>
            <span>{startLabel(o)}, {quotesLine(o.quotes_in ?? o.others_keen, o.quote_cap ?? 5, "replies")}</span>
            {o.customer_verified ? <span className="ver">{Icon.shieldTick("var(--emerald)", 15)}{o.customer_name}</span> : <span className="unver">{o.customer_name} (not verified)</span>}
          </span>
          {(() => { const [p, w] = pricePair({ price_cents: o.earn_cents, price_unit: o.price_unit, unit_price_cents: o.unit_price_cents }); return <span className="p">{p}{w && <small className="pu">{w}</small>}</span>; })()}
        </button>
      </Fragment>))}
      {online && !jobs.length && <Standby />}

      {!online && <OfflineJobs onGoOnline={toggle} />}
      {!online && <Offline onOpen={(quote) => (quote && trade ? setTradeScreen(joined(trade) ? "feed" : "join") : toggle())} />}
      </>)}
      <TabBar on="work" />
      {open && <OfferScreen o={open} pilot={pilot} trade={trade} onBack={() => setOpen(null)} onOwing={() => { setOpen(null); reloadTrade(); setTradeScreen("fees"); }}
        onPass={async () => { try { await rpc("pass_job", { p_job: open.id }); setOpen(null); poll(); } catch (e) { toast(errText(e), "err"); } }}
        onOffered={() => { const id = open.id; setOpen(null); setWaiting(id); poll(); }} onGone={() => { setOpen(null); poll(); }}
        // Offline and a helping-hand job: saying I'm available puts them online first (needs no second tap).
        beforeFirst={!online && !open.trade ? async () => {
          try { await rpc("set_online", { p_online: true }); setOnline(true); return false; }
          catch (e) { if (needsPay(e)) { setOpen(null); setNeedPay("online"); } else toast(errText(e), "err"); }
        } : undefined} />}
      {ask && <AlertsAsk role="work" onDone={() => setAsk(false)} />}
      {trade && tradeScreen === "join" && <TradeJoin trade={trade} onBack={() => (isTradie ? setTradeScreen("plan") : tradeLeave())}
        onJoined={(plan) => { reloadTrade(); poll(); setTradeScreen(plan === "premium" ? "plan" : "feed"); }} onNeedPay={() => setNeedPay("trade")} ready={ready} />}
      {trade && tradeScreen === "premium" && <TradeJoin trade={trade} joining={false} onBack={tradeLeave} onJoined={() => { reloadTrade(); setTradeScreen("plan"); }} />}
      {trade && tradeScreen === "fees" && <PayFees trade={trade} onBack={tradeLeave} onChanged={() => { reloadTrade(); tradeLeave(); }} />}
      {upsell && !tradeScreen && <UpsellScreen kind="premium" s={upsell} onSelect={() => { setUpsell(null); setTradeScreen("premium"); }} onLater={() => setUpsell(null)} />}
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

// Full-bleed job detail: everything a worker needs to decide before taking it.
// The customer in one plain sentence: jobs paid, card saved, and how often they cancel.
function customerLine(o: Offer, since: string) {
  const paid = o.customer_paid_jobs ?? 0;
  const bits = [paid ? `They've paid for ${paid} job${paid === 1 ? "" : "s"}` : `They're new and joined in ${since}`];
  if (o.customer_card) bits.push("have a saved card");
  if (o.customer_cancel_pct != null) bits.push(o.customer_cancel_pct === 0 ? "have never cancelled" : o.customer_cancel_pct >= 10 ? "often cancel" : "rarely cancel");
  return (bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0]) + ".";
}

// beforeFirst: a worker who hasn't done their photo, ID and getting paid yet. I'm available opens Before your first job instead.
export function OfferScreen({ o, pilot, trade, onBack, onPass, onOffered, onGone, onOwing, beforeFirst }: { o: Offer; pilot: boolean; trade: ReturnType<typeof useTrade>["trade"]; onBack: () => void; onPass: () => void; onOffered: () => void; onGone: () => void; onOwing: () => void; beforeFirst?: () => boolean | void | Promise<boolean | void> }) {
  const toast = useToast();
  const [items, setItems] = useState<{ kind: string; url: string }[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [idx, setIdx] = useState(0);
  const [eta, setEta] = useState(false);
  // Arrival time worked out from the distance (about 2 minutes a km plus 10 to get going); the worker can change it.
  const guess = (() => { const raw = 10 + Math.ceil(Number(o.distance_km ?? 5) * 2); return [10, 15, 20, 30, 45, 60, 90].find((n) => n >= raw) ?? 90; })();
  const [mins, setMins] = useState<number | null>(o.asap ? guess : 30);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<{ name: string; needs: string | null }[]>([]);

  useEffect(() => {
    rpc<{ name: string; needs: string | null }[]>("job_skills", { p_job: o.id }).then((r) => setSkills(r ?? [])).catch(() => {});
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sb.from("job_media").select("path,kind,sort").eq("job_id", o.id).order("sort").then(async ({ data }) => {
      const rows = (data ?? []) as { path: string; kind: string }[];
      const urls = await mediaUrls(rows.map((r) => r.path));
      const list = rows.filter((r) => urls[r.path]).map((r) => ({ kind: r.kind, url: urls[r.path] }));
      list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "photo" ? -1 : 1));
      setItems(list); setLoaded(true);
    });
    return () => { document.body.style.overflow = prev; };
  }, [o.id]);

  async function offer() {
    // beforeFirst returns false when there turned out to be nothing in the way (their ID was approved meanwhile): carry on.
    if (beforeFirst && (await beforeFirst()) !== false) return;
    if (!mins) { setEta(true); return; }
    setBusy(true);
    rememberAsap(o.id, o.asap);
    try { await rpc("offer_job", { p_job: o.id, p_eta_minutes: mins }); toast(`${callName(o)} can see you're available`); onOffered(); }
    catch (e) {
      const m = errText(e);
      // Owing past the limit: straight to paying it.
      if (m.startsWith("PAY_FEES")) { onOwing(); return; }
      // Taken, closed or full: the job is gone. Anything else (no signal, a step to finish) keeps it open to try again.
      if (/been taken|have closed|replies it can take|not available to you|no longer open/i.test(m)) { toast(m, "err"); onGone(); }
      else toast(m, "err");
    } finally { setBusy(false); }
  }
  const at = (n: number) => new Date(Date.now() + n * 60000).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });

  const cur = items[idx];
  const since = new Date(o.customer_since).toLocaleDateString("en-AU", { month: "short", year: "numeric" });
  const now = useNow(30000);
  const cap = o.quote_cap ?? 5, inNow = o.quotes_in ?? 0, full = inNow >= cap;
  const left = timeLeft(o.closes_at, now);
  return (
    <div className="screen" role="dialog" aria-label={o.job_name}>
      <div className="screen-body" style={{ paddingBottom: 0 }}>
        <div className="gallery">
          {cur ? (cur.kind === "video" ? <video src={cur.url} controls playsInline /> : <img src={cur.url} alt="" />)
            // No customer photo to show yet: the kind of work's own photo in its real colours, never words on a green wash (BRAND.md 4).
            : (() => { const kind = tradePhoto(o.category ?? "", (o.category ?? "").toLowerCase()); return kind ? <img className="jd-kindpic" src={kind} alt="" /> : <div className="jd-nopic"><img src="/mascot.png" alt="" /></div>; })()}
          <button className="back" onClick={onBack} aria-label="Back">{Icon.back("#101828")}</button>
          {items.length > 1 && <span className="count">{idx + 1} / {items.length}</span>}
        </div>
        {!cur && o.photo_count > 0 && loaded && <p className="jd-nopic-note">{Icon.lock("var(--emerald)")}{o.photo_count === 1 ? "The customer's photo shows" : `The customer's ${o.photo_count} photos show`} once you can take this job.</p>}
        {items.length > 1 && (
          <div className="thumbs-row">
            {items.map((it, i) => (
              <button key={it.url} className={i === idx ? "on" : ""} onClick={() => setIdx(i)} aria-label={it.kind === "video" ? "Play video" : `Photo ${i + 1}`}>
                {it.kind === "video"
                  ? <span className="ph-2" style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", gap: 6, color: "#fff", fontSize: 13, fontWeight: 500 }}><svg width="14" height="14" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>Video</span>
                  : <img src={it.url} alt="" />}
              </button>
            ))}
          </div>
        )}
        <div style={{ background: "var(--card)", padding: "20px 20px 0" }}>
          {/* What the customer chose, how many have replied, and how long replies stay open. */}
          {(o.priority === "best" || o.women_only) && <div className="of-tags">
            {o.priority === "best" && <span className="pq-tag q">{Icon.star("#fff", true)}{LEVEL_NAME.best}</span>}
            {o.women_only && <span className="pq-tag">Women only</span>}
          </div>}
          {/* The job and what it pays, side by side, straight under the photos. */}
          <div className="of-title"><h1>{o.job_name}</h1>{o.trade ? <span className="em">Quote</span> : (() => { const [p, w] = pricePair({ price_cents: o.earn_cents, price_unit: o.price_unit, unit_price_cents: o.unit_price_cents }); return <span className="em">{p}{w && <small className="pu">{w}</small>}</span>; })()}</div>
          {o.trade && <span className="t15 light muted" style={{ display: "block", marginTop: 6 }}>This is a licensed job. Businesses send the customer a quote.</span>}
          {!o.trade && o.price_unit && o.price_unit !== "fixed" && <span className="t15 w5" style={{ display: "block", marginTop: 6 }}>{priceAbout({ price_cents: o.earn_cents, price_unit: o.price_unit, unit_price_cents: o.unit_price_cents, unit_qty: o.unit_qty })}</span>}
          {!o.trade && <span className="t15 light muted" style={{ display: "block", marginTop: 6 }}>
            {o.pay_method === "cash" ? "The customer pays you in cash when the job is done."
              : o.pay_method === "bank" ? "The customer pays you by bank transfer when the job is done."
              : pilot ? "The customer pays you directly when the job is done." : "You're paid to your bank once the customer confirms the job is done."}
            {/* The Mahi Man fee, the same rule as the invoice: a share of the job price, capped. Premium keeps it all. */}
            {premium(trade) ? " On Premium, you keep all of it." : trade?.prices ? ` Mahi Man's fee is ${money(winFee(o.earn_cents, trade.prices))} if you're selected.` : ""}</span>}
        </div>
        <div className="stat3">
          <span><b>{o.distance_km != null ? `${o.distance_km} km` : o.suburb}</b><span>{o.distance_km != null ? o.suburb : "suburb"}</span></span>
          {/* How long replies stay open, or Full once the cap is reached. */}
          {o.can_reply === false && !full
            ? <span><b>Closed</b><span>to replies</span></span>
            : <span><b>{full ? `${cap} of ${cap}` : left ?? `${inNow} of ${cap}`}</b><span>{full ? "replied" : left ? (endsAnotherDay(o.closes_at, now) ? "replies close" : "left to reply") : "replied"}</span></span>}
          <span><b>{o.asap ? "Now" : new Date(o.start_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</b><span>{o.asap ? "start" : new Date(o.start_at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric" })}</span></span>
        </div>
        <div className="poster">
          <Tile name={o.customer_name} photo={o.customer_photo} />
          <span className="t">
            <span className="row" style={{ gap: 8 }}>
              <span style={{ fontSize: 18, fontWeight: 500 }}>{o.customer_name}</span>
              {o.customer_verified ? <span className="badge-ver">{Icon.shieldTick("var(--emerald)")}ID verified</span> : <span className="badge-unver">Not verified</span>}
            </span>
            {/* Is this a serious customer: one plain line, worked out from what they've done, never typed in. */}
            <span className="small light muted">{customerLine(o, since)}</span>
            {o.customer_scores?.reviewed ? <span className="small em">{recLine(o.customer_scores, "workers")}</span> : null}
          </span>
        </div>
        {o.customer_scores?.reviewed ? <div style={{ background: "var(--card)", padding: "0 20px 4px" }}><ScoreStrip scores={o.customer_scores} worker={false} /></div> : null}
        <div className="stack" style={{ background: "var(--card)", padding: "20px 20px 24px", gap: 22 }}>
          <div className="stack" style={{ gap: 8 }}>
            <h3 className="sh" style={{ margin: 0 }}>What they want done</h3>
            <p className="light" style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>{o.details}</p>
            {(o.size || o.access || o.gear) && <div className="cp2-facts">
              {o.size && <span>{Icon.layers("var(--emerald)")}{o.size}</span>}
              {o.access && <span>{Icon.home("var(--emerald)")}{o.access}</span>}
              {o.gear && <span>{Icon.spark("var(--emerald)")}Bring your own tools</span>}
            </div>}
          </div>
          {skills.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              <h3 className="sh" style={{ margin: 0 }}>Skills needed</h3>
              <p className="light" style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>{skills.map((k) => k.name).join(", ")}</p>
            </div>
          )}
          {(o.included.length > 0 || o.excluded.length > 0) && (
            <div className="stack" style={{ gap: 8 }}>
              {o.included.length > 0 && <h3 className="sh" style={{ margin: "0 0 2px" }}>Included</h3>}
              {o.included.length > 0 && <div className="ticks">{o.included.map((x) => <span key={x} style={{ fontSize: 15 }}>{Icon.tick("var(--emerald)", 20)}{x}</span>)}</div>}
              {o.excluded.length > 0 && <div className="ticks no"><h3 className="sh">Not included</h3>{o.excluded.map((x) => <span key={x}>{Icon.cross("var(--faint)")}{x}</span>)}</div>}
            </div>
          )}
          {!o.trade && o.asap && mins && (
            <div className="row between" style={{ gap: 12 }}>
              <span className="stack" style={{ gap: 2 }}>
                <span className="t14 light muted">You can be there by</span>
                <span className="t17 w5">{at(mins)} <span className="light muted" style={{ fontSize: 15 }}>in {mins} min</span></span>
              </span>
              <button className="btn stone small" onClick={() => setEta(true)}>Change</button>
            </div>
          )}
          {!o.trade && <p className="small light muted" style={{ margin: 0, lineHeight: 1.45 }}>{callName(o)} sees your profile, your scores and your arrival time, then chooses who they want. You stay available for 15 minutes. You'll see the street address once you're chosen.</p>}
          <button className="btn stone small" style={{ alignSelf: "flex-start" }} onClick={() => setReport(true)}>{Icon.flag()} Report this job</button>
        </div>
      </div>
      <div className="bottombar of-bar">
        {o.can_reply === false && o.cant_reason && <span className="of-cant">{o.cant_reason}</span>}
        <div className="of-btns">
          <button className="btn stone" onClick={onPass}>{Icon.cancel("currentColor")}Not for me</button>
          {o.trade ? <button className="btn primary" disabled={full || o.can_reply === false} onClick={() => (isBizApp ? go("/work/trade") : void openBizApp())}>{full ? "Full" : o.can_reply === false ? "Closed" : isBizApp ? "Quote on this job" : "Open Mahi Man for Business"}</button> :
          <button className="btn primary" disabled={busy || full || o.can_reply === false} onClick={offer}>{busy ? "Sending…" : full ? "Full" : o.can_reply === false ? "Closed" : <>{Icon.tick("#fff", 20)}I'm available</>}</button>}
        </div>
      </div>
      {eta && <SearchPicker title="When can you be there?" value={mins ? [mins] : []} options={[10, 15, 20, 30, 45, 60, 90].map((n) => ({ id: n, label: `In ${n} minutes`, hint: at(n) }))}
        onChange={(v) => setMins(Number(v[0]))} onClose={() => setEta(false)} />}
      {report && <ReportScreen name={o.customer_name} userId={o.customer_id} jobId={o.id} onBack={() => setReport(false)} onDone={() => { setReport(false); onGone(); }} />}
    </div>
  );
}

// After saying "I'm available": the 15 minute countdown while the customer chooses.
// Whether a job you said you're available for starts now: my_offers doesn't say, so it's kept from the job list.
const asapJobs = new Map<string, boolean>();
const rememberAsap = (id: string, asap: boolean) => { asapJobs.set(id, asap); };
const asapOf = (id: string) => asapJobs.get(id);

function WaitingScreen({ o, asap, onWithdraw, onClose }: { o: MyOffer; asap?: boolean; onWithdraw: () => void; onClose: () => void }) {
  const now = useNow(1000);
  const left = Math.max(0, new Date(o.expires_at).getTime() - now);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  useEffect(() => { if (left <= 0) onClose(); }, [left, onClose]);
  const [pic, setPic] = useState<string | null>(null);
  useEffect(() => { if (o.cover_path) mediaUrls([o.cover_path]).then((u) => setPic(u[o.cover_path!] ?? null)).catch(() => {}); }, [o.cover_path]);
  if (o.status !== "pending") return <QuoteClosed o={o} words={closedWords(o, 1)} onClose={onClose} />;
  return (
    <div className="screen" role="dialog" aria-label="Waiting to be chosen" style={{ background: "var(--card)" }}>
      <section className="hero cp-hero" style={{ paddingBottom: 26 }}>
        <div className="hero-top cp-top">
          <button className="brand" onClick={onClose}><Logo /> Mahi Man</button>
          <span className="jn">{o.title}, {money(o.pay_cents)}</span>
        </div>
        <span className="label" style={{ marginTop: 18 }}>Waiting for {o.customer_name} to choose</span>
        <span className="big lime" style={{ fontVariantNumeric: "tabular-nums" }}>{mm}:{String(ss).padStart(2, "0")}</span>
        <span className="sub" style={{ marginTop: 6 }}>You stay available until the timer reaches zero.</span>
      </section>
      {/* Your reply: the job itself, with its photo. Then what happens next as two numbered steps, not a paragraph (BRAND.md 4). */}
      <div className="cp-sec">
        <h2 className="sh cp-title">Your reply</h2>
        <div className="wt-job">
          <span className={pic ? "wt-pic" : "wt-pic ph-0"} style={pic ? { backgroundImage: `url("${pic}")` } : undefined} aria-hidden="true" />
          <span className="wt-t"><b>{o.title}</b><small>{asap && o.eta_minutes ? `You can be there in ${o.eta_minutes} minutes` : "You're available"}</small></span>
          <b className="wt-p">{money(o.pay_cents)}</b>
        </div>
      </div>
      <div className="cp-sec">
        <h2 className="sh cp-title">What happens next</h2>
        <ol className="wt-steps">
          <li><i>1</i><span><b>{o.customer_name} chooses</b><small>If it's you, the job and your chat open straight away.</small></span></li>
          <li><i>2</i><span><b>Not chosen?</b><small>If they pick someone else, or time runs out, you're free for the next job.</small></span></li>
        </ol>
      </div>
      <div style={{ flex: 1 }} />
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
  const when = (j: (typeof jobs)[number]) => j.asap ? "Now" : new Date(j.start_at).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" });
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
