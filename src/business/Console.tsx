import { CAT_PHOTO, UNS, tradePhoto } from "../lib/catPhotos";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, avatarUrl, mediaUrls, rpc, sb, errText, confirmWrite } from "../lib/supabase";
import { YEARS, shrinkImage, splitAddress, validAbn } from "../lib/format";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { AuthScreen, PasswordSettings } from "../ui/Auth";
import { PhoneField, QuickProfileForm, SuburbPicker, nameProblem, saveName } from "../ui/Profile";
import { DIAL_CODES, badMobile, flag } from "../lib/people";
import { signOut } from "../lib/push";
import { Icon, Loading, SearchPicker, sure, useToast } from "../ui/kit";
import { loadMapKit } from "../ui/LiveMap";
import { AddCredential, latestCreds, useCatalog, useMine } from "../worker/Skills";
import { availableJobs, type MyOffer, type Offer } from "../worker/Work";
import { PremiumCard, comeTimes, freeLeft, freeLine, freeRun, premium, type TradeStatus } from "../worker/Trade";
import { BankPay, claimArgs, type PayDetails } from "../ui/Payments";
import { Details, StaffList, StatementView, type Mine } from "../ui/BusinessAccount";
import { ConsolePost, type PostPrefill } from "./ConsolePost";
import { OfferPage } from "./ConsoleOffer";
import { TagIcon } from "../ui/LocalOffers";

/* The business console: Mahi Man on a desktop for a business that takes tradie leads (a roofing company's office, say).
   Leads on one page: New (jobs near them for the work they tick, with what the lead costs) and Yours (leads they've got:
   the customer's phone, email and address, the job, and messages). Billing: one bill a month for leads. Your business: the
   profile customers see, licences and insurance, and the leads they get (the jobs they tick, where they work).
   How they run the job after that (visits, quotes, their own software) is up to them. */

type Page = "home" | "leads" | "billing" | "premium" | "business";
// Sign-in, business details, trades and area, licences and insurance, ID check.
const SETUP_TOTAL = 5;
type SetupSteps = { details: boolean; trades: boolean; licences: boolean; id: boolean; needLic: string[] };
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
  return m < 60 ? `${m} minute${m === 1 ? "" : "s"} ago` : m < 1440 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? "" : "s"} ago` : `${Math.round(m / 1440)} day${Math.round(m / 1440) === 1 ? "" : "s"} ago`;
};
const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date();
  return d.toDateString() === t.toDateString() ? "Today" : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};
const whenText = (asap: boolean, at: string | null) => asap ? "As soon as possible" : at ? new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) : "Flexible";

export function Console() {
  const { session, profile, ready, reload } = useSession();
  const [page, setPage] = useState<Page>(() => (new URLSearchParams(location.search).get("p") as Page) || "home");
  const [biz, setBiz] = useState<Biz | null>(null);
  const [isWorker, setIsWorker] = useState<boolean | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [bizTab, setBizTab] = useState<"profile" | "leads">("profile");
  const [trades, setTrades] = useState<number | null>(null);
  const [hasBase, setHasBase] = useState<boolean | null>(null);
  const [needLic, setNeedLic] = useState<string[]>([]);
  const [licLoaded, setLicLoaded] = useState(false);
  const [insured, setInsured] = useState<boolean | null>(null);
  // Leads (pay to quote) or quotes (a share of the job when selected): the live setting decides which the console shows.
  const [leadsOn, setLeadsOn] = useState<boolean | null>(null);
  const [ts, setTs] = useState<TradeStatus | null>(null);
  // trade_status didn't load: pages that need it say so with Try again, never a spinner forever or made-up fees.
  const [tsFailed, setTsFailed] = useState(false);
  // A Mahi Man for Business account (customers who book work: staff, statement), if they have one.
  // undefined until business_mine answers, so the console never picks a side before it knows about a Business plan.
  const [bm, setBm] = useState<Mine | null | undefined>(undefined);
  // What this business does on Mahi Man, picked once: book help (Business plan) or do the work (tradie or service business).
  // Remembered per account, so a second person signing in on the same computer starts with their own choice.
  const kindKey = `mm-console-kind:${session?.user.id ?? ""}`;
  const [kind, setKind] = useState<"book" | "work" | null>(null);
  // What the business uses Mahi Man for: Get help, Get work or both. Picked in setup, remembered per account.
  const useKey = `mm-console-use:${session?.user.id ?? ""}`;
  const [use, setUseS] = useState<SetupUse | null | undefined>(undefined);
  const setUse = (u: SetupUse) => { setUseS(u); try { localStorage.setItem(useKey, JSON.stringify(u)); } catch { /* private mode */ } };
  // Setup runs on its own screen until it's finished; after the last step it stays up to show "You're set up".
  const [inSetup, setInSetup] = useState(false);
  useEffect(() => {
    let k: "book" | "work" | null = null;
    try { k = (localStorage.getItem(kindKey) as "book" | "work" | null) ?? null; } catch { /* private mode */ }
    let u: SetupUse | null = null;
    try { const x = localStorage.getItem(useKey); if (x) u = JSON.parse(x); } catch { /* private mode */ }
    // Set up your business on the tradies page opens straight into Get work (?k=work); the business page into Get help (?k=book).
    const asked = new URLSearchParams(location.search).get("k");
    if (session && (asked === "work" || asked === "book")) {
      k = asked; u = { work: asked === "work" || !!u?.work, help: asked === "book" || !!u?.help };
      try { localStorage.setItem(useKey, JSON.stringify(u)); localStorage.setItem(kindKey, k); } catch { /* private mode */ }
      history.replaceState(null, "", location.pathname + location.search.replace(/[?&]k=(work|book)/, "").replace(/^&/, "?"));
    }
    setKind(k); setUseS(u);
  }, [kindKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickKind = (k: "book" | "work") => { setKind(k); try { localStorage.setItem(kindKey, k); } catch { /* private mode */ } if (k === "work") rpc("become_worker").catch(() => {}); };
  const loadStatus = (): Promise<unknown> => {
    if (!session) return Promise.resolve();
    rpc<{ on: boolean }>("my_leads").then((x) => setLeadsOn(!!x?.on)).catch(() => setLeadsOn(false));
    setTsFailed(false);
    rpc<TradeStatus>("trade_status").then(setTs).catch(() => setTsFailed(true));
    const pm = rpc<Mine>("business_mine").then((x) => setBm(x ?? null)).catch(() => setBm(null));
    const pb = rpc<Biz | null>("trade_business").then((b) => { setBiz(b); setIsWorker(true); }).catch(() => setIsWorker(false));
    rpc<{ trades?: number[] }>("trade_status").then((t) => setTrades(t?.trades?.length ?? 0)).catch(() => setTrades(0));
    // Trades only count as set up with a base suburb too: without one no job can reach them.
    rpc<{ base: unknown } | null>("my_areas").then((a) => setHasBase(!!a?.base)).catch(() => setHasBase(false));
    sb.from("worker_credentials").select("id,credential_types!inner(name)").eq("worker_id", session.user.id).eq("credential_types.name", INSURANCE).neq("status", "rejected").limit(1)
      .then(({ data }) => setInsured(!!data?.length));
    // Licences their trades need (a plumber needs a plumbing licence): without one, jobs in that trade never reach them.
    Promise.all([
      sb.from("worker_skills").select("skills!inner(trade,credential_type_id,credential_types(name))").eq("worker_id", session.user.id).eq("skills.trade", true),
      sb.from("worker_credentials").select("credential_type_id,status").eq("worker_id", session.user.id).neq("status", "rejected"),
    ]).then(([a, b]) => {
      const sent = new Set(((b.data ?? []) as { credential_type_id: number }[]).map((c) => c.credential_type_id));
      const need = ((a.data ?? []) as unknown as { skills: { credential_type_id: number | null; credential_types: { name: string } | null } }[])
        .filter((r) => r.skills.credential_type_id && !sent.has(r.skills.credential_type_id)).map((r) => r.skills.credential_types?.name ?? "Licence");
      setNeedLic([...new Set(need)]); setLicLoaded(true);
    });
    return Promise.all([pm, pb]);
  };
  useEffect(() => { void loadStatus(); }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // New leads for Home and the menu badge, once they're taking leads.
  const live0 = !!(biz?.kind && biz?.abn && biz?.name && biz?.address) && (trades ?? 0) > 0 && hasBase && !!insured && needLic.length === 0;
  useEffect(() => {
    if (!live0) return;
    const f = () => availableJobs().then((x) => setNewCount((x ?? []).filter((o) => (o as Offer & { trade?: boolean }).trade !== false && o.can_reply !== false).length)).catch(() => {});
    f(); const t = setInterval(f, 60000); return () => clearInterval(t);
  }, [live0]);
  if (!ready) return null;
  // The console is its own product: no Back out of sign-in to another site or app (the button only shows inside the steps).
  if (!session) return <div className="bz-auth bz-noback"><style>{`.bz-noback .wk-auth:has(input[autocomplete="current-password"]) .wk-auth-top > .wk-auth-back:first-child, .bz-noback .wk-auth:has(.wk-prog > i:nth-child(1).on):not(:has(.wk-prog > i:nth-child(2).on)) .wk-auth-top > .wk-auth-back:first-child { visibility: hidden; }`}</style><AuthScreen title="Business sign in" reason="Sign in with your Mahi Man business account." quick="business" password nameTitle="About you" onBack={() => {}} onDone={() => {}} /></div>;
  // Signed in but no name yet (an account made before the console asked): name and mobile first, so workers know who they're working for.
  if (profile && !profile.first_name?.trim()) return <div className="bz-auth"><div className="bz-name"><h1>About you</h1><p>Workers see your name, so they know who they're working for.</p><QuickProfileForm button="Continue" onSaved={() => { void reload(); }} /></div></div>;
  // Wait for every part of the status, so a business that's set up never sees setup flash up (and stick).
  if (isWorker === null || leadsOn === null || bm === undefined || trades === null || insured === null || hasBase === null || !licLoaded) return <div className="bz-auth"><Loading /></div>;
  // Set up means: business details, trades and area, insurance and licences sent (Get work); details and the Business plan paid (Get help).
  const details = !!(biz?.kind && biz?.abn && biz?.name && biz?.address);
  const idState = profile?.id_status ?? "none";
  const steps = { details, trades: (trades ?? 0) > 0 && hasBase, licences: !!insured && needLic.length === 0, id: idState === "verified", needLic };
  const done = 1 + [steps.details, steps.trades, steps.licences, steps.id].filter(Boolean).length;
  // Someone set up before this screen existed: what they already have says what they use.
  const u: SetupUse | null = use ?? (bm?.account || biz?.name ? { help: !!bm?.account, work: !!biz?.name } : null);
  // A side opens as soon as its business details are saved. Trades, licences and the plan are done from inside the console.
  const helpDone = !!bm?.account;
  const workDone = !!(biz?.kind && biz?.name);
  // Each side opens once its own part is set up. Setup shows when nothing is ready yet, or for the side they've asked for that isn't.
  const ok = { work: !!u?.work && workDone, help: !!u?.help && helpDone };
  const want: "book" | "work" = kind ?? (u?.work ? "work" : "book");
  const wantK = want === "book" ? "help" : "work";
  const needSetup = !u || !(u.work || u.help) || (!ok.work && !ok.help) || (!!u[wantK] && !ok[wantK]);
  if (needSetup || inSetup) {
    if (!inSetup) setInSetup(true);
    const back = ok.work || ok.help ? ok[wantK] ? want : ok.work ? "work" : "book" : null;
    return <BusinessSetup who={profile?.full_name ?? ""} use={u} setUse={(x) => { setUse(x); if (!kind || !x[kind === "book" ? "help" : "work"]) pickKind(x.work ? "work" : "book"); }}
      d={{ biz, bm: bm ?? null, trades: steps.trades, licences: steps.licences, pendingLic: (ts?.pending_licences?.length ?? 0) > 0 || insured === true && !ts?.insured }}
      email={session.user.email ?? ""} onChanged={loadStatus} onOpen={() => { setInSetup(false); window.scrollTo(0, 0); }}
      onLater={back ? () => { pickKind(back); setInSetup(false); window.scrollTo(0, 0); } : undefined} />;
  }
  const side: "book" | "work" = u && ok[wantK] ? want : ok.work ? "work" : "book";
  // Switching to a side they haven't set up adds it, and setup opens for just its steps.
  // Switching to the other side copies the business details across, so it opens straight away. Only if they can't be
  // copied (something missing) does the details screen show, filled in with what's there.
  const switchTo = async (k: "book" | "work") => {
    const kk = k === "book" ? "help" : "work";
    if (!ok[kk]) {
      const ax = bm?.account as (NonNullable<Mine["account"]> & { kind?: string | null; dial?: string | null; phone?: string | null; email?: string | null; address?: string | null }) | null | undefined;
      const f = kk === "help"
        ? { kind: (biz?.kind ?? "sole") as "sole" | "company", name: biz?.name ?? "", dial: biz?.dial ?? "61", phone: biz?.phone ?? "", email: session.user.email ?? "" }
        : { kind: (ax?.kind ?? "sole") as "sole" | "company", name: ax?.name ?? "", dial: ax?.dial ?? "61", phone: ax?.phone ?? "", email: session.user.email ?? "" };
      try { await saveSide(kk, f); await loadStatus(); } catch { /* details screen shows below, filled in */ }
    }
    setUse({ ...u, [kk]: true }); pickKind(k); window.scrollTo(0, 0);
  };
  if (side === "book" && bm?.account) return <BookerConsole2 m={bm} name={profile?.full_name ?? ""} onChanged={loadStatus} onSwitch={() => void switchTo("work")} />;
  const live = done === SETUP_TOTAL;
  const open = (p: Page, tab?: "profile" | "leads") => { setPage(p); if (tab) setBizTab(tab); history.replaceState(null, "", `/console?p=${p}`); window.scrollTo(0, 0); };
  // Quoting (pay-per-lead off): the redesigned console.
  if (!leadsOn) return <TradieConsole biz={biz} profileName={profile?.full_name ?? ""} steps={steps} idState={idState} done={done} ts={ts} tsFailed={tsFailed} onReload={loadStatus} bizTab={bizTab} setBizTab={setBizTab} setBiz={setBiz} onSwitch={() => void switchTo("book")} />;
  // Leads (pay per lead from credit): the locked console look, the same shell as the rest of Get work.
  const nav: CxNav<Page> = [["home", "Overview", (c) => Icon.home(c)], ["leads", "Leads", (c) => Icon.msg(c), newCount], ["billing", "Credit", (c) => Icon.card(c)], ["premium", "Premium", (c) => starIc(c)], ["business", "Business details", (c) => bizIcon(c)]];
  const titles: Record<Page, string> = { home: "Overview", leads: "Leads", billing: "Credit", premium: "Premium", business: "Business details" };
  const pg: Page = titles[page] ? page : "home";
  return (
    <CxShell who={biz?.name || profile?.full_name || "Your business"} status={live ? null : { text: `Setting up: ${done} of ${SETUP_TOTAL} done`, ok: false }}
      nav={nav} groups={[["Leads", ["leads"]], ["Money", ["billing", "premium"]], ["Account", ["business"]]]} side={{ on: "work", go: () => void switchTo("book") }} page={pg} onNav={(k) => open(k)} title={titles[pg]}
      action={pg === "leads" ? <button className="btn stone" onClick={() => open("business", "leads")}>{Icon.filter("var(--ink)")}Change the leads I get</button> : live && pg === "home" ? <button className="btn primary" onClick={() => open("leads")}>See new leads {Icon.arrow("#fff")}</button> : null}>
      {pg === "home" && <LeadsOverview live={live} steps={steps} done={done} name={profile?.full_name ?? ""} email={session.user.email ?? ""} newCount={newCount} onOpen={open} />}
      {pg === "leads" && (live ? <LeadsPage leadsOn={leadsOn} onCount={setNewCount} onTopUp={() => open("billing")} onPremium={() => open("premium")} /> : <LeadsLocked leadsOn={leadsOn} done={done} onSetUp={() => open("home")} />)}
      {pg === "billing" && <CreditBilling onPremium={() => open("premium")} />}
      {pg === "premium" && <LeadsPremium ts={ts} failed={tsFailed} onChanged={loadStatus} />}
      {pg === "business" && <div className="cx-panel cx-pad"><Business biz={biz} tab={bizTab} setTab={setBizTab} onSaved={(b) => { setBiz(b); loadStatus(); }} onStatus={loadStatus} /></div>}
    </CxShell>
  );
}

const INSURANCE = "Public liability insurance";
const chartIc = (c: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 20.5h16M7 17v-5M12 17V7M17 17v-8" /></svg>;
const starIc = (c: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>;
const bizIcon = (c: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 20.5h17M5 20.5V9l7-5 7 5v11.5M10 20.5v-5h4v5" /></svg>;
const outIcon = (c: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4.5H5.5v15H14M10 12h10M16.5 8.5 20 12l-3.5 3.5" /></svg>;

// ---------- Lead credit: tradies top up first and each lead comes off their credit. Nothing is billed afterwards. ----------
interface Pack { pay: number; credit: number }
interface TradeCredit {
  balance: number; premium: boolean; free_premium?: boolean; free_left?: number; free_quotes?: number; leads_free?: boolean; premium_over: number; packs: Pack[]; pay: PayDetails;
  open: { id: number; reference: string; pay_cents: number; credit_cents: number; status: "requested" | "claimed" } | null;
  log: { delta: number; kind: string; note: string | null; at: string }[];
}
function useCredit() {
  const [c, setC] = useState<TradeCredit | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); rpc<TradeCredit>("my_trade_credit").then(setC).catch(() => setFailed(true)); };
  useEffect(load, []);
  return { credit: c, failed, reload: load };
}
// Leads they got this calendar month, and every lead they've got (for the chart), from my_lead_jobs.
function useMyLeads() {
  const [mine, setMine] = useState<LeadJob[] | null>(null);
  useEffect(() => { rpc<LeadJob[]>("my_lead_jobs").then((x) => setMine(x ?? [])).catch(() => setMine([])); }, []);
  return mine;
}
const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); };
const inThisMonth = (iso: string) => new Date(iso) >= monthStart();

// ---------- Overview: key figures on a light strip, then the two lists that matter, then one chart ----------
function LeadsOverview({ live, steps, done, name, email, newCount, onOpen }: { live: boolean; steps: SetupSteps; done: number; name: string; email: string; newCount: number;
  onOpen: (p: Page, tab?: "profile" | "leads") => void }) {
  const { credit } = useCredit();
  const mine = useMyLeads();
  const [fresh, setFresh] = useState<Offer[] | null>(null);
  useEffect(() => {
    if (!live) { setFresh([]); return; }
    availableJobs().then((x) => setFresh((x ?? []).filter((o) => (o as Offer & { trade?: boolean }).trade !== false && o.can_reply !== false))).catch(() => setFresh([]));
  }, [live, newCount]);
  const covers = useCovers([...(fresh ?? []).map((o) => (o as Offer & { cover_path?: string | null }).cover_path), ...(mine ?? []).map((j) => j.photos[0])]);
  const ph = (path: string | null | undefined) => <i className="cx-ph" style={covers[path ?? ""] ? { backgroundImage: `url("${covers[path ?? ""]}")` } : undefined} />;
  const month = (mine ?? []).filter((j) => inThisMonth(j.got_at));
  const rows: [string, string, boolean, string, () => void][] = [
    ["Your sign-in", [name, email].filter(Boolean).join(", "), true, "", () => {}],
    ["Business details", "Add whether you're a sole trader or a company, and your ABN, business name and address. Customers see your business name on every quote.", steps.details, "Add details", () => onOpen("business", "profile")],
    ["Trades you take", "Pick your trades and tick the jobs you do. You only get leads for those.", steps.trades, "Pick trades", () => onOpen("business", "leads")],
    ["Licences and insurance", steps.needLic.length ? `Add your ${steps.needLic.map((n) => n.toLowerCase()).join(" and ")}. Jobs in that trade only go to licensed businesses.` : "Add your public liability insurance, and a licence if your trade needs one. We check them before you can quote.", steps.licences, "Upload", () => onOpen("business", "profile")],
    ["Verify your ID", "Take a photo of your ID and one of you holding it, using your webcam or phone. Customers then see that you're verified.", steps.id, "Verify", () => go("/verify")],
  ];
  const at = rows.findIndex((r) => !r[2]);
  return <>
    <section className="cx-kfig">
      <div><small>Leads</small><b>{credit ? (credit.premium ? "Premium" : credit.leads_free ? "Free" : $(credit.balance)) : "–"}</b><span>{credit?.free_premium ? freeLeft(credit.free_left, credit.free_quotes) : credit?.leads_free && !credit.premium ? `On jobs under ${$(credit.premium_over + 1)}` : credit?.premium ? "Every lead is free" : "Leads come off your credit"}</span></div>
      <div><small>Leads this month</small><b>{mine ? month.length : "–"}</b><span>Leads you got in {new Date().toLocaleString("en-AU", { month: "long" })}</span></div>
      <div><small>New leads</small><b>{live ? newCount : 0}</b><span>{live ? "Jobs in your trades right now" : "These start once you're set up"}</span></div>
      {!credit?.leads_free && <div><small>Spent this month</small><b>{$(month.reduce((t, j) => t + (j.cents ?? 0), 0))}</b><span>From your credit</span></div>}
    </section>
    {at !== -1 && (
      <section className="ov-list ov-guide">
        <h2>Set up your business<em>{done} of {SETUP_TOTAL} done</em></h2>
        <div className="ov-prog"><i style={{ width: `${(done / SETUP_TOTAL) * 100}%` }} /></div>
        {rows.map(([t, sub, ok, btn, act], i) => (
          <div key={t} className={`ov-step${ok ? " done" : ""}`}>
            <span className="ov-tick">{ok ? Icon.tick("#0d6b4a", 22) : null}</span>
            <span><b>{t}</b><small>{sub}</small></span>
            {!ok && <button className={`btn ${i === at ? "primary" : "stone"} small`} onClick={act}>{btn}</button>}
          </div>))}
      </section>
    )}
    <div className="ov-two">
      <OvList title="New leads" count={live ? (fresh?.length ?? 0) : 0}>
        {!live ? <OvEmpty pic="/tradies/electrical.jpg" title="Leads start once you're set up" body="Jobs in your trades show here as soon as they're posted. You see every job for free before you take the lead." />
          : !fresh ? <Loading />
          : !fresh.length ? <OvEmpty pic="/tradies/electrical.jpg" title="No new leads right now" body="We alert you the moment a customer posts a job in your trades and area." act={<button className="ov-link" onClick={() => onOpen("business", "leads")}>Check your trades and area{Icon.arrow("currentColor")}</button>} />
          : <div className="ov-rows">{fresh.slice(0, 6).map((o) => (
            <div key={o.id} className="ov-row" onClick={() => onOpen("leads")} role="button">{ph((o as Offer & { cover_path?: string | null }).cover_path)}
              <span><b>{o.job_name}</b><small>{o.suburb}, {shortWhen(o.start_at, o.asap)}</small><em>{leadPrice(o)}</em></span>
              <button className="btn primary small" onClick={(e) => { e.stopPropagation(); onOpen("leads"); }}>See lead</button></div>))}</div>}
      </OvList>
      <OvList title="Your leads" count={mine?.length ?? 0}>
        {!mine ? <Loading /> : !mine.length ? <OvEmpty pic="/tradies/plumbing.jpg" title="No leads yet" body="Leads you get show here, with the customer's name, phone and address." />
          : <div className="ov-rows">{mine.slice(0, 6).map((j) => (
            <div key={j.id} className="ov-row" onClick={() => onOpen("leads")} role="button">{ph(j.photos[0])}
              <span><b>{j.customer}</b><small>{j.title}{j.suburb ? `, ${j.suburb}` : ""}</small><em>{dayLabel(j.got_at)}</em></span></div>))}</div>}
      </OvList>
    </div>
    {credit?.leads_free ? <section>
      <h2 className="cx-h3">Leads you got by week</h2>
      <Bars weeks={byWeek(mine ?? [], (j) => j.got_at, () => 1)} label="Leads you got by week" count />
    </section> : <section>
      <h2 className="cx-h3">Spent on leads by week</h2>
      <Bars weeks={byWeek(mine ?? [], (j) => j.got_at, (j) => j.cents ?? 0)} label="Spent on leads by week" />
    </section>}
  </>;
}

// What a lead shows in a list: Premium only for the big jobs, Free on Premium, or its price.
const leadPrice = (o: Offer) => o.premium_only ? "Premium only" : o.lead_cents === 0 ? (o as Offer & { big?: boolean }).big ? "Free with Premium" : "Free" : o.lead_cents != null ? $(o.lead_cents) : "";

// Lead prices from the live tiers (lead_prices), up to the Premium-only line (premium_only_over_cents).
function Prices({ prices, over, premium }: { prices: Leads["prices"]; over: number; premium?: boolean }) {
  const dollarsDown = (c: number) => $(Math.floor(c / 100) * 100);
  const rows: [string, string][] = [];
  let lo = 0;
  for (const p of prices) {
    if (lo > over) break;
    const hi = p.upto == null ? over : Math.min(p.upto, over);
    rows.push([lo === 0 ? `Jobs under ${$(hi + 1)}` : `${$(lo)} to ${dollarsDown(hi)}`, p.cents ? $(p.cents) : "Free"]);
    lo = hi + 1;
  }
  rows.push([`${$(over + 1)} and up`, premium ? "Free with Premium" : "Premium only"]);
  return <div className="bz-prices">{rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>;
}

// Leads before set-up: its own page, saying plainly when leads start and how far along they are.
function LeadsLocked({ leadsOn, done, onSetUp }: { leadsOn: boolean; done: number; onSetUp: () => void }) {
  const [l, setL] = useState<Leads | null>(null);
  const { credit } = useCredit();
  useEffect(() => { rpc<Leads>("my_leads").then(setL).catch(() => {}); }, []);
  return (
    <div>
      <section className="bz-pn bz-locked">
        <div className="im" />
        <div className="tx">
          <h2>Leads start once you're set up</h2>
          <p>{leadsOn ? "Finish your business details, trades and licences. Then jobs in your trades show here as soon as they're posted. You can see every job for free. A lead comes off your credit only when you choose to take it."
            : "Finish your business details, trades and licences. Then jobs in your trades show here as soon as they're posted. Seeing jobs and sending quotes is free."}</p>
          <div className="bz-prog"><u style={{ width: `${(done / SETUP_TOTAL) * 100}%` }} /></div>
          <small>{done} of {SETUP_TOTAL} done</small>
          <button className="btn primary" onClick={onSetUp}>Finish setting up {Icon.arrow("#fff")}</button>
        </div>
      </section>
      {l && credit && leadsOn && <section className="bz-pn bz-box" style={{ maxWidth: 560 }}><h2 className="bz-h2 sh">What a lead costs</h2><p className="bz-meta">A lead comes off your credit only when you choose to take it.</p><Prices prices={l.prices} over={credit.premium_over} /></section>}
    </div>
  );
}

// ---------- Leads: New and Yours on one page ----------
function LeadsPage({ leadsOn, onCount, onTopUp, onPremium }: { leadsOn: boolean; onCount: (n: number) => void; onTopUp: () => void; onPremium: () => void }) {
  const [tab, setTab] = useState<"new" | "yours">("new");
  const [fresh, setFresh] = useState<Offer[] | null>(null);
  const [mine, setMine] = useState<LeadJob[] | null>(null);
  // Quoting (leads off): Yours is the quotes they've sent, and the jobs they've won.
  const [quotes, setQuotes] = useState<MyOffer[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const load = () => {
    availableJobs().then((x) => {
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
  // On a phone the lead opens under the list, so a tap takes them straight to it.
  const pick = (id: string) => { setSel(id); if (window.matchMedia("(max-width: 860px)").matches) requestAnimationFrame(() => document.querySelector(".bz-leads .bz-detail")?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const got = (id: string) => { setTab("yours"); setSel(id); load(); };
  return (
    <div className="bz-leads">
      <div className="bz-head">
        <div className="bz-tabs">
          <button className={tab === "new" ? "on" : ""} onClick={() => setTab("new")}>New {fresh?.length ?? ""}</button>
          <button className={tab === "yours" ? "on" : ""} onClick={() => setTab("yours")}>{leadsOn ? `Yours ${mine?.length ?? ""}` : `Your quotes ${quotes?.length ?? ""}`}</button>
        </div>
      </div>
      {!list ? <Loading /> : !list.length ? (
        <div className="bz-empty">{tab === "new" ? "There are no new jobs in your trades right now. New jobs show here as soon as they're posted, and you get an alert." : leadsOn ? "Leads you get show here, with the customer's name, phone and address." : "Quotes you send show here. When a customer selects your quote, you see their name, phone number and address."}</div>
      ) : (
        <div className={tab === "new" || !leadsOn ? "bz-split" : "bz-split three"}>
          <div className="bz-list">
            {tab === "new" ? (fresh ?? []).map((o) => {
              const cover = covers[(o as Offer & { cover_path?: string | null }).cover_path ?? ""];
              return (
                <button key={o.id} className={sel === o.id ? "on" : ""} onClick={() => pick(o.id)}>
                  <span className="ph" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
                  <span className="t"><b>{o.job_name}</b><small>{o.suburb}</small></span>
                  <span className="r"><b>{leadPrice(o)}</b></span>
                </button>
              );
            }) : !leadsOn ? qs.map((q) => {
              const cover = covers[q.cover_path ?? ""];
              return (
                <button key={q.id} className={sel === q.id ? "on" : ""} onClick={() => pick(q.id)}>
                  <span className="ph" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
                  <span className="t"><b>{q.title}</b><small>{q.suburb}, {QUOTE_STATE[q.status] ?? q.status}</small></span>
                  <span className="r"><b>{$(q.pay_cents)}</b></span>
                </button>
              );
            }) : (mine ?? []).map((j) => (
              <button key={j.id} className={sel === j.id ? "on" : ""} onClick={() => pick(j.id)}>
                <span className="ph" style={covers[j.photos[0]] ? { backgroundImage: `url("${covers[j.photos[0]]}")` } : undefined} />
                <span className="t"><b>{j.customer}</b><small>{j.title}{j.suburb ? `, ${j.suburb}` : ""}</small></span>
                <span className="r"><small>{dayLabel(j.got_at)}</small></span>
              </button>
            ))}
          </div>
          {tab === "new" && sel && fresh?.find((o) => o.id === sel) && <NewLead o={fresh.find((o) => o.id === sel)!} onGot={got} onGone={load} onTopUp={onTopUp} onPremium={onPremium} />}
          {tab === "yours" && leadsOn && sel && mine?.find((j) => j.id === sel) && <YourLead j={mine.find((j) => j.id === sel)!} />}
          {tab === "yours" && !leadsOn && sel && qs.find((q) => q.id === sel) && <YourQuote q={qs.find((q) => q.id === sel)!} />}
        </div>
      )}
    </div>
  );
}

function Photos({ jobId, paths }: { jobId?: string; paths?: string[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    setI(0); setDone(false);
    const go2 = (p: string[]) => mediaUrls(p).then((u) => setUrls(p.map((x) => u[x]).filter(Boolean))).finally(() => setDone(true));
    if (paths) { go2(paths); return; }
    if (jobId) sb.from("job_media").select("path,sort").eq("job_id", jobId).eq("kind", "photo").order("sort").then(({ data }) => go2(((data ?? []) as { path: string }[]).map((r) => r.path)));
  }, [jobId, paths?.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!urls.length) return done ? null : <div className="bz-pic empty" />;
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

function NewLead({ o, onGot, onGone, onTopUp, onPremium }: { o: Offer; onGot: (id: string) => void; onGone: () => void; onTopUp: () => void; onPremium: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { credit, reload } = useCredit();
  useEffect(() => { setSure(false); setErr(""); reload(); }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const x = o as Offer & { searching_at?: string; customer_card?: boolean; customer_paid_jobs?: number; trade_name?: string };
  const cents = o.lead_cents ?? 0;
  const short = !!credit && !credit.premium && cents > credit.balance;
  const get = async () => {
    setBusy(true); setErr("");
    try { await rpc("get_lead", { p_job: o.id }); onGot(o.id); }
    catch (e) {
      const m = errText(e);
      if (/^TOPUP/.test(m)) onTopUp();
      else if (/^PREMIUM_ONLY/.test(m)) onPremium();
      else { setErr(m.replace(/^(PAY_FEES|TOPUP|PREMIUM_ONLY):\s*/, "")); if (/taken|not available|closed|all the tradies/i.test(m)) onGone(); }
    }
    setBusy(false);
  };
  if (sure && cents > 0) return (
    <div className="bz-detail bz-confirm">
      <h2>Get this lead for {$(cents)}?</h2>
      <div className="bz-cjob"><b>{o.job_name}</b><small>{o.suburb}{o.band ? `, ${$k(o.band[0])} to ${$k(o.band[1])}` : ""}</small></div>
      <div className="bz-sum">
        <span><small>Lead</small><b>{$(cents)}</b></span>
        <span><small>Your credit</small><b>{credit ? $(credit.balance) : "–"}</b></span>
      </div>
      <p className="bz-fine">{credit ? `Comes off your credit. ${$(Math.max(0, credit.balance - cents))} left after.` : "Comes off your credit."} You get their name, phone number and address straight away. A lead can't be refunded once you have their details.</p>
      {err && <p className="err">{err}</p>}
      <div className="bz-btns">
        <button className="btn stone" onClick={() => setSure(false)}>{Icon.back("var(--ink)")}Back</button>
        {short ? <button className="btn primary" onClick={onTopUp}>{Icon.card("#fff")}Top up</button>
          : <button className="btn primary" disabled={busy} onClick={get}>{Icon.tick("#fff")}{busy ? "Getting it" : "Yes, get this lead"}</button>}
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
          {!!x.customer_paid_jobs && <span>{Icon.tick("var(--emerald)", 16)}{x.customer_paid_jobs} job{x.customer_paid_jobs === 1 ? "" : "s"} done on Mahi Man</span>}
        </div>
        <span className="bz-lock">{Icon.lock("var(--muted)")}You see their name, phone and street address {o.lead_cents != null ? "when you get the lead" : "when they select your quote"}</span>
      </div>
      {o.lead_cents == null && !o.premium_only ? <QuoteForm o={o} onSent={() => onGot(o.id)} onGone={onGone} />
        : o.premium_only ? <div className="bz-buy">
          <b>Premium only</b>
          <span>{`Jobs of ${$((credit?.premium_over ?? 99999) + 1)} and up are for Premium members.`}{credit?.leads_free ? "" : " On Premium, every lead is free."}</span>
          <button className="btn primary" onClick={onPremium}>See Premium {Icon.arrow("#fff")}</button>
        </div>
        : cents === 0 ? <div className="bz-buy">
          <b>{(o as Offer & { big?: boolean }).big ? "Free with Premium" : "Free"}</b>
          <span>{(o as Offer & { big?: boolean }).big && credit?.free_premium ? freeLeft(credit.free_left, credit.free_quotes)
            : (o as Offer & { big?: boolean }).big ? "You're a Premium member"
            : credit?.premium && !credit.leads_free ? "Every lead is free on Premium"
            : `Leads are free on jobs under ${$((credit?.premium_over ?? 99999) + 1)}`}</span>
          <button className="btn primary" disabled={busy} onClick={get}>{busy ? "Getting it" : "Get this lead"} {Icon.arrow("#fff")}</button>
        </div>
        : <div className="bz-buy">
          <b>{$(cents)}</b>
          <span>{credit ? `Comes off your credit. You have ${$(credit.balance)}.` : "Comes off your credit."}</span>
          <button className="btn primary" onClick={() => setSure(true)}>Get this lead, {$(cents)} {Icon.arrow("#fff")}</button>
        </div>}
      {err && <p className="err" style={{ padding: "0 28px 20px" }}>{err}</p>}
    </div>
  );
}

function YourLead({ j }: { j: LeadJob }) {
  const [c, setC] = useState<Contact | null>(null);
  const [cFailed, setCFailed] = useState(false);
  const loadC = () => { setC(null); setCFailed(false); rpc<Contact>("lead_contact", { p_job: j.id }).then(setC).catch(() => setCFailed(true)); };
  useEffect(loadC, [j.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div className="bz-detail bz-contact">
        <h2>{j.customer}</h2>
        <span className="bz-meta">{j.title}. You got this lead {dayLabel(j.got_at).toLowerCase() === "today" ? "today" : `on ${dayLabel(j.got_at)}`} at {new Date(j.got_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>
        {/* Their details, once loaded: a row only for what they gave, and Try again if it didn't load (never a dash). */}
        {cFailed ? <p className="bz-meta">Their details didn't load. <button className="ov-link" onClick={loadC}>Try again</button></p> : !c ? <Loading /> : <dl>
          {c.phone && <><dt>Phone</dt><dd>{c.phone}</dd></>}
          {c.email && <><dt>Email</dt><dd>{c.email}</dd></>}
          {(c.address || c.suburb) && <><dt>Address</dt><dd>{[c.address, c.suburb && `${c.suburb} ${c.postcode ?? ""}`.trim()].filter(Boolean).join(", ")}</dd></>}
        </dl>}
        {c && <div className="bz-btns">
          {c.phone && <a className="btn primary" href={`tel:${c.phone.replace(/\s/g, "")}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" /></svg>Call</a>}
          {c.email && <a className="btn stone" href={`mailto:${c.email}`}>{Icon.mail("var(--ink)")}Email</a>}
        </div>}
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
  const [err, setErr] = useState("");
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
    if (busy) return;
    setBusy(true); setErr("");
    const { error } = await sb.from("messages").insert({ job_id: jobId, sender_id: me, body, thread_worker: me });
    setBusy(false);
    if (!error) { setText(""); load(); } else setErr(errText(error));
  };
  return (
    <div className="bz-detail bz-msgs">
      <h2 className="sh">Messages</h2>
      <span className="bz-meta">{first} sees these in the Mahi Man app</span>
      <div className={msgs.length ? "bz-thread" : "bz-thread none"}>
        {!msgs.length && <p className="bz-meta">No messages yet. Send {first} a message to say when you can come.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={m.sender_id === me ? "me" : "them"}>
            <p>{m.body}</p><small>{new Date(m.created_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="bz-send">
        <input value={text} placeholder="Write a message" onChange={(e) => { setText(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{Icon.arrow("#fff")}{busy ? "Sending" : "Send"}</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

// ---------- Credit: the balance, topping up by bank transfer, lead prices and the history ----------
function CreditBilling({ onPremium }: { onPremium: () => void }) {
  const toast = useToast();
  const { credit, failed, reload } = useCredit();
  const mine = useMyLeads();
  const [l, setL] = useState<Leads | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<TradeCredit["open"]>(null);
  useEffect(() => { rpc<Leads>("my_leads").then(setL).catch(() => {}); }, []);
  if (!credit) return <Loading failed={failed} onRetry={reload} />;
  const chosen = pick ?? credit.packs[Math.min(1, credit.packs.length - 1)]?.pay ?? null;
  const pack = credit.packs.find((p) => p.pay === chosen) ?? null;
  const month = (mine ?? []).filter((j) => inThisMonth(j.got_at));
  const start = async () => {
    if (chosen == null || busy) return;
    setBusy(true);
    try { const t = await rpc<NonNullable<TradeCredit["open"]>>("trade_topup_request", { p_pay: chosen }); reload(); setPaying(t); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  if (paying) return (
    <CxSheet title="Top up your credit" why="Pay by bank transfer with the reference below, then confirm it here so we can match it." onBack={() => setPaying(null)} foot={null}>
      <BankPay title={`${$(paying.credit_cents)} of lead credit`} sub={`Pay ${$(paying.pay_cents)}, reference ${paying.reference}`} amount={paying.pay_cents} pay={credit.pay} reference={paying.reference}
        note="Your credit goes on once your transfer lands, usually within 24 hours."
        onConfirm={async (c) => { await rpc("trade_topup_claim_paid", { p_id: paying.id, ...claimArgs(c) }); setPaying(null); toast("Thanks. We're checking your transfer."); reload(); }} />
    </CxSheet>
  );
  const open = credit.open;
  return <>
    <section className="cx-kfig">
      <div><small>{credit.leads_free ? "Leads" : "Credit"}</small><b>{credit.leads_free ? "Free" : $(credit.balance)}</b><span>{credit.leads_free ? (credit.premium ? "On every job" : `On jobs under ${$(credit.premium_over + 1)}`) : credit.premium ? "On Premium, leads cost you nothing" : "Leads come off your credit"}</span></div>
      <div><small>Leads this month</small><b>{mine ? month.length : "–"}</b><span>{credit.leads_free ? `Leads you got in ${new Date().toLocaleString("en-AU", { month: "long" })}` : `${$(month.reduce((t, j) => t + (j.cents ?? 0), 0))} from your credit`}</span></div>
      {(credit.premium || !credit.leads_free) && <div><small>Your plan</small><b>{credit.premium ? "Premium" : "Pay per lead"}</b><span>{credit.free_premium ? freeLeft(credit.free_left, credit.free_quotes) : credit.premium ? "Jobs of every size" : "Top up when you like"}</span></div>}
    </section>
    {open && (
      <Panel title={open.status === "claimed" ? "Checking your transfer" : "Waiting for your transfer"} sub={open.status === "claimed" ? "Your credit goes on once it lands, usually within 24 hours." : `${$(open.pay_cents)} for ${$(open.credit_cents)} of credit, reference ${open.reference}.`}
        right={open.status === "requested" ? <button className="btn primary" onClick={() => setPaying(open)}>{Icon.card("#fff")}Pay {$(open.pay_cents)}</button> : undefined}><span /></Panel>
    )}
    {/* On Premium the figures above already say so, and Premium has its own page in the menu. */}
    {credit.premium ? null : credit.leads_free ? (
      <section className="cx-band green"><span><b>Leads are free</b><small>{`On jobs under ${$(credit.premium_over + 1)}. Jobs of ${$(credit.premium_over + 1)} and up are for Premium members.`}</small></span>
        <button className="btn stone" onClick={onPremium}>See Premium</button></section>
    ) : (
      <Panel title="Top up" sub="Pick an amount and pay by bank transfer. Bigger top-ups come with free credit.">
        <div className="cx-tabs" role="radiogroup" aria-label="Top-up amount">
          {credit.packs.map((p) => (
            <button key={p.pay} role="radio" aria-checked={p.pay === chosen} className={p.pay === chosen ? "on" : ""} onClick={() => setPick(p.pay)}>
              {$(p.pay)}{p.credit > p.pay ? `, get ${$(p.credit)}` : ""}</button>))}
        </div>
        {pack && <p className="cx-quiet">{pack.credit > pack.pay ? `You pay ${$(pack.pay)} and get ${$(pack.credit)} of credit, including ${$(pack.credit - pack.pay)} free.` : `You pay ${$(pack.pay)} and get ${$(pack.credit)} of credit.`}</p>}
        <div className="cx-btns"><button className="btn primary" disabled={busy || chosen == null} onClick={start}>{Icon.card("#fff")}{busy ? "One moment" : pack ? `Top up ${$(pack.pay)}` : "Top up"}</button></div>
      </Panel>
    )}
    <div className="bz-cols">
      <section className="bz-pn bz-box">
        <h2 className="bz-h2 sh">Lead prices</h2><p className="bz-meta">{credit.leads_free ? "What a lead costs, by the size of the job" : "The price depends on the size of the job"}</p>
        {l ? <Prices prices={l.prices} over={credit.premium_over} premium={credit.premium} /> : <Loading />}
      </section>
      <section className="bz-pn bz-box">
        <h2 className="bz-h2 sh">History</h2><p className="bz-meta">{credit.leads_free ? "The leads you got" : "Top-ups and the leads you got"}</p>
        {credit.log.length ? <div className="bz-prices">{credit.log.map((x, n) => <div key={n}><span>{new Date(x.at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}, {x.kind === "lead" ? `Lead: ${x.note ?? "job"}` : x.kind === "topup" ? "Top-up" : x.note ?? "Change"}</span><b>{x.delta === 0 ? "Free" : `${x.delta > 0 ? "+" : "-"}${$(Math.abs(x.delta))}`}</b></div>)}</div>
          : <div className="bz-none">{credit.leads_free ? "Leads you get show here" : "Your top-ups and leads show here"}</div>}
      </section>
    </div>
  </>;
}

// ---------- Premium on the leads side: every lead free, and the Premium-only jobs ----------
function LeadsPremium({ ts, failed, onChanged }: { ts: TradeStatus | null; failed?: boolean; onChanged: () => void }) {
  const { credit } = useCredit();
  if (!ts) return <Loading failed={failed} onRetry={onChanged} />;
  const over = credit?.premium_over ?? 99999;
  return <>
    <PremiumPlan ts={ts} over={over} onChanged={onChanged} />
  </>;
}

// ---------- Your business: the profile, and the leads they get ----------
// onStatus refreshes the set-up progress (2 of 5, 3 of 5) the moment trades or licences are saved, not only after a reload.
function Business({ biz, tab, setTab, onSaved, onStatus }: { biz: Biz | null; tab: "profile" | "leads"; setTab: (t: "profile" | "leads") => void; onSaved: (b: Biz) => void; onStatus: () => void }) {
  return (
    <div className="bz-business">
      <h1>Your business</h1>
      <p className="bz-sub">What customers see, and the leads you get</p>
      <div className="bz-seg2">
        <button className={tab === "profile" ? "on" : ""} onClick={() => setTab("profile")}>Details and licences</button>
        <button className={tab === "leads" ? "on" : ""} onClick={() => setTab("leads")}>Trades and areas</button>
      </div>
      {tab === "profile" ? <Profile biz={biz} onSaved={onSaved} onStatus={onStatus} /> : <LeadsYouGet onStatus={onStatus} />}
    </div>
  );
}

function Saved({ on }: { on: boolean }) { return on ? <div className="bz-saved">{Icon.tick("#fff", 18)}Saved</div> : null; }

function Profile({ biz, onSaved, onStatus }: { biz: Biz | null; onSaved: (b: Biz) => void; onStatus: () => void }) {
  const { session } = useSession();
  const [b, setB] = useState({ kind: biz?.kind ?? "", abn: biz?.abn ?? "", acn: "", gst: false, name: biz?.name ?? "", address: biz?.address ?? "", dial: biz?.dial ?? "61", phone: biz?.phone ?? "", email: biz?.email ?? session?.user.email ?? "", website: biz?.website ?? "", established: biz?.established ? String(biz.established) : "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pickBiz, setPickBiz] = useState<"town" | "year" | null>(null);
  // The address is one line, "street, town STATE": the street is typed, the town is picked, the same as the phone app.
  const addr = splitAddress(b.address);
  const setAddr = (street: string, town: string) => set({ address: town ? `${street.trim()}, ${town}` : street });
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [add, setAdd] = useState(false);
  useEffect(() => { rpc<{ acn: string | null; gst: boolean | null }>("trade_business").then((x) => x && setB((o) => ({ ...o, acn: x.acn ?? "", gst: !!x.gst }))).catch(() => {}); }, []);
  const set = (x: Partial<typeof b>) => { setErr(""); setB({ ...b, ...x }); };
  const save = async () => {
    const miss = !b.kind ? "Select sole trader or company" : !b.name.trim() ? "Add your business name" : !validAbn(b.abn) ? "That ABN isn't valid. Check the 11 digits."
      : addr.street.trim().length < 3 ? "Add your street address" : !addr.town ? "Select your town or suburb" : "";
    if (miss) { setErr(miss); return; }
    setBusy(true); setErr("");
    try {
      // A business that picked "Get jobs for my trade business" in the console has no worker record yet (that used to be made
      // only by the phone app), so saving said "Finish your sign-up first" with no way to do it. Make it here; it's safe to repeat.
      await rpc("become_worker");
      await rpc("trade_save_business", { p: { ...b, kind: b.kind || null } });
      const x = await rpc<Biz>("trade_business"); onSaved(x);
      setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const latest = mine ? latestCreds(mine.creds) : new Map();
  const credName = (id: number) => cat?.creds.find((c) => c.id === id)?.name ?? "Licence";
  return (
    <>
      <Saved on={saved} />
      <div className="bz-cols">
        <section className="bz-card">
          <h2 className="sh">Details</h2>
          <div className="bz-seg">{(["sole", "company"] as const).map((k) => <button key={k} className={b.kind === k ? "on" : ""} onClick={() => set({ kind: k })}>{k === "sole" ? "Sole trader" : "Company"}</button>)}</div>
          <label className="bz-f"><span>Business name</span><input value={b.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="bz-f"><span>ABN</span><input value={b.abn} inputMode="numeric" onChange={(e) => set({ abn: e.target.value })} /></label>
          {b.kind === "company" && <label className="bz-f"><span>ACN</span><input value={b.acn} inputMode="numeric" onChange={(e) => set({ acn: e.target.value })} /></label>}
          <div className="bz-seg">{([true, false] as const).map((g) => <button key={String(g)} className={b.gst === g ? "on" : ""} onClick={() => set({ gst: g })}>{g ? "Registered for GST" : "Not registered for GST"}</button>)}</div>
          {/* One phone field with the country code inside it (brand rule), not two boxes */}
          <div className="bz-f"><span>Phone</span>
            <div className="bz-phone1">
              <input className="cc" aria-label="Country code" value={"+" + String(b.dial ?? "").replace(/\D/g, "")} inputMode="tel" onChange={(e) => set({ dial: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
              <input aria-label="Phone" value={b.phone} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} />
            </div>
          </div>
          <label className="bz-f"><span>Email</span><input value={b.email} type="email" inputMode="email" onChange={(e) => set({ email: e.target.value })} /></label>
          <label className="bz-f"><span>Street address</span><input value={addr.street} placeholder="For example, 12 Smith Street" onChange={(e) => setAddr(e.target.value.replace(/,/g, ""), addr.town)} /></label>
          <div className="bz-f"><span>Town or suburb</span><button type="button" className={`bz-pick${addr.town ? "" : " ph"}`} onClick={() => setPickBiz("town")}>{addr.town || "Select"}{Icon.down("var(--emerald)")}</button></div>
          <label className="bz-f"><span>Website</span><input value={b.website} onChange={(e) => set({ website: e.target.value })} placeholder="Optional" /></label>
          <div className="bz-f"><span>Year started</span><button type="button" className={`bz-pick${b.established ? "" : " ph"}`} onClick={() => setPickBiz("year")}>{b.established || "Optional"}{Icon.down("var(--emerald)")}</button></div>
          {pickBiz === "year" && <SearchPicker title="Year started" placeholder="Search years" value={b.established ? [Number(b.established)] : []}
            options={YEARS.map((y) => ({ id: y, label: String(y) }))} onClose={() => setPickBiz(null)} onChange={(v) => set({ established: v.length ? String(v[0]) : "" })} />}
          {pickBiz === "town" && <SuburbPicker title="Town or suburb" why="Where your business is. Customers see it on your business page." value={null}
            onClose={() => setPickBiz(null)} onPick={(t) => { setAddr(addr.street, `${t.name} ${t.state}`); setPickBiz(null); }} />}
        </section>
        <section className="bz-card">
          <h2 className="sh">Licences and insurance</h2>
          <p className="bz-meta">If one expires, you stop getting jobs until it's renewed. We remind you 30 days and 7 days before it expires.</p>
          {[...latest.values()].map((c) => (
            <div key={c.id} className="bz-lic">
              <span><b>{credName(c.credential_type_id)}{c.number ? ` ${c.number}` : ""}</b><small>{c.expiry ? `Expires ${new Date(c.expiry).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : ""}</small></span>
              <em className={c.status}>{c.status === "verified" ? <>{Icon.tick("var(--emerald)", 14)}Checked</> : c.status === "pending" ? "Checking" : "Not accepted"}</em>
            </div>
          ))}
          {!latest.size && <p className="bz-empty">You haven't added any yet.</p>}
          <button className="btn primary" onClick={() => setAdd(true)}>{Icon.plus("#fff")}Upload a licence or insurance</button>
        </section>
      </div>
      <div className="bz-savebar">{err && <span className="err">{err}</span>}<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("#fff")}{busy ? "Saving" : "Save"}</button></div>
      {add && cat && <div className="bz-overlay"><AddCredential types={cat.creds} initial={null} onBack={() => setAdd(false)} onSaved={() => { setAdd(false); load(); onStatus(); }} /></div>}
    </>
  );
}

function LeadsYouGet({ onStatus }: { onStatus: () => void }) {
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [types, setTypes] = useState<{ id: number; skill_id: number; name: string; sort: number }[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [trades, setTrades] = useState<number[] | null>(null);
  const [areas, setAreas] = useState<{ radius_km: number; base: { id: number; name: string; postcode: string | null } | null; extra: Area[] } | null>(null);
  const [radius, setRadius] = useState(30);
  const [extra, setExtra] = useState<Area[]>([]);
  const [q, setQ] = useState("");
  // The base suburb the distance is measured from. A business set up in the console had none (only the phone app asked),
  // so it was "Getting jobs" but no job could ever reach it. Now it's picked here, and saving needs it.
  const [base, setBase] = useState<{ id: number; name: string; postcode: string | null } | null>(null);
  const [bq, setBq] = useState("");
  // Typing replaces the saved suburb in the box; leaving it empty shows the saved one again.
  const [bEdit, setBEdit] = useState(false);
  const [bHits, setBHits] = useState<(Area & { state: string; km: number | null })[]>([]);
  const [hits, setHits] = useState<(Area & { state: string; km: number | null })[]>([]);
  const [addTrade, setAddTrade] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    sb.from("skill_types").select("id,skill_id,name,sort").eq("active", true).order("sort").then(({ data }) => setTypes((data ?? []) as typeof types));
    rpc<number[]>("my_skill_types").then((x) => setPicked(x ?? [])).catch(() => setPicked([]));
    rpc<typeof areas>("my_areas").then((a) => { setAreas(a); if (a) { setRadius(a.radius_km ?? 20); setExtra(a.extra ?? []); setBase(a.base); } }).catch(() => {});
  }, []);
  const tradeSkills = useMemo(() => (cat?.skills ?? []).filter((k) => (k as { trade?: boolean }).trade && k.kind === "skill"), [cat]);
  useEffect(() => { if (mine && cat && trades == null) setTrades(mine.skills.filter((id) => tradeSkills.some((k) => k.id === id))); }, [mine, cat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return; }
    const h = setTimeout(() => rpc<typeof hits>("area_find", { p_q: t }).then((x) => setHits(x ?? [])).catch(() => setHits([])), 200);
    return () => clearTimeout(h);
  }, [q]);
  useEffect(() => {
    const t = bq.trim();
    if (t.length < 2) { setBHits([]); return; }
    const h = setTimeout(() => rpc<typeof bHits>("area_find", { p_q: t }).then((x) => setBHits(x ?? [])).catch(() => setBHits([])), 200);
    return () => clearTimeout(h);
  }, [bq]);
  if (!cat || !picked || trades == null) return <Loading />;
  const mineTrades = tradeSkills.filter((k) => trades.includes(k.id));
  const has = (id: number) => extra.some((a) => a.id === id);
  const addAreas = (list: Area[]) => { setExtra([...extra, ...list.filter((a) => !has(a.id))]); setQ(""); };
  const pc = /^\d{4}$/.test(q.trim()) ? hits.filter((h) => h.postcode === q.trim()) : [];
  const codes = [...new Set(extra.map((a) => a.postcode ?? "Other"))];
  const save = async () => {
    const missing = mineTrades.find((k) => types.some((t) => t.skill_id === k.id) && !types.some((t) => t.skill_id === k.id && picked.includes(t.id)));
    if (missing) { setErr(`Tick the jobs you do in ${missing.name.toLowerCase()}.`); return; }
    if (!base) { setErr("Add your base suburb so you get jobs near you."); return; }
    setBusy(true); setErr("");
    try {
      await rpc("trade_set_trades", { p_skills: trades });
      // Join as a tradie (Standard, free): jobs only go to businesses on a tradie plan. The app did this when picking a plan;
      // the console never did, so a console-only business never saw a job. Safe to repeat, and it keeps Premium if they have it.
      if (trades.length) await rpc("trade_join", { p_plan: "standard", p_billing: "year", p_business: null });
      for (const k of tradeSkills.filter((x) => types.some((t) => t.skill_id === x.id))) {
        await rpc("save_skill_types", { p_skill: k.id, p_types: trades.includes(k.id) ? types.filter((t) => t.skill_id === k.id && picked.includes(t.id)).map((t) => t.id) : [] });
      }
      if (base.id !== areas?.base?.id || radius !== areas?.radius_km) await api("worker_save", { base_suburb_id: base.id, radius_km: radius });
      await rpc("save_extra_areas", { p_suburbs: extra.map((a) => a.id) });
      await load(); onStatus();
      setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  return (
    <>
      <Saved on={saved} />
      <div className="bz-cols">
        <section className="bz-pn bz-box bz-trades">
          <h2 className="bz-h2 sh">Trades you take</h2>
          <p className="bz-meta">You only get jobs for the trades and jobs you tick</p>
          {mineTrades.map((k) => {
            const list = types.filter((t) => t.skill_id === k.id);
            const photo = tradePhoto(k.name);
            return (
              <div key={k.id} className="bz-trade">
                <div className="h"><i style={photo ? { backgroundImage: `url(${photo})` } : undefined} /><span><b>{k.name}</b><small>{list.length ? `${list.filter((t) => picked.includes(t.id)).length} of ${list.length} jobs ticked` : `You get all ${k.name.toLowerCase()} jobs`}</small></span>
                  {list.length > 1 && (() => { const all = list.every((t) => picked.includes(t.id)); return (
                    <button className="btn stone small" onClick={() => { setErr(""); setPicked(all ? picked.filter((id) => !list.some((t) => t.id === id)) : [...new Set([...picked, ...list.map((t) => t.id)])]); }}>{all ? "Clear all" : "Tick all"}</button>); })()}
                  <button className="btn stone small" onClick={() => setTrades(trades.filter((x) => x !== k.id))}>Remove</button></div>
                {list.length > 0 && <div className="bz-ticks2">{list.map((t) => {
                  const on = picked.includes(t.id);
                  return <button key={t.id} className={`bz-check${on ? " on" : ""}`} onClick={() => { setErr(""); setPicked(on ? picked.filter((x) => x !== t.id) : [...picked, t.id]); }}><i>{on && Icon.tick("#fff", 14)}</i>{t.name}</button>;
                })}</div>}
              </div>
            );
          })}
          {!mineTrades.length && <div className="bz-none left">No trades picked yet</div>}
          <button className="btn primary bz-addtrade" onClick={() => setAddTrade(true)}>{Icon.plus("#fff")}{mineTrades.length ? "Add another trade" : "Add a trade"}</button>
        </section>
        <section className="bz-pn bz-box">
          <h2 className="bz-h2 sh">Where you work</h2>
          <p className="bz-meta">Set how far you travel from your base, and add any suburbs or postcodes further out</p>
          <label className="bz-f"><span>Your base suburb</span><input value={bEdit || !base ? bq : `${base.name} ${base.postcode ?? ""}`.trim()} placeholder="Where you work from, like Edge Hill" onChange={(e) => { setBEdit(true); setBq(e.target.value); }} onFocus={() => { setBEdit(true); setBq(""); }} onBlur={() => { if (!bq.trim()) setBEdit(false); }} /></label>
          {bHits.length > 0 && <div className="bz-hits">{bHits.map((h) => <button key={h.id} onClick={() => { setBase({ id: h.id, name: h.name, postcode: h.postcode ?? null }); setBq(""); setBEdit(false); setBHits([]); setErr(""); }}><b>{h.name} {h.postcode}</b><small>{h.state}</small></button>)}</div>}
          {base && <AreaMap suburb={base.id} km={radius} />}
          <div className="bz-radius"><b>{radius} km</b><input type="range" min={5} max={150} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /><small>from {base ? `${base.name} ${base.postcode ?? ""}` : "your base"}</small></div>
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
        onClose={() => setAddTrade(false)} onChange={(v) => {
          // A newly added trade starts with all its jobs ticked: most trades do them all, and unticking the odd one is quicker.
          const next = v.map(Number); const added = next.filter((id) => !(trades ?? []).includes(id));
          setTrades(next);
          if (added.length) setPicked([...new Set([...(picked ?? []), ...types.filter((t) => added.includes(t.skill_id)).map((t) => t.id)])]);
        }} />}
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

// ---------- Quoting, while pay-per-lead is off: sending a quote is free ----------
const QUOTE_STATE: Record<string, string> = { pending: "waiting for the customer", accepted: "you won the job", declined: "they chose someone else", expired: "closed", withdrawn: "you withdrew it" };
function QuoteForm({ o, onSent, onGone }: { o: Offer; onSent: () => void; onGone: () => void }) {
  const toast = useToast();
  // Fast and right: the customer's own time is selected, their usual quote for this kind of job is filled in,
  // and the price that wins here sits under the price as they type. One click sends it.
  const times = useMemo(() => [...(o.start_at && !o.asap && new Date(o.start_at).getTime() > Date.now() ? [{ id: o.start_at, label: "Their time: " + new Date(o.start_at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) }] : []), ...comeTimes(o.asap ? null : o.start_at)], [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [price, setPrice] = useState("");
  const [at, setAt] = useState(times[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [usual, setUsual] = useState(false);
  const [ins, setIns] = useState<Insight | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    setPrice(""); setNote(""); setErr(""); setUsual(false); setAt(times[0]?.id ?? ""); setIns(null);
    rpc<{ price_cents: number; included: string | null } | null>("quote_template_for", { p_job: o.id }).then((t) => {
      if (t?.price_cents) { setPrice(String(t.price_cents / 100)); setNote(t.included ?? ""); setUsual(true); }
    }).catch(() => {});
    rpc<Insight | null>("price_insight", { p_job: o.id }).then(setIns).catch(() => {});
  }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cents = Math.round(Number(price.replace(/[^\d.]/g, "")) * 100);
  const send = async () => {
    if (!cents) return setErr("Add your price.");
    if (!at) return setErr("Select when you can come.");
    setBusy(true); setErr("");
    try {
      await rpc("offer_job", { p_job: o.id, p_price_cents: cents, p_included: note.trim() || null, p_can_come_at: at });
      rpc("quote_template_save", { p_job: o.id, p_price_cents: cents, p_included: note }).catch(() => {});
      const who = o.business_name || (o.customer_name ?? "").trim().split(" ")[0]; toast(who ? `Quote sent to ${who}` : "Quote sent"); onSent();
    } catch (e) { const m = errText(e); setErr(m.replace(/^PAY_FEES: /, "")); if (/taken|not available|all the quotes|closed/i.test(m)) onGone(); }
    setBusy(false);
  };
  return (
    <form className="bz-quoteform" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <h3 className="sh">Your quote{usual && <em className="cx-pill ok">Your usual for this job</em>}</h3>
      <div className="bz-qrow">
        <label className="field big"><span className="k">Your price, including GST</span><input inputMode="decimal" value={price} placeholder="$" autoFocus onChange={(e) => { setPrice(e.target.value); setUsual(false); setErr(""); }} /></label>
        <button type="button" className="field big sel" onClick={() => setPick(true)}><span className="k">When you can come</span><span className="v">{times.find((t) => t.id === at)?.label ?? "Select"}</span></button>
      </div>
      {ins && ins.source !== "none" && ins.low != null && ins.high != null && <WinBar ins={ins} cents={cents} />}
      <label className="field big"><span className="k">What's included</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example, parts, labour and rubbish removal" /></label>
      {err && <p className="err">{err}</p>}
      <div className="cx-sendrow">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Sending" : <>Send quote{cents ? `, ${$(cents)}` : ""} {Icon.arrow("#fff")}</>}</button>
        <span>Sending a quote is free. Your price is saved as your usual for this job.</span>
      </div>
      {pick && <SearchPicker title="When you can come" search={false} value={at ? [at] : []} options={times} onClose={() => setPick(false)} onChange={(v) => { setAt(String(v[0])); setPick(false); }} />}
    </form>
  );
}

interface Insight { source: "won" | "guide" | "none"; count: number; low?: number; mid?: number; high?: number }
// Where their price sits against the price that wins: from real quotes customers picked near here, or the price guide until there are enough.
function WinBar({ ins, cents }: { ins: Insight; cents: number }) {
  const lo = ins.low!, hi = ins.high!, mid = ins.mid ?? Math.round((lo + hi) / 2);
  const min = Math.round(lo * 0.7), max = Math.round(hi * 1.25);
  const at = (c: number) => Math.min(100, Math.max(0, ((c - min) / (max - min)) * 100));
  const [word, tone] = !cents ? ["", ""] : cents <= mid ? ["Likely to win", "ok"] : cents <= hi ? ["Could win", "wait"] : ["Higher than most", "act"];
  return (
    <div className="cx-win">
      <div className="cx-win-top"><span><b>{ins.source === "won" ? "Price that wins here" : "Usual price for this job"}</b><small>{ins.source === "won" ? `Based on ${ins.count} quotes customers selected near here` : "Based on the Mahi Man price guide until there are enough jobs near here"}</small></span>{word && <em className={`cx-pill ${tone}`}>{word}</em>}</div>
      <div className="cx-win-bar">
        <i className="band" style={{ left: `${at(lo)}%`, width: `${at(hi) - at(lo)}%` }} />
        <i className="mid" style={{ left: `${at(mid)}%` }} />
        {cents > 0 && <i className="you" style={{ left: `${at(cents)}%` }}><span>You</span></i>}
      </div>
      <div className="cx-win-lbl"><span style={{ left: `${at(lo)}%` }}>{$(lo)}</span><span style={{ left: `${at(mid)}%` }}>{$(mid)}</span><span style={{ left: `${at(hi)}%` }}>{$(hi)}</span></div>
    </div>
  );
}

// The tradie's won trade jobs, shaped like a quote (status "accepted") so the Won tab and the Fees page count use them.
async function wonJobs(): Promise<(MyOffer & { won_at: string })[]> {
  const uid = (await sb.auth.getUser()).data.user?.id;
  if (!uid) return [];
  const { data, error } = await sb.from("job_offers")
    .select("job_id, price_cents, can_come_at, included, created_at, jobs!inner(id, title, trade, status, customer_id, accepted_at, expires_at:decide_by, suburbs!jobs_suburb_id_fkey(name), job_types(name))")
    .eq("worker_id", uid).eq("status", "chosen").eq("jobs.trade", true).neq("jobs.status", "cancelled")
    .order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  type Row = { job_id: string; price_cents: number | null; can_come_at: string | null; included: string | null; created_at: string;
    jobs: { title: string | null; customer_id: string; accepted_at: string | null; suburbs: { name: string } | null; job_types: { name: string } | null } };
  const rows = (data ?? []) as unknown as Row[];
  const names = await Promise.all(rows.map((r) => rpc<{ full_name: string }[]>("person_card", { p_person: r.jobs.customer_id }).then((c) => c?.[0]?.full_name ?? "").catch(() => "")));
  return rows.map((r, i) => ({ job_id: r.job_id, title: r.jobs.title || r.jobs.job_types?.name || "Job", category: null, icon: "other", suburb: r.jobs.suburbs?.name ?? "",
    pay_cents: r.price_cents ?? 0, eta_minutes: 0, expires_at: r.created_at, status: "accepted", customer_name: names[i] || "Your customer", trade: true,
    can_come_at: r.can_come_at, included: r.included, cover_path: null, won_at: r.jobs.accepted_at ?? r.created_at }));
}

function YourQuote({ q }: { q: MyOffer & { id: string } }) {
  const won = q.status === "accepted";
  return (
    <div className="bz-detail">
      <Photos jobId={q.job_id} />
      <div className="bz-dbody">
        <h2>{q.title}</h2>
        <span className="bz-meta">{q.suburb}. {QUOTE_STATE[q.status] ? QUOTE_STATE[q.status].replace(/^./, (c) => c.toUpperCase()) : q.status}</span>
        <Facts rows={[["Your price", $(q.pay_cents)], ["You can come", q.can_come_at ? new Date(q.can_come_at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null], ["Included", q.included], ["Customer", won ? q.customer_name : q.customer_name.split(" ")[0]]]} />
        {won ? <Messages jobId={q.job_id} first={q.customer_name.split(" ")[0]} /> : <span className="bz-lock">{Icon.lock("var(--muted)")}You see their name, phone and street address when they select your quote.</span>}
      </div>
    </div>
  );
}

// Billing while quoting: sending quotes is free and Mahi Man takes nothing from a job. Premium, and anything still owing.
function FeesBilling({ ts, failed, onChanged, wonThisMonth }: { ts: TradeStatus | null; failed?: boolean; onChanged: () => void; wonThisMonth?: number | null }) {
  const toast = useToast();
  const [paying, setPaying] = useState(false);
  if (!ts) return <Loading failed={failed} onRetry={onChanged} />;
  const due = ts.owed.filter((x) => x.status !== "claimed");
  const dueCents = due.reduce((t, x) => t + x.amount_cents, 0);
  if (paying && due.length) return (
    <CxSheet title="Pay what's owing" why="Pay by bank transfer with the reference below, then confirm it here so we can match it." onBack={() => setPaying(false)} foot={null}>
      <BankPay title={due.length === 1 ? `For ${due[0].job}` : `${due.length} payments`} sub={due.map((x) => x.reference).join(", ")} amount={dueCents} pay={ts.pay} reference={due[0].reference}
        note="We check your payment within 24 hours."
        onConfirm={async (c) => { for (const x of due) await rpc("trade_claim_paid", { p_id: x.id, ...claimArgs(c) }); setPaying(false); toast("Thanks. We're checking your payment."); onChanged(); }} />
    </CxSheet>
  );
  return (<>
    <section className="cx-kfig">
      <div><small>Jobs won this month</small><b>{wonThisMonth ?? ts.won_this_month}</b><span>Customers who selected you</span></div>
      <div><small>Your plan</small><b>{premium(ts) ? "Premium" : "Standard"}</b><span>Sending quotes is free</span></div>
      <div><small>Premium</small><b>{$(ts.prices.year_cents)}</b><span>Per year</span></div>
    </section>
    <PremiumPlan ts={ts} onChanged={onChanged} />
    {ts.owed.length > 0 && <Panel title="To pay" sub="Pay by bank transfer with the reference shown." right={dueCents > 0 ? <button className="btn primary" onClick={() => setPaying(true)}>Pay {$(dueCents)}</button> : undefined}>
      {(
        <table className="cx-table">
          <thead><tr><th>Job</th><th>Reference</th><th>Status</th><th className="r">Amount</th></tr></thead>
          <tbody>{ts.owed.map((x) => (
            <tr key={x.id}><td><b>{x.job}</b><small>{shortDay(x.created_at)}</small></td><td>{x.reference}</td>
              <td><span className={`cx-pill ${x.status === "claimed" ? "wait" : "act"}`}>{x.status === "claimed" ? "Checking your payment" : "To pay"}</span></td><td className="r"><b>{$(x.amount_cents)}</b></td></tr>
          ))}</tbody>
        </table>
      )}
    </Panel>}
  </>);
}

// ---------- Get work: Premium, the plan itself. Go Premium (with a second check, it's money), the invoice, paying it,
// and stopping it. Same rules and RPCs as the app (premium_request, trade_claim_paid, trade_order_cancel, trade_stop). ----------
function PremiumPlan({ ts, onChanged, bare, over = 99999 }: { ts: TradeStatus; onChanged: () => void; bare?: boolean; over?: number }) {
  const toast = useToast();
  const [sure, setSure] = useState<null | "go" | "stop" | "cancel">(null);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const pl = ts.plan, o = ts.order && (ts.order.kind ?? "plan") === "plan" ? ts.order : null;
  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    try { await rpc(fn, args); toast(done); setSure(null); onChanged(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const day = (d?: string | null) => d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "";
  if (paying && o) return (
    <CxSheet title="Pay for Premium" why="Pay by bank transfer with the reference below, then confirm it here so we can match it." onBack={() => setPaying(false)} foot={null}>
      <BankPay title="Premium, yearly" sub={`TR-${o.id}`} amount={o.amount_cents} pay={ts.pay} reference={`TR-${o.id}`}
        note="We check your payment within 24 hours. Premium starts the moment it's confirmed."
        onConfirm={async (c) => { await rpc("trade_claim_paid", { p_id: o.id, ...claimArgs(c) }); setPaying(false); toast("Thanks. We're checking your payment."); onChanged(); }} />
    </CxSheet>
  );
  return (
    <section className={`cx-zone${bare ? "" : " cx-gold"}`}>
      <div className="cxg-l">
      <h2 className="cx-zh">{bare ? "Step 1: Premium" : "Premium"}</h2>
      {freeRun(ts) ? (
        <div className="cx-plan on">
          <span><b>You're on Premium, free</b><small>{freeLine(ts)} on jobs of {$(over + 1)} and up. Then Premium is {$(ts.prices.year_cents)} a year.</small></span>
        </div>
      ) : pl?.premium ? (
        <div className="cx-plan on">
          <span><b>{pl.status === "stopped" ? "Premium won't renew" : "You're on Premium"}</b>
            <small>{pl.status === "stopped" ? `Premium runs until ${day(pl.renews_at)}. After that, jobs of $1,000 and up close to you.` : `Premium renews on ${day(pl.renews_at)}.`}</small></span>
          {pl.status === "active" && (sure === "stop"
            ? <span className="cx-sure"><small>Stop Premium? It runs until {day(pl.renews_at)}. After that, jobs of $1,000 and up close to you.</small><button className="btn stone" disabled={busy} onClick={() => setSure(null)}>{Icon.back("currentColor")}Keep it</button><button className="btn primary" disabled={busy} onClick={() => run("trade_stop", {}, "Premium won't renew")}>{Icon.x("currentColor")}Stop</button></span>
            : <button className="btn stone" onClick={() => setSure("stop")}>Stop Premium</button>)}
        </div>
      ) : o ? (
        <div className="cx-plan wait">
          <span><b>{o.status === "claimed" ? "Premium: checking your payment" : `Premium: ${$(o.amount_cents)} invoice to pay`}</b>
            <small>{o.status === "claimed" ? "This usually takes up to 24 hours. Premium starts as soon as your payment is confirmed." : `Pay by bank transfer using the reference TR-${o.id}. Premium starts once your payment is confirmed.`}</small></span>
          {o.status !== "claimed" && (sure === "cancel"
            ? <span className="cx-sure"><small>Cancel this invoice?</small><button className="btn stone" disabled={busy} onClick={() => setSure(null)}>{Icon.back("currentColor")}Keep it</button><button className="btn primary" disabled={busy} onClick={() => run("trade_order_cancel", {}, "Invoice cancelled")}>{Icon.x("currentColor")}Cancel it</button></span>
            : <span className="cx-btns"><button className="btn stone" onClick={() => setSure("cancel")}>{Icon.x("currentColor")}Cancel</button><button className="btn primary" onClick={() => setPaying(true)}>{Icon.card("currentColor")}Pay {$(o.amount_cents)}</button></span>)}
        </div>
      ) : (
        <div className="cx-plan">
          <span><b>Win the bigger jobs</b><em className="cxg-price">{$(ts.prices.year_cents)}<i>a year</i></em>
            <small>Jobs of {$(over + 1)} and up go to Premium members. No contract, stop any time.</small></span>
          {sure === "go"
            ? <span className="cx-sure"><small>Go Premium for {$(ts.prices.year_cents)} a year? We send the invoice now.</small><button className="btn stone" disabled={busy} onClick={() => setSure(null)}>{Icon.back("currentColor")}Back</button><button className="btn primary" disabled={busy} onClick={() => run("premium_request", { p_billing: "year" }, "Invoice sent. Premium starts once it's paid.")}>{Icon.tick("currentColor", 18)}Yes, go Premium</button></span>
            : <button className="btn gold" onClick={() => setSure("go")}>{starIc("currentColor")}Go Premium</button>}
        </div>
      )}
      </div>
      {!bare && <PremiumCard who={ts.business_name} until={pl?.premium ? pl.renews_at : null} />}
    </section>
  );
}

// ---------- Get work: your results. How much work reaches them, what they quote and win, which kinds of work pay,
// how fast they answer, how their prices sit against other quotes, and the Best quality jobs they couldn't see. ----------
interface Results {
  days: number; sent: number; quoted: number; won: number; earned_cents: number; passed: number; month_won: number; month_cents: number;
  locked_best: number; locked_cents: number; top_status: string; levels_auto: boolean;
  kinds: { kind: string; sent: number; quoted: number; won: number; earned: number }[];
  weeks: { week: string; quoted: number; won: number; earned: number }[];
  level: { reviews: number; rating: number | null; jobs_12m: number; leads: number; answered_pct: number | null; price_quotes: number; price_pct: number | null; premium: boolean };
}
function useResults(days: number) {
  const [r, setR] = useState<Results | null>(null);
  const [failed, setFailed] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => { setR(null); setFailed(false); rpc<Results>("trade_results", { p_days: days }).then((x) => { setR(x); setFailed(false); }).catch(() => setFailed(true)); }, [days, n]);
  return { r, failed, retry: () => setN((x) => x + 1) };
}
const pctOf = (a: number, b: number) => (b ? Math.round((100 * a) / b) + "%" : "–");

function TradeResults({ onOpen }: { onOpen: (p: TPage) => void }) {
  const [days, setDays] = useState(90);
  const { r, failed } = useResults(days);
  if (failed) return <p className="cx-quiet">Your results show here once you've had your first job alert.</p>;
  if (!r) return <Loading />;
  const L = r.level;
  const price = L.price_pct == null ? null : L.price_pct <= 95 ? "Below the middle quote" : L.price_pct <= 105 ? "At the middle quote" : "Above the middle quote";
  return <>
    <div className="cx-tabs" role="tablist">
      {([[30, "Last 30 days"], [90, "Last 90 days"], [365, "Last 12 months"]] as [number, string][]).map(([d, l]) => (
        <button key={d} role="tab" aria-selected={days === d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{l}</button>))}
    </div>
    <section className="cx-kfig five">
      <div><small>Jobs sent to you</small><b>{r.sent}</b><span>In your trades and area</span></div>
      <div><small>Quotes sent</small><b>{r.quoted}</b><span>{pctOf(r.quoted, r.sent)} of jobs sent</span></div>
      <div><small>Jobs won</small><b>{r.won}</b><span>{pctOf(r.won, r.quoted)} of your quotes</span></div>
      <div><small>Earned</small><b>{$(r.earned_cents)}</b><span>{r.won ? `${$(Math.round(r.earned_cents / r.won / 100) * 100)} per job on average` : "From jobs won"}</span></div>
      <div><small>Answered in 24 hours</small><b>{L.answered_pct != null ? `${L.answered_pct}%` : "–"}</b><span>{L.answered_pct != null ? `Quoted or passed, from your last ${L.leads} jobs` : "Shows after 5 jobs"}</span></div>
    </section>

    {r.locked_best > 0 && (
      <section className="cx-band gold">
        <span><b>{r.locked_best} Best quality {r.locked_best === 1 ? "job" : "jobs"} in your trades went to other tradies</b>
          <small>{r.locked_cents ? `About ${$(r.locked_cents)} of work. ` : ""}Customers who want the best only send these to Best quality tradies.</small></span>
        <button className="btn primary" onClick={() => onOpen("level")}>See how to get them{Icon.arrow("currentColor")}</button>
      </section>
    )}

    <div className="cx-two">
      <section>
        <h2 className="cx-h3">By kind of work</h2>
        {!r.kinds.length ? <p className="cx-quiet">There's nothing in this period yet.</p> : (
          <div className="cx-ktab">
            <div className="cx-rh"><span>Kind of work</span><span>Sent</span><span>Quoted</span><span>Won</span><span>Earned</span></div>
            {r.kinds.map((k) => (
              <div key={k.kind} className="cx-rr"><b>{k.kind}</b><span>{k.sent}</span><span>{k.quoted}</span><span>{k.won}<small>{k.quoted ? ` ${pctOf(k.won, k.quoted)}` : ""}</small></span><span><b>{$(k.earned)}</b></span></div>))}
          </div>
        )}
        <button className="btn stone" onClick={() => onOpen("business")}>{Icon.filter("currentColor")}Change your trades and area</button>
      </section>
      <section>
        <h2 className="cx-h3">How you compare</h2>
        <div className="cx-facts">
          <div><small>Your prices</small><b>{price ?? "–"}</b><span>{L.price_pct != null ? `Your last ${L.price_quotes} quotes were ${L.price_pct}% of the middle quote on the same jobs` : "Shows after you've quoted 3 jobs that others also quoted on"}</span></div>
          <div><small>Rating</small><b>{L.rating != null ? `${L.rating}★` : "–"}</b><span>{L.reviews ? `From ${L.reviews} review${L.reviews === 1 ? "" : "s"}` : "No reviews yet"}</span></div>
          <div><small>Jobs done</small><b>{L.jobs_12m}</b><span>In the last 12 months</span></div>
          <div><small>Jobs you passed on</small><b>{r.passed}</b><span>{r.sent ? `${pctOf(r.passed, r.sent)} of jobs sent` : "None"}</span></div>
        </div>
      </section>
    </div>

    <section>
      <h2 className="cx-h3">Earned by week</h2>
      <Bars weeks={r.weeks.map((w) => ({ label: new Date(w.week).toLocaleDateString("en-AU", { day: "numeric", month: "short" }), cents: w.earned }))} label="Earned by week" />
    </section>
  </>;
}

// ---------- Get work: Premium and Best quality. The whole process on one page, in order, each step with its own
// button: go Premium, pass every check, send it for checking, and the answer. Best quality jobs only reach tradies who are
// through it. With levels on the numbers (Admin setting), the steps are the numbers instead, and nobody decides. ----------
interface TopState {
  status: "none" | "applied" | "approved" | "declined"; reason: string | null;
  need: { google_rating: number; google_reviews: number; photos: number; refs: number };
  checks: { key: string; ok: boolean; detail: string | null }[];
  google_link: string | null; google_rating: number | null; google_reviews: number | null; refs: { name: string; phone: string; job: string }[] | null;
}
interface Level { stats: Results["level"] & { mm_reviews: number; google_reviews: number }; top: boolean; need: { rating: number; reviews: number; jobs_12m: number; answered_pct: number } }

function BestQuality({ ts, tsFailed, onChanged, onOpen }: { ts: TradeStatus | null; tsFailed?: boolean; onChanged: () => void; onOpen: (p: TPage, tab?: "profile" | "leads") => void }) {
  const toast = useToast();
  const [t, setT] = useState<TopState | null>(null);
  const [lv, setLv] = useState<Level | null>(null);
  const [edit, setEdit] = useState<null | "google" | "refs" | "photos">(null);
  const [busy, setBusy] = useState(false);
  const { r, failed: rFailed, retry: rRetry } = useResults(90);
  const [tFailed, setTFailed] = useState(false);
  const load = () => {
    setTFailed(false);
    rpc<TopState>("top_status").then(setT).catch(() => { setT(null); setTFailed(true); });
    rpc<Level>("my_level").then(setLv).catch(() => setLv(null));
  };
  useEffect(load, []);
  if (!ts || !t || !r) return <Loading failed={(!ts && tsFailed) || (!t && tFailed) || (!r && rFailed)} onRetry={() => { onChanged(); load(); rRetry(); }} />;
  const isPremium = premium(ts);
  const auto = r.levels_auto;
  const ck = (k: string) => t.checks.find((c) => c.key === k);
  const checks: { k: string; label: string; ok: boolean; detail: string; fix?: [string, () => void] }[] = [
    { k: "id", label: "Your ID", ok: !!ck("id")?.ok, detail: ck("id")?.ok ? "Checked" : "Not checked yet", fix: ["Verify your ID", () => go("/verify")] },
    { k: "abn", label: "ABN", ok: !!ck("abn")?.ok, detail: ck("abn")?.detail ?? "Not added", fix: ["Add your ABN", () => onOpen("business", "profile")] },
    { k: "licence", label: "Licence", ok: !!ck("licence")?.ok, detail: (ck("licence")?.detail ?? "Not added").replace(/\s+,/g, ","), fix: ["Add your licence", () => onOpen("business", "profile")] },
    { k: "insurance", label: "Insurance", ok: !!ck("insurance")?.ok, detail: ck("insurance")?.detail ?? "Not added", fix: ["Add your insurance", () => onOpen("business", "profile")] },
    { k: "google", label: `A Google rating of ${t.need.google_rating}★ from ${t.need.google_reviews} or more reviews`, ok: !!ck("google")?.ok, detail: ck("google")?.detail ?? "Not added", fix: [t.google_link ? "Update" : "Add your Google reviews", () => setEdit("google")] },
    { k: "photos", label: `At least ${t.need.photos} photos of your work`, ok: !!ck("photos")?.ok, detail: ck("photos")?.detail ?? "None yet", fix: ["Add photos", () => setEdit("photos")] },
    { k: "refs", label: `${t.need.refs} past customers we can call`, ok: !!ck("refs")?.ok, detail: ck("refs")?.detail ?? "None added", fix: [t.refs?.length ? "Update" : "Add past customers", () => setEdit("refs")] },
  ];
  const nums = lv ? [
    { k: "rating", label: `A rating of ${lv.need.rating}★ or more`, ok: (lv.stats.rating ?? 0) >= lv.need.rating, detail: lv.stats.rating != null ? `${lv.stats.rating}★ from ${lv.stats.reviews} review${lv.stats.reviews === 1 ? "" : "s"}` : "No reviews yet" },
    { k: "reviews", label: `At least ${lv.need.reviews} reviews`, ok: lv.stats.reviews >= lv.need.reviews, detail: `${lv.stats.mm_reviews} on Mahi Man, ${lv.stats.google_reviews} on Google`, fix: ["Add your Google reviews", () => setEdit("google")] as [string, () => void] },
    { k: "jobs", label: `At least ${lv.need.jobs_12m} jobs done`, ok: lv.stats.jobs_12m >= lv.need.jobs_12m, detail: `${lv.stats.jobs_12m} in the last 12 months` },
    { k: "answer", label: `At least ${lv.need.answered_pct}% of jobs answered within 24 hours`, ok: lv.stats.answered_pct == null || lv.stats.answered_pct >= lv.need.answered_pct, detail: lv.stats.answered_pct != null ? `${lv.stats.answered_pct}% of your last ${lv.stats.leads} jobs` : "Shows after 5 jobs" },
  ] : [];
  const steps = auto ? nums : checks;
  const left = steps.filter((s) => !s.ok).length + (isPremium ? 0 : 1);
  const isBest = auto ? !!lv?.top : t.status === "approved";
  const canSend = !auto && isPremium && checks.every((c) => c.ok) && (t.status === "none" || t.status === "declined");
  const send = async () => {
    setBusy(true);
    try { await rpc("top_apply"); toast("Sent. We'll check your details and call your past customers."); load(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const stage = isBest ? "You get Best quality jobs" : t.status === "applied" ? "Being checked" : t.status === "declined" ? "Not approved yet" : left === 0 ? (auto ? "Almost there" : "Ready to send for checking") : `${left} ${left === 1 ? "step" : "steps"} to go`;
  return <>
    <section className={`cx-band ${isBest ? "green" : "gold"}`}>
      <span><b>{stage}</b>
        <small>{isBest ? "Best quality jobs in your trades come to you, as well as every other job."
          : t.status === "applied" ? "We're checking your details and calling your past customers. It takes up to 3 working days."
          : t.status === "declined" ? (t.reason ? `${t.reason} Fix it and send it again.` : "Fix what's missing and send it again.")
          : "Customers who want the best only send their jobs to Best quality tradies. Here's how to get them."}</small></span>
      {r.locked_best > 0 && !isBest && <em>You missed {r.locked_best} in the last 90 days{r.locked_cents ? `, worth about ${$(r.locked_cents)}` : ""}</em>}
    </section>

<PremiumPlan ts={ts} onChanged={() => { onChanged(); load(); }} bare />

    <section className="cx-zone">
      <h2 className="cx-zh">{auto ? "Step 2: Your numbers" : "Step 2: Pass every check"}</h2>
      {auto && <p className="cx-tabsub">These update automatically from your jobs and reviews. Nobody checks them by hand.</p>}
      {steps.map((s) => (
        <div key={s.k} className={`cx-check${s.ok ? " ok" : ""}`}><i>{s.ok ? Icon.tick("#fff", 16) : null}</i>
          <span><b>{s.label}</b><small>{s.detail}</small></span>
          {!s.ok && s.fix && t.status !== "applied" && <button className="btn stone" onClick={s.fix[1]}>{s.fix[0]}</button>}
          {s.ok && s.fix && (s.k === "google" || s.k === "refs" || s.k === "photos") && t.status !== "applied" && t.status !== "approved" && <button className="btn stone" onClick={s.fix[1]}>{s.fix[0] === "Add photos" ? "Add more" : "Update"}</button>}
        </div>))}
    </section>

    {!auto && (
      <section className="cx-zone">
        <h2 className="cx-zh">Step 3: Send it for checking</h2>
        <div className={`cx-check${t.status === "applied" || isBest ? " ok" : ""}`}><i>{t.status === "applied" || isBest ? Icon.tick("#fff", 16) : null}</i>
          <span><b>{isBest ? "Approved" : t.status === "applied" ? "Sent and being checked" : "Send for checking"}</b>
            <small>{isBest ? "Your quotes show the Best quality badge and the checks behind it." : t.status === "applied" ? "We'll let you know as soon as it's done." : canSend ? "Everything's ready. We check it and call your past customers." : "You can send this once you're on Premium and every check above is ticked."}</small></span>
          {!isBest && t.status !== "applied" && <button className="btn primary" disabled={!canSend || busy} onClick={send}>{Icon.tick("currentColor", 18)}Send for checking</button>}
        </div>
      </section>
    )}

    {edit === "google" && <GoogleForm t={t} onBack={() => setEdit(null)} onSaved={() => { setEdit(null); load(); onChanged(); }} />}
    {edit === "refs" && <RefsForm t={t} onBack={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    {edit === "photos" && <WorkPhotos onBack={() => { setEdit(null); load(); }} />}
  </>;
}

// Full-page forms over the console (full bleed, never a part-screen sheet).
function CxSheet({ title, why, onBack, children, foot }: { title: string; why: string; onBack: () => void; children: React.ReactNode; foot: React.ReactNode }) {
  return (
    <div className="cx-sheet" role="dialog" aria-label={title}>
      <header><button className="btn stone small" onClick={onBack}>{Icon.back("currentColor")}Back</button><h2>{title}</h2></header>
      <p className="cx-tabsub">{why}</p>
      <div className="cx-sheet-b">{children}</div>
      {foot && <footer>{foot}</footer>}
    </div>
  );
}

function GoogleForm({ t, onBack, onSaved }: { t: TopState; onBack: () => void; onSaved: () => void }) {
  const [link, setLink] = useState(t.google_link ?? "");
  const [rating, setRating] = useState(t.google_rating ? String(t.google_rating) : "");
  const [reviews, setReviews] = useState(t.google_reviews ? String(t.google_reviews) : "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!/^https?:\/\/\S+\.\S+/.test(link.trim())) return setErr("Add the link to your Google Business profile.");
    if (!Number(rating) || !Number(reviews)) return setErr("Add your rating and your number of reviews.");
    const rt = Number(rating);
    if (!(rt >= 1 && rt <= 5)) return setErr("Add your Google rating, from 1 to 5.");
    setBusy(true);
    try { await rpc("top_save_google", { p_link: link.trim(), p_rating: Number(rating), p_reviews: Number(reviews) }); onSaved(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <CxSheet title="Google reviews" why="We read your reviews from the link, so customers can trust the rating on your quotes." onBack={onBack}
      foot={<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("currentColor", 18)}Save</button>}>
      <label className="field"><span className="k">Google Business profile link</span><input value={link} placeholder="Paste the link" onChange={(e) => { setLink(e.target.value); setErr(""); }} /></label>
      <div className="cx-two tight">
        <label className="field"><span className="k">Rating</span><input inputMode="decimal" value={rating} placeholder="Out of 5" onChange={(e) => { setRating(e.target.value.replace(/[^0-9.]/g, "").slice(0, 3)); setErr(""); }} /></label>
        <label className="field"><span className="k">Reviews</span><input inputMode="numeric" value={reviews} placeholder="How many" onChange={(e) => { setReviews(e.target.value.replace(/[^0-9]/g, "").slice(0, 5)); setErr(""); }} /></label>
      </div>
      {err && <p className="err">{err}</p>}
    </CxSheet>
  );
}

function RefsForm({ t, onBack, onSaved }: { t: TopState; onBack: () => void; onSaved: () => void }) {
  const n = Math.max(t.need.refs, 1);
  const [refs, setRefs] = useState<{ name: string; phone: string; job: string }[]>(() => Array.from({ length: n }, (_, i) => t.refs?.[i] ?? { name: "", phone: "", job: "" }));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (i: number, k: "name" | "phone" | "job", v: string) => { setErr(""); setRefs((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x))); };
  const save = async () => {
    setBusy(true);
    try { await rpc("top_save_refs", { p_refs: refs }); onSaved(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <CxSheet title="Past customers" why={`We call ${n} past customers to hear how the job went. Ask them first.`} onBack={onBack}
      foot={<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("currentColor", 18)}Save</button>}>
      {refs.map((r, i) => (
        <section key={i} className="cx-ref">
          <h3 className="cx-h3">Customer {i + 1}</h3>
          <div className="cx-three">
            <label className="field"><span className="k">Name</span><input value={r.name} onChange={(e) => set(i, "name", e.target.value)} /></label>
            <label className="field"><span className="k">Phone</span><input inputMode="tel" value={r.phone} placeholder="04xx xxx xxx" onChange={(e) => set(i, "phone", e.target.value)} /></label>
            <label className="field"><span className="k">The job you did</span><input value={r.job} placeholder="New hot water system" onChange={(e) => set(i, "job", e.target.value)} /></label>
          </div>
        </section>))}
      {err && <p className="err">{err}</p>}
    </CxSheet>
  );
}

// Photos of past work, by kind of work. Each one is checked by Mahi Man before it counts.
function WorkPhotos({ onBack }: { onBack: () => void }) {
  const toast = useToast();
  const { session } = useSession();
  const [cats, setCats] = useState<{ id: number; name: string }[] | null>(null);
  const [cat, setCat] = useState<number | null>(null);
  const [rows, setRows] = useState<{ id: number; path: string; url: string; status: string; reason: string | null; category_id: number }[]>([]);
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const load = async () => {
    if (!session) return;
    const uid = session.user.id;
    // Their kinds of work: from their trades (skills) and the job types they do.
    const [k, t, p] = await Promise.all([
      sb.from("worker_skills").select("skill:skills(trade, cat:categories(id,name))").eq("worker_id", uid),
      sb.from("worker_job_types").select("job_type:job_types(cat:categories(id,name))").eq("worker_id", uid),
      sb.from("worker_work_photos").select("id,path,status,reason,category_id").eq("worker_id", uid).order("created_at"),
    ]);
    const m = new Map<number, string>();
    let fromSkills = false;
    for (const x of (k.data ?? []) as unknown as { skill: { trade: boolean; cat: { id: number; name: string } | null } | null }[]) if (x.skill?.trade && x.skill.cat) m.set(x.skill.cat.id, x.skill.cat.name);
    fromSkills = m.size > 0;
    for (const x of (t.data ?? []) as unknown as { job_type: { cat: { id: number; name: string } | null } | null }[]) if (x.job_type?.cat && !fromSkills) m.set(x.job_type.cat.id, x.job_type.cat.name);
    const list = [...m].map(([id, name]) => ({ id, name }));
    setCats(list); setCat((c) => c ?? list[0]?.id ?? null);
    const ph = (p.data ?? []) as { id: number; path: string; status: string; reason: string | null; category_id: number }[];
    const urls = ph.length ? await mediaUrls(ph.map((r) => r.path)) : {};
    setRows(ph.map((r) => ({ ...r, url: urls[r.path] ?? "" })));
  };
  useEffect(() => { load(); }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async (files: FileList | null) => {
    if (!files?.length || !session || !cat) return;
    setAdding(true);
    try {
      for (const f of Array.from(files)) {
        const blob = await shrinkImage(f);
        const path = `${session.user.id}/work/${cat}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
        const up = await sb.storage.from("job-media").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        const ins = await sb.from("worker_work_photos").insert({ worker_id: session.user.id, category_id: cat, path, status: "checking" });
        if (ins.error) throw ins.error;
      }
      await load(); toast("Photos added. We check each photo before it shows.");
    } catch (e) { toast(errText(e), "err"); } finally { setAdding(false); if (file.current) file.current.value = ""; }
  };
  // Remove asks first (it deletes the photo for good) and can't run twice.
  const [sure, setSure] = useState<number | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const remove = async (r: { id: number; path: string }) => {
    setRemoving(r.id);
    try { await confirmWrite(sb.from("worker_work_photos").delete().eq("id", r.id).select("id")); await sb.storage.from("job-media").remove([r.path]); setRows((x) => x.filter((y) => y.id !== r.id)); setSure(null); }
    catch (e) { toast(errText(e), "err"); }
    finally { setRemoving(null); }
  };
  const shown = rows.filter((r) => r.category_id === cat);
  const live = rows.filter((r) => r.status === "live").length;
  return (
    <CxSheet title="Photos of your work" why="Add photos of real jobs you've done. Customers see them on your quotes, and they count towards Best quality." onBack={onBack}
      foot={<button className="btn primary" disabled={!cat || adding} onClick={() => file.current?.click()}>{Icon.camera("currentColor")}{adding ? "Adding…" : "Upload photos"}</button>}>
      {cats && !cats.length ? <p className="cx-quiet">Add your trades first, then your photos.</p> : <>
        {cats && cats.length > 1 && <div className="cx-tabs" role="tablist">{cats.map((c) => <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? "on" : ""} onClick={() => setCat(c.id)}>{c.name}</button>)}</div>}
        <p className="cx-quiet">{live} checked and showing. {rows.length - live} waiting to be checked or not used.</p>
        <div className="cx-photos">
          {shown.map((r) => (
            <figure key={r.id}><img src={r.url} alt="" /><figcaption><em className={`cx-stat ${r.status === "live" ? "ok" : "wait"}`}>{r.status === "live" ? "Showing" : r.status === "rejected" ? (r.reason || "Not used") : "Being checked"}</em>
              {sure === r.id
                ? <span className="cx-sure"><small>Remove this photo?</small><button className="btn stone small" disabled={removing === r.id} onClick={() => setSure(null)}>Keep</button><button className="btn danger small" disabled={removing === r.id} onClick={() => remove(r)}>{removing === r.id ? "Removing…" : "Remove"}</button></span>
                : <button className="btn stone small" onClick={() => setSure(r.id)}>{Icon.x("currentColor")}Remove</button>}</figcaption></figure>))}
          {!shown.length && <p className="cx-quiet">No photos for this kind of work yet.</p>}
        </div>
      </>}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
    </CxSheet>
  );
}

// =====================================================================================================================
// The console, redesigned: a dark sidebar that reads as an app frame, a white top bar with the page's main action,
// and white panels on a grey ground, so every part of the screen is clearly a thing. Built around what goes wrong for
// each kind of business: a tradie misses new jobs, quotes slowly without a price guide, loses track of quotes and fees;
// a business that books work can't see what's happening today, what needs them, what it costs and who did it.
// =====================================================================================================================

type CxNav<K extends string> = [K, string, (c: string) => React.ReactNode, number?][];
// The side menu is built like the admin menu (same classes, same look): every item sits in a section, Overview under Home,
// each opening with a full-width green band and a bold heading, an icon on every item, the page you're on as a white bar.
function CxShell<K extends string>({ who, sub, status, nav, groups, side, page, onNav, title, action, children }: {
  who: string; sub?: string; status?: { text: string; ok: boolean } | null; nav: CxNav<K>; groups?: [string, K[]][]; side?: { on: "help" | "work"; go: (s: "help" | "work") => void }; page: K; onNav: (k: K) => void; title: string; action?: React.ReactNode; children: React.ReactNode;
}) {
  const item = (k: K) => { const e = nav.find((x) => x[0] === k); if (!e) return null; const [, l, ic, n] = e;
    return <button key={k} className={page === k ? "adm-link on" : "adm-link"} onClick={() => onNav(k)}><i className="adm-ic" aria-hidden="true">{ic("currentColor")}</i><span>{l}</span>{!!n && <span className="adm-count">{n}</span>}</button>; };
  const grouped = new Set((groups ?? []).flatMap(([, ks]) => ks));
  const loose = nav.filter(([k]) => !grouped.has(k)).map(([k]) => k);
  const account = <button className="cx-acct" onClick={() => nav.some((x) => x[0] === "business") && onNav("business" as K)} title="Business details">
    <span><b>{who}</b>{sub && <small>{sub}</small>}</span>{Icon.chevron("currentColor")}</button>;
  return (
    <div className={`bzc${side ? ` mode-${side.on}` : ""}`}>
      <aside className="cx-side">
        <span className="cx-brand"><img src="/mascot.png" alt="" />Mahi Man<em>Console</em></span>
        {/* The menu names the business. A line under it only when something needs doing (setting up, plan not active). */}
        {status && <div className="cx-org"><span className={`cx-status${status.ok ? " ok" : ""}`}><i />{status.text}</span></div>}
        <div className="cx-nav">
          {loose.length > 0 && <div className="adm-group">{loose.map(item)}</div>}
          {(groups ?? []).map(([label, ks]) => { const shown = ks.filter((k) => nav.some((x) => x[0] === k)); return shown.length ? (
            <div key={label} className="adm-group"><span className="adm-label">{label}</span>{shown.map(item)}</div>) : null; })}
        </div>
        <div className="cx-foot">
          <a href="mailto:hello@mahiman.app">{Icon.help("currentColor")}<span>Help</span></a>
          <button onClick={async () => { if (await sure({ title: "Sign out?", body: side?.on === "work" ? "You'll need to sign in again to see your leads." : "You'll need to sign in again to post or manage your jobs.", yes: "Yes, sign out", no: "Stay signed in", danger: false })) sb.auth.signOut(); }}>{outIcon("currentColor")}<span>Sign out</span></button>
        </div>
      </aside>
      <div className="cx-main">
        {/* The mode, the way Stripe shows test mode and Airbnb shows hosting: a full-width coloured strip across the top of
            every page, saying which side this is, with the one button that switches to the other side. */}
        {side && <div className={`cx-modebar ${side.on}`}>
          <span><b>{side.on === "help" ? "Get help" : "Get work"}</b>{side.on === "help" ? "Post jobs and hire workers for your business" : "Find jobs in your trades and send quotes"}</span>
          <span className="cx-right">{account}<button className="cx-switch2" onClick={() => side.go(side.on === "help" ? "work" : "help")}>{side.on === "help" ? "Switch to Get work" : "Switch to Get help"}{Icon.arrow("currentColor")}</button></span>
        </div>}
        <header className={`cx-top${side ? ` side-${side.on}` : ""}`}>
          {/* Which side you're on is the first thing on every page: "Get help: Overview", "Get work: Jobs to quote". */}
          <h1>{side && <span className="cx-sidelbl">{side.on === "help" ? "Get help" : "Get work"}:</span>}{title}</h1><div className="cx-act">{!side && account}{action}</div></header>
        <main className="cx-body">{children}</main>
      </div>
    </div>
  );
}

function Kpis({ items }: { items: [string, React.ReactNode, string, (() => void)?][] }) {
  return (
    <section className="cx-kpis">
      {items.map(([k, v, s, go2]) => (
        <button key={k} className="cx-kpi" onClick={go2} disabled={!go2}><small>{k}</small><b>{v}</b><span>{s}</span></button>
      ))}
    </section>
  );
}

function Panel({ title, sub, right, children, className }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`cx-panel${className ? " " + className : ""}`}>
      <header><span><h2>{title}</h2>{sub && <small>{sub}</small>}</span>{right}</header>
      {children}
    </section>
  );
}

const shortDay = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) : "";
const shortWhen = (iso: string | null | undefined, asap?: boolean) => asap ? "As soon as possible" : iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).replace(",", "") : "";
const range = (b?: [number, number] | null) => b ? `${$k(b[0])} to ${$k(b[1])}` : "";

// ---------- Tradies (quoting) ----------
type TPage = "overview" | "jobs" | "customers" | "results" | "level" | "offer" | "help" | "billing" | "business" | "me";
const T_PAGES: TPage[] = ["overview", "jobs", "customers", "results", "level", "offer", "billing", "business", "me"];
export function TradieConsole({ biz, profileName, steps, idState, done, ts, tsFailed, onReload, bizTab, setBizTab, setBiz, onSwitch }: {
  biz: Biz | null; profileName: string; steps: SetupSteps; idState: string; done: number; ts: TradeStatus | null; tsFailed?: boolean; onReload: () => void;
  bizTab: "profile" | "leads"; setBizTab: (t: "profile" | "leads") => void; setBiz: (b: Biz) => void; onSwitch: () => void;
}) {
  // Set up happens on its own screen before the console opens. Jobs come in once insurance and licences are checked.
  const checking = (ts?.pending_licences?.length ?? 0) > 0 || (ts != null && !ts.insured);
  const live = steps.details && steps.trades && steps.licences;
  void done; void idState;
  // Only a Get work page: a Get help page left in the address (post, people, statement) would open a blank page here.
  const [page, setPage] = useState<TPage>(() => { const p = new URLSearchParams(location.search).get("p") as TPage | null; return p && T_PAGES.includes(p) ? p : "overview"; });
  const [fresh, setFresh] = useState<Offer[] | null>(null);
  const [quotes, setQuotes] = useState<MyOffer[] | null>(null);
  // A failed load keeps what was showing; with nothing loaded yet it says so, instead of "No new jobs right now".
  const [freshFailed, setFreshFailed] = useState(false);
  const [quotesFailed, setQuotesFailed] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const load = () => {
    if (!live) { setFresh([]); setQuotes([]); return; }
    availableJobs().then((x) => {
      const list = (x ?? []).filter((o) => (o as Offer & { trade?: boolean }).trade !== false && o.can_reply !== false);
      // A new job in their trades: a short chime, so the office hears it without watching the screen.
      const ids = new Set(list.map((o) => o.id));
      if (seen.current && list.some((o) => !seen.current!.has(o.id))) chime();
      seen.current = ids;
      setFresh(list); setFreshFailed(false);
    }).catch(() => setFreshFailed(true));
    // Open quotes come from my_offers; jobs won come from the jobs themselves (my_offers never lists a won quote, so the
    // Won tab always said 0). Won = selected on a trade job that wasn't cancelled, the same rule as Your results.
    Promise.all([rpc<MyOffer[]>("my_offers"), wonJobs()])
      .then(([x, won]) => { setQuotes([...(x ?? []).filter((o) => o.trade !== false), ...won]); setQuotesFailed(false); })
      .catch(() => setQuotesFailed(true));
  };
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const go2 = (p: TPage, id?: string) => { setPage(p); if (id !== undefined) setFocus(id); history.replaceState(null, "", `/console?p=${p}`); window.scrollTo(0, 0); };
  const nav: CxNav<TPage> = [["overview", "Overview", (c) => Icon.home(c)], ["jobs", "Jobs to quote", (c) => Icon.msg(c), fresh?.length], ["customers", "Your customers", (c) => Icon.person(c)], ["results", "Your results", (c) => chartIc(c)], ["level", "Best quality jobs", (c) => starIc(c)], ["offer", "Your offer", (c) => <TagIcon c={c} s={22} />], ["billing", "Fees and billing", (c) => Icon.card(c)], ["business", "Business details", (c) => bizIcon(c)], ["me", "Your account", (c) => Icon.person(c)]];
  const titles: Record<TPage, string> = { overview: "Overview", jobs: "Jobs to quote", customers: "Your customers", results: "Your results", level: "Best quality jobs", offer: "Your offer", help: "Post a job", billing: "Fees and billing", business: "Business details", me: "Your account" };
  return (
    <CxShell who={biz?.name || profileName || "Your business"} status={checking ? { text: "Checking your insurance and licences", ok: false } : null}
      nav={nav} groups={[["Jobs", ["jobs", "customers", "results"]], ["Grow", ["level", "offer"]], ["Money", ["billing"]], ["Account", ["business", "me"]]]} side={{ on: "work", go: () => onSwitch() }} page={page} onNav={(k) => go2(k)} title={titles[page]}
      action={page === "jobs" ? <button className="btn stone" onClick={() => { setBizTab("leads"); go2("business"); }}>{Icon.filter("var(--ink)")}Trades and areas</button> : live ? <button className="btn primary" onClick={() => go2("jobs")}>See new jobs {Icon.arrow("#fff")}</button> : null}>
      {page === "overview" && <TradieOverview fresh={fresh} failed={freshFailed} onRetry={load} quotes={quotes} ts={ts} live={live} checking={checking} details={steps.details} onQuote={(id) => go2("jobs", id)} onOpen={go2} />}
      {page === "jobs" && <TradieJobs fresh={fresh} quotes={quotes} failed={(!fresh && freshFailed) || (!quotes && quotesFailed)} ts={ts} focus={focus} onChanged={load} onOpen={(p, tab) => { if (tab) setBizTab(tab); go2(p); }} />}
      {page === "customers" && <Customers />}
      {page === "results" && <TradeResults onOpen={(p) => { if (p === "business") setBizTab("leads"); go2(p); }} />}
      {page === "level" && <BestQuality ts={ts} tsFailed={tsFailed} onChanged={onReload} onOpen={(p, tab) => { if (tab) setBizTab(tab); go2(p); }} />}
      {page === "offer" && <OfferPage defaults={{ name: biz?.name || profileName, phone: biz?.phone ?? undefined, address: biz?.address ?? undefined, website: biz?.website ?? undefined }} onUpgrade={() => go2("billing")} upgradeLabel="Go Premium" />}
      {page === "billing" && <FeesBilling ts={ts} failed={tsFailed} onChanged={onReload} wonThisMonth={quotes ? quotes.filter((x) => x.status === "accepted" && new Date((x as MyOffer & { won_at?: string }).won_at ?? 0) >= monthStart()).length : null} />}
      {page === "business" && <div className="cx-panel cx-pad"><Business biz={biz} tab={bizTab} setTab={setBizTab} onSaved={(b) => { setBiz(b); onReload(); }} onStatus={onReload} /></div>}
      {page === "me" && <div className="cx-panel cx-pad cx-narrow cx-stack"><YourAccount /></div>}
    </CxShell>
  );
}

// Jobs to quote, while there's nothing to open: the things that bring more jobs in, each with its own button.
function JobsHelp({ ts, onOpen }: { ts: TradeStatus | null; onOpen: (p: TPage, tab?: "profile" | "leads") => void }) {
  const [areas, setAreas] = useState<{ radius_km: number; base: { name: string } | null } | null>(null);
  useEffect(() => { rpc<typeof areas>("my_areas").then(setAreas).catch(() => {}); }, []);
  const n = ts?.trades.length ?? 0;
  const tips: { ic: React.ReactNode; t: string; b: string; act: React.ReactNode }[] = [
    { ic: Icon.pin("#0d6b4a"), t: "Reach more customers", b: areas?.base ? `You get jobs up to ${areas.radius_km} km from ${areas.base.name}. Go further and more jobs reach you.` : "Add your suburb and how far you'll travel, so jobs can reach you.",
      act: <button className="btn stone small" onClick={() => onOpen("business", "leads")}>Change your area</button> },
    { ic: Icon.msg("#0d6b4a"), t: "Add every trade you do", b: `You have ${n} ${n === 1 ? "trade" : "trades"} picked. Each one you add brings in its own jobs.`,
      act: <button className="btn stone small" onClick={() => onOpen("business", "leads")}>Add trades</button> },
    { ic: starIc("#0d6b4a"), t: "Show your best work", b: "Photos of your work and your Google reviews sit beside your quotes, so customers pick you.",
      act: <button className="btn stone small" onClick={() => onOpen("level")}>Add photos and reviews</button> },
  ];
  return (
    <div className="jh">
      <div className="jh-hero"><img src="/tradies/crew.webp" alt="" /><span><b>While you wait for the next job</b><small>Three ways to get more jobs coming to you.</small></span></div>
      {tips.map((x) => <div key={x.t} className="jh-tip"><span className="jh-ic">{x.ic}</span><span className="jh-tx"><b>{x.t}</b><small>{x.b}</small>{x.act}</span></div>)}
    </div>
  );
}

function TradieJobs({ fresh, quotes, failed, ts, focus, onChanged, onOpen }: { fresh: Offer[] | null; quotes: MyOffer[] | null; failed?: boolean; ts: TradeStatus | null; focus: string | null; onChanged: () => void; onOpen: (p: TPage, tab?: "profile" | "leads") => void }) {
  type Tab = "new" | "waiting" | "won" | "lost";
  const q = quotes ?? [];
  const lists: Record<Tab, { id: string; title: string; sub: string; right: string }[]> = {
    new: (fresh ?? []).map((o) => ({ id: o.id, title: o.job_name, sub: [o.suburb, shortWhen(o.start_at, o.asap)].filter(Boolean).join(". "), right: range(o.band) })),
    waiting: q.filter((x) => x.status === "pending").map((x) => ({ id: x.job_id, title: x.title, sub: `${x.suburb}. Closes ${shortDay(x.expires_at)}`, right: $(x.pay_cents) })),
    won: q.filter((x) => x.status === "accepted").map((x) => ({ id: x.job_id, title: x.title, sub: `${x.customer_name}, ${x.suburb}`, right: $(x.pay_cents) })),
    lost: q.filter((x) => !["pending", "accepted"].includes(x.status)).map((x) => ({ id: x.job_id, title: x.title, sub: `${x.suburb}. ${QUOTE_STATE[x.status] ?? x.status}`, right: $(x.pay_cents) })),
  };
  const start: Tab = focus && lists.waiting.some((x) => x.id === focus) ? "waiting" : focus && lists.won.some((x) => x.id === focus) ? "won" : "new";
  const [tab, setTab] = useState<Tab>(start);
  const [sel, setSel] = useState<string | null>(focus);
  const list = lists[tab];
  useEffect(() => { if (!list.some((x) => x.id === sel)) setSel(list[0]?.id ?? null); }, [tab, list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const names: [Tab, string][] = [["new", "New"], ["waiting", "Waiting"], ["won", "Won"], ["lost", "Not won"]];
  const o = tab === "new" ? fresh?.find((x) => x.id === sel) : null;
  const my = tab !== "new" ? q.find((x) => x.job_id === sel) : null;
  return (
    <div className="cx-split">
      <section className="cx-panel cx-listpane">
        <div className="cx-seg">{names.map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}<i>{lists[k].length}</i></button>)}</div>
        {failed ? <Loading failed onRetry={onChanged} /> : !fresh && tab === "new" ? <Loading /> : !list.length ? <OvEmpty pic={tab === "won" ? "/work/hospitality.jpg" : tab === "waiting" ? "/tradies/plumbing.jpg" : "/tradies/electrical.jpg"}
          title={tab === "new" ? "No new jobs right now" : tab === "waiting" ? "No quotes waiting" : tab === "won" ? "No jobs won yet" : "Nothing here"}
          body={tab === "new" ? "You get an alert the moment a customer posts a job in your trades and area." : tab === "waiting" ? "Quotes you send wait here until the customer says yes or no." : tab === "won" ? "Jobs you win show here, with the customer's details." : "Quotes that weren't picked show here."} /> : (
          <ul className="cx-rows">{list.map((x) => (
            <li key={x.id} className={sel === x.id ? "on" : ""} onClick={() => setSel(x.id)}><span><b>{x.title}</b><small>{x.sub}</small></span><em>{x.right}</em></li>
          ))}</ul>
        )}
      </section>
      <section className="cx-panel cx-detail">
        {o ? <>
          <Photos jobId={o.id} />
          <div className="cx-dbody">
            <h2>{o.job_name}</h2>
            <Facts rows={[["Usual price", range(o.band) || null], ["When", whenText(o.asap, o.start_at)], ["Where", o.suburb], ["Size", o.size], ["Access", o.access]]} />
            {o.details && <p className="cx-quote">"{o.details}"</p>}
            <div className="bz-ticks">{o.customer_verified && <span>{Icon.tick("var(--emerald)", 16)}ID checked customer</span>}</div>
          </div>
          <QuoteForm o={o} onSent={() => { onChanged(); setTab("waiting"); }} onGone={onChanged} />
        </> : my ? <YourQuote q={{ ...my, id: my.job_id }} /> : list.length ? <p className="cx-empty">Select a job.</p> : <JobsHelp ts={ts} onOpen={onOpen} />}
      </section>
    </div>
  );
}

// ---------- Businesses that book work (Mahi Man for Business) ----------
interface BJob { closed?: boolean; repeat?: boolean; cover_path?: string | null; worker_photo?: string | null; on_way?: boolean; arrived?: boolean; id: string; job: string; suburb: string | null; status: string; trade: boolean; posted_by: string; mine: boolean; worker: string | null; when: string; asap: boolean; posted_at: string; cents: number; replies: number }
const BSTATE = (j: BJob): [string, string] =>
  j.status === "searching" ? (j.replies ? [`${j.replies} to choose from`, "act"] : j.closed ? ["No replies yet", "act"] : [j.trade ? "Waiting for quotes" : "Finding someone", "wait"])
  : j.status === "accepted" ? ["Booked", "ok"] : j.status === "in_progress" ? ["Working now", "ok"]
  : j.status === "finished" ? ["Check and confirm", "act"] : j.status === "confirmed" ? ["Done", "done"]
  : j.status === "cancelled" ? ["Cancelled", "off"] : j.status === "disputed" ? ["Being looked at", "wait"] : [j.status, "off"];

const B_PAGES = ["overview", "post", "jobs", "people", "offer", "statement", "staff", "business", "me"] as const;
// Spending, Team and Business details are the owner's pages.
const B_OWNER: BPage[] = ["offer", "statement", "staff", "business"];
type BPage = typeof B_PAGES[number];
export function BookerConsole2({ m, name, onChanged, onSwitch }: { m: Mine; name: string; onChanged: () => void; onSwitch: () => void }) {
  const a = m.account!;
  const toast = useToast();
  // Opens the page in the address (/console?p=post), and keeps the address in step, so a link or a reload lands on the same page.
  const [page, setPage0] = useState<BPage>(() => {
    const p = new URLSearchParams(location.search).get("p") as BPage | null;
    return p && B_PAGES.includes(p) && (a.owner || !B_OWNER.includes(p)) ? p : "overview";
  });
  const setPage = (p: BPage) => { setPage0(p); history.replaceState(null, "", `/console?p=${p}`); };
  const [jobs, setJobs] = useState<BJob[] | null>(null);
  const [jobsFailed, setJobsFailed] = useState(false);
  const [paying, setPaying] = useState<{ id: number; reference: string; amount: number; pay: PayDetails } | null>(null);
  const [payBusy, setPayBusy] = useState(false);
  // Posting happens right here on the computer. Book again and the regulars fill the job in.
  const [prefill, setPrefill] = useState<PostPrefill | null>(null);
  const postJob = (p: PostPrefill | null = null) => { setPrefill(p); setPage("post"); window.scrollTo(0, 0); };
  const payNow = async () => {
    if (payBusy) return;
    setPayBusy(true);
    try { setPaying(await rpc("business_request")); } catch (e) { toast(errText(e), "err"); } finally { setPayBusy(false); }
  };
  const loadJobs = () => { setJobsFailed(false); rpc<BJob[]>("business_jobs").then((x) => setJobs(x ?? [])).catch(() => setJobsFailed(true)); };
  useEffect(loadJobs, []); // eslint-disable-line react-hooks/exhaustive-deps
  const all = jobs ?? [];
  const needs = all.filter((j) => BSTATE(j)[1] === "act");
  // The menu follows what a business does here: get help (post, follow jobs, book people again), see the money, run the account.
  const nav: CxNav<BPage> = [["overview", "Overview", (c) => Icon.home(c)], ["post", "Post a job", (c) => Icon.plus(c)], ["jobs", "Jobs you posted", (c) => Icon.msg(c), needs.length], ["people", "People you've booked", (c) => Icon.person(c)],
    ...(a.owner ? [["offer", "Your offer", (c: string) => <TagIcon c={c} s={22} />], ["statement", "Spending", (c: string) => Icon.card(c)], ["staff", "Team", (c: string) => Icon.person(c)], ["business", "Business details", (c: string) => bizIcon(c)]] as CxNav<BPage> : []), ["me", "Your account", (c) => Icon.person(c)]];
  const titles: Record<BPage, string> = { overview: "Overview", post: "Post a job", jobs: "Jobs you posted", people: "People you've booked", offer: "Your offer", statement: "Spending", staff: "Team", business: "Business details", me: "Your account" };
  // Repeat weekly: the same job posts itself every week, with the same person asked first.
  const repeat = async (j: BJob) => {
    try { await rpc("repeat_set", { p_job: j.id, p_weeks: 1 }); setJobs((x) => (x ?? []).map((y) => (y.id === j.id ? { ...y, repeat: true } : y))); toast("Repeats every week. Change or stop it in the app, under Home."); }
    catch (e) { toast(errText(e), "err"); }
  };
  const [q, setQ] = useState("");
  const find = (r: BJob[]) => { const t = q.trim().toLowerCase(); return !t ? r : r.filter((j) => [j.job, j.suburb, j.worker, j.posted_by].some((v) => (v ?? "").toLowerCase().includes(t))); };
  const post = <><label className="cx-search">{Icon.search("#667085")}<input value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value && page !== "jobs") setPage("jobs"); }} placeholder="Search jobs, people, suburbs" /></label><button className="btn primary" onClick={() => postJob()}>{Icon.plus("#fff")}Post a job</button></>;
  return (
    <CxShell who={a.name || name || "Your business"} sub={a.owner ? undefined : `Staff, ${a.owner_name ?? "business account"}`} status={a.active ? null : { text: "Plan not active", ok: false }}
      nav={nav} groups={[["Jobs", ["post", "jobs", "people"]], ["Grow", ["offer"]], ["Money", ["statement"]], ["Account", ["staff", "business", "me"]]]} side={{ on: "help", go: () => onSwitch() }} page={page} onNav={(k) => (k === "post" ? postJob(null) : setPage(k))} title={titles[page]} action={page === "post" ? null : post}>
      {page === "overview" && <>
        {!a.active && !paying && <Panel title={m.order?.status === "claimed" ? "We're checking your payment" : "Your Business plan isn't on yet"} sub={m.order?.status === "claimed" ? "It's on while we check, usually within 24 hours." : "Post jobs now. Your Business plan turns on once your payment is checked."} className="cx-warn"
          right={a.owner && m.order?.status !== "claimed" ? <button className="btn primary" disabled={payBusy} onClick={payNow}>{payBusy ? "Opening…" : `Pay ${money2(m.price)} for the year`}</button> : undefined}><span /></Panel>}
        {paying && <div className="cx-panel cx-pad bz-pay">
          <button className="btn stone small" style={{ alignSelf: "flex-start" }} onClick={() => setPaying(null)}>{Icon.back("var(--ink)")}Back</button>
          <BankPay title="Mahi Man for Business" sub={`12 months, ${paying.reference}`} amount={paying.amount} pay={paying.pay} reference={paying.reference}
            note="Your Business plan starts as soon as you confirm your payment. We check it within 24 hours."
            onConfirm={async (c) => { await rpc("business_claim", { p_id: paying.id, ...claimArgs(c) }); setPaying(null); toast("Your Business plan is on. We'll confirm your payment within 24 hours."); onChanged(); }} />
        </div>}
        {/* What a business owner needs, in order: where every job is up to and what needs them, the people they book again,
            then what it's costing. The full job list lives on Jobs, so it isn't repeated here. */}
        <BusinessHome jobs={jobs} failed={jobsFailed} onRetry={loadJobs} a={a} onJobs={() => setPage("jobs")} onPost={() => setPage("post")} onBudget={() => setPage("business")} />
      </>}
      {page === "post" && <ConsolePost key={JSON.stringify(prefill)} prefill={prefill} business={a.active} onCancel={() => setPage("overview")}
        onPosted={() => { loadJobs(); setPage("jobs"); window.scrollTo(0, 0); }} />}
      {page === "jobs" && <JobsBoard jobs={jobs ? find(all) : null} failed={jobsFailed} onRetry={loadJobs} onAgain={(j) => postJob({ jobId: j.id, workerName: j.worker ?? undefined })} onRepeat={repeat} />}
      {page === "people" && <Regulars onBook={(r) => postJob({ jobId: r.my_last_job_id ?? undefined, workerId: r.worker_id, workerName: r.name })} />}
      {page === "offer" && <OfferPage defaults={{ name: a.name || name }} onUpgrade={() => setPage("overview")} upgradeLabel="Turn on your Business plan" />}
      {page === "statement" && <div className="cx-panel cx-pad cx-narrow"><StatementView /></div>}
      {page === "staff" && <div className="cx-panel cx-pad cx-narrow"><StaffList a={a} seats={m.seats} onChanged={onChanged} /></div>}
      {page === "business" && <div className="cx-panel cx-pad cx-narrow cx-stack"><Details a={a} paid={a.active} onSaved={async () => { onChanged(); toast("Saved"); }} /><Limits a={a} onSaved={onChanged} /></div>}
      {page === "me" && <div className="cx-panel cx-pad cx-narrow cx-stack"><YourAccount /></div>}
    </CxShell>
  );
}

// ---------- v3 building blocks: the work as a flow, photos on every job, and the money as a chart ----------
function useCovers(paths: (string | null | undefined)[]) {
  const [u, setU] = useState<Record<string, string>>({});
  const key = paths.filter(Boolean).join("|");
  useEffect(() => { const p = paths.filter((x): x is string => !!x); if (p.length) mediaUrls(p).then(setU).catch(() => {}); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return u;
}

// ---------- Overview, redesigned 15 Dec (Stripe home, Shopify home, Airbnb Today): one hero that answers "how am I
// going?" in a sentence with the big number and its trend, then what needs you, each list with its count, real photos,
// and an empty state that says what happens next. ----------
function TrendChart({ weeks }: { weeks: { label: string; cents: number }[] }) {
  const n = weeks.length, max = Math.max(1, ...weeks.map((w) => w.cents));
  const x = (i: number) => (n < 2 ? 50 : (i / (n - 1)) * 100), y = (c: number) => 92 - (c / max) * 80;
  const line = weeks.map((w, i) => `${i ? "L" : "M"}${x(i)},${y(w.cents)}`).join(" ");
  return (
    <div className="ov-chart" role="img" aria-label="Earned by week">
      <div className="ov-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="ovfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d2e34a" stopOpacity=".55" /><stop offset="1" stopColor="#d2e34a" stopOpacity="0" /></linearGradient></defs>
          {n > 0 && <path d={`${line} L100,100 L0,100 Z`} fill="url(#ovfill)" />}
          {n > 0 && <path d={line} fill="none" stroke="#d2e34a" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
        </svg>
        {weeks.map((w, i) => <span key={i} className={`ov-pt${i === n - 1 ? " now" : ""}`} style={{ left: `${x(i)}%`, top: `${y(w.cents)}%` }} />)}
        {weeks.map((w, i) => w.cents > 0 && <em key={`v${i}`} className="ov-pv" style={{ left: `${x(i)}%`, top: `${y(w.cents)}%` }}>{$k(w.cents)}</em>)}
      </div>
      <div className="ov-x">{weeks.map((w, i) => <small key={i} style={{ left: `${x(i)}%` }}>{i === n - 1 ? "This week" : w.label}</small>)}</div>
    </div>
  );
}
function OvHero({ label, big, line, figs, weeks }: { label: string; big: string; line: string; figs: [string, string][]; weeks: { label: string; cents: number }[] }) {
  return (
    <section className="ov-hero">
      <div className="ov-say">
        <small>{label}</small>
        <b>{big}</b>
        <p>{line}</p>
        <div className="ov-figs">{figs.map(([v, t]) => <span key={t}><b>{v}</b>{t}</span>)}</div>
      </div>
      <TrendChart weeks={weeks} />
    </section>
  );
}
function OvList({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <section className="ov-list"><h2>{title}{count > 0 && <span>{count}</span>}</h2>{children}</section>;
}
function OvEmpty({ pic, title, body, act }: { pic: string; title: string; body: string; act?: React.ReactNode }) {
  return <div className="ov-empty"><img src={pic} alt="" /><span><b>{title}</b><p>{body}</p>{act}</span></div>;
}

function Bars({ weeks, label, count }: { weeks: { label: string; cents: number }[]; label: string; count?: boolean }) {
  const max = Math.max(1, ...weeks.map((w) => w.cents));
  return (
    <div className="cx-bars" role="img" aria-label={label}>
      {weeks.map((w, i) => (
        <div key={i} className="cx-bar"><span style={{ height: `${Math.max(3, (w.cents / max) * 100)}%` }} className={i === weeks.length - 1 ? "now" : ""}><em>{w.cents ? count ? String(w.cents) : $k(w.cents) : ""}</em></span><small>{w.label}</small></div>
      ))}
    </div>
  );
}
const weekStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
function byWeek<T>(rows: T[], when: (r: T) => string, cents: (r: T) => number, n = 8) {
  const w0 = weekStart(new Date());
  return Array.from({ length: n }, (_, i) => {
    const s = new Date(w0); s.setDate(s.getDate() - (n - 1 - i) * 7); const e = new Date(s); e.setDate(e.getDate() + 7);
    return { label: s.toLocaleDateString("en-AU", { day: "numeric", month: "short" }), cents: rows.filter((r) => { const t = new Date(when(r)); return t >= s && t < e; }).reduce((t, r) => t + cents(r), 0) };
  });
}

function Face({ name, path, size = 36 }: { name: string | null; path?: string | null; size?: number }) {
  const u = avatarUrl(path);
  return u ? <img className="cx-face" src={u} alt="" style={{ width: size, height: size }} /> : <span className="cx-face init" style={{ width: size, height: size }}>{(name ?? "?").charAt(0).toUpperCase()}</span>;
}

// Overview for a business that gets help: what needs them, who's coming, and what this month has cost. Nothing else.
function BusinessHome({ jobs, failed, onRetry, a, onJobs, onPost, onBudget }: { jobs: BJob[] | null; failed?: boolean; onRetry?: () => void; a: NonNullable<Mine["account"]> & { budget_cents?: number | null }; onJobs: () => void; onPost: () => void; onBudget: () => void }) {
  const all = jobs ?? [];
  const covers = useCovers(all.map((j) => j.cover_path));
  const open = (id: string) => { location.href = `/job/${id}`; };
  const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
  const live = all.filter((j) => j.status !== "cancelled");
  const month = live.filter((j) => new Date(j.posted_at) >= m0);
  // Spent means someone was booked: a job still finding someone hasn't cost anything yet.
  const spent = (j: BJob) => ["accepted", "in_progress", "finished", "confirmed"].includes(j.status);
  const spend = month.filter(spent).reduce((t, j) => t + (j.cents || 0), 0);
  const people = new Set(month.filter((j) => j.worker).map((j) => j.worker)).size;
  const choose = all.filter((j) => j.status === "searching" && j.replies);
  const check = all.filter((j) => j.status === "finished");
  const week = new Date(); week.setDate(week.getDate() + 7);
  // Booked, but the time has gone by (two hours' grace) and nobody's on the way: that needs the business, not "coming up".
  const late = all.filter((j) => j.status === "accepted" && !j.asap && !j.on_way && !j.arrived && new Date(j.when).getTime() < Date.now() - 2 * 3600000);
  // Closed with no replies: nobody can reply any more, so it needs the business ("Get it taken"), not "coming up".
  const stale = all.filter((j) => j.status === "searching" && j.closed && !j.replies);
  const coming = all.filter((j) => !late.includes(j) && !stale.includes(j) && (["accepted", "in_progress"].includes(j.status) || (j.status === "searching" && !j.replies)))
    .filter((j) => j.asap || new Date(j.when) <= week).sort((x, y) => +new Date(x.when) - +new Date(y.when));
  const ph = (j: BJob) => <i className="cx-ph" style={covers[j.cover_path ?? ""] ? { backgroundImage: `url("${covers[j.cover_path ?? ""]}")` } : undefined} />;
  // An overview in the way professional dashboards do it: the key figures across the top, then the two lists that matter
  // (what's waiting on you, who's coming), then spend over time. Plain headings, no tabs.
  if (!jobs) return <Loading failed={failed} onRetry={onRetry} />;
  const waiting = choose.length + check.length + late.length + stale.length;
  return <>
    <OvHero label="Spent this month" big={$(spend)}
      line={a.budget_cents ? `Of your ${$(a.budget_cents)} monthly budget${month.length ? `, on ${month.length} ${month.length === 1 ? "job" : "jobs"}` : ""}.` : month.length ? `On ${month.length} ${month.length === 1 ? "job" : "jobs"} this month, ${people} ${people === 1 ? "person" : "people"} helped.` : live.length ? `Nothing spent yet in ${new Date().toLocaleString("en-AU", { month: "long" })}.` : "Post a job and what you spend shows here."}
      figs={[[String(waiting), waiting === 1 ? "job needs you" : "jobs need you"], [String(coming.filter((j) => j.worker).length), "booked in the next 7 days"]]}
      weeks={byWeek(live.filter(spent), (j) => j.posted_at, (j) => j.cents || 0).map((w, i, all2) => ({ ...w, label: i === all2.length - 1 ? "This week" : w.label }))} />
    {!a.budget_cents && a.owner && <button className="ov-link ov-budget" onClick={onBudget}>Set a monthly budget{Icon.arrow("currentColor")}</button>}
    <div className="ov-two">
      <OvList title="Waiting on you" count={waiting}>
        {!waiting ? <OvEmpty pic="/work/hospitality.jpg" title="Nothing needs you" body="When people reply to a job, or a job is finished and ready to pay, it shows here." act={<button className="btn primary small" onClick={onPost}>Post a job</button>} />
          : <div className="ov-rows">
          {choose.map((j) => (
            <div key={j.id} className="ov-row" onClick={() => open(j.id)} role="button">{ph(j)}
              <span><b>{j.job}</b><small>{j.replies} {j.replies === 1 ? "person has" : "people have"} replied</small></span>
              <button className="btn primary small" onClick={(e) => { e.stopPropagation(); open(j.id); }}>Select someone</button></div>))}
          {stale.map((j) => (
            <div key={j.id} className="ov-row" onClick={() => open(j.id)} role="button">{ph(j)}
              <span><b>{j.job}</b><small>No one replied in time</small></span>
              <button className="btn primary small" onClick={(e) => { e.stopPropagation(); open(j.id); }}>Get it taken</button></div>))}
          {late.map((j) => (
            <div key={j.id} className="ov-row" onClick={() => open(j.id)} role="button">{ph(j)}
              <span><b>{j.job}</b><small>{`Booked for ${shortWhen(j.when, false)}${j.worker ? ` with ${j.worker}` : ""}`}</small><em>It hasn't started</em></span>
              <button className="btn primary small" onClick={(e) => { e.stopPropagation(); open(j.id); }}>Open job</button></div>))}
          {check.map((j) => (
            <div key={j.id} className="ov-row" onClick={() => open(j.id)} role="button">{ph(j)}
              <span><b>{j.job}</b><small>{j.worker ? `${j.worker} has finished` : "Finished"}</small><em>Check the photos, then pay</em></span>
              <button className="btn primary small" onClick={(e) => { e.stopPropagation(); open(j.id); }}>Check and pay</button></div>))}
        </div>}
      </OvList>
      <OvList title="Coming up, next 7 days" count={coming.length}>
        {!coming.length ? <OvEmpty pic="/work/reception.jpg" title="No one booked this week" body="People you book show here, with when they're coming and when they're on the way." />
          : <div className="ov-rows">
          {coming.map((j) => { const [st] = BSTATE(j); return (
            <div key={j.id} className="ov-row" onClick={() => open(j.id)} role="button">{ph(j)}
              <span><b>{j.job}</b><small>{j.asap ? "As soon as possible" : shortWhen(j.when, false)}</small>{j.worker && <em>{j.worker}</em>}</span>
              <span className={`ov-wait${j.worker ? " ok" : ""}`}>{j.status === "accepted" && j.arrived ? "Arrived" : j.status === "accepted" && j.on_way ? "On the way" : st}</span></div>); })}
        </div>}
        {coming.length > 0 && <button className="ov-link" style={{ marginTop: 16 }} onClick={onJobs}>All jobs{Icon.arrow("currentColor")}</button>}
      </OvList>
    </div>
  </>;
}

function JobsBoard({ jobs, failed, onRetry, onAgain, onRepeat }: { jobs: BJob[] | null; failed?: boolean; onRetry?: () => void; onAgain: (j: BJob) => void; onRepeat: (j: BJob) => void }) {
  const all = jobs ?? [];
  const covers = useCovers(all.map((j) => j.cover_path));
  const open = (id: string) => { location.href = `/job/${id}`; };
  const lanes: { k: string; tone: string; rows: BJob[]; empty: string; act?: string }[] = [
    { k: "Finding someone", tone: "blue", rows: all.filter((j) => j.status === "searching" && !j.replies), empty: "Nothing waiting" },
    { k: "Select someone", tone: "gold", rows: all.filter((j) => j.status === "searching" && j.replies), empty: "No one to select yet", act: "Select" },
    { k: "Booked", tone: "green", rows: all.filter((j) => ["accepted", "in_progress"].includes(j.status)), empty: "Nothing booked" },
    { k: "Check and pay", tone: "orange", rows: all.filter((j) => ["finished", "disputed"].includes(j.status)), empty: "Nothing to check", act: "Check and pay" },
    { k: "Done", tone: "slate", rows: all.filter((j) => j.status === "confirmed"), empty: "Nothing yet" },
  ];
  if (!jobs) return <Loading failed={failed} onRetry={onRetry} />;
  return (
    <section className="cx-board">{lanes.map((l) => (
      <div key={l.k} className={`cx-lane ${l.tone}`}>
        <div className="cx-lane-h"><span>{l.k}</span><b>{l.rows.length}</b></div>
        <div className="cx-lane-b">
          {!l.rows.length ? <p className="cx-lane-e">{l.empty}</p> : l.rows.map((j) => (
            <div key={j.id} className="cx-li" onClick={() => open(j.id)} role="button">
              <i style={covers[j.cover_path ?? ""] ? { backgroundImage: `url("${covers[j.cover_path ?? ""]}")` } : undefined} />
              <span><b>{j.job}</b><small>{j.status === "disputed" ? "Being looked at" : l.tone === "gold" ? `${j.replies} replied` : j.worker ? `${j.worker}, ${shortWhen(j.when, j.asap)}` : shortWhen(j.when, j.asap)}</small>
                {j.status === "accepted" && (j.on_way || j.arrived) && <em className={j.arrived ? "ok" : "go"}>{j.arrived ? "Arrived" : "On the way"}</em>}
                {j.closed && !j.replies && <em className="go">No replies yet</em>}</span>
              {j.status !== "disputed" && (l.act || (j.closed && !j.replies)) && <button className="btn primary small" onClick={(e) => { e.stopPropagation(); open(j.id); }}>{l.act ?? "Get it taken"}</button>}
              {l.tone === "slate" && j.mine && <span className="cx-li-acts" onClick={(e) => e.stopPropagation()}>
                <button className="btn stone small" onClick={() => onAgain(j)}>Book again</button>
                {j.repeat ? <em className="ok">Weekly</em> : !j.trade && <button className="btn stone small" onClick={() => onRepeat(j)}>Repeat weekly</button>}
              </span>}
            </div>
          ))}
        </div>
      </div>
    ))}</section>
  );
}

function TradieOverview({ fresh, failed, onRetry, quotes, ts, live, checking, details, onQuote, onOpen }: { fresh: Offer[] | null; failed?: boolean; onRetry?: () => void; quotes: MyOffer[] | null; ts: TradeStatus | null; live: boolean; checking?: boolean; details: boolean; onQuote: (id: string) => void; onOpen: (p: TPage, id?: string) => void }) {
  // Same overview pattern as the Get help side: key figures across the top, then the two lists that matter
  // (new jobs to quote, quotes waiting on customers), then what was won over time.
  const list = fresh ?? [];
  const covers = useCovers([...list.map((o) => (o as Offer & { cover_path?: string | null }).cover_path), ...(quotes ?? []).map((q) => q.cover_path)]);
  const q = quotes ?? [];
  const waiting = q.filter((x) => x.status === "pending");
  // Jobs won come from trade_results: my_offers only lists the last few days and never the jobs won.
  const { r } = useResults(90);
  const ph = (path: string | null | undefined) => <i className="cx-ph" style={covers[path ?? ""] ? { backgroundImage: `url("${covers[path ?? ""]}")` } : undefined} />;
  return <>
    <OvHero label="Earned this month" big={$(r?.month_cents ?? 0)}
      line={(r?.month_won ?? 0) ? `From ${r?.month_won} ${(r?.month_won ?? 0) === 1 ? "job" : "jobs"} won this month.` : "Win a job and what you earn shows here."}
      figs={[[String(waiting.length), waiting.length === 1 ? "quote waiting for an answer" : "quotes waiting for an answer"], [String(list.length), list.length === 1 ? "new job to quote" : "new jobs to quote"]]}
      weeks={(r?.weeks ?? []).slice(-8).map((w) => ({ label: new Date(w.week).toLocaleDateString("en-AU", { day: "numeric", month: "short" }), cents: w.earned }))} />
    {r && r.locked_best > 0 && <section className="cx-band gold">
      <span><b>{r.locked_best} Best quality {r.locked_best === 1 ? "job" : "jobs"} in your trades went to other tradies</b><small>In the last 90 days{r.locked_cents ? `, about ${$(r.locked_cents)} of work` : ""}. Get Best quality to quote on them.</small></span>
      <button className="btn primary" onClick={() => onOpen("level")}>See how{Icon.arrow("currentColor")}</button></section>}
    <div className="ov-two">
      <OvList title="New jobs to quote" count={list.length}>
        {!live ? <OvEmpty pic="/tradies/electrical.jpg" title="Almost ready for jobs" body="New jobs in your trades show here once your insurance and licences are in." act={<button className="btn primary small" onClick={() => onOpen("business")}>Finish setting up</button>} />
          : checking && !fresh?.length ? <OvEmpty pic="/tradies/electrical.jpg" title="Checking your insurance and licences" body="Usually within a few hours. New jobs in your trades show here as soon as they're checked." />
          : !fresh ? <Loading failed={failed} onRetry={onRetry} />
          : !list.length ? <OvEmpty pic="/tradies/electrical.jpg" title="No new jobs right now" body="We alert you the moment a customer posts a job in your trades and area." act={<button className="ov-link" onClick={() => onOpen("business")}>Check your trades and area{Icon.arrow("currentColor")}</button>} />
          : <div className="ov-rows">{list.map((o) => (
            <div key={o.id} className="ov-row" onClick={() => onQuote(o.id)} role="button">{ph((o as Offer & { cover_path?: string | null }).cover_path)}
              <span><b>{o.job_name}</b><small>{o.suburb}, {shortWhen(o.start_at, o.asap)}</small>{range(o.band) && <em>Usually {range(o.band)}</em>}</span>
              <button className="btn primary small" onClick={(e) => { e.stopPropagation(); onQuote(o.id); }}>Quote</button></div>))}</div>}
      </OvList>
      <OvList title="Waiting on customers" count={waiting.length}>
        {!waiting.length ? <OvEmpty pic="/tradies/plumbing.jpg" title="No quotes waiting" body="When you send a quote, it waits here until the customer says yes or no." />
          : <div className="ov-rows">{waiting.map((x) => (
            <div key={x.job_id} className="ov-row" onClick={() => onOpen("jobs", x.job_id)} role="button">{ph(x.cover_path)}
              <span><b>{x.title}</b><small>You quoted {$(x.pay_cents)}</small><em>Closes {shortDay(x.expires_at)}</em></span>
              <span className="ov-wait">Waiting</span></div>))}</div>}
      </OvList>
    </div>
    <TradieGrow ts={ts} details={details} onOpen={onOpen} />
  </>;
}

// Overview, below what needs you: the steps that bring more jobs (from the same checks as Best quality jobs, so it
// never disagrees) and where jobs come from (their trades and area). Real figures only.
function TradieGrow({ ts, details, onOpen }: { ts: TradeStatus | null; details: boolean; onOpen: (p: TPage, id?: string) => void }) {
  const cat = useCatalog();
  const [t, setT] = useState<TopState | null>(null);
  const [areas, setAreas] = useState<{ radius_km: number; base: { name: string } | null; extra: Area[] } | null>(null);
  useEffect(() => { rpc<TopState>("top_status").then(setT).catch(() => {}); rpc<typeof areas>("my_areas").then(setAreas).catch(() => {}); }, []);
  if (!ts) return null;
  const ok = (k: string) => !!t?.checks.find((c) => c.key === k)?.ok;
  const steps: { k: string; title: string; why: string; done: boolean; act: string; go: () => void }[] = [
    ...(details ? [] : [{ k: "abn", title: "Your ABN and address", why: "We check your ABN before you can quote.", done: false, act: "Add", go: () => onOpen("business") }]),
    { k: "trades", title: "Your trades and area", why: "Jobs only come from what you pick here.", done: ts.trades.length > 0 && !!areas?.base, act: "Check", go: () => onOpen("business") },
    { k: "creds", title: "Insurance and licences", why: "Customers see them on every quote.", done: ts.insured && !ts.pending_licences.length, act: "Add", go: () => onOpen("business") },
    { k: "photos", title: `${t?.need.photos ?? 5} photos of your work`, why: "Quotes with photos get picked more.", done: ok("photos"), act: "Add photos", go: () => onOpen("level") },
    { k: "google", title: "Your Google reviews", why: "Your rating shows beside your name.", done: ok("google"), act: "Add", go: () => onOpen("level") },
    { k: "premium", title: "Premium", why: "Jobs of $1,000 and up.", done: premium(ts), act: "See Premium", go: () => onOpen("billing") },
  ];
  const doneN = steps.filter((x) => x.done).length;
  const names = (cat?.skills ?? []).filter((k) => ts.trades.includes(k.id)).map((k) => k.name);
  return (
    <div className="ov-two">
      <section className="ov-list ov-guide">
        <h2>Get more jobs<em>{doneN} of {steps.length} done</em></h2>
        <div className="ov-prog"><i style={{ width: `${(doneN / steps.length) * 100}%` }} /></div>
        {steps.map((x) => (
          <div key={x.k} className={`ov-step${x.done ? " done" : ""}`}>
            <span className="ov-tick">{x.done ? Icon.tick("#fff", 14) : null}</span>
            <span><b>{x.title}</b><small>{x.why}</small></span>
            {!x.done && <button className="btn stone small" onClick={x.go}>{x.act}</button>}
          </div>))}
      </section>
      <section className="ov-list ov-where">
        <h2>Where your jobs come from</h2>
        <div className="ov-area">
          <span className="ov-pin">{Icon.pin("#0d6b4a")}</span>
          <span><b>{areas?.base?.name ?? "No suburb set"}</b><small>{areas?.base ? `Jobs up to ${areas.radius_km} km away${areas.extra?.length ? `, plus ${areas.extra.length} more ${areas.extra.length === 1 ? "area" : "areas"}` : ""}` : "Add your suburb so jobs can reach you."}</small></span>
        </div>
        <small className="ov-lbl">YOUR TRADES</small>
        <div className="ov-chips">{names.length ? names.map((n) => <span key={n}>{n}</span>) : <p>No trades picked yet.</p>}</div>
        <button className="ov-link" onClick={() => onOpen("business")}>Change your trades and area{Icon.arrow("currentColor")}</button>
      </section>
    </div>
  );
}

// A short two-note chime, made in the browser (no file to load).
function chime() {
  try {
    const C = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const a = new C(); const t = a.currentTime;
    [[880, 0], [1320, 0.14]].forEach(([f, d]) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.35); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + 0.4); });
  } catch { /* no sound in this browser */ }
}

// ---------- Tradie: past customers, and bringing them back in one click ----------
interface Cust { customer_id: string; name: string; photo_path: string | null; suburb: string | null; jobs: number; total_cents: number; last_job: string | null; last_at: string | null; reminded_at: string | null }
function Customers() {
  const toast = useToast();
  const [list, setList] = useState<Cust[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => { setFailed(false); return rpc<Cust[]>("my_customers").then((x) => setList(x ?? [])).catch(() => setFailed(true)); };
  useEffect(() => { load(); }, []);
  const recent = (iso: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 30 * 864e5;
  const remind = async (c: Cust) => {
    setBusy(c.customer_id);
    try { await rpc("remind_customer", { p_customer: c.customer_id }); toast(`${c.name.split(" ")[0]} has been reminded`); await load(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(null); }
  };
  const all = list ?? [];
  const due = all.filter((c) => c.last_at && Date.now() - new Date(c.last_at).getTime() > 150 * 864e5 && !recent(c.reminded_at));
  return <>
    <Kpis items={[
      ["Customers", all.length, "People you've done jobs for"],
      ["Repeat customers", all.filter((c) => c.jobs > 1).length, all.length ? `${Math.round((all.filter((c) => c.jobs > 1).length / all.length) * 100)}% came back` : "None yet"],
      ["Earned from them", $(all.reduce((t, c) => t + (c.total_cents || 0), 0)), "All jobs, all time"],
      ["Worth a reminder", due.length, "Last job 5+ months ago"],
    ]} />
    <Panel title="Everyone you've worked for" sub="One click sends them an alert to book you again. Once a month per customer.">
      {!list ? <Loading failed={failed} onRetry={load} /> : !all.length ? <p className="cx-empty">Customers show here after your first job. Then you can bring them back with one click.</p> : (
        <table className="cx-table">
          <thead><tr><th>Customer</th><th>Last job</th><th>Jobs</th><th>Total</th><th /></tr></thead>
          <tbody>{all.map((c) => (
            <tr key={c.customer_id}>
              <td><span className="cx-who"><Face name={c.name} path={c.photo_path} size={32} /><span><b>{c.name}</b><small>{c.suburb}</small></span></span></td>
              <td>{c.last_job}<small>{c.last_at ? shortDay(c.last_at) : ""}</small></td><td>{c.jobs}</td><td><b>{$(c.total_cents || 0)}</b></td>
              <td className="r">{recent(c.reminded_at) ? <span className="cx-pill done">Reminded {shortDay(c.reminded_at)}</span>
                : <button className="btn primary small" disabled={busy === c.customer_id} onClick={() => remind(c)}>{busy === c.customer_id ? "Sending" : "Remind them"}</button>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </Panel>
  </>;
}

// ---------- Business: regulars, booked again in one click ----------
interface Regular { worker_id: string; name: string; photo_path: string | null; rating: number | null; jobs: number; last_at: string | null; last_job: string; my_last_job_id: string | null; online: boolean }
function Regulars({ onBook }: { onBook: (r: Regular) => void }) {
  const [list, setList] = useState<Regular[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); rpc<Regular[]>("business_regulars").then((x) => setList(x ?? [])).catch(() => setFailed(true)); };
  useEffect(load, []);
  if (!list) return <Loading failed={failed} onRetry={load} />;
  return (
    <Panel title="Everyone who has worked for you" sub="Book again sends the job to them first.">
      {!list.length ? <p className="cx-empty">People who do a job for you show here. Then you can book them again in one click.</p> : <div className="cx-regs">{list.map((r) => (
        <div key={r.worker_id} className="cx-reg">
          <Face name={r.name} path={r.photo_path} size={44} />
          <span><b>{r.name}</b><small>{r.jobs} job{r.jobs === 1 ? "" : "s"}{r.rating ? `, ${r.rating.toFixed(1)} stars` : ""}</small><small className={r.online ? "on" : ""}>{r.online ? "Available now" : r.last_job}</small></span>
          <button className="btn stone small" onClick={() => onBook(r)}>Book again</button>
        </div>
      ))}</div>}
    </Panel>
  );
}

// ---------- Business: a monthly budget and a staff limit ----------
function Limits({ a, onSaved }: { a: NonNullable<Mine["account"]> & { budget_cents?: number | null; staff_limit_cents?: number | null }; onSaved: () => void }) {
  const toast = useToast();
  const [budget, setBudget] = useState(a.budget_cents ? String(a.budget_cents / 100) : "");
  const [limit, setLimit] = useState(a.staff_limit_cents ? String(a.staff_limit_cents / 100) : "");
  const [busy, setBusy] = useState(false);
  const c = (v: string) => Math.round(Number(v.replace(/[^\d.]/g, "") || 0) * 100);
  const changed = c(budget) !== (a.budget_cents ?? 0) || c(limit) !== (a.staff_limit_cents ?? 0);
  const save = async () => {
    setBusy(true);
    try { await rpc("business_save_limits", { p_budget_cents: c(budget), p_staff_limit_cents: c(limit) }); toast("Saved"); onSaved(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  return (
    <section className="ba-sec">
      <h2 className="cx-h2 sh">Spend controls</h2>
      <p className="ba-why">Leave either empty for no limit.</p>
      <div className="bz-qrow">
        <label className="field big"><span className="k">Monthly budget</span><input inputMode="decimal" placeholder="$" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.,]/g, "").slice(0, 10))} /></label>
        <label className="field big"><span className="k">Most a staff member can post a job for</span><input inputMode="decimal" placeholder="$" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d.,]/g, "").slice(0, 10))} /></label>
      </div>
      <p className="ba-note">You get an alert the day your team passes the budget. Jobs over the staff limit, you post yourself.</p>
      {changed && <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving" : "Save"}</button>}
    </section>
  );
}

// Your account: the person signed in, not the business. Name, mobile and email, and deleting the account. The same saves
// as Your account in the app (save_basics, save_contact, a new email confirmed by link, delete_account).
function YourAccount() {
  const { session, profile, reload } = useSession();
  const toast = useToast();
  const [name, setName] = useState<{ first: string; last: string } | null>(null);
  const nameWas = useRef("");
  const [c, setC] = useState<{ country: string; number: string; whatsapp: boolean; email: string } | null>(null);
  const contactWas = useRef<string | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState<"" | "name" | "contact" | "delete">("");
  const [err, setErr] = useState({ name: "", contact: "", del: "" });
  const [typed, setTyped] = useState("");
  const loadContact = () => {
    if (!session) return;
    sb.from("profile_contact").select("country,dial,phone,whatsapp").eq("id", session.user.id).maybeSingle().then(({ data: x, error }) => {
      if (error) { setErr((e) => ({ ...e, contact: "Your number didn't load. Reload the page." })); return; }
      contactWas.current = x ? `${x.country}|${String(x.phone)}|${!!x.whatsapp}` : "";
      setC({ country: x?.country || "AU", number: x ? String(x.phone).replace(`+${x.dial}`, "").replace(/(\d{3})(?=\d{3,})/g, "$1 ") : "", whatsapp: !!x?.whatsapp, email: session.user.email ?? "" });
    });
  };
  useEffect(() => {
    if (!session) return;
    sb.from("profiles").select("first_name,last_name").eq("id", session.user.id).single().then(({ data }) => {
      const n = { first: String(data?.first_name ?? ""), last: String(data?.last_name ?? "") };
      nameWas.current = `${n.first}|${n.last}`; setName(n);
    });
    loadContact();
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!session) return null;
  const nameChanged = !!name && `${name.first}|${name.last}` !== nameWas.current;
  const saveMyName = async () => {
    if (!name) return;
    const bad = nameProblem(name.first, name.last);
    if (bad) return setErr((e) => ({ ...e, name: bad }));
    setBusy("name");
    try { await saveName(name.first, name.last); nameWas.current = `${name.first.trim()}|${name.last.trim()}`; setName({ first: name.first.trim(), last: name.last.trim() }); await reload(); toast("Saved"); }
    catch (e) { setErr((x) => ({ ...x, name: errText(e) })); } finally { setBusy(""); }
  };
  const dc = c ? DIAL_CODES.find(([k]) => k === c.country) ?? DIAL_CODES[0] : DIAL_CODES[0];
  const digits = c ? c.number.replace(/\D/g, "").replace(/^0+/, "") : "";
  const contactNow = c ? (digits ? `${c.country}|+${dc[2]}${digits}|${!!c.whatsapp}` : "") : "";
  const email = c ? c.email.trim().toLowerCase() : "";
  const contactChanged = !!c && (contactNow !== contactWas.current || email !== (session.user.email ?? "").toLowerCase());
  const saveContact = async () => {
    if (!c) return;
    if (digits && badMobile(c.country, digits)) return setErr((e) => ({ ...e, contact: "Check your mobile number" }));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr((e) => ({ ...e, contact: "Check your email" }));
    setBusy("contact");
    try {
      if (contactWas.current !== null && contactNow !== contactWas.current) await rpc("save_contact", { p_country: c.country, p_dial: dc[2], p_number: digits, p_whatsapp: !!digits && c.whatsapp });
      contactWas.current = contactNow;
      const newEmail = email !== (session.user.email ?? "").toLowerCase();
      if (newEmail) { const { error } = await sb.auth.updateUser({ email }); if (error) throw error; }
      toast(newEmail ? `Saved. Open the link we sent to ${email} to confirm your new email.` : "Saved");
      if (newEmail) setC({ ...c, email: session.user.email ?? "" });
    } catch (e) { setErr((x) => ({ ...x, contact: errText(e) })); } finally { setBusy(""); }
  };
  const setN = (x: Partial<{ first: string; last: string }>) => { setErr((e) => ({ ...e, name: "" })); setName((v) => (v ? { ...v, ...x } : v)); };
  const setK = (x: Partial<NonNullable<typeof c>>) => { setErr((e) => ({ ...e, contact: "" })); setC((v) => (v ? { ...v, ...x } : v)); };
  return (<>
    <section className="ba-sec">
      <h2 className="cx-h2 sh">Your name</h2>
      <p className="ba-why">People you work with see your first name and the first letter of your last name.</p>
      {name && <div className="bz-qrow">
        <label className="field big"><span className="k">First name</span><input autoComplete="given-name" value={name.first} onChange={(e) => setN({ first: e.target.value.slice(0, 60) })} /></label>
        <label className="field big"><span className="k">Last name</span><input autoComplete="family-name" value={name.last} onChange={(e) => setN({ last: e.target.value.slice(0, 60) })} /></label>
      </div>}
      {profile?.id_status === "verified" && <p className="ba-note">Use the name on your ID.</p>}
      {err.name && <p className="err">{err.name}</p>}
      {nameChanged && <button className="btn primary" disabled={busy === "name"} onClick={saveMyName}>{busy === "name" ? "Saving" : "Save"}</button>}
    </section>
    <section className="ba-sec">
      <h2 className="cx-h2 sh">Mobile and email</h2>
      <p className="ba-why">The Mahi Man team uses these to reach you about a job. Nobody else sees them.</p>
      {c && <>
        <PhoneField label="Mobile number" dc={dc} number={c.number} onPick={() => setPick(true)} onNumber={(n) => setK({ number: n })} />
        <div className="pf-wa"><span>This number is on WhatsApp</span>
          <button className={c.whatsapp ? "on" : ""} role="switch" aria-checked={c.whatsapp} aria-label="This number is on WhatsApp" onClick={() => setK({ whatsapp: !c.whatsapp })}><i /></button></div>
        <label className="field big"><span className="k">Email</span><input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={c.email} onChange={(e) => setK({ email: e.target.value })} /></label>
      </>}
      {err.contact && <p className="err">{err.contact}</p>}
      {contactChanged && <button className="btn primary" disabled={busy === "contact"} onClick={saveContact}>{busy === "contact" ? "Saving" : "Save"}</button>}
    </section>
    <PasswordSettings email={session.user.email ?? ""} onSaved={(m) => toast(m)} />
    <section className="ba-sec">
      <h2 className="cx-h2 sh">Delete account</h2>
      <p className="ba-why">This deletes your account straight away and can't be undone. Open bookings are cancelled. You can make a new account later with the same email.</p>
      <div className="bz-qrow">
        <label className="field big"><span className="k">Type DELETE to confirm</span><input value={typed} onChange={(e) => { setTyped(e.target.value); setErr((x) => ({ ...x, del: "" })); }} autoCapitalize="characters" /></label>
      </div>
      {err.del && <p className="err">{err.del}</p>}
      <button className="btn danger" disabled={busy === "delete" || typed.trim().toUpperCase() !== "DELETE"} onClick={async () => {
        setBusy("delete");
        try { await api("delete_account", { confirm: "DELETE" }); await signOut(); sessionStorage.clear(); go("/", true); }
        catch (e) { setErr((x) => ({ ...x, del: errText(e) })); setBusy(""); }
      }}>{busy === "delete" ? "Deleting…" : "Delete account"}</button>
    </section>
    {pick && c && <SearchPicker title="Country code" placeholder="Search countries" value={[c.country]}
      options={DIAL_CODES.map(([k, n, d]) => ({ id: k, label: `${flag(k)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(false)} onChange={(v) => setK({ country: String(v[0]) })} />}
  </>);
}

// ---------- First time in the console: which kind of business, then set it up here on the computer ----------
const money2 = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { maximumFractionDigits: 0 });

// ---------- Setting up: its own guided screen, one step at a time ----------
// Setup is never mixed into the console. A new business goes through these steps in order, with the list of steps down the
// side (the console's own menu style) and one step on the page. Business details are asked once, whether they use Get help,
// Get work or both; then only the steps for what they picked. The console opens when the last step is done.
export type SetupUse = { work: boolean; help: boolean };
type SuStep = "use" | "business" | "trades" | "licences" | "id" | "hire" | "plan" | "done";
export type SetupState = { use: SetupUse | null; business: boolean; trades: boolean; licences: boolean; id: "none" | "pending" | "verified"; hire: boolean; plan: "none" | "checking" | "on" };
const SU_LABEL: Record<SuStep, string> = { use: "Which best describes you?", business: "Tell us about your business", trades: "What work do you do, and where?", licences: "Add your insurance and licences", id: "Verify your ID", hire: "Who can take your shifts?", plan: "Choose your business plan", done: "Ready" };
const SU_WHY: Record<SuStep, string> = {
  use: "",
  business: "Asked once, for everything you do on Mahi Man. Customers and workers see your business name.",
  trades: "The jobs you do and where you'll travel. You only get jobs that fit.",
  licences: "Public liability insurance, and a licence for licensed work. We check them, and your ABN, before you can quote.",
  id: "A photo of your ID and one of you holding it, with your webcam or phone. Customers see that you're verified.",
  hire: "Choose who can take the jobs your business posts.",
  plan: "One plan for your whole business: Plus for everyone, on jobs of any size.",
  done: "",
};

export function ConsoleSetup({ who, s, preview, onUse, children, onBack, onNext, at, setAt, nextLabel, art, err, onLater, title, why }: {
  title?: string; why?: string; onLater?: () => void; who: string; s: SetupState; preview?: boolean; onUse: (u: SetupUse) => void; children?: React.ReactNode; nextLabel?: string; art?: React.ReactNode; err?: string;
  onBack?: () => void; onNext?: () => void; at: SuStep; setAt: (k: SuStep) => void;
}) {
  const u = s.use ?? { work: false, help: false };
  // Get people started fast, like Airtasker and hipages: what you do, then your details. Insurance, licences and the
  // plan are asked for later, from the console, when they're needed.
  const list: SuStep[] = ["use", "business", "done"];
  const ok: Record<SuStep, boolean> = { use: !!s.use && (u.work || u.help), business: s.business, trades: s.trades, licences: s.licences, id: s.id !== "none", hire: s.hire, plan: s.plan !== "none", done: false };
  const n = list.indexOf(at);
  const todo = list.filter((k) => k !== "done" && !ok[k]).length;
  // A step opens only once the ones before it are done, so the order is always clear.
  const open = (k: SuStep) => preview || list.slice(0, list.indexOf(k)).every((x) => ok[x]);
  void open; void todo;
  return (
    <div className="su3">
      <header className="su3-top">
        <span className="su3-brand"><img src="/mascot.png" alt="" />Mahi Man</span>
        <span className="su3-who">Setting up {who}</span>
        {onLater && at !== "done" ? <button className="btn stone" onClick={onLater}>Back to console</button> : <span style={{ width: 120 }} />}
      </header>
      <div className={`su3-main${at === "done" ? " done" : ""}`}>
        <div className="su3-step">
          <div className="su3-in">
            {art && at !== "use" && at !== "done" && <div className="su3-pic">{art}</div>}
            <h1>{title ?? (SU_LABEL[at] === "Ready" ? "" : SU_LABEL[at])}</h1>
            {(why ?? SU_WHY[at]) && <p className="su3-why">{why ?? SU_WHY[at]}</p>}
            {at === "use" ? <><SuUse u={u} onPick={(k) => { onUse({ work: k === "work", help: k === "help" }); setAt("business"); }} /><p className="su-both">Need both? Start with one. You can add the other from your console any time.</p></> : children}
            {at !== "done" && at !== "use" && (
              <div className="su3-act">
                {err && <p className="su3-err" role="alert">{err}</p>}
                <button className="btn primary" onClick={onNext ?? (() => setAt(list[n + 1]))}>{nextLabel ?? "Continue"}</button>
                {n > 0 && <button className="su3-back" onClick={onBack ?? (() => setAt(list[n - 1]))}>Back</button>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SuUse({ u, onPick }: { u: SetupUse; onPick: (k: "help" | "work") => void }) {
  const opt = (k: "help" | "work", img: string, t: string, sub: string, cta: string) => (
    <button className={`su-use${u[k] ? " on" : ""}`} onClick={() => onPick(k)}>
      <span className="ph"><img src={img} alt="" /></span>
      <span className="tx"><b>{t}</b><small>{sub}</small></span>
      <span className={`su-go ${k}`}>{cta}{Icon.arrow("currentColor")}</span>
    </button>
  );
  return (
    <div className="su-uses">
      {opt("help", "/work/hospitality.jpg", "A business looking for help", "Caf\u00e9s, gyms, offices and shops booking workers for shifts.", "Find helpers")}
      {opt("work", "/tradies/electrical.jpg", "A tradie or professional looking for work", "Plumbers, electricians, cleaners and more, quoting on customers' jobs.", "Find work")}
    </div>
  );
}

// The steps' own content for the preview: the real forms are reused when this is wired in.
export function SuBusiness() {
  const [kind, setKind] = useState<"sole" | "company">("sole");
  return (
    <div className="su-form">
      <div className="bz-seg">{(["sole", "company"] as const).map((k) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k === "sole" ? "Sole trader" : "Company"}</button>)}</div>
      <label className="field big"><span className="k">Business name</span><input defaultValue="Goes Plumbing" /></label>
      <label className="field big"><span className="k">ABN</span><input inputMode="numeric" placeholder="11 digits" defaultValue="51 824 753 556" /></label>
      <div className="field big"><span className="k">Business phone</span><div className="bz-phone1"><input className="cc" aria-label="Country code" defaultValue="+61" /><input aria-label="Phone" defaultValue="0412 345 678" /></div></div>
      <label className="field big"><span className="k">Business address</span><input defaultValue="14 Grove St, Manunda QLD 4870" /></label>
    </div>
  );
}

// Business details, one question per screen (Airbnb's way): what it's called, its ABN, its phone, where it is.
// Local preview of the setup screens (sample details, nothing saved). Only on the dev server, for approving the look.
export function SetupPreview() {
  const q = new URLSearchParams(location.search);
  const [at, setAt] = useState<SuStep>((q.get("s") as SuStep) || "use");
  const [use, setUse] = useState<SetupUse>({ work: q.get("u") !== "help", help: q.get("u") !== "work" });
  const [picked, setPicked] = useState<string[]>(["Plumbing", "Gas fitting"]);
  const [bizName, setBizName] = useState(q.get("u") === "help" ? "Nina's Cafe" : "Goes Plumbing");
  const done: SuStep[] = (q.get("done") ?? "").split(",") as SuStep[];
  const s: SetupState = { use, business: done.includes("business"), trades: done.includes("trades"), licences: done.includes("licences"), id: done.includes("id") ? "pending" : "none", hire: done.includes("hire"), plan: done.includes("plan") ? "checking" : "none" };
  const doc = (t: string, sub: string, ic: React.ReactNode) => (
    <div className="su-doc"><span className="su-ic">{ic}</span><span><b>{t}</b><small>{sub}</small></span><button className="btn primary">{Icon.camera("#fff")}Add</button></div>);
  const trades: [string, string][] = [["Plumbing", "/tradies/plumbing.jpg"], ["Gas fitting", "/work/gas.jpg"], ["Electrical", "/tradies/electrical.jpg"], ["Carpentry", "/tradies/carpentry.jpg"], ["Roofing", "/tradies/roofing.jpg"], ["Tiling", "/work/tiling.jpg"], ["Painting", "/work/painting.jpg"], ["Landscaping", "/tradies/landscaping.jpg"], ["Air conditioning", "/work/aircon.jpg"], ["Concreting", "/tradies/concreting.jpg"], ["Fencing", "/work/fencing.jpg"], ["Pest control", "/work/pest.jpg"]];
  const art: Partial<Record<SuStep, React.ReactNode>> = {
    business: <div className="su-pv"><img className="bg" src={use.work ? "/tradies/plumbing.jpg" : UNS(CAT_PHOTO.cooking, 1200)} alt="" />
      <div className="su-quote"><small>{use.work ? "How customers see your quote" : "How workers see your job"}</small>
        <div className="who"><img src="/mascot.png" alt="" /><span><b>{use.work ? bizName : "Nina's Cafe"}</b><em>{Icon.tick("#0e7a55", 14)}ABN checked</em></span></div>
        {use.work ? <div className="amt"><b>$195</b><span>Thu 9 am, parts included</span></div> : <div className="amt"><b>$40 an hour</b><span>Kitchen hand, Sat 7 am</span></div>}
        <div className="sel">{use.work ? `Select ${bizName}` : "Take this job"}</div>
      </div></div>,
    licences: <div className="su-photo"><img src="/tradies/electrical.jpg" alt="" /><span className="cap"><b>Snap it, we read it</b>Take a photo and the details fill in for you</span></div>,
    id: <div className="su-idart">
      <div className="su-idcard"><span className="hd">DRIVER LICENCE</span><img src="/mahi-head.png" alt="" /><i /><i /><i className="s" /></div>
      <div className="su-selfie"><img src="/mascot.png" alt="" /><span className="cap"><b>Verified</b>Customers see the tick on your quotes</span></div>
    </div>,
    hire: <div className="su-photo"><img src={UNS(CAT_PHOTO.cleaning, 1000)} alt="" /><span className="cap"><b>Your regulars</b>Book the people you liked again in one click</span></div>,
    plan: <div className="su-planart"><span className="su-bcard"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Business</span><span className="n">{bizName}</span></span></div>,
  };
  return (
    <ConsoleSetup who={bizName} s={s} preview at={at} setAt={setAt} onUse={setUse} art={at === "business" ? undefined : art[at]}
      title={at === "business" ? "Your business details" : undefined}
      why={at === "business" ? "That's all we need. Customers and workers see your business name; your mobile, email and address stay with Mahi Man." : undefined}
      nextLabel={at === "business" ? "Get started" : undefined}>
      {at === "business" && <div className="su-form">
        <div className="su-two"><label className="field big"><span className="k">What are you?</span><select defaultValue="sole"><option value="sole">Sole trader</option><option value="company">Company</option></select></label>
          <label className="field big"><span className="k">ABN</span><input inputMode="numeric" defaultValue="51 824 753 556" /></label></div>
        <label className="field big"><span className="k">Business name</span><input value={bizName} onChange={(e) => setBizName(e.target.value)} /></label>
        <div className="su-phone"><label className="field big"><span className="k">Code</span><input defaultValue="+61" /></label>
          <label className="field big"><span className="k">Mobile</span><input inputMode="tel" defaultValue="412 345 678" /></label></div>
        <label className="field big"><span className="k">Email</span><input type="email" defaultValue={use.work ? "hello@goesplumbing.com.au" : "hello@ninascafe.com.au"} /></label>
        <label className="field big"><span className="k">Business address</span><input defaultValue="14 Grove St, Manunda QLD 4870" /></label>
      </div>}
      {at === "trades" && <div className="su-form">
        <label className="field big su-search"><span className="k">Find your trade</span><input placeholder="Search all 55 trades and services, like solar or tax returns" /></label>
        <div className="su-trades">{trades.map(([t, img]) => { const on = picked.includes(t); return (
          <button key={t} className={`su-trade${on ? " on" : ""}`} onClick={() => setPicked(on ? picked.filter((x) => x !== t) : [...picked, t])}>
            <img src={img} alt="" /><span className="su-tick">{on ? Icon.tick("#fff", 18) : null}</span><b>{t}</b></button>); })}</div>
        <button className="su-all">See all 55 trades and services</button>
        <div className="su-two"><label className="field big"><span className="k">Your suburb</span><input defaultValue="Manunda, Cairns" /></label>
          <label className="field big"><span className="k">How far you'll travel</span><select defaultValue="25"><option value="10">Up to 10 km</option><option value="25">Up to 25 km</option><option value="50">Up to 50 km</option></select></label></div>
      </div>}
      {at === "licences" && <div className="su-form">
        {doc("Public liability insurance", "Lets you quote on any job", Icon.shieldTick("#fff"))}
        {doc("Plumbing licence", "Needed for plumbing jobs", Icon.doc("#fff"))}
        {doc("Gas fitting licence", "Needed for gas jobs", Icon.doc("#fff"))}
      </div>}
      {at === "id" && <div className="su-form">
        {doc("Photo of your ID", "Driver licence or passport", Icon.idcard("#fff"))}
        {doc("You holding your ID", "So we know it's you", Icon.face("#fff"))}
        <p className="su-note">Or scan the code in the Mahi Man app on your phone. You can carry on while we check it.</p>
      </div>}
      {at === "hire" && <div className="su-form">
        <div className="su-opt"><span className="su-ic">{Icon.shieldTick("#fff")}</span><span><b>ABN-only workers</b><small>Only workers with a valid ABN take your jobs</small></span><button className="ax-sw on" role="switch" aria-checked><i /></button></div>
        <div className="su-opt"><span className="su-ic">{Icon.person("#fff")}</span><span><b>Your staff</b><small>Up to 5 people post jobs on one account</small></span><button className="btn stone">{Icon.plus("currentColor")}Add</button></div>
      </div>}
      {at === "plan" && <div className="su-form">
        <p className="su-price"><b>$599</b><span>a year, for your whole business</span></p>
        <div className="su-perks">
          {([["Plus for everyone", "Jobs of any size"], ["Up to 5 people", "Owner and staff"], ["Monthly statement", "Every job and ABN"], ["Your regulars", "Rebook in one click"]] as const).map(([b, t]) => (
            <span key={b}><i>{Icon.tick("#fff", 16)}</i><b>{b}</b><small>{t}</small></span>))}
        </div>
      </div>}
      {at === "done" && <div className="su-done">
        {use.work ? <img className="crew" src="/tradies/crew.webp" alt="" /> : <img className="su-donepic" src="/work/hospitality.jpg" alt="" />}
        <h2>You're in, {bizName}</h2>
        <p className="su-donep">{use.work ? "One thing left before jobs come to you: add your insurance and licences in your console. It takes a minute with your phone's camera." : "To book your first worker, post a job from your console. You'll set up your business plan when you do."}</p>
        <button className="btn primary">Open your console {Icon.arrow("#fff")}</button>
      </div>}
    </ConsoleSetup>
  );
}

// ---------- The real setup: each step saves where the console's own forms save ----------
type BizForm = { kind: "sole" | "company" | ""; name: string; abn: string; acn: string; gst: boolean | null; dial: string; phone: string; email: string; address: string; first: string; last: string; country: string };
type SetupData = { biz: Biz | null; bm: Mine | null; trades: boolean; licences: boolean; pendingLic: boolean };

export function BusinessSetup({ who, use, setUse, d, email, onChanged, onOpen, onLater }: {
  who: string; use: SetupUse | null; setUse: (u: SetupUse) => void; d: SetupData; email: string; onChanged: () => unknown; onOpen: () => void; onLater?: () => void;
}) {
  const toast = useToast();
  const u = use ?? { work: false, help: false };
  const acct = d.bm?.account ?? null;
  const ord = d.bm?.order ?? null;
  const s: SetupState = {
    use, business: (!u.work || !!(d.biz?.kind && d.biz?.abn && d.biz?.name && d.biz?.address)) && (!u.help || !!acct?.name || !!d.biz?.name),
    trades: d.trades, licences: d.licences, id: "verified", hire: !!acct,
    plan: acct?.active ? "on" : ord?.status === "claimed" ? "checking" : "none",
  };
  // Two screens: which side, then the business details. Trades, licences and the plan are done later, in the console.
  const list: SuStep[] = ["use", "business"];
  const ok = (k: SuStep) => k === "use" ? !!use && (u.work || u.help) : k === "business" ? s.business : k === "trades" ? s.trades : k === "licences" ? s.licences : k === "hire" ? s.hire : k === "plan" ? s.plan !== "none" : false;
  // Open at the first step that isn't done; a business that's part-way picks up where it left off.
  const [at, setAt] = useState<SuStep>(() => (use && (u.work || u.help) ? "business" : "use"));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ax = acct as (typeof acct & { kind?: string | null; dial?: string | null; phone?: string | null; email?: string | null; address?: string | null }) | null;
  const { profile } = useSession();
  const [f, setF] = useState<BizForm>(() => ({ kind: ((d.biz?.kind ?? ax?.kind) as BizForm["kind"]) || "", name: d.biz?.name ?? acct?.name ?? "", abn: d.biz?.abn ?? acct?.abn ?? "", acn: "", gst: null,
    dial: d.biz?.dial ?? ax?.dial ?? "61", phone: d.biz?.phone ?? ax?.phone ?? "", email: d.biz?.email ?? ax?.email ?? "", address: d.biz?.address ?? ax?.address ?? "",
    first: profile?.first_name ?? "", last: profile?.last_name ?? "", country: "AU" }));
  // Their own name fills in the contact name, once it's loaded.
  useEffect(() => {
    if (profile?.first_name || profile?.last_name) setF((o) => (o.first || o.last ? o : { ...o, first: profile.first_name ?? "", last: profile.last_name ?? "" }));
  }, [profile?.first_name, profile?.last_name]); // eslint-disable-line react-hooks/exhaustive-deps
  // Their own mobile, if they've given it, fills in the business mobile.
  useEffect(() => {
    if (f.phone || !profile?.id) return;
    sb.from("profile_contact").select("country,dial,phone").eq("id", profile.id).maybeSingle().then(({ data }) => {
      if (data?.phone) setF((o) => (o.phone ? o : { ...o, country: data.country || "AU", dial: data.dial || "61", phone: String(data.phone).replace(`+${data.dial}`, "") }));
    });
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [bad, setBad] = useState<Partial<Record<"kind" | "name" | "first" | "last" | "phone" | "email", string>>>({});
  useEffect(() => { rpc<{ acn: string | null; gst: boolean | null } | null>("trade_business").then((x) => x && setF((o) => ({ ...o, acn: x.acn ?? "", gst: x.gst ?? null }))).catch(() => {}); }, []);
  const [only, setOnly] = useState(!!acct?.abn_only);
  const [paying, setPaying] = useState<{ id: number; reference: string; amount: number; pay: PayDetails } | null>(null);
  const tradeRef = useRef<{ save: () => Promise<void> } | null>(null);
  // Continue goes to the next step still to do, skipping parts already finished (adding Get work to a business that has Get help).
  const next = () => { setErr(""); const n = list.indexOf(at); setAt(list.slice(n + 1).find((k) => k === "done" || !ok(k)) ?? "done"); window.scrollTo(0, 0); };
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const saveBusiness = () => run(async () => {
    // Each field is checked on its own, and the problem shows under that field.
    const digits = f.phone.replace(/\D/g, "").replace(/^0+/, "");
    const b: typeof bad = {};
    if (!f.kind) b.kind = "Choose sole trader or company";
    if (f.name.trim().length < 2) b.name = "Add your business name";
    if (f.first.trim().replace(/[^\p{L}]/gu, "").length < 2) b.first = "Add your first name";
    if (f.last.trim().replace(/[^\p{L}]/gu, "").length < 2) b.last = "Add your last name";
    if (!digits) b.phone = "Add your mobile number"; else if (badMobile(f.country, digits)) b.phone = "That mobile number doesn't look right. Check the digits.";
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) b.email = "That email doesn't look right. Check it.";
    setBad(b);
    if (Object.keys(b).length) return;
    await saveName(f.first, f.last);
    await rpc("save_contact", { p_country: f.country, p_dial: f.dial, p_number: digits, p_whatsapp: false });
    await saveSide(u.work ? "work" : "help", { ...f, email: f.email.trim() || email });
    await onChanged(); onOpen(); window.scrollTo(0, 0);
  });
  const saveHire = () => run(async () => { await rpc("business_save", { p_name: acct?.name ?? f.name, p_abn: acct?.abn ?? f.abn, p_abn_only: only }); onChanged(); next(); });
  const startPay = () => run(async () => { setPaying(await rpc("business_request")); });
  const onNext = at === "business" ? saveBusiness : at === "trades" ? () => run(async () => { await tradeRef.current?.save(); onChanged(); next(); })
    : at === "licences" ? () => (d.licences ? next() : setErr("Add each one to start getting jobs, or tap Finish later"))
    : at === "hire" ? saveHire : at === "plan" ? (s.plan !== "none" ? next : startPay) : next;
  const art: Partial<Record<SuStep, React.ReactNode>> = {
    business: <div className="su-pv"><img className="bg" src={u.work ? "/tradies/plumbing.jpg" : UNS(CAT_PHOTO.cooking, 1200)} alt="" />
      <div className="su-quote"><small>{u.work ? "How customers see your quote" : "How workers see your job"}</small>
        <div className="who"><img src="/mascot.png" alt="" /><span><b>{f.name.trim() || "Your business"}</b><em>{Icon.tick("#0e7a55", 14)}ABN checked</em></span></div>
        {u.work ? <div className="amt"><b>$195</b><span>Thu 9 am, parts included</span></div> : <div className="amt"><b>$40 an hour</b><span>Kitchen hand, Sat 7 am</span></div>}
        <div className="sel">{u.work ? `Select ${f.name.trim() || "them"}` : "Take this job"}</div>
      </div></div>,
    licences: <div className="su-photo"><img src="/tradies/electrical.jpg" alt="" /><span className="cap"><b>Snap it, we read it</b>Take a photo and the details fill in for you</span></div>,
    hire: <div className="su-photo"><img src={UNS(CAT_PHOTO.cleaning, 1000)} alt="" /><span className="cap"><b>Your regulars</b>Book the people you liked again in one click</span></div>,
    plan: <div className="su-planart"><span className="su-bcard"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Business</span><span className="n">{acct?.name ?? f.name}</span></span></div>,
  };
  const price = d.bm ? money2(d.bm.price) : "$599";
  return (
    <>
      <ConsoleSetup who={acct?.name || d.biz?.name || who} s={s} onLater={onLater} at={at} setAt={(k) => { setErr(""); setAt(k); }} onUse={(x) => { setUse(x); }} art={at === "business" ? undefined : art[at]}
        title={at === "business" ? "Your business details" : undefined}
        why={at === "business" ? "Fill these in and your console opens straight away. We check your ABN before your first job." : undefined}
        onNext={onNext} nextLabel={busy ? "Saving…" : at === "business" ? "Get started" : at === "plan" ? (s.plan !== "none" ? "Continue" : `Pay ${price} by bank transfer`) : undefined} err={err}>
        {at === "business" && <SuBizForm f={f} bad={bad} work={u.work} set={(x) => { setErr(""); setBad((o) => { const n = { ...o }; for (const k of Object.keys(x)) delete n[(k === "dial" || k === "country" ? "phone" : k) as keyof typeof bad]; return n; }); setF({ ...f, ...x }); }} />}
        {at === "trades" && <SuTrades refApi={tradeRef} onErr={setErr} />}
        {at === "licences" && <SuLicences onStatus={() => { setErr(""); onChanged(); }} />}
        {at === "hire" && <div className="su-form">
          <div className="su-opt"><span className="su-ic">{Icon.shieldTick("#fff")}</span><span><b>ABN-only workers</b><small>Only workers with a valid ABN take your jobs</small></span>
            <button className={`ax-sw${only ? " on" : ""}`} role="switch" aria-checked={only} aria-label="ABN-only workers" onClick={() => setOnly(!only)}><i /></button></div>
          <div className="su-opt"><span className="su-ic">{Icon.person("#fff")}</span><span><b>Your staff</b><small>Up to {d.bm?.seats ?? 5} people post jobs on one account. Add them in Team once you're set up.</small></span></div>
        </div>}
        {at === "plan" && <div className="su-form">
          {s.plan === "checking" ? <p className="su-why" style={{ margin: 0 }}>Thanks, your payment is sent. We check it within 24 hours, and your Business plan is on as soon as you confirm.</p> : <>
            <p className="su-price"><b>{price}</b><span>a year, for your whole business</span></p>
            <div className="su-perks">
              {([["Plus for everyone", "Jobs of any size"], [`Up to ${d.bm?.seats ?? 5} people`, "Owner and staff"], ["Monthly statement", "Every job and ABN"], ["Your regulars", "Rebook in one click"]] as const).map(([b, t]) => (
                <span key={b}><i>{Icon.tick("#fff", 16)}</i><b>{b}</b><small>{t}</small></span>))}
            </div></>}
        </div>}
        {at === "done" && <div className="su-done">
          {u.work ? <img className="crew" src="/tradies/crew.webp" alt="" /> : <img className="su-donepic" src="/work/hospitality.jpg" alt="" />}
          <h2>You're set up{acct?.name || d.biz?.name ? `, ${acct?.name || d.biz?.name}` : ""}</h2>
          <div className="su-next">
            {u.work && <span><img src="/tradies/plumbing.jpg" alt="" /><b>Get work</b><small>{d.pendingLic ? "New jobs in your trades come to you once your insurance and licences are checked, usually within a few hours" : "New jobs in your trades come straight to you"}</small></span>}
            {u.help && <span><img src={UNS(CAT_PHOTO.cooking, 600)} alt="" /><b>Get help</b><small>{s.plan === "on" ? "Post a job and book workers now" : "Post a job and book workers once your payment is checked"}</small></span>}
          </div>
          <button className="btn primary" onClick={onOpen}>Open your console {Icon.arrow("#fff")}</button>
        </div>}
      </ConsoleSetup>
      {paying && <div className="bz-overlay su-paying"><div className="su-payin">
        <button className="btn stone" onClick={() => setPaying(null)}>{Icon.back("currentColor")}Back</button>
        <BankPay title="Mahi Man for Business" sub={`12 months, ${paying.reference}`} amount={paying.amount} pay={paying.pay} reference={paying.reference}
          note="Your Business plan starts as soon as we've checked your payment, within 24 hours."
          onConfirm={async (c) => { await rpc("business_claim", { p_id: paying.id, ...claimArgs(c) }); setPaying(null); toast("Thanks. We're checking your payment."); onChanged(); setAt("done"); }} />
      </div></div>}
    </>
  );
}

// Built only from the form pieces in BRAND.md 7a: section headings outside, filled fields with their name inside,
// choice cards that don't look like fields, the country code inside the phone field.
function SuBizForm({ f, set, bad, work }: { f: BizForm; set: (x: Partial<BizForm>) => void; bad: Partial<Record<"kind" | "name" | "first" | "last" | "phone" | "email", string>>; work: boolean }) {
  const [pick, setPick] = useState(false);
  const dc = DIAL_CODES.find(([c]) => c === f.country) ?? DIAL_CODES[0];
  const msg = (k: keyof typeof bad) => bad[k] && <p className="mm-bad" role="alert">{bad[k]}</p>;
  const person = <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>;
  const building = <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" /></svg>;
  return (
    <div className="su-form mm-form">
      <h2 className="sh mm-sh">Your business</h2>
      <div className={`mm-choices${bad.kind ? " bad" : ""}`} role="radiogroup" aria-label="Sole trader or company">
        {([["sole", "Sole trader", "Just you, under your own ABN", person], ["company", "Company", "A Pty Ltd, with staff or partners", building]] as const).map(([k, t, sub, ic]) => (
          <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={`mm-choice${f.kind === k ? " on" : ""}`} onClick={() => set({ kind: k })}>
            <span className="mm-cic">{ic}</span><span className="mm-ctx"><b>{t}</b><small>{sub}</small></span>
            {f.kind === k && <i className="mm-ctick">{Icon.tick("#fff", 12)}</i>}</button>))}
      </div>
      {msg("kind")}
      <label className={`field mm-field${bad.name ? " bad" : ""}`}><span className="k">Business name</span>
        <input value={f.name} autoComplete="organization" placeholder={work ? "For example, Goes Plumbing" : "For example, Nina's Cafe"} onChange={(e) => set({ name: e.target.value })} /></label>
      {msg("name")}
      <h2 className="sh mm-sh">Contact details</h2>
      <div className="mm-two">
        <label className={`field mm-field${bad.first ? " bad" : ""}`}><span className="k">First name</span><input value={f.first} autoComplete="given-name" autoCapitalize="words" placeholder="For example, Sam" onChange={(e) => set({ first: e.target.value })} /></label>
        <label className={`field mm-field${bad.last ? " bad" : ""}`}><span className="k">Last name</span><input value={f.last} autoComplete="family-name" autoCapitalize="words" placeholder="For example, Taylor" onChange={(e) => set({ last: e.target.value })} /></label>
      </div>
      {(bad.first || bad.last) && <div className="mm-two mm-two-bad"><div>{msg("first")}</div><div>{msg("last")}</div></div>}
      <div className={bad.phone ? "pf-bad" : ""}><PhoneField label="Mobile" dc={dc} number={f.phone} onPick={() => setPick(true)} onNumber={(n) => set({ phone: n })} /></div>
      {msg("phone")}
      <label className={`field mm-field${bad.email ? " bad" : ""}`}><span className="k">Business email (optional)</span>
        <input value={f.email} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="For example, sam@goesplumbing.au" onChange={(e) => set({ email: e.target.value })} /></label>
      {msg("email")}
      {pick && <SearchPicker title="Country code" placeholder="Search countries" value={[f.country]}
        options={DIAL_CODES.map(([c, n, d]) => ({ id: c, label: `${flag(c)}  ${n}`, right: `+${d}` }))} onClose={() => setPick(false)}
        onChange={(v) => { const c = DIAL_CODES.find(([x]) => x === String(v[0])); if (c) set({ country: c[0], dial: c[2] }); setPick(false); }} />}
    </div>
  );
}

// Saves the business details for one side: Get work keeps them on the tradie's business, Get help on the Business account.
// A company's ACN is the last 9 digits of its ABN. GST is asked later, in Business details.
async function saveSide(side: "work" | "help", f: Pick<BizForm, "kind" | "name" | "dial" | "phone" | "email">) {
  await rpc("business_signup", { p: { side, kind: f.kind, name: f.name.trim(), dial: f.dial, phone: f.phone, email: f.email.trim() } });
  if (side === "work") await rpc("worker_status").catch(() => {});
}

type SuArea = { id: number; name: string; postcode: string | null };
const SU_POPULAR = [/^plumbing/i, /^electrical/i, /^carpentry/i, /^painting/i, /^air con/i, /^landscaping/i, /^tiling/i, /^roofing/i, /^concreting/i, /^fencing/i, /^pest/i, /^locksmith/i];
function SuTrades({ refApi, onErr }: { refApi: React.MutableRefObject<{ save: () => Promise<void> } | null>; onErr: (e: string) => void }) {
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [types, setTypes] = useState<{ id: number; skill_id: number; name: string }[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [trades, setTrades] = useState<number[] | null>(null);
  const [base, setBase] = useState<SuArea | null>(null);
  const [radius, setRadius] = useState(30);
  const [saved0, setSaved0] = useState<{ base: number | null; radius: number }>({ base: null, radius: 30 });
  const [q, setQ] = useState("");
  const [bq, setBq] = useState("");
  const [bHits, setBHits] = useState<(SuArea & { state: string })[]>([]);
  useEffect(() => {
    sb.from("skill_types").select("id,skill_id,name").eq("active", true).order("sort").then(({ data }) => setTypes((data ?? []) as typeof types));
    rpc<number[]>("my_skill_types").then((x) => setPicked(x ?? [])).catch(() => setPicked([]));
    rpc<{ radius_km: number; base: SuArea | null } | null>("my_areas").then((a) => { if (a) { setRadius(a.radius_km || 30); setBase(a.base); setSaved0({ base: a.base?.id ?? null, radius: a.radius_km }); } }).catch(() => {});
  }, []);
  const icon = useMemo(() => new Map((cat?.types ?? []).map((t) => [t.category_id, t.cat.icon])), [cat]);
  const all = useMemo(() => (cat?.skills ?? []).filter((k) => (k as { trade?: boolean }).trade && k.kind === "skill"), [cat]);
  useEffect(() => { if (mine && cat && trades == null) setTrades(mine.skills.filter((id) => all.some((k) => k.id === id))); }, [mine, cat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = bq.trim(); if (t.length < 2) { setBHits([]); return; }
    const h = setTimeout(() => rpc<typeof bHits>("area_find", { p_q: t }).then((x) => setBHits(x ?? [])).catch(() => setBHits([])), 200);
    return () => clearTimeout(h);
  }, [bq]);
  refApi.current = {
    save: async () => {
      const tr = trades ?? [];
      if (!tr.length) throw new Error("Pick at least one trade");
      const missing = all.filter((k) => tr.includes(k.id)).find((k) => types.some((t) => t.skill_id === k.id) && !types.some((t) => t.skill_id === k.id && (picked ?? []).includes(t.id)));
      if (missing) throw new Error(`Tick the jobs you do in ${missing.name.toLowerCase()}`);
      if (!base) throw new Error("Add your base suburb so you get jobs near you");
      await rpc("trade_set_trades", { p_skills: tr });
      await rpc("trade_join", { p_plan: "standard", p_billing: "year", p_business: null });
      for (const k of all.filter((x) => types.some((t) => t.skill_id === x.id))) {
        if (!tr.includes(k.id) && !types.some((t) => t.skill_id === k.id && (picked ?? []).includes(t.id))) continue;
        await rpc("save_skill_types", { p_skill: k.id, p_types: tr.includes(k.id) ? types.filter((t) => t.skill_id === k.id && (picked ?? []).includes(t.id)).map((t) => t.id) : [] });
      }
      if (base.id !== saved0.base || radius !== saved0.radius) await api("worker_save", { base_suburb_id: base.id, radius_km: radius });
      await rpc("worker_status").catch(() => {});
      await load();
    },
  };
  if (!cat || !picked || trades == null) return <Loading />;
  const hit = (k: { name: string }) => !q.trim() || k.name.toLowerCase().includes(q.trim().toLowerCase());
  // Picked trades always show, whatever is typed in the search.
  const shown = all.filter((k) => trades.includes(k.id) || hit(k));
  const noHits = !!q.trim() && !all.some(hit);
  // Picked trades first, then the ones most businesses do, then the rest A to Z.
  const rank = (n: string) => { const i = SU_POPULAR.findIndex((r) => r.test(n)); return i < 0 ? 99 : i; };
  const sorted = [...shown].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  const order = [...sorted.filter((k) => trades.includes(k.id)), ...sorted.filter((k) => !trades.includes(k.id))];
  const toggle = (id: number) => {
    onErr("");
    if (trades.includes(id)) { setTrades(trades.filter((x) => x !== id)); return; }
    setTrades([...trades, id]);
    // A newly picked trade starts with all its jobs ticked: most trades do them all.
    setPicked([...new Set([...picked, ...types.filter((t) => t.skill_id === id).map((t) => t.id)])]);
  };
  const mineT = all.filter((k) => trades.includes(k.id));
  // Twelve to start, every picked one always shown, and an even count so no photo sits alone on a row.
  const n0 = Math.max(12, mineT.length + order.slice(mineT.length, 12).length); const shownN = n0 % 2 ? n0 + 1 : n0;
  return (
    <div className="su-form">
      <label className="field big su-search"><span className="k">Find your trade</span><input value={q} placeholder="Plumbing, tiling, solar…" onChange={(e) => setQ(e.target.value)} /></label>
      <div className="su-trades">{order.slice(0, q.trim() ? 40 : shownN).map((k) => {
        const on = trades.includes(k.id); const img = tradePhoto(k.name, icon.get(k.category_id));
        return <button key={k.id} className={`su-trade${on ? " on" : ""}`} onClick={() => toggle(k.id)}>
          {img && <img src={img} alt="" />}<span className="su-tick">{on ? Icon.tick("#fff", 18) : null}</span><b>{k.name}</b></button>;
      })}</div>
      {noHits && <p className="su-note">No trade called "{q.trim()}". Try another word, like tiling or solar.</p>}
      {!q.trim() && all.length > shownN && <p className="su-note">Can't see yours? Search for it above.</p>}
      {mineT.map((k) => { const ts = types.filter((t) => t.skill_id === k.id); return ts.length > 1 ? (
        <div key={k.id} className="su-jobs"><h2 className="su-h">{k.name}: the jobs you do</h2>
          {ts.map((t) => { const on = picked.includes(t.id); return (
            <button key={t.id} className={`su-row${on ? " on" : ""}`} onClick={() => { onErr(""); setPicked(on ? picked.filter((x) => x !== t.id) : [...picked, t.id]); }}>
              <i className="su-chk">{on && Icon.tick("#fff", 16)}</i><span><b>{t.name}</b></span></button>); })}
        </div>) : null; })}
      <h2 className="su-h">Where you work</h2>
      <div className="su-area">
        <div className="su-base">
          <label className="field big"><span className="k">Your base suburb</span><input value={bq || (base ? `${base.name} ${base.postcode ?? ""}`.trim() : "")} placeholder="Where you work from" onChange={(e) => { setBq(e.target.value); if (!e.target.value) setBHits([]); }} /></label>
          {bHits.length > 0 && <div className="su-hits" ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>{bHits.slice(0, 6).map((h) => <button key={h.id} onClick={() => { setBase({ id: h.id, name: h.name, postcode: h.postcode ?? null }); setBq(""); setBHits([]); onErr(""); }}><b>{h.name} {h.postcode}</b><small>{h.state}</small></button>)}</div>}
        </div>
        <label className="field big sel"><span className="k">How far you'll travel</span>
          <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>{[10, 20, 30, 50, 75, 100, 150].map((r) => <option key={r} value={r}>Up to {r} km</option>)}</select></label>
      </div>
    </div>
  );
}

function SuLicences({ onStatus }: { onStatus: () => void }) {
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [add, setAdd] = useState<number | null>(null);
  if (!cat || !mine) return <Loading />;
  const ins = cat.creds.find((c) => c.name === INSURANCE);
  const need = [...new Set([...(ins ? [ins.id] : []), ...cat.skills.filter((k) => mine.skills.includes(k.id) && (k as { trade?: boolean }).trade && k.credential_type_id).map((k) => k.credential_type_id as number)])];
  const latest = latestCreds(mine.creds);
  const why = (id: number) => id === ins?.id ? "Lets you quote on any job" : `Needed for ${cat.skills.filter((k) => mine.skills.includes(k.id) && k.credential_type_id === id).map((k) => k.name.toLowerCase()).join(" and ")}`;
  return (
    <div className="su-form">
      {need.map((id) => {
        const c = latest.get(id); const name = cat.creds.find((x) => x.id === id)?.name ?? "Licence";
        const st = !c || c.status === "rejected" ? "none" : c.status;
        return (
          <div key={id} className="su-doc"><span className="su-ic">{id === ins?.id ? Icon.shieldTick("#fff") : Icon.doc("#fff")}</span>
            <span><b>{name}</b><small>{st === "verified" ? "Checked" : st === "pending" ? "Sent. We're checking it, usually within a few hours." : st === "retake" ? c?.reason ?? "Please send a clearer photo" : why(id)}</small></span>
            {st === "verified" ? <em className="su-ok">{Icon.tick("#fff", 16)}</em> : st === "pending" ? <em className="su-wait">Checking</em>
              : <button className="btn primary" onClick={() => setAdd(id)}>{Icon.camera("#fff")}{st === "retake" ? "Send again" : "Add"}</button>}
          </div>
        );
      })}
      {add != null && <div className="bz-overlay"><AddCredential types={cat.creds} initial={add} onBack={() => setAdd(null)} onSaved={() => { setAdd(null); load(); onStatus(); }} /></div>}
    </div>
  );
}

// Dev only (/overview-preview): the Get help overview with sample jobs, to check its look without a Get help account.
export function OverviewPreview() {
  const q = new URLSearchParams(location.search), empty = q.get("empty") === "1";
  const d = (h: number) => new Date(Date.now() + h * 3600000).toISOString();
  const J = (x: Partial<BJob>): BJob => ({ id: Math.random().toString(36).slice(2), job: "Barista", suburb: "Cairns City", status: "searching", trade: false, posted_by: "Nina", mine: true, worker: null, when: d(24), asap: false, posted_at: d(-48), cents: 18000, replies: 0, ...x });
  const jobs: BJob[] = empty ? [] : [J({ job: "Barista, Saturday morning", replies: 3 }), J({ job: "Kitchen hand", status: "finished", worker: "Sam Lee", posted_at: d(-100), cents: 16000 }),
    J({ job: "Waiting staff, Friday night", status: "accepted", worker: "Aroha Smith", when: d(30), cents: 24000, posted_at: d(-300) }), J({ job: "Dishwashing", status: "accepted", worker: "Ben Tran", when: d(60), cents: 12000, posted_at: d(-700) }),
    J({ job: "Front counter", status: "confirmed", worker: "Mia Chen", posted_at: d(-1000), cents: 20000 })];
  const offer = q.get("p") === "offer";
  const nav: CxNav<"overview" | "jobs" | "offer"> = [["overview", "Overview", (c) => Icon.home(c)], ["jobs", "Jobs you posted", (c) => Icon.msg(c)], ["offer", "Your offer", (c) => <TagIcon c={c} s={22} />]];
  return <CxShell who="Nina's Cafe" nav={nav} groups={[["Jobs", ["jobs"]], ["Grow", ["offer"]]]} side={{ on: "help", go: () => {} }} page={offer ? "offer" : "overview"} onNav={() => {}} title={offer ? "Your offer" : "Overview"}
    action={offer ? null : <button className="btn primary">Post a job</button>}>
    {offer ? <OfferPage defaults={{ name: "Nina's Cafe" }} onUpgrade={() => {}} upgradeLabel="Turn on your Business plan" /> : <BusinessHome jobs={jobs} a={{ owner: true, active: true, name: "Nina's Cafe", budget_cents: 200000 } as unknown as NonNullable<Mine["account"]> & { budget_cents?: number | null }} onJobs={() => {}} onPost={() => {}} onBudget={() => {}} />}
  </CxShell>;
}

// Dev only: the real sign-up details screen, with nothing filled in, for checking the look.
export function SignupPreview() {
  const side = new URLSearchParams(location.search).get("u") === "help" ? "help" : "work";
  const [use, setUse] = useState<SetupUse | null>({ work: side === "work", help: side === "help" });
  return <BusinessSetup who="" use={use} setUse={setUse} d={{ biz: null, bm: null, trades: false, licences: false, pendingLic: false }} email="sam@example.com" onChanged={() => {}} onOpen={() => {}} />;
}

// Dev only (/leads-money-preview?p=credit|premium|home&case=free|after|paid): the Get work money pages with sample data.
export function LeadsMoneyPreview() {
  const q = new URLSearchParams(location.search), p = q.get("p") ?? "credit", c = q.get("case") ?? "after";
  const prem = c !== "after", free = c === "free";
  const pay = { trading_name: "Mahi Man", legal_name: "Find Fit People Pty Ltd", abn: "17640157811", bsb: "084472", account: "815213488", account_name: "Find Fit People PTY LTD" };
  const ts = { owed: [], trades: [1], business_name: "Sample Plumbing", abn: true, insured: true, licences: [], pending_licences: [], can_trade: true, free_premium: free, free_left: 3, free_quotes: 5,
    plan: prem ? { plan: free ? "standard" : "premium", status: "active", billing: free ? null : "year", renews_at: free ? null : "2027-12-20", premium: true } : null,
    order: null, pay, prices: { year_cents: 99900, month_cents: 9700, fee_pct: 0, block_cents: 5000 } } as unknown as TradeStatus;
  const data: Record<string, unknown> = {
    my_trade_credit: { balance: 0, premium: prem, free_premium: free, free_left: 3, free_quotes: 5, leads_free: true, premium_over: 99999, packs: [], pay, open: null, log: [] },
    my_leads: { prices: [{ upto: 99999, cents: 0 }, { upto: null, cents: 0 }], leads: [] }, my_lead_jobs: [], trade_status: ts,
  };
  (sb as unknown as { rpc: unknown }).rpc = (fn: string) => Promise.resolve({ data: data[fn] ?? null, error: null });
  const nav: CxNav<"credit" | "premium"> = [["credit", "Credit", (x) => Icon.card(x)], ["premium", "Premium", (x) => Icon.star(x)]];
  return <CxShell who="Sample Plumbing" nav={nav} groups={[["Money", ["credit", "premium"]]]} side={{ on: "work", go: () => {} }} page={p === "premium" ? "premium" : "credit"} onNav={() => {}} title={p === "premium" ? "Premium" : "Credit"}>
    {p === "premium" ? <LeadsPremium ts={ts} onChanged={() => {}} /> : <CreditBilling onPremium={() => {}} />}
  </CxShell>;
}
