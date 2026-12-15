import { useCallback, useEffect, useState } from "react";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { mediaUrls, rpc, avatarUrl } from "../lib/supabase";
import { AuthScreen } from "../ui/Auth";
import { TabBar } from "../ui/TabBar";
import { MessagesPage } from "../ui/Messages";
import { Loading } from "../ui/kit";
import { Door, P, ln } from "../ui/ProfileV5";
import { availableJobs, type MyOffer, type Offer } from "../worker/Work";
import { TradeFeed, TradeJob, TradeJoin, TradePlan, TradeQuotes, TradeWaiting, PayFees, feesBlocked, joined, useTrade, type TradeStatus } from "../worker/Trade";
import { TradeSetup, AreasStep } from "../worker/TradeSetup";
import { BusinessPage } from "../worker/BusinessPage";
import { Credentials } from "../worker/Skills";
import { TopApply } from "../worker/TopTradie";
import { DEMO_COVERS, DEMO_JOBS, DEMO_QUOTES, demoOn } from "./demo";

// A map pin, drawn like the Profile icons.
const PIN = <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>;

/* Mahi Man for Business: the app for tradies, sole traders and companies (docs/two-apps.md).
   Same accounts and backend as Mahi Man. Every screen here is an existing tradie screen; this file only puts them
   under the business app's own menu: Leads, Quotes, Messages, Profile, Billing. */

// Leads and quotes, kept fresh while the app is open (the same calls the tradie side of Mahi Man used).
function useTradeWork(on: boolean) {
  const [jobs, setJobs] = useState<Offer[]>([]);
  const [mine, setMine] = useState<MyOffer[]>([]);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const poll = useCallback(async () => {
    if (demoOn) { setJobs(DEMO_JOBS); setMine(DEMO_QUOTES); setCovers(DEMO_COVERS); setLoaded(true); return; }
    try {
      const [list, my, lk] = await Promise.all([availableJobs(), rpc<MyOffer[]>("my_offers"), rpc<Offer[]>("locked_best_jobs").catch(() => [] as Offer[])]);
      setJobs([...list.filter((o) => o.trade), ...(lk ?? []).map((o) => ({ ...o, trade: true, locked: true }))]);
      setMine((my ?? []).filter((m) => m.trade));
      const need = [...list.map((o) => o.cover_path), ...(my ?? []).map((m) => m.cover_path), ...(lk ?? []).map((o) => o.cover_path)].filter((p): p is string => !!p);
      if (need.length) { const urls = await mediaUrls(need); setCovers((c) => ({ ...c, ...urls })); }
    } catch { /* keep the last list */ } finally { setLoaded(true); }
  }, []);
  useEffect(() => {
    if (!on) return;
    poll();
    const t = window.setInterval(poll, 8000);
    return () => window.clearInterval(t);
  }, [on, poll]);
  return { jobs, mine, covers, loaded, poll };
}

export function BizApp({ path }: { path: string }) {
  const { session, profile, ready } = useSession();
  const { trade, reload } = useTrade();
  const [setup, setSetup] = useState(false);
  const [choosePlan, setChoosePlan] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const set = !!trade && joined(trade);
  const work = useTradeWork(!!session && set);

  if (!ready) return null;
  if (!session) return signIn
    ? <div className="app biz-app"><AuthScreen title="Sign in or sign up" reason="Already use Mahi Man? Use the same email and everything carries over." quick="customer" onDone={() => go("/leads", true)} onBack={() => setSignIn(false)} /></div>
    : <div className="app biz-app"><Front onStart={() => setSignIn(true)} /></div>;
  if (!profile || !trade) return <div className="app biz-app"><Loading /></div>;

  // Not set up yet (a casual worker, a customer, or someone new): one clear way in, never a dead end.
  if (setup) return <div className="app biz-app"><TradeSetup onBack={() => setSetup(false)} onDone={() => { setSetup(false); reload(); setChoosePlan(true); }} /></div>;
  if (choosePlan) return <div className="app biz-app"><TradeJoin trade={trade} onBack={() => setChoosePlan(false)} onJoined={() => { setChoosePlan(false); reload(); go("/leads", true); }} /></div>;
  // Dev server only: ?welcome shows the not-set-up page to someone who is set up, for checking the design.
  const preview = import.meta.env.DEV && new URLSearchParams(location.search).has("welcome");
  if (!set || preview) return <div className="app biz-app"><Welcome onStart={() => setSetup(true)} name={profile.first_name ?? ""} /></div>;

  if (path === "/messages" || path.startsWith("/messages/")) return <MessagesPage jobId={path.split("/")[2]} thread={path.split("/")[3]} />;
  if (path === "/quotes") return <QuotesTab mine={work.mine} covers={work.covers} onChanged={work.poll} />;
  if (path === "/profile") return <ProfileTab trade={trade} onChanged={reload} />;
  if (path === "/billing") return <BillingTab trade={trade} onChanged={reload} />;
  return <LeadsTab trade={trade} work={work} onChanged={reload} />;
}

// The front door, signed out: what the app is for, and one way in.
function Front({ onStart }: { onStart: () => void }) {
  return (
    <div className="biz-front">
      <div className="bf-ph" />
      <div className="bf-tx">
        <img className="mark" src="/mascot.png" alt="" />
        <small>Mahi Man for Business</small>
        <h1>Win more jobs from your phone.</h1>
        <p>Leads near you, quick quotes, and every customer in one place.</p>
        <button className="btn primary block" onClick={onStart}>Sign in or sign up</button>
      </div>
    </div>
  );
}

function Welcome({ name, onStart }: { name: string; onStart: () => void }) {
  return (
    <div className="biz-welcome">
      <img className="mark" src="/mascot.png" alt="" />
      <h1>{name ? `Welcome, ${name}` : "Welcome"}</h1>
      <p>Set up your business profile to start getting leads. Anything you've already given Mahi Man is filled in for you.</p>
      <ul>
        <li>{ln(P.iWork, 22)}<span>How you trade, your ABN and details</span></li>
        <li>{ln(P.iProof, 22)}<span>Your trades, licences and insurance</span></li>
        <li>{ln(PIN, 22)}<span>Where you work</span></li>
      </ul>
      <button className="btn primary block" onClick={onStart}>Set up your business profile</button>
    </div>
  );
}

function LeadsTab({ trade, work, onChanged }: { trade: TradeStatus; work: ReturnType<typeof useTradeWork>; onChanged: () => void }) {
  const [open, setOpen] = useState<Offer | null>(null);
  const [fees, setFees] = useState(false);
  const blocked = feesBlocked(trade);
  return (
    <div className="app biz-app">
      <TradeFeed tab trade={trade} jobs={work.jobs} covers={work.covers} onBack={() => {}} ready={{ onChanged, onAbn: () => go("/profile?p=details"), onCreds: () => go("/profile?p=licences") }} onOpen={(o) => (blocked ? setFees(true) : setOpen(o))} onPay={() => setFees(true)} />
      {open && <TradeJob o={open} trade={trade} onBack={() => setOpen(null)} onSent={() => { setOpen(null); onChanged(); work.poll(); go("/quotes", true); }}
        onGone={() => { setOpen(null); work.poll(); }} onCreds={() => go("/profile?p=licences")} onOwing={() => { setOpen(null); setFees(true); }} />}
      {fees && <PayFees trade={trade} onBack={() => setFees(false)} onChanged={() => { setFees(false); onChanged(); }} />}
      <TabBar on="leads" />
    </div>
  );
}

function QuotesTab({ mine, covers, onChanged }: { mine: MyOffer[]; covers: Record<string, string>; onChanged: () => void }) {
  const [waiting, setWaiting] = useState<string | null>(null);
  const m = waiting ? mine.find((x) => x.job_id === waiting) : null;
  return (
    <div className="app biz-app">
      <section className="step-hero biz-h"><h1>Quotes</h1></section>
      {mine.length ? <TradeQuotes quotes={mine} covers={covers} onOpen={setWaiting} />
        : <p className="biz-empty">No quotes yet. When you send one from Leads, it shows here with the time the customer has to choose.</p>}
      {m && <TradeWaiting o={m} onWithdraw={async () => { await rpc("withdraw_offer", { p_job: m.job_id }); setWaiting(null); onChanged(); }} onClose={() => setWaiting(null)} />}
      <TabBar on="quotes" />
    </div>
  );
}

type ProfileSub = null | "details" | "page" | "areas" | "licences" | "level";
function ProfileTab({ trade, onChanged }: { trade: TradeStatus; onChanged: () => void }) {
  const { profile } = useSession();
  const [sub, setSub] = useState<ProfileSub>(() => (new URLSearchParams(location.search).get("p") as ProfileSub) ?? null);
  const [areas, setAreas] = useState<Parameters<typeof AreasStep>[0]["areas"] | null>(null);
  useEffect(() => { rpc<typeof areas>("my_areas").then(setAreas).catch(() => {}); }, [sub]);
  const pic = avatarUrl(profile?.photo_path ?? null);
  const close = () => { setSub(null); onChanged(); history.replaceState(null, "", "/profile"); };
  if (sub === "details") return <div className="app biz-app"><TradeSetup onBack={close} onDone={close} /></div>;
  if (sub === "page") return <div className="app biz-app"><BusinessPage onBack={close} onPhotos={() => go("/profile?p=page")} /></div>;
  if (sub === "licences") return <div className="app biz-app"><Credentials onBack={close} /></div>;
  if (sub === "level") return <div className="app biz-app"><TopApply onBack={close} /></div>;
  if (sub === "areas" && areas) return <div className="app biz-app"><AreasStep areas={areas} onBack={close} onSaved={close} /></div>;
  return (
    <div className="app biz-app">
      <section className="biz-me">
        <span className="ph" style={pic ? { backgroundImage: `url(${pic})` } : undefined}>{!pic && (trade.business_name ?? "?").slice(0, 1)}</span>
        <span className="t"><b>{trade.business_name ?? "Your business"}</b><small>{profile?.first_name} {profile?.last_name}</small></span>
      </section>
      <div className="p5"><div className="p5-doors p5-rows">
        <Door icon={P.iWork} name="Business details" line={trade.abn ? "ABN checked" : "Add your ABN"} tone={trade.abn ? undefined : "red"} onClick={() => setSub("details")} />
        <Door icon={P.iPage} name="Your business page" line="Video, logo and photos customers see" onClick={() => setSub("page")} />
        <Door icon={P.iProof} name="Licences and insurance" line={trade.insured ? "Insurance added" : "Add your insurance"} tone={trade.insured ? undefined : "red"} onClick={() => setSub("licences")} />
        <Door icon={PIN} name="Where you work" line="Your suburbs and how far you travel" onClick={() => setSub("areas")} />
        <Door icon={P.iLevel} name="Your level" line="Best quality jobs" onClick={() => setSub("level")} />
        <Door icon={P.iHelp} name="Help" line="We reply within hours" onClick={() => go("/support")} />
      </div></div>
      <TabBar on="you" />
    </div>
  );
}

function BillingTab({ trade, onChanged }: { trade: TradeStatus; onChanged: () => void }) {
  const [open, setOpen] = useState<null | "plan" | "fees" | "premium">(null);
  const owed = trade.owed.reduce((a, x) => a + x.amount_cents, 0);
  const money = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return (
    <div className="app biz-app">
      <section className="step-hero biz-h"><h1>Billing</h1></section>
      <section className="biz-due">
        <small>To pay now</small>
        <b>{money(owed)}</b>
        <span>{owed ? `${trade.owed.length} invoice${trade.owed.length === 1 ? "" : "s"}, by bank transfer` : "Nothing owing"}</span>
        {owed > 0 && <button className="btn primary block" onClick={() => setOpen("fees")}>Pay by bank transfer</button>}
      </section>
      <div className="p5"><div className="p5-doors p5-rows">
        <Door icon={P.iWallet} name="How you pay" line={trade.plan?.premium ? "Premium" : "Pay per job"} onClick={() => setOpen("plan")} />
        {!trade.plan?.premium && <Door icon={P.iLevel} name="Premium" line="No fee on the jobs you win" onClick={() => setOpen("premium")} />}
        <Door icon={P.iWork} name="This month" line={`${trade.won_this_month} job${trade.won_this_month === 1 ? "" : "s"} won`} onClick={() => setOpen("plan")} />
      </div></div>
      {open === "plan" && <TradePlan trade={trade} onBack={() => setOpen(null)} onChanged={onChanged} onUpgrade={() => setOpen("premium")} />}
      {open === "fees" && <PayFees trade={trade} onBack={() => setOpen(null)} onChanged={() => { setOpen(null); onChanged(); }} />}
      {open === "premium" && <TradeJoin trade={trade} joining={false} onBack={() => setOpen(null)} onJoined={() => { setOpen(null); onChanged(); }} />}
      <TabBar on="billing" />
    </div>
  );
}
