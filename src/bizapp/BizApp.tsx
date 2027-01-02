import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { mediaUrls, rpc, avatarUrl, sb, confirmWrite } from "../lib/supabase";
import { shrinkImage } from "../lib/format";
import { AuthScreen, PasswordPage } from "../ui/Auth";
import { TabBar, setBizLeads } from "../ui/TabBar";
import { MessagesPage } from "../ui/Messages";
import { Empty, Loading, sure, useToast } from "../ui/kit";
import { DeleteAccount } from "../ui/Settings";
import { signOut } from "../lib/push";
import { errText } from "../lib/supabase";
import { Door, P, ln } from "../ui/ProfileV5";
import { availableJobs, type MyOffer, type Offer } from "../worker/Work";
import { PremiumCard, TradeFeed, TradeJob, TradeJoin, TradePlan, TradeQuotes, TradeWaiting, PayFees, feesBlocked, freeRun, joined, pmIcon, premium, useTrade, type TradeStatus } from "../worker/Trade";
// Thin emerald line icons for the free-leads strip (bare, no shapes behind).
const lnSvg = (d: ReactNode) => <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#0b6b4f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const lnIcon = {
  lead: lnSvg(<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" />),
  card: lnSvg(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M3 10h18M3 3l18 18" /></>),
  paid: lnSvg(<><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12.2l2.4 2.4 4.6-5" /></>),
};
import { TradeSetup, AreasStep } from "../worker/TradeSetup";
import { BusinessPage } from "../worker/BusinessPage";
import { Credentials } from "../worker/Skills";
import { TopApply } from "../worker/TopTradie";
import { Band, BizHero } from "./parts";
import { CreditPage, dollars, useTradeCredit } from "./Credit";
import { sellsBusiness } from "../ui/BusinessAccount";
import { BizHelp, REPLY_TIME } from "./BizHelp";
import { CustomerPage, CustomersTab, GotLead, useLeadMode, useMyLeads, type LeadJob } from "./Lead";
import type { LeadContact } from "../worker/Trade";

// An invoice, drawn like the Profile icons.
const DOC = <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h4" /></>;
// A map pin, drawn like the Profile icons.
const BIN = <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>;
const LOCK = <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>;
const FACE = <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>;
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
  const known = useRef(new Map<string, number>());
  const poll = useCallback(async () => {
    // Sample leads for the dev server only (?demo=1); store builds never load this file.
    if (import.meta.env.DEV) {
      const d = await import("./demo");
      if (d.demoOn) { setJobs(d.demoFresh()); setMine(d.DEMO_QUOTES); setCovers(d.DEMO_COVERS); setLoaded(true); return; }
    }
    try {
      const [list, my, lk] = await Promise.all([availableJobs(), rpc<MyOffer[]>("my_offers"), rpc<Offer[]>("locked_best_jobs").catch(() => [] as Offer[])]);
      setJobs([...list.filter((o) => o.trade), ...(lk ?? []).map((o) => ({ ...o, trade: true, locked: true }))]);
      setMine((my ?? []).filter((m) => m.trade));
      const need = [...list.map((o) => o.cover_path), ...(my ?? []).map((m) => m.cover_path), ...(lk ?? []).map((o) => o.cover_path)].filter((p): p is string => !!p);
      // Only photos not seen yet: new links for the same photos every 8 seconds made every picture reload and flash.
      // A photo link lasts an hour, so it is fetched again after 50 minutes.
      const fresh = [...new Set(need)].filter((p) => Date.now() - (known.current.get(p) ?? 0) > 50 * 6e4);
      if (fresh.length) { fresh.forEach((p) => known.current.set(p, Date.now())); const urls = await mediaUrls(fresh); setCovers((c) => ({ ...c, ...urls })); }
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
  const { trade, reload } = useTrade(session?.user.id);
  const [setup, setSetup] = useState(false);
  const [choosePlan, setChoosePlan] = useState(false);
  // Signed out: the front screen, or its Create account or Sign in screen.
  const [signIn, setSignIn] = useState<null | "in" | "up">(null);
  // Grant (admin) skips the business setup and sees every trade job (30 Dec).
  const admin = !!profile?.is_admin;
  const set = !!trade && (joined(trade) || admin);
  const work = useTradeWork(!!session && set);
  const leadMode = !!useLeadMode();
  setBizLeads(leadMode);
  const my = useMyLeads(!!session && set && leadMode);

  if (!ready) return null;
  // The sign-in screen stays up until it says it's done, even once the emailed code has signed them in: closing it the
  // moment the code worked skipped "Set a password", so a new account had no password to sign back in with (17 Dec).
  if (signIn) return <div className="app biz-app"><AuthScreen key={signIn} start={signIn} title="Sign in" reason="Already use Mahi Man? Use the same email and password." quick="customer" askProfile={false}
    onDone={() => { setSignIn(null); go("/leads", true); }} onBack={() => setSignIn(null)} /></div>;
  if (!session) return <div className="app biz-app"><Front onStart={setSignIn} /></div>;
  if (!profile || !trade) return <div className="app biz-app"><Loading /></div>;

  // Not set up yet (a casual worker, a customer, or someone new): one clear way in, never a dead end.
  if (setup) return <div className="app biz-app"><TradeSetup onBack={() => setSetup(false)} onDone={() => { setSetup(false); reload(); setChoosePlan(true); }} /></div>;
  // iPhone (Apple 3.1.3(c)): no Premium price or plan choice. They join on pay per lead and go straight to Leads.
  if (choosePlan && !sellsBusiness) return <div className="app biz-app"><JoinStandard onDone={() => { setChoosePlan(false); reload(); go("/leads", true); }} /></div>;
  if (choosePlan) return <div className="app biz-app"><TradeJoin trade={trade} onBack={() => setChoosePlan(false)} onJoined={() => { setChoosePlan(false); reload(); go("/leads", true); }} /></div>;
  // Dev server only: ?welcome shows the not-set-up page to someone who is set up, for checking the design.
  const preview = import.meta.env.DEV && new URLSearchParams(location.search).has("welcome");
  // Not set up yet: they're in their account straight after Create account. The menu works (Profile has Delete account
  // and the business setup), and every other tab opens on Complete your business setup, which they can do now or later.
  if (!set && path === "/profile") return <ProfileTab trade={trade} onChanged={reload} />;
  if (!set || preview) return <div className="app biz-app"><Welcome onStart={() => setSetup(true)} name={profile.first_name ?? ""} /><TabBar on={path === "/quotes" ? "quotes" : path.startsWith("/messages") ? "messages" : path === "/billing" || path === "/credit" ? "billing" : "leads"} /></div>;

  if (path === "/messages" || path.startsWith("/messages/")) return <MessagesPage jobId={path.split("/")[2]} thread={path.split("/")[3]} />;
  if (path === "/quotes" && leadMode) return <CustomersRoute my={my} />;
  if (path === "/quotes") return <QuotesTab mine={work.mine} covers={work.covers} onChanged={work.poll} />;
  if (path === "/profile") return <ProfileTab trade={trade} onChanged={reload} />;
  if (path === "/billing" || path === "/credit") return <BillingTab trade={trade} onChanged={reload} credit={path === "/credit"} />;
  return <LeadsTab trade={trade} work={work} onChanged={reload} leadMode={leadMode} onGot={my.reload} />;
}

// Joins on pay per lead with no plan choice (the iPhone app never shows Premium's price).
function JoinStandard({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  useEffect(() => {
    rpc("trade_join", { p_plan: "standard", p_billing: "year", p_business: null })
      .catch((e) => toast(errText(e, "We couldn't finish your setup. Try again from Profile."), "err"))
      .finally(onDone);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Loading />;
}

// The front door, signed out: what the app is for, and one way in.
function Front({ onStart }: { onStart: (m: "in" | "up") => void }) {
  return (
    <div className="biz-front">
      <div className="bf-ph" />
      <div className="bf-tx">
        <img className="mark" src="/mascot.png" alt="" />
        <small>Mahi Man for Business</small>
        <h1>Get Work On Demand</h1>
        <p>For sole traders and businesses.</p>
        <button className="btn primary block" onClick={() => onStart("up")}>Create account</button>
        <button className="btn bf-in block" onClick={() => onStart("in")}>Sign in</button>
      </div>
    </div>
  );
}

function Welcome({ name, onStart }: { name: string; onStart: () => void }) {
  const steps: [ReactNode, string, string][] = [
    [P.iWork, "Your business", "How you trade, ABN and contact details"],
    [P.iProof, "Your trades", "What you do, with your licences and insurance"],
    [PIN, "Where you work", "The regions you work in"],
  ];
  return (
    <div className="biz-welcome">
      <section className="bw-top">
        <span className="bw-ph" aria-hidden="true" />
        <img className="mark" src="/mascot.png" alt="" />
        <small>Mahi Man for Business</small>
        <h1>{name ? `Welcome, ${name}` : "Welcome"}</h1>
        <p>Complete your business setup to start getting leads. Do it now or later from Profile.</p>
      </section>
      <Band tone="lime">
        <ol className="bw-steps">
          {steps.map(([icon, b, line], i) => (
            <li key={b}><span className="n">{i + 1}</span><span className="i">{ln(icon, 22)}</span><span className="t"><b>{b}</b><small>{line}</small></span></li>
          ))}
        </ol>
        <p className="bw-note">{ln(P.iUser, 18)}Anything you've already given Mahi Man is filled in.</p>
      </Band>
      <div className="bw-go"><button className="btn primary block" onClick={onStart}>Complete your business setup</button></div>
    </div>
  );
}

function LeadsTab({ trade: real, work: w, onChanged, leadMode, onGot }: { trade: TradeStatus; work: ReturnType<typeof useTradeWork>; onChanged: () => void; leadMode: boolean; onGot: () => void }) {
  // Dev server only: ?prem shows the leads as a Premium member sees them (free, no credit), for checking the screens.
  const asPrem = import.meta.env.DEV && new URLSearchParams(location.search).has("prem");
  const tr: TradeStatus = asPrem ? { ...real, plan: { plan: "premium", status: "active", billing: "year", renews_at: null, ...(real.plan ?? {}), premium: true } } : real;
  const work = asPrem ? { ...w, jobs: w.jobs.map((j) => ({ ...j, full_cents: j.lead_cents || 5000, lead_cents: 0, premium_only: false })) } : w;
  const trade = tr;
  const admin = !!useSession().profile?.is_admin;
  const [open, setOpen] = useState<Offer | null>(null);
  // A lead just got: straight to the customer's details.
  const [got, setGot] = useState<{ job: LeadJob; c: LeadContact; pic?: string; was?: number; km?: number | null } | null>(null);
  const demoGet = import.meta.env.DEV && open?.id.startsWith("demo-") ? async (id: string) => (await import("./demo")).demoGetLead(id) : undefined;
  const gotLead = (o: Offer, c0: LeadContact) => {
    const c = asPrem ? { ...c0, cents: 0 } : c0;
    const was = o.full_cents ?? 0;
    setOpen(null); work.poll(); onGot();
    setGot({ c, was, km: o.distance_km ?? null, pic: o.cover_path ? work.covers[o.cover_path] : undefined, job: { id: o.id, title: o.job_name, details: o.details ?? null, customer: c.name, suburb: o.suburb ?? null, postcode: c.postcode,
      got_at: c.got_at, cents: c.cents, status: "searching", asap: !!o.asap, start_at: o.start_at ?? null, band: o.band ?? null, types: o.types ?? [], photos: o.cover_path ? [o.cover_path] : [], won: false } });
  };
  const [fees, setFees] = useState(false);
  const [topUp, setTopUp] = useState<number | null>(null);
  const [prem, setPrem] = useState(false);
  const blocked = feesBlocked(trade);
  return (
    <div className="app biz-app">
      <TradeFeed tab noSetup={admin} leads={leadMode} hero={<BizHero label="Leads" />} trade={trade} jobs={work.jobs} covers={work.covers} onBack={() => {}} ready={{ onChanged, onAbn: () => go("/profile?p=details"), onCreds: () => go("/profile?p=licences") }} onOpen={(o) => (blocked ? setFees(true) : setOpen(o))} onPay={() => setFees(true)} />
      {open && <TradeJob o={open} trade={trade} onBack={() => setOpen(null)} onSent={() => { setOpen(null); onChanged(); work.poll(); go("/quotes", true); }}
        onGone={() => { setOpen(null); work.poll(); }} onCreds={() => go("/profile?p=licences")} onOwing={() => { setOpen(null); setFees(true); }}
        onTopUp={(need) => setTopUp(need)} onPremium={sellsBusiness ? () => setPrem(true) : undefined}
        onGot={leadMode ? (c) => gotLead(open, c) : undefined} getLead={demoGet} />}
      {got && <GotLead c={got.c} title={got.job.title} prem={premium(tr)} free={freeRun(tr)} was={got.was} biz={tr.business_name} km={got.km} until={tr.plan?.renews_at ?? null} onPremium={sellsBusiness ? () => { setGot(null); setPrem(true); } : undefined} onSee={() => { setGot(null); go(`/quotes?c=${got.job.id}`, true); }} onLeads={() => setGot(null)} />}
      {topUp != null && <CreditPage need={topUp} onBack={() => setTopUp(null)} />}
      {prem && sellsBusiness && <TradeJoin trade={trade} joining={false} onBack={() => setPrem(false)} onJoined={() => { setPrem(false); onChanged(); }} />}
      {fees && <PayFees trade={trade} onBack={() => setFees(false)} onChanged={() => { setFees(false); onChanged(); }} />}
      <TabBar on="leads" />
    </div>
  );
}

function CustomersRoute({ my }: { my: ReturnType<typeof useMyLeads> }) {
  const [open, setOpen] = useState<LeadJob | null>(null);
  // Arrived from You got the lead: open that customer as soon as the list has them.
  const want = useRef(new URLSearchParams(location.search).get("c"));
  useEffect(() => {
    if (!want.current || !my.leads) return;
    const j = my.leads.find((x) => x.id === want.current);
    if (j) { want.current = null; setOpen(j); history.replaceState(history.state, "", "/quotes"); }
  }, [my.leads]);
  return (
    <div className="app biz-app">
      <CustomersTab leads={my.leads} pics={my.pics} onOpen={setOpen} />
      {open && <CustomerPage job={open} pic={my.pics[open.photos[0]]} onBack={() => setOpen(null)} tab="quotes" />}
      <TabBar on="quotes" />
    </div>
  );
}

function QuotesTab({ mine, covers, onChanged }: { mine: MyOffer[]; covers: Record<string, string>; onChanged: () => void }) {
  const [waiting, setWaiting] = useState<string | null>(null);
  const m = waiting ? mine.find((x) => x.job_id === waiting) : null;
  const live = mine.filter((x) => x.status === "pending" && new Date(x.expires_at).getTime() > Date.now());
  return (
    <div className="app biz-app">
      <BizHero label="Quotes" photo="/work/tiling.jpg" figure={`${live.length} waiting`}
        line={live.length ? `Worth ${"$" + Math.round(live.reduce((a, x) => a + x.pay_cents, 0) / 100).toLocaleString("en-AU")} if they pick you` : "Customers choose within the time shown"} />
      {mine.length ? <Band tone="em" title="Your quotes" grow><TradeQuotes quotes={mine} covers={covers} onOpen={setWaiting} /></Band>
        : <Empty title="No quotes yet" line="Send one from Leads and it shows here."><button className="btn primary mm-empty-go" onClick={() => go("/leads", true)}>See leads</button></Empty>}
      {m && <TradeWaiting o={m} onWithdraw={async () => { await rpc("withdraw_offer", { p_job: m.job_id }); setWaiting(null); onChanged(); }} onClose={() => setWaiting(null)} />}
      <TabBar on="quotes" />
    </div>
  );
}

type ProfileSub = null | "details" | "page" | "areas" | "licences" | "level" | "password" | "delete" | "help";
function ProfileTab({ trade, onChanged }: { trade: TradeStatus; onChanged: () => void }) {
  const { profile, session, reload } = useSession();
  const faceIn = useRef<HTMLInputElement>(null);
  const [faceBusy, setFaceBusy] = useState(false);
  // Their face is what customers see on every quote and lead, so it's asked for here until it's added.
  const pickFace = async (f: File | undefined) => {
    if (!f || !session) return;
    setFaceBusy(true);
    try {
      const blob = await shrinkImage(f, 800);
      const path = `${session.user.id}/face-${Date.now()}.jpg`;
      const up = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      await confirmWrite(sb.from("profiles").update({ photo_path: path }).eq("id", session.user.id).select("id"));
      await reload(); toast("Photo added");
    } catch (e) { toast(errText(e, "We couldn't save your photo. Try again."), "err"); }
    setFaceBusy(false);
  };
  const [sub, setSub] = useState<ProfileSub>(() => (new URLSearchParams(location.search).get("p") as ProfileSub) ?? null);
  const [areas, setAreas] = useState<Parameters<typeof AreasStep>[0]["areas"] | null>(null);
  useEffect(() => { rpc<typeof areas>("my_areas").then(setAreas).catch(() => {}); }, [sub]);
  const pic = avatarUrl(profile?.photo_path ?? null);
  const toast = useToast();
  const [outBusy, setOutBusy] = useState(false);
  const close = () => { setSub(null); onChanged(); history.replaceState(null, "", "/profile"); };
  if (sub === "details") return <div className="app biz-app"><TradeSetup onBack={close} onDone={close} /></div>;
  if (sub === "page") return <div className="app biz-app"><BusinessPage onBack={close} onPhotos={() => go("/profile?p=page")} /></div>;
  if (sub === "licences") return <div className="app biz-app"><Credentials onBack={close} /></div>;
  if (sub === "level") return <div className="app biz-app"><TopApply onBack={close} /></div>;
  if (sub === "password") return <div className="app biz-app"><PasswordPage onBack={close} /></div>;
  if (sub === "help") return <div className="app biz-app"><BizHelp onBack={close} /></div>;
  if (sub === "delete") return <div className="app biz-app"><DeleteAccount onBack={close} /></div>;
  if (sub === "areas" && areas) return <div className="app biz-app"><AreasStep areas={areas} onBack={close} onSaved={close} /></div>;
  const lvl = trade.level ? { good: "Good", better: "Better", best: "Best" }[trade.level] : null;
  // What still stands between them and their first quote, in the order they'd fix it.
  const todo = [
    !trade.trades?.length && { name: "Pick your trades", sub: "details" as const },
    !trade.business_name?.trim() && { name: "Add your business name", sub: "details" as const },
    !trade.abn && { name: "Add your ABN", sub: "details" as const },
    !trade.insured && { name: "Add your insurance", sub: "licences" as const },
  ].filter(Boolean) as { name: string; sub: ProfileSub }[];
  const steps = 4;
  const done = steps - todo.length;
  return (
    <div className="app biz-app bpx">
      {/* Mahi Man's own hero (BRAND.md 4 and 5): the emerald hero gradient, their face in a lime ring, their figures on
          one light strip, and the one next step on the lime button. Sizes are BRAND.md 6 only. */}
      <section className="bpm">
        <h1>Profile</h1>
        <div className="bpm-card">
          <button className="bpm-me" onClick={() => setSub("page")} aria-label="See your business page">
            <span className="bpm-face" style={pic ? { backgroundImage: `url(${pic})` } : undefined}>{!pic && (trade.business_name ?? "?").slice(0, 1)}</span>
            <span className="bpm-name">
              <b>{trade.business_name ?? "Your business"}</b>
              <small>{trade.abn ? <>{ln(<path d="m5 12.5 4.5 4.5L19 7.5" />, 16, "#d2e34a")} ABN checked</> : areas?.base?.name ?? "New on Mahi Man"}</small>
            </span>
          </button>
          <div className="bpm-figs">
            <span><small>Jobs done</small><b>{trade.jobs_done ?? 0}</b></span>
            <span><small>Rating</small><b>{trade.stars ? `★ ${trade.stars.toFixed(1)}` : "New"}</b></span>
            <span><small>Level</small><b>{lvl ?? "New"}</b></span>
          </div>
          {todo.length > 0 ? <>
            <div className="bpm-prog">
              <span><b>{done} of {steps} done</b> before you can get leads</span>
              <span className="bpm-bar" aria-hidden="true"><i style={{ width: `${(done / steps) * 100}%` }} /></span>
            </div>
            <button className="btn bpm-btn" onClick={() => setSub(todo[0].sub)}>{todo[0].name}</button>
          </> : <button className="btn bpm-btn" onClick={() => setSub("page")}>See your business page</button>}
        </div>
      </section>

      {/* Settings: a bare icon, the name, its status, an arrow. */}
      <section className="bpx-sec bpx-set p5 bpm-sec">
        <h2>Your business</h2>
        <div className="p5-doors p5-rows">
          <Door icon={FACE} name="Your photo" line={faceBusy ? "Saving…" : pic ? "Customers see your face" : "Add a photo of your face"} tone={pic ? "ok" : "red"} onClick={() => faceIn.current?.click()} />
          <input ref={faceIn} type="file" accept="image/*" hidden onChange={(e) => { pickFace(e.target.files?.[0]); e.target.value = ""; }} />
          <Door icon={P.iPage} name="Your business page" line="What customers see when you quote" onClick={() => setSub("page")} />
          <Door icon={PIN} name="Where you work" line={areas?.base ? `${areas.base.name}, up to ${areas.radius_km} km${areas.extra.length ? `, plus ${areas.extra.length} more suburb${areas.extra.length === 1 ? "" : "s"}` : ""}` : "Add your suburb"} tone={areas && !areas.base ? "red" : undefined} onClick={() => setSub("areas")} />
          <Door icon={P.iWork} name="Business details" line={trade.abn ? "ABN checked" : "Add your ABN"} tone={trade.abn ? "ok" : "red"} onClick={() => setSub("details")} />
          <Door icon={P.iProof} name="Licences and insurance" line={trade.insured ? `Insured${trade.licences.length ? `, ${trade.licences.length} licence${trade.licences.length === 1 ? "" : "s"}` : ""}` : "Add your insurance"} tone={trade.insured ? "ok" : "red"} onClick={() => setSub("licences")} />
        </div>
      </section>
      <section className="bpx-sec bpx-set p5 bpm-sec">
        <h2>Your account</h2>
        <div className="p5-doors p5-rows">
          <Door icon={LOCK} name="Password" line="Sign in without waiting for a code" onClick={() => setSub("password")} />
          <Door icon={P.iHelp} name="Help" line={REPLY_TIME} onClick={() => setSub("help")} />
          <Door icon={BIN} name="Delete account" line="Remove your business for good" onClick={() => setSub("delete")} />
        </div>
        <div className="bpm-out"><button className="btn stone" disabled={outBusy} onClick={async () => {
          if (!(await sure({ title: "Sign out?", body: "You won't get new leads on this phone until you sign in again.", yes: "Yes, sign out", no: "Stay signed in", danger: false }))) return;
          setOutBusy(true);
          try { await signOut(); go("/", true); }
          catch (e) { toast(errText(e, "We couldn't sign you out. Try again."), "err"); setOutBusy(false); }
        }}>{outBusy ? "Signing out…" : "Sign out"}</button></div>
      </section>
      <TabBar on="you" />
    </div>
  );
}

function BillingTab({ trade, onChanged, credit: startCredit }: { trade: TradeStatus; onChanged: () => void; credit?: boolean }) {
  const [open, setOpen] = useState<null | "plan" | "fees" | "premium" | "credit">(startCredit ? "credit" : null);
  const { credit, reload: reloadCredit } = useTradeCredit(open !== "credit");
  const owed = trade.owed.reduce((a, x) => a + x.amount_cents, 0);
  const money = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const isPrem = premium(trade), free = freeRun(trade);
  // Live lead prices (Admin, lead_prices): "$20 for jobs under $500, $50 for jobs from $500 to $1,999".
  const [steps, setSteps] = useState<{ upto: number | null; cents: number }[] | null>(null);
  useEffect(() => { rpc<{ prices: { upto: number | null; cents: number }[] }>("my_leads").then((x) => setSteps(x.prices ?? [])).catch(() => {}); }, []);
  const over = credit?.premium_over ?? 99999;
  // Leads cost nothing (Admin lead_prices all $0): from the credit, or from the live prices while Credit is open.
  const lf = !!credit?.leads_free || (!!steps?.length && steps.every((x) => !x.cents));
  const tiers = (steps ?? []).filter((_s, i, a) => (i === 0 ? 0 : (a[i - 1].upto ?? 0) + 1) <= over);
  const tierText = tiers.map((s, i) => {
    const from = i === 0 ? 0 : (tiers[i - 1].upto ?? 0) + 1;
    const to = s.upto == null || s.upto > over ? over : s.upto;
    return from === 0 ? `${money(s.cents)} for jobs under ${money(to + 1)}` : `${money(s.cents)} for jobs from ${money(from)} to ${money(Math.floor(to / 100) * 100)}`;
  }).join(", ");
  const cheapest = tiers.length ? Math.min(...tiers.map((s) => s.cents)) : null, dearest = tiers.length ? Math.max(...tiers.map((s) => s.cents)) : null;
  const perLead = lf ? `Leads are free on jobs under ${money(over + 1)}. Jobs of ${money(over + 1)} and up are for Premium members.` : tierText ? `Pay only for the leads you want: ${tierText}. ${sellsBusiness ? `Top up your credit by bank transfer and each lead comes off it. Jobs of ${money(over + 1)} or more are for Premium members.` : "Each lead comes off your credit."}` : undefined;
  return (
    <div className="app biz-app">
      {/* Old invoices first if any are still owed; otherwise the figure that matters now is their lead credit. */}
      {owed > 0
        ? <BizHero label="Billing" photo="/work/building.jpg" figure={`${money(owed)} to pay`}
            line={`${trade.owed.length} invoice${trade.owed.length === 1 ? "" : "s"}, paid by bank transfer`}
            action={<button className="btn bh-btn" onClick={() => setOpen("fees")}>Pay by bank transfer</button>} />
        : isPrem ? <section className="bp-pcard"><h1>Billing</h1><PremiumCard who={trade.business_name} line={free ? "Free until your first job" : trade.plan?.renews_at ? `Renews ${new Date(trade.plan.renews_at + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : undefined} /></section>
        : <BizHero label="Billing" photo="/work/building.jpg" figure={free ? "Premium" : !isPrem && lf ? "Free leads" : credit ? `${dollars(credit.balance)} credit` : undefined}
            line={free ? "Free until your first job" : !isPrem && lf ? `On jobs under ${money(over + 1)}` : isPrem ? "Premium: every lead is free" : credit?.open ? "Top-up waiting for your transfer" : "Leads come off your credit"}
            action={isPrem || lf || !sellsBusiness ? undefined : <button className="btn bh-btn" onClick={() => setOpen("credit")}>Top up</button>} />}
      {/* Premium is never priced or sold in the iPhone app (Apple 3.1.3(c)); Android and the website keep it. */}
      {!isPrem && sellsBusiness && (
        <section className="bp-prem bp-prem2" onClick={() => setOpen("premium")} role="button" tabIndex={0}>
          <span className="bp-mini" aria-hidden="true"><span className="pm2-shine" /></span>
          <span className="t"><small>Premium</small><b>{lf ? `Get jobs of ${dollars(over + 1)} and up` : `Every lead is free, and you get jobs of ${dollars(over + 1)} and up`}</b>
            <i>{money(trade.prices.year_cents)} a year</i>
            <span className="btn small">See Premium</span></span>
        </section>
      )}
      {trade.owed.length > 0 && (
        <Band tone="em" title="Invoices">
          <div className="bi-list">
            {trade.owed.map((x) => (
              <button key={x.id} className="bi" onClick={() => setOpen("fees")}>
                <span className="i">{ln(DOC, 20)}</span>
                <span className="t"><b>{x.job}</b><small>{x.reference}, {new Date(x.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</small></span>
                <span className="a">{money(x.amount_cents)}</span>
              </button>
            ))}
          </div>
        </Band>
      )}
      {/* The free run (2 Jan 2027, Grant): no rows, just what it means, three across with bare icons. */}
      {isPrem || lf ? (
        <div className={`bp-free${isPrem ? " gold" : ""}`} aria-label="What's free">
          {isPrem ? <span>{pmIcon.job}<b>{dollars(over + 1)}+ jobs</b></span> : null}
          <span>{isPrem ? pmIcon.lead : lnIcon.lead}<b>Free leads</b></span>
          {!isPrem && <span>{lnIcon.card}<b>No top-ups</b></span>}
          <span>{isPrem ? pmIcon.paid : lnIcon.paid}<b>{isPrem ? "Paid direct" : "No fees"}</b></span>
        </div>
      ) : null}
      {isPrem && !free && <button className="bp-manage" onClick={() => setOpen("plan")}>Manage Premium</button>}
      {isPrem || lf ? null : <div className="p5">
        <Band tone="em" title="Your plan" grow>
          <div className="p5-doors p5-rows">
            <Door icon={P.iWallet} name="Lead credit" line={free ? "Free until your first job" : isPrem ? "Premium: leads are free" : credit ? (sellsBusiness ? `${dollars(credit.balance)}, tap to top up` : `${dollars(credit.balance)}, see your history`) : sellsBusiness ? "Top up for leads" : "Your credit and history"} onClick={() => setOpen("credit")} />
            <Door icon={P.iWallet} name="How you pay" line={free ? "Premium, free until your first job" : isPrem ? "Premium: every lead is free" : cheapest == null ? "Pay per lead" : cheapest === dearest ? `Pay per lead: ${money(cheapest)}` : `Pay per lead: ${money(cheapest)} to ${money(dearest!)}`} onClick={() => setOpen("plan")} />
          </div>
        </Band>
      </div>}
      {open === "plan" && <TradePlan trade={trade} onBack={() => setOpen(null)} onChanged={onChanged} onUpgrade={() => setOpen("premium")} sell={sellsBusiness} perLead={perLead} />}
      {open === "fees" && <PayFees trade={trade} onBack={() => setOpen(null)} onChanged={() => { setOpen(null); onChanged(); }} />}
      {open === "credit" && <CreditPage onBack={() => { setOpen(null); reloadCredit(); if (startCredit) history.replaceState(null, "", "/billing"); }} />}
      {open === "premium" && sellsBusiness && <TradeJoin trade={trade} joining={false} onBack={() => setOpen(null)} onJoined={() => { setOpen(null); onChanged(); }} />}
      <TabBar on="billing" />
    </div>
  );
}
