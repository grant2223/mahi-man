import { type ReactNode } from "react";
import { MemberCard, memberNo } from "../ui/MemberCard";
import { useCallback, useEffect, useRef, useState } from "react";
import { avatarUrl, mediaUrls, rpc, sb, errText } from "../lib/supabase";
import { go } from "../lib/router";
import { dayTime, money } from "../lib/format";
import { Icon, Screen, SearchPicker, sure, useNow, useToast } from "../ui/kit";
import { ActionBar, Note } from "../ui/Completion";
import { BankPay, claimArgs } from "../ui/Payments";
import { Credentials } from "./Skills";
import type { Offer, MyOffer } from "./Work";
import { ChatScreen } from "../ui/Chat";
import { ReportScreen } from "../ui/Report";
import { VerifiedTick } from "../customer/Offers";
import { useSession } from "../lib/session";
import { leadLine, leadRange, leadsFree, premiumStart, useLeads, type LeadTier } from "../lib/leads";
import { isBizApp } from "../lib/app";

// The customer's choice, shown on every lead so a tradie knows what the customer is after before quoting.
export const LEVEL_NAME = { good: "Lowest price", better: "Good value", best: "Best quality" } as const;

/* Licensed jobs for businesses, and Premium for everyone who works on Mahi Man.
   No commission, ever: quoting is free, tradies pay per lead from their credit, or Premium makes every lead free.
   Every job alerts everyone available at once. Customers don't set a budget on licensed jobs; businesses quote their price. */

interface Prices { fee_pct?: number; win_pct_bp: number; win_max_cents: number; block_cents?: number; month_cents: number; year_cents: number; quiet_hours: number; qbcc_over_cents?: number }
interface Pay { payid?: string; bsb?: string; account?: string; account_name?: string; trading_name?: string }
export interface TradeStatus {
  prices: Prices; licences: string[]; pending_licences: string[]; insured: boolean; abn: boolean; business_name: string | null;
  trades: number[]; can_trade: boolean;
  plan: { plan: "standard" | "premium"; status: "active" | "stopped"; billing: "month" | "year" | null; renews_at: string | null; premium: boolean; starts_on?: string | null } | null;
  // Premium free for their first 5 quotes on $1,000+ jobs (Admin trade_free_premium, trade_free_premium_quotes), with no paid Premium.
  free_premium?: boolean; free_left?: number; free_quotes?: number;
  order: { id: number; kind?: "plan" | "offer"; status?: "requested" | "claimed"; billing: "month" | "year"; amount_cents: number; renewal: boolean; created_at: string } | null;
  owed: { id: number; reference: string; amount_cents: number; job: string; created_at: string; status?: "requested" | "claimed" }[];
  // What they owe now, and the line that stops new jobs until it's paid (Admin settings).
  owing_cents?: number; block_cents?: number;
  won_this_month: number; pay: Pay;
  // The level they have earned in their trade (rating and jobs done). Never bought: Premium only saves the fee.
  level?: "good" | "better" | "best"; stars?: number; jobs_done?: number;
}

// who: the signed-in user's id, so a sign-in (or a change of account) loads their own status, never the signed-out one.
export function useTrade(who?: string) {
  const [t, setT] = useState<TradeStatus | null>(null);
  const load = useCallback(() => { rpc<TradeStatus>("trade_status").then(setT).catch(() => {}); }, []);
  useEffect(() => { setT(null); load(); }, [load, who]);
  return { trade: t, reload: load };
}

const dollars = (c: number) => "$" + Math.round(c / 100).toLocaleString("en-AU");
const cents2 = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
// Owing past the limit: no new jobs or quotes until it's paid.
export const feesBlocked = (t: TradeStatus | null) => !!t && (t.owing_cents ?? 0) > 0 && (t.owing_cents ?? 0) >= (t.block_cents ?? Infinity);
const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
export const joined = (t: TradeStatus | null) => !!t?.plan;
export const premium = (t: TradeStatus | null) => !!t?.plan?.premium || !!t?.free_premium;
// On the free run: Premium for their first 5 quotes on jobs of $1,000 and up (Admin trade_free_premium_quotes), nothing to pay, nothing to stop.
export const freeRun = (t: TradeStatus | null) => !!t?.free_premium;
// "3 free quotes left": how much of the free run is left, on every screen that shows it.
export const freeLeft = (left?: number | null, of = 5) => left == null ? `Free for your first ${of} big jobs` : left === 1 ? "1 free quote left" : `${left} free quotes left`;
export const freeLine = (t: TradeStatus | null) => freeLeft(t?.free_left, t?.free_quotes ?? 5);
// With leads on (Admin leads_on): the job value from which only Premium tradies get the lead ("$1,000").
export const premiumFrom = premiumStart;
// How pay per lead works, from the live prices: the same words on every screen.
export const perLeadText = (tiers: LeadTier[]) => leadsFree(tiers) ? `Leads are free on jobs under ${premiumStart(tiers)}. Jobs of ${premiumStart(tiers)} and up are for Premium members.` : `Pay only for the leads you want: ${leadLine(tiers)}. Top up your credit and each lead comes off it. Jobs of ${premiumFrom(tiers)} and up are for Premium members.`;
// What a tradie still needs before they can quote.
export const missing = (t: TradeStatus) => [!t.trades?.length && "trades", !t.business_name?.trim() && "business name", !t.abn && "ABN", !t.insured && "insurance"].filter(Boolean) as string[];


/* Before they can quote: anything still missing from their business profile, with one way to fix it.
   The details themselves live in the business profile, so they're never asked twice. */
export function TradeReady({ trade, onAbn }: { trade: TradeStatus; onChanged?: () => void; onAbn?: () => void; onCreds?: () => void }) {
  const m = missing(trade);
  if (!m.length) return null;
  return (
    <div className="tr-need">
      <span>Add your {m.length > 1 ? `${m.slice(0, -1).join(", ")} and ${m[m.length - 1]}` : m[0]} before you can send quotes.</span>
      <button className="btn primary small" onClick={() => (onAbn ? onAbn() : go(isBizApp ? "/profile?p=details" : "/work/trade"))}>{isBizApp ? "Open business details" : "Open business profile"}</button>
    </div>
  );
}

// Gold line icons for Premium: thin strokes, no shapes behind them.
const pmSvg = (d: ReactNode) => <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="url(#pmg)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <defs><linearGradient id="pmg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#eef79a" /><stop offset=".55" stopColor="#d2e34a" /><stop offset="1" stopColor="#b8ca2e" /></linearGradient></defs>{d}</svg>;
export const pmIcon = {
  job: pmSvg(<><path d="M3 21h18" /><path d="M5 21V10l7-5 7 5v11" /><path d="M10 21v-6h4v6" /></>),
  lead: pmSvg(<><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></>),
  paid: pmSvg(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.6" /><path d="M6.5 9.5v5M17.5 9.5v5" /></>),
};

// The Premium member card: the approved Mahi Man member card (16 Dec), in the tradie colours (navy and lime).
export function PremiumCard({ who, until, free }: { who?: string | null; until?: string | null; free?: string | null }) {
  const { profile } = useSession();
  const yr = profile?.created_at ? new Date(profile.created_at).getFullYear() : new Date().getFullYear();
  return (
    <div className="pm3-card">
      <MemberCard kind="PREMIUM" name={who || profile?.full_name || "Member"} photo={avatarUrl(profile?.photo_path)} no={memberNo(profile?.id ?? "00000000")}
        issued={free ? new Date().toISOString() : null} until={until ?? null} since={yr} verified={profile?.id_status === "verified"} />
      {free && <span className="pm3-free">{free}</span>}
    </div>
  );
}
// A real photo for a kind of trade job ("Painting", "Decking"), from the photos the app holds.
const JOB_PICS: [RegExp, string][] = [[/roof|gutter/i, "/tradies/roofing.jpg"], [/bath/i, "/work/tiling.jpg"], [/paint|exterior|interior/i, "/work/painting.jpg"], [/deck|pergola/i, "/work/decking.jpg"], [/fenc/i, "/work/fencing.jpg"], [/til/i, "/work/tiling.jpg"],
  [/roof|gutter/i, "/tradies/roofing.jpg"], [/concret|driveway|slab/i, "/tradies/concreting.jpg"], [/plumb|hot water/i, "/tradies/plumbing.jpg"], [/electric|solar|battery/i, "/tradies/electrical.jpg"],
  [/kitchen|cabinet|wardrobe/i, "/work/kitchens.jpg"], [/garage/i, "/work/garagedoors.jpg"], [/waterproof/i, "/work/waterproofing.jpg"], [/bath/i, "/work/waterproofing.jpg"], [/build|renovat|carpent/i, "/work/building.jpg"]];
const jobPic = (x: string) => JOB_PICS.find(([r]) => r.test(x))?.[1] ?? "/work/building.jpg";
type Example = { name: string; skill: string; lo: number; hi: number };
// "Battery" alone says little: a one-word job takes its trade's first word ("Solar battery").
const exName = (x: Example) => /\s/.test(x.name) ? x.name : `${x.skill.split(" ")[0]} ${x.name.toLowerCase()}`;
const kDollars = (c: number) => c >= 1000000 ? `$${Math.round(c / 100000)}k` : c >= 100000 ? `$${(c / 100000).toFixed(1).replace(/\.0$/, "")}k` : dollars(c);

// Premium, for every worker and business: yearly only, 0% on every job. Pay per job is the free default.
// When joining licensed jobs, "Or pay per job" sets them up without Premium.
type Ready = { onChanged: () => void; onAbn: () => void; onCreds: () => void };
export function TradeJoin({ trade, onBack, onJoined, onNeedPay, joining = true }: { trade: TradeStatus; onBack: () => void; onJoined: (plan: "standard" | "premium") => void; onNeedPay?: () => void; ready?: Ready; joining?: boolean }) {
  const toast = useToast();
  const p = trade.prices;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(false);
  const L = useLeads();
  const leads = !!L?.on;
  const big = L ? premiumFrom(L.tiers) : "$1,000";
  const [ex, setEx] = useState<Example[] | null>(null);
  useEffect(() => { rpc<Example[]>("premium_examples").then((x) => setEx(x ?? [])).catch(() => setEx([])); }, []);
  const rows: [string, string, string][] = leads && L ? [
    ["To join", "Free", `${dollars(p.year_cents)} a year`],
    ["Each lead", leadsFree(L.tiers) ? `Free under ${premiumFrom(L.tiers)}` : leadRange(L.tiers), "Free"],
    [`Jobs of ${premiumFrom(L.tiers)} and up`, "No", "Yes"],
  ] : [
    ["To join", "Free", `${dollars(p.year_cents)} a year`],
    ["Each quote", "Free", "Free"],
    [`Jobs of ${L ? premiumFrom(L.tiers) : "$1,000"} and up`, "No", "Yes"],
  ];
  const join = async (plan: "standard" | "premium") => {
    if (joining && !trade.trades.length) { toast("Select your trades first.", "err"); document.querySelector(".tr")?.scrollIntoView({ behavior: "smooth" }); return; }
    setBusy(true);
    try {
      if (joining) await rpc("trade_join", { p_plan: plan, p_billing: "year", p_business: null });
      else await rpc("premium_request", { p_billing: "year" });
      toast(plan === "premium" ? "Your invoice is on its way. Premium starts once it's paid." : "You're in. We'll alert you when a job near you comes in.");
      onJoined(plan);
    } catch (e) {
      setBusy(false);
      if (e instanceof Error && e.message.startsWith("Add your PayID") && onNeedPay) onNeedPay(); else toast(errText(e), "err");
    }
  };
  return (
    <div className="screen tj pm3" role="dialog" aria-label="Premium">
      <div className="screen-body">
        {/* Premium looks like money (Grant, 2 Jan 2027): a black page, a gold metal member card, gold line icons. */}
        <section className="pm3-top">
          <span className="pm3-photo" aria-hidden="true" />
          <div className="top"><button className="back" onClick={onBack} aria-label="Back">{Icon.back("#d2e34a")}</button></div>
          <PremiumCard who={trade.business_name} />
          <h1 className="pm3-h">Win the <em>bigger jobs</em></h1>
          <p className="pm3-sub">Jobs of {big} and up are for Premium members.</p>
        </section>
        {ex && ex.length > 0 && (
          <section className="pm3-ex">
            <h2>Jobs like these</h2>
            <div className="pm3-ex-row">
              {ex.map((x) => (
                <figure key={x.name}>
                  <img src={jobPic(x.skill + " " + x.name)} alt="" />
                  <figcaption><span>{exName(x)}</span><b>Up to {kDollars(x.hi)}</b></figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}
        <section className="pm3-buy">
          <div className="pm3-price"><b>{dollars(p.year_cents)}</b><span>a year</span></div>
          <p>Keep 100% of every job.</p>
          <button className="pm3-go" disabled={busy} onClick={() => join("premium")}>Go Premium {Icon.arrow("#101828")}</button>
          <small>No contract. Stop any time.</small>
        </section>
        {joining && missing(trade).length > 0 && <section className="tj-sec"><TradeReady trade={trade} /></section>}
        <section className="tj-sec last">
          {joining && (
            <div className="of-alt">
              <span className="of-k">{leads ? "Or pay per lead" : "Or pay per job"}. It's free to join.<button className="of-i" onClick={() => setInfo(true)} aria-label={leads ? "About paying per lead" : "About paying per job"}>{Icon.info("var(--muted)", 18)}</button></span>
              <button className="btn stone small" disabled={busy} onClick={() => join("standard")}>Select</button>
            </div>
          )}
          <button className="cmp-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span>{leads && L && leadsFree(L.tiers) ? "Compare free and Premium" : leads ? "Compare pay per lead and Premium" : "Compare pay per job and Premium"}</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" style={{ transform: open ? "rotate(180deg)" : undefined }}><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {open && (
            <div className="tj-table cmp">
              <span /><span className="tj-col"><b>{leads && L && leadsFree(L.tiers) ? "Free" : leads ? "Per lead" : "Per job"}</b></span><span className="tj-col on"><b>Premium</b></span>
              {rows.map(([k, a, b]) => [<span key={k + "k"} className="tj-k">{k}</span>, <span key={k + "a"} className="tj-v">{a}</span>, <span key={k + "b"} className="tj-v on">{b}</span>])}
            </div>
          )}
        </section>
      </div>
      {info && <Screen title={leads ? "Pay per lead" : "Pay per job"} onBack={() => setInfo(false)}><div className="screen-body of-info">
        {leads && L ? <p>It's free to join. {perLeadText(L.tiers)} Customers pay you directly.</p> : <p>It's free to join, and quoting is free. Customers pay you directly.</p>}
      </div></Screen>}
    </div>
  );
}

// What they owe, and paying it: the fees by reference, the bank details, I've paid. Owing past the limit stops new jobs until it's paid.
export function PayFees({ trade, onBack, onChanged }: { trade: TradeStatus; onBack: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [paying, setPaying] = useState(false);
  const owed = trade.owed.reduce((a, x) => a + x.amount_cents, 0);
  const open = trade.owed.filter((x) => x.status !== "claimed");
  const due = open.reduce((a, x) => a + x.amount_cents, 0);
  const blocked = (trade.owing_cents ?? 0) >= (trade.block_cents ?? Infinity);
  const ref = open[0] ? open[0].reference : "";
  return (
    <>
    <div className="app pq pf" role="dialog" aria-label="Pay your fees">
      <button className="back pq-back" onClick={onBack} aria-label="Back">{Icon.back("#101828")}</button>
      <div className="up-top">
        <span className="up-k">{blocked ? "Pay to keep taking jobs" : "Mahi Man fees to pay"}</span>
        <b className="up-big">{cents2(owed)}</b>
      </div>
      <div className="pf-list">
        {trade.owed.map((x) => (
          <div key={x.id} className="pf-row"><span><b>{x.job}</b><small>{x.reference}{x.status === "claimed" ? " (we're checking your payment)" : ""}</small></span><b>{cents2(x.amount_cents)}</b></div>
        ))}
      </div>
      <p className="up-line">{due === 0 && owed > 0 ? "We're checking your payment. This usually takes less than 24 hours." : blocked ? `If you owe ${dollars(trade.block_cents!)} or more, you can't take new jobs or send quotes until it's paid.` : "Pay within 7 days of each invoice."}</p>
      <div className="up-btns">
        {due > 0
          ? <button className="pq-gold" onClick={() => setPaying(true)}><span>Pay {cents2(due)} now</span></button>
          : <button className="btn stone" onClick={onBack}>Done</button>}
      </div>
    </div>
    {paying && <div className="app pq tp-paying">
      <button className="back pq-back" onClick={() => setPaying(false)} aria-label="Back">{Icon.back("#101828")}</button>
      <BankPay title={open.length === 1 ? `Fee for ${open[0].job}` : `${open.length} Mahi Man fees`} sub={open.map((x) => x.reference).join(", ")} amount={due} pay={trade.pay} reference={ref}
        note="We check your payment within 24 hours, and usually sooner."
        onConfirm={async (c) => { for (const x of open) await rpc("trade_claim_paid", { p_id: x.id, ...claimArgs(c) }); setPaying(false); toast("Thanks. We're checking your payment."); onChanged(); }} />
    </div>}
    </>
  );
}

// How they pay: per job or Premium, anything to pay and how, and a way to change.
export function TradePlan({ trade, onBack, onChanged, onUpgrade, sell = true, perLead }: { /** Mahi Man for Business: how leads are priced, in place of the 10% win fee. */ perLead?: string; trade: TradeStatus; onBack: () => void; onChanged: () => void; onUpgrade: () => void; ready?: Ready; /** false: no Premium price or Go Premium (Mahi Man for Business on iPhone). */ sell?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pl = trade.plan, o = trade.order, pay = trade.pay, free = freeRun(trade), prem = premium(trade);
  const [paying, setPaying] = useState(false);
  const [fees, setFees] = useState(false);
  const oName = o?.billing === "year" ? "Premium (yearly)" : "Premium (monthly)";
  const owed = trade.owed.reduce((a, x) => a + x.amount_cents, 0);
  const L = useLeads();
  const leadsOn = !!L?.on || !!perLead;
  const per = perLead ?? (L?.on ? perLeadText(L.tiers) : undefined);
  const due = o && o.status !== "claimed" ? { id: o.id, amount: o.amount_cents, name: oName } : null;
  const run = async (fn: string, done: string) => {
    setBusy(true);
    try { await rpc(fn, {}); toast(done); onChanged(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const payRows = ([["PayID", pay.payid], ["BSB", pay.bsb], ["Account", pay.account], ["Account name", pay.account_name || pay.trading_name]] as [string, string | undefined][]).filter(([, v]) => v);
  return (
    <>
    <Screen title="How you pay" onBack={onBack}>
      <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column" }}>
        <div className="cp-sec">
          <span className="cp-title">{free ? "Premium" : prem ? "Premium" : per ? "Pay per lead" : "Pay per job"}</span>
          {free ? <span className="t15 light muted">{freeLine(trade)}</span>
            : pl?.premium
            ? <span className="t15 light muted">{pl.status === "stopped" ? (pl.renews_at ? `You've stopped Premium. It runs until ${day(pl.renews_at)}, then you move to pay per ${leadsOn ? "lead" : "job"}.` : `You've stopped Premium. You move to pay per ${leadsOn ? "lead" : "job"} when it ends.`) : `You pay ${pl.billing === "year" ? "yearly" : "monthly"}.${pl.renews_at ? ` Premium renews on ${day(pl.renews_at)}.` : ""} ${leadsOn ? "Every lead is free." : "Quoting is free."}`}</span>
            : per ? <span className="t15 light muted">{per}</span>
            : <span className="t15 light muted">It's free to quote. Customers pay you directly.</span>}
        </div>
        {owed > 0 && (
          <div className="cp-sec">
            <div className="row between"><span className="cp-title" style={{ margin: 0 }}>Fees to pay</span><span className="t17 w5">{cents2(owed)}</span></div>
            <button className="btn primary" onClick={() => setFees(true)}>{Icon.card("currentColor")}Pay now</button>
          </div>
        )}
        {o && (
          <div className="cp-sec">
            <span className="cp-title">To pay</span>
            <div className="row between" style={{ padding: "6px 0" }}><span className="t16">{oName}{o.renewal ? " (renewal)" : ""}</span><span className="t17 w5">{money(o.amount_cents)}</span></div>
            {o.status === "claimed" && <span className="t15 light muted">We're checking your payment. This usually takes less than 24 hours.</span>}
            {payRows.length > 0 && due && <div className="tp-pay">
              <span className="t15 light muted">Pay by bank transfer. Use the reference so we can match your payment.</span>
              {payRows.map(([k, v]) => <div key={k} className="row between"><span className="t15 light">{k}</span><span className="t16 w5">{v}</span></div>)}
              <div className="row between"><span className="t15 light">Reference</span><span className="t16 w5">TR-{due.id}</span></div>
            </div>}
            {due && (!o.renewal
              ? <div className="ps-btns">
                  <button className="btn stone" disabled={busy} onClick={async () => { if (await sure({ title: "Cancel this invoice?", body: "You won't get Premium from it. You can start again any time.", yes: "Yes, cancel it" })) run("trade_order_cancel", "Invoice cancelled."); }}>{Icon.x("currentColor")}Cancel</button>
                  <button className="btn primary" disabled={busy} onClick={() => setPaying(true)}>{Icon.tick("currentColor", 20)}I've paid</button>
                </div>
              : <div className="ps-btns one"><button className="btn primary" disabled={busy} onClick={() => setPaying(true)}>{Icon.tick("currentColor", 20)}I've paid {money(due.amount)}</button></div>)}
          </div>
        )}
        {missing(trade).length > 0 && trade.trades.length > 0 && <div className="cp-sec"><TradeReady trade={trade} /></div>}
        {!prem && sell && <Note icon="lock">{L && leadsFree(L.tiers) ? `Premium is ${dollars(trade.prices.year_cents)} a year, for jobs of ${premiumFrom(L.tiers)} and up.` : `Premium is ${dollars(trade.prices.year_cents)} a year. Every lead is free, and you get jobs of ${L ? premiumFrom(L.tiers) : "$1,000"} and up.`}</Note>}
        <div style={{ flex: 1 }} />
        {!free && pl?.premium && pl.status === "active" && (
          <div style={{ padding: "0 16px 12px" }}><button className="btn stone" disabled={busy} onClick={async () => { if (await sure({ title: "Stop Premium?", body: "It won't renew. You keep it until the end of what you've paid for.", yes: "Yes, stop it", no: "Keep Premium" })) run("trade_stop", "Premium is stopped and won't renew."); }}>Stop Premium</button></div>
        )}
        {!prem && !o && sell && <ActionBar><button className="btn hx-go" style={{ flex: 1 }} onClick={onUpgrade}>Go Premium</button></ActionBar>}
      </div>
    </Screen>
      {paying && due && <div className="app pq tp-paying">
          <button className="back pq-back" onClick={() => setPaying(false)} aria-label="Back">{Icon.back("#101828")}</button>
          <BankPay title={due.name} sub={`TR-${due.id}`} amount={due.amount} pay={pay} reference={`TR-${due.id}`}
            note="We check your payment within 24 hours, and usually sooner."
            onConfirm={async (c) => { await rpc("trade_claim_paid", { p_id: due.id, ...claimArgs(c) }); setPaying(false); toast("Thanks. We're checking your payment."); onChanged(); }} />
        </div>}
      {fees && <PayFees trade={trade} onBack={() => setFees(false)} onChanged={() => { setFees(false); onChanged(); }} />}
    </>
  );
}

const when = (o: Offer) => (o.asap ? "Today" : dayTime(o.start_at).replace(/^./, (c) => c.toUpperCase()));

// Licensed jobs: the photo first, the job, where and when, Send quote.
// A fee from a job they won, still to pay: say so where they look for jobs, with Pay now (not only once it blocks new jobs).
export function FeeDue({ trade, onPay }: { trade: TradeStatus; onPay: () => void }) {
  const open = trade.owed.filter((x) => x.status !== "claimed");
  if (!open.length) return null;
  const sum = open.reduce((a, x) => a + x.amount_cents, 0);
  return (
    <div className="wk-owe due">
      <h2 className="sh">Fee to pay: {cents2(sum)}</h2>
      <p>{open.length === 1 ? `For ${open[0].job}, reference ${open[0].reference}.` : `For ${open.length} jobs you won.`} Pay it within 7 days.</p>
      <button className="btn primary" onClick={onPay}>{Icon.card("#fff")}Pay now</button>
    </div>
  );
}

export function TradeFeed({ trade, jobs, quotes = [], onQuote, covers, onBack, onOpen, onPay, tab, hero, leads, ready, noSetup }: { noSetup?: boolean; leads?: boolean; tab?: boolean; hero?: ReactNode; trade: TradeStatus; jobs: Offer[]; quotes?: MyOffer[]; onQuote?: (job: string) => void; covers: Record<string, string>; onBack: () => void; onOpen: (o: Offer) => void; ready: Ready; onPay?: () => void }) {
  const [view, setView] = useState<"jobs" | "quotes">("jobs");
  const waitingN = quotes.filter((m) => m.status === "pending" && new Date(m.expires_at).getTime() > Date.now()).length;
  return (
    // In Mahi Man for Business it is the Leads tab: a page under the menu, not a screen with a back arrow.
    <div className={tab ? "tj biz-tab" : "screen tj"} role={tab ? undefined : "dialog"} aria-label={tab ? "Leads" : "Jobs"}>
      <div className="screen-body tf" style={{ background: "var(--card)" }}>
        {hero ?? <section className="step-hero" style={{ paddingBottom: 22 }}>
          {!tab && <div className="top"><button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button></div>}
          <h1>{tab ? "Leads" : "Jobs"}</h1>
        </section>}
        {!noSetup && missing(trade).length > 0 && <div className="tj-sec"><TradeReady trade={trade} onAbn={ready?.onAbn} /></div>}
        {onPay && <FeeDue trade={trade} onPay={onPay} />}
        {!tab && quotes.length > 0 && (
          <div className="wk-tabs" role="tablist">
            <button role="tab" aria-selected={view === "jobs"} className={view === "jobs" ? "on" : ""} onClick={() => setView("jobs")}>{Icon.pin(view === "jobs" ? "var(--emerald)" : "var(--muted)")} Jobs</button>
            <button role="tab" aria-selected={view === "quotes"} className={view === "quotes" ? "on" : ""} onClick={() => setView("quotes")}>{Icon.doc(view === "quotes" ? "var(--emerald)" : "var(--muted)")} My quotes{waitingN > 0 && <span className="n">{waitingN}</span>}</button>
          </div>
        )}
        {view === "quotes" && quotes.length > 0 ? <TradeQuotes quotes={quotes} covers={covers} onOpen={(id) => onQuote?.(id)} /> : (<>
        {jobs.map((o) => {
          // What the customer picked: Save money, Good value or Top quality. Top quality is only for Premium tradies who hit the numbers.
          const locked = !!o.locked;
          return (
          <div key={o.id} className={`fa${leads ? " fa-biz" : ""}`} role="button" tabIndex={0} onClick={() => !locked && onOpen(o)}>
            <div className="fa-pic" style={o.cover_path && covers[o.cover_path] ? { backgroundImage: `url("${covers[o.cover_path]}")` } : undefined}>
              {o.priority && <span className={`fa-lv lv-${o.priority}`}>{LEVEL_NAME[o.priority]}</span>}
            </div>
            {leads && !locked ? (
            <div className="fa-body">
              <div className="fa-top"><b>{o.job_name}</b>{!o.premium_only && !o.lead_cents && premium(trade) ? <span className="fa-price fa-pm">{!!o.full_cents && <s>{cents2(o.full_cents)}</s>}Free</span> : <span className="fa-price">{o.premium_only ? "Premium" : o.lead_cents ? cents2(o.lead_cents) : ""}</span>}</div>
              <div className="fa-ic"><span>{Icon.pin("#475467")}{o.suburb}{o.distance_km != null && o.distance_km >= 1 ? `, ${o.distance_km} km` : ""}</span><span>{Icon.clock("#475467", 18)}{when(o)}</span></div>
              {!!o.types?.length && <div className="fa-ic"><span>{WRENCH}{o.types.join(", ")}</span>{!!o.photo_count && <span>{Icon.camera("#475467")}{o.photo_count} {o.photo_count === 1 ? "photo" : "photos"}{o.video_path ? " and video" : ""}</span>}</div>}
            </div>
            ) : (
            <div className="fa-body">
              <b>{o.job_name}</b>
              <span className="fa-meta">{o.suburb}{o.distance_km != null && o.distance_km >= 1 ? `, ${o.distance_km} km away` : ""}, {when(o)}</span>
              <div className="fa-foot">
                {locked
                  ? <><span className="fa-lock">{Icon.lock("var(--muted)")}<span>Best quality job</span><span className="fa-need">For Premium tradies who meet the targets</span></span><button className="btn primary small" onClick={(e) => { e.stopPropagation(); go(isBizApp ? "/profile?p=level" : "/work/top"); }}>See your level</button></>
                  : leads ? <><span className="fa-lead">{o.premium_only ? "Premium only" : o.lead_cents ? <>Lead <b>{cents2(o.lead_cents)}</b></> : premium(trade) ? "Free lead" : ""}</span><button className="btn primary small hp-go" onClick={(e) => { e.stopPropagation(); onOpen(o); }}>See lead</button></>
                  : <><span /><button className="btn primary small" onClick={(e) => { e.stopPropagation(); onOpen(o); }}>Send quote</button></>}
              </div>
            </div>
            )}
          </div>
          );
        })}
        {!jobs.length && !missing(trade).length && <p className="t17 light" style={{ padding: "24px 16px", margin: 0, lineHeight: 1.45 }}>No jobs near you right now. You'll get an alert when one comes in.</p>}
        </>)}
      </div>
    </div>
  );
}

// Times a business can offer: the next 7 days, every two hours from 7 am, at least an hour from now.
// skip: the customer's own time, already listed first, so it isn't shown twice. also: a time already quoted, listed first too.
export function comeTimes(skip?: string | null, also?: number) {
  const out: { id: string; label: string }[] = [];
  const skipMs = skip ? new Date(skip).getTime() : NaN;
  const min = Date.now() + 3600e3;
  for (let d = 0; d < 7; d++) for (const h of [7, 9, 11, 13, 15, 17]) {
    const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, 0, 0, 0);
    if (t.getTime() >= min && t.getTime() !== skipMs && t.getTime() !== also) out.push({ id: t.toISOString(), label: dayTime(t.toISOString()).replace(/^./, (c) => c.toUpperCase()) });
  }
  return out;
}

// A quote already sent, to change while the customer hasn't chosen.
export type QuoteNow = { price_cents: number; included: string | null; can_come_at: string };

// Send a quote: the job's photos first, the job, then the quote. With `change`, the same form opens prefilled and saves the change.
// A bought lead: the customer's details, so the tradie can call them, visit and quote in their own way (Grant, 16 Dec).
export interface LeadContact { job: string; name: string; first: string; phone: string | null; email: string | null; address: string | null; suburb: string | null; postcode: string | null; got_at: string; cents: number; photo?: string | null }

export function TradeJob({ o, trade, change, onBack, onSent, onGone, onCreds, onOwing, onTopUp, onPremium, onGot, getLead }: { o: Offer; trade: TradeStatus; change?: QuoteNow; onBack: () => void; onSent: (q?: QuoteNow) => void; onGone: () => void; onCreds: () => void; onOwing?: () => void; onTopUp?: (need: number) => void; onPremium?: () => void;
  /** Mahi Man for Business with leads on: no quote form; paying for the lead gives the customer's details. */
  onGot?: (c: LeadContact) => void; getLead?: (job: string) => Promise<LeadContact> }) {
  const toast = useToast();
  // Report the job or block the customer (Apple guideline 1.2: customer posts and photos need both).
  const [report, setReport] = useState(false);
  const LT = useLeads();
  const leadsNow = !!LT?.on;
  const [pics, setPics] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  // Everything the customer added, photos first then videos, for the business lead page and its full-screen viewer.
  const [media, setMedia] = useState<{ kind: string; url: string }[]>([]);
  const [view, setView] = useState<number | null>(null);
  const [price, setPrice] = useState(change ? String(Math.round(change.price_cents / 100)) : "");
  const [at, setAt] = useState<string | null>(change?.can_come_at ?? null);
  // A note is optional: the quote covers the job as the customer posted it.
  const [note, setNote] = useState(change?.included ?? "");
  const [noting, setNoting] = useState(!!change?.included);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Sending the first quote on a job gets the lead: a second tap confirms the charge.
  const [confirmLead, setConfirmLead] = useState(false);
  // The customer's own time is selected already.
  const own = o.start_at && !o.asap && new Date(o.start_at).getTime() > Date.now() ? [{ id: o.start_at, label: dayTime(o.start_at).replace(/^./, (c) => c.toUpperCase()) }] : [];
  // When changing, the time already quoted stays on the list (and selected).
  const was = change && !own.some((t) => new Date(t.id).getTime() === new Date(change.can_come_at).getTime()) ? [{ id: change.can_come_at, label: dayTime(change.can_come_at).replace(/^./, (c) => c.toUpperCase()) }] : [];
  const times = [...was, ...own, ...comeTimes(o.asap ? null : o.start_at, change ? new Date(change.can_come_at).getTime() : undefined)];
  // A lead already bought isn't charged again when the quote changes.
  const lead = change ? null : o.lead_cents;
  useEffect(() => { if (!at && times[0]) setAt(times[0].id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Open at the top, with the photo and Back in view, not wherever the list underneath was scrolled to.
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    // Dev-only sample leads (Mahi Man for Business mocks) carry a plain site photo instead of uploads.
    if (import.meta.env.DEV && o.id.startsWith("demo-")) { if (o.cover_path) { setPics([o.cover_path]); setMedia([o.cover_path, "/hero/plumbing.jpg", "/work/tiling.jpg"].map((url) => ({ kind: "photo", url }))); } return; }
    sb.from("job_media").select("path,kind,sort").eq("job_id", o.id).in("kind", ["photo", "video"]).order("sort").then(async ({ data }) => {
      const rows = (data ?? []) as { path: string; kind: string }[];
      const urls = await mediaUrls(rows.map((r) => r.path));
      setPics(rows.filter((r) => r.kind === "photo").map((r) => urls[r.path]).filter(Boolean));
      const all = rows.filter((r) => urls[r.path]).map((r) => ({ kind: r.kind, url: urls[r.path] }));
      setMedia(all.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "photo" ? -1 : 1)));
    });
  }, [o.id]);
  // A missing price or time is said where it can be seen: on small phones the message sat below the fold.
  const priceRef = useRef<HTMLInputElement>(null);
  const shout = (m: string) => { setErr(m); setTimeout(() => document.querySelector(".fq-body .err")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); };
  const showTypes = !!o.types?.length && o.types.join(", ").toLowerCase() !== (o.job_name ?? "").trim().toLowerCase();
  async function take(sure = false) {
    if (o.premium_only && onPremium) { onPremium(); return; }
    if ((o.lead_cents || premium(trade)) && !sure) { setConfirmLead(true); return; }
    setConfirmLead(false); setErr(""); setBusy(true);
    try { onGot!(await (getLead ?? ((j: string) => rpc<LeadContact>("get_lead", { p_job: j })))(o.id)); }
    catch (e) {
      const m = errText(e);
      if (m.startsWith("PAY_FEES") && onOwing) onOwing();
      else if (m.startsWith("TOPUP") && onTopUp) onTopUp(o.lead_cents ?? 0);
      else if (m.startsWith("PREMIUM_ONLY") && onPremium) onPremium();
      else if (/taken|not available|closed|all the tradies/i.test(m)) { toast(m); onGone(); } else setErr(m.replace(/^(PAY_FEES|TOPUP|PREMIUM_ONLY): /, "").replace(/Top up to get it\.?$/, "") + (m.startsWith("TOPUP") && !onTopUp ? "Top up your credit in the Mahi Man for Business app." : ""));
    } finally { setBusy(false); }
  }
  async function send(sure = false) {
    if (onGot) return take(sure);
    const c = Number(price) * 100;
    if (!c) { priceRef.current?.focus(); return shout("Add your price."); }
    if (!at) return shout("Select when you can come.");
    // Jobs over the Premium line can't be quoted on without Premium (16 Dec): say so before they pay anything.
    if (!change && o.premium_only && onPremium) { onPremium(); return; }
    if (lead && !sure) { setConfirmLead(true); return; }
    setConfirmLead(false); setErr(""); setBusy(true);
    try {
      if (change) {
        const q: QuoteNow = { price_cents: c, included: note.trim() || null, can_come_at: at };
        await rpc("quote_change", { p_job: o.id, p: q });
        toast("Quote changed"); onSent(q); return;
      }
      await rpc("offer_job", { p_job: o.id, p_price_cents: c, p_included: note.trim() || null, p_can_come_at: at });
      const who = o.business_name || (o.customer_name ?? "").trim().split(" ")[0]; toast(who ? `Quote sent to ${who}` : "Quote sent"); onSent();
    } catch (e) {
      const m = errText(e);
      if (m.startsWith("PAY_FEES") && onOwing) onOwing();
      else if (m.startsWith("TOPUP") && onTopUp) onTopUp(lead ?? 0);
      else if (m.startsWith("PREMIUM_ONLY") && onPremium) onPremium();
      else if (/taken|not available|all the quotes|opens to you soon/i.test(m)) { toast(m); onGone(); } else setErr(m.replace(/^(PAY_FEES|TOPUP|PREMIUM_ONLY): /, "").replace(/Top up to get it\.?$/, "") + (m.startsWith("TOPUP") && !onTopUp ? "Top up your credit in the Mahi Man for Business app." : ""));
    } finally { setBusy(false); }
  }
  return (
    <div className="screen tj" role="dialog" aria-label={o.job_name} style={{ background: "var(--card)" }}>
      {report && <ReportScreen job name={o.customer_name} userId={o.customer_id} jobId={o.id} onBack={() => setReport(false)} onDone={() => { setReport(false); onGone(); }} />}
      <div className="screen-body" style={{ background: "var(--card)" }}>
        <div className="fq-pic" style={pics[idx] ? { backgroundImage: `url("${pics[idx]}")` } : undefined} onClick={() => pics.length > 1 && setIdx((idx + 1) % pics.length)}>
          <button className="back fq-back" onClick={(e) => { e.stopPropagation(); onBack(); }} aria-label="Back">{Icon.back("#fff")}</button>
          <button className="back fq-back fq-flag" onClick={(e) => { e.stopPropagation(); setReport(true); }} aria-label="Report this job">{Icon.flag("#fff")}</button>
          {pics.length > 1 && <span className="fq-n">{idx + 1} of {pics.length} photos</span>}
        </div>
        {onGot ? <LeadBody o={o} err={err} media={media} onView={setView} /> : (<>
        <div className="fq-body">
          {/* The job type is left out when it only repeats the title, as in "Leaking tap" twice. */}
          {o.priority && <span className={`fa-lv fq-lv lv-${o.priority}`}>{LEVEL_NAME[o.priority]}</span>}
          <h1 className="fq-t">{o.job_name}</h1>
          <span className="fa-meta">{o.suburb}{o.distance_km != null && o.distance_km >= 1 ? `, ${o.distance_km} km away` : ""}, {when(o)}</span>
          {(showTypes || o.band) && (
            <div className="fq-facts">
              {showTypes ? <span><small>Job</small><b>{o.types?.join(", ")}</b></span> : null}
              {/* Rounded to $5 exactly as the customer saw it when they picked. */}
              {o.band ? <span><small>Customer's range</small><b>{money(Math.round(o.band[0] / 500) * 500)} to {money(Math.round(o.band[1] / 500) * 500)}</b></span> : null}
            </div>
          )}
          <p className="fq-d">{o.details}</p>
          {o.customer_verified ? <span className="badge-ver">{Icon.shieldTick("var(--emerald)")}{o.customer_name}, ID verified</span> : <span className="t15 light muted">{o.customer_name}</span>}
        </div>
        {onGot ? (
          <div className="fq-body fq-quote fq-lead" style={{ paddingBottom: 130 }}>
            <h2 className="fq-qh">Get this lead</h2>
            <ul className="lc-pts fq-get">
              <li>{Icon.face("#0b6b4f")}<span>{(o.customer_name ?? "Their").split(" ")[0]}'s full name and phone number</span></li>
              <li>{Icon.pin("#0b6b4f")}<span>The street address for a visit</span></li>
              <li>{Icon.msg("#0b6b4f")}<span>Call or text to arrange a visit, then quote your way</span></li>
            </ul>
            <span className="fq-price"><small>Lead</small><b>{o.premium_only ? "Premium only" : o.lead_cents ? cents2(o.lead_cents) : premium(trade) ? "Free" : "Already yours"}</b>{!!o.lead_cents && !o.premium_only && <em>From your credit</em>}</span>
            {err && <p className="err" style={{ margin: "10px 0 0" }}>{err}</p>}
          </div>
        ) : (
        <div className="fq-body fq-quote" style={{ paddingBottom: 130 }}>
          <h2 className="fq-qh">Your quote</h2>
          <label className="qk-price">
            <span>Your price</span>
            <span className="qk-amt"><b>$</b><input ref={priceRef} inputMode="numeric" pattern="[0-9]*" value={price} placeholder="0" style={{ width: `${Math.max(1, price.length) + 0.1}ch` }} onChange={(e) => { setPrice(e.target.value.replace(/[^0-9]/g, "").slice(0, 5)); setErr(""); }} /></span>
            <small>{!change && o.premium_only ? "Jobs this big are for Premium members" : lead ? `This lead is ${cents2(lead)}, paid from your credit` : premium(trade) && leadsNow ? "On Premium, leads are free" : "Quoting is free"}</small>
          </label>
          <button className="qk-row" onClick={() => setPick(true)}><span>When</span><b>{at ? times.find((t) => t.id === at)?.label ?? dayTime(at) : "Select a time"}</b>{Icon.chevron("var(--muted)")}</button>
          {noting
            ? <label className="field" style={{ marginTop: 10, minHeight: 84, justifyContent: "flex-start" }}><span className="k">Note</span>
                <textarea autoFocus value={note} rows={2} maxLength={200} placeholder="Anything they should know" onChange={(e) => setNote(e.target.value)} /></label>
            : <button className="qk-row" onClick={() => setNoting(true)}><span>Note</span><b className="ph">Optional</b>{Icon.chevron("var(--muted)")}</button>}
          {err && <p className="err" style={{ margin: "10px 0 0" }}>{err}</p>}
          {/QBCC|insurance/i.test(err) && <button className="btn stone small" style={{ marginTop: 10, alignSelf: "flex-start" }} onClick={onCreds}>Add your {/QBCC/.test(err) ? "QBCC licence" : "insurance"}</button>}
        </div>
        )}
        </>)}
      </div>
      {onGot ? (
        <div className="bottombar hp-bar">
          {!o.premium_only && !o.lead_cents && premium(trade)
            ? <span className="hp-bar-p pm-bar"><b>{!!o.full_cents && <s>{cents2(o.full_cents)}</s>}Free</b><small><svg className="pm-star" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" /></svg>{o.big && freeRun(trade) ? freeLine(trade) : "Premium member"}</small></span>
            : <span className="hp-bar-p"><b>{o.premium_only ? "Premium" : o.lead_cents ? cents2(o.lead_cents) : "Free"}</b><small>{o.premium_only ? `Jobs of ${LT ? premiumFrom(LT.tiers) : "$1,000"} and up` : o.lead_cents ? "Lead price" : "This lead"}</small></span>}
          <button className="btn primary hp-go" disabled={busy || (!!o.premium_only && !onPremium)} onClick={() => send()}>{busy ? "Getting it…" : o.premium_only ? (onPremium ? "Get Premium" : "Premium only") : "Get this lead"}</button>
        </div>
      ) : (
        <div className="bottombar">
        <button className={`btn primary${onGot ? " hp-go" : ""}`} style={{ width: "100%" }} disabled={busy || (!change && !!o.premium_only && !onPremium)} onClick={() => send()}>{!change && o.premium_only && !onPremium ? "For Premium members" : onGot ? (busy ? "Getting the lead…" : o.premium_only && onPremium ? "Get Premium for this lead" : o.lead_cents ? `Get this lead, ${cents2(o.lead_cents)}` : "Get this lead") : busy ? (change ? "Saving…" : "Sending…") : change ? "Save quote" : o.premium_only && onPremium ? "Get Premium to quote" : "Send quote"} {Icon.arrow(onGot ? "#101828" : "#fff")}</button>
      </div>
      )}
      {view != null && media[view] && (
        <div className="of3-view" role="dialog" aria-label="Photos and videos">
          <div className="of3-vbar"><button className="of3-close" onClick={() => setView(null)} aria-label="Close">{Icon.x("#fff", 22)}<span>Close</span></button></div>
          <div className="of3-stage">{media[view].kind === "video" ? <video src={media[view].url} controls autoPlay playsInline /> : <img src={media[view].url} alt="" />}</div>
          {media.length > 1 && <div className="of3-dots">{media.map((m, k) => <button key={k} className={k === view ? "on" : ""} onClick={() => setView(k)} aria-label={`${m.kind === "video" ? "Video" : "Photo"} ${k + 1}`} />)}</div>}
        </div>
      )}
      {confirmLead && (
        <div className={`screen lc${onGot ? " lc-biz" : ""}${onGot && !lead && premium(trade) ? " lc-pm" : ""}`} role="dialog" aria-label="Get this lead">
          {/* What they're getting: the job itself, with the lead price big on the brand colour. */}
          <div className="lc-top" style={pics[0] ? { backgroundImage: `url("${pics[0]}")` } : undefined}>
            {onGot && !lead && premium(trade) ? <small className="pm-tag"><svg className="pm-star" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" /></svg>Premium member</small> : <small>The lead</small>}
            <b>{o.job_name}</b>
            <span>{o.suburb}{o.distance_km != null && o.distance_km >= 1 ? `, ${o.distance_km} km away` : ""}{!onGot && Number(price) ? `. Your quote: $${Number(price).toLocaleString("en-AU")}` : ""}</span>
          </div>
          <div className="lc-body">
            {onGot && !lead && premium(trade)
              ? <div className="pm-amt">{!!o.full_cents && <s>{cents2(o.full_cents)}</s>}<b className="lc-amt">Free</b>{!!o.full_cents && <span>You save {cents2(o.full_cents)}</span>}</div>
              : <b className="lc-amt">{lead ? cents2(lead) : "Free"}</b>}
            <h2>{onGot ? "Get this lead?" : "Get this lead and send your quote?"}</h2>
            <ul className="lc-pts">
              <li>{Icon.card(onGot ? "#101828" : "#0b6b4f")}<span>{onGot && !lead ? (premium(trade) ? "Free with Premium" : "This lead is free") : "Paid from your credit"}</span></li>
              {onGot ? <li>{Icon.face("#101828")}<span>Their name, phone and address now</span></li> : <li>{Icon.clock("#0b6b4f")}<span>Your quote goes to the customer now</span></li>}
              {!(onGot && !lead && premium(trade)) && <li>{Icon.lock(onGot ? "#101828" : "#0b6b4f")}<span>Leads can't be refunded</span></li>}
            </ul>
          </div>
          <div className="lc-btns">
            <button className="btn stone" onClick={() => setConfirmLead(false)}>{Icon.back("var(--ink)")}Back</button>
            <button className={`btn primary${onGot ? " hp-go" : ""}`} onClick={() => send(true)}>{Icon.tick(onGot ? "#101828" : "#fff")}{onGot ? "Accept lead" : "Get the lead"}</button>
          </div>
        </div>
      )}
      {pick && <SearchPicker title="When can you come?" search={false} value={at ? [at] : []} options={times} onClose={() => setPick(false)} onChange={(v) => setAt(String(v[0]))} />}
    </div>
  );
}

// Their quotes, with where each one stands. Lost ones stay for 3 days so they know.
export function TradeQuotes({ quotes, covers, onOpen }: { quotes: MyOffer[]; covers: Record<string, string>; onOpen: (job: string) => void }) {
  const now = useNow(60000);
  if (!quotes.length) return null;
  return (
    <div className="tq">
      {quotes.map((m) => {
        const left = Math.max(0, Math.ceil((new Date(m.expires_at).getTime() - now) / 3600e3));
        const live = m.status === "pending" && left > 0;
        const pic = m.cover_path && covers[m.cover_path];
        return (
          <button key={m.job_id} className={`job-row tq-row${live ? "" : " off"}`} onClick={() => live && onOpen(m.job_id)} disabled={!live}>
            <span className="pic" style={pic ? { backgroundImage: `url("${pic}")` } : undefined} />
            <span className="t">
              <b>{m.title}</b>
              <span className="tq-amt">{dollars(m.pay_cents)}</span>
              {live
                ? <span className="tq-st wait">{Icon.clock("currentColor", 16)} Waiting for {m.customer_name} ({left} h left)</span>
                : <span className="tq-st lost">{closedWords(m, left)}</span>}
            </span>
            {live && Icon.chevron("var(--faint)")}
          </button>
        );
      })}
    </div>
  );
}

// Withdrawing can't be undone and sat right where Send was, so a double tap withdrew a quote just sent. It asks first.
export function WithdrawBar({ name, label = "Withdraw quote", onWithdraw, children }: { name: string; label?: string; onWithdraw: () => void | Promise<void>; children?: React.ReactNode }) {
  const toast = useToast();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sure) return <ActionBar><button className="btn stone" style={{ flex: 1 }} onClick={() => setSure(true)}>{label}</button>{children}</ActionBar>;
  return (
    <ActionBar>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <span className="t15 light" style={{ lineHeight: 1.4 }}>{name ? `${name} won't see your quote any more.` : "The customer won't see your quote any more."} You can't send another quote for this job.</span>
        <div className="two-btn" style={{ display: "flex", gap: 10 }}>
          <button className="btn stone" onClick={() => setSure(false)}>Keep it</button>
          <button className="btn danger" disabled={busy} onClick={async () => { setBusy(true); try { await onWithdraw(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); } }}>Withdraw</button>
        </div>
      </div>
    </ActionBar>
  );
}

// After sending a quote: waiting for the customer.
// Why a quote is no longer open, in words the worker can trust.
export function closedWords(m: MyOffer, left = 0) {
  if (m.status === "cancelled") return `${m.customer_name || "The customer"} cancelled the job`;
  if (m.status === "expired" || (m.status === "pending" && !left)) return `Closed: ${m.customer_name || "the customer"} didn't choose anyone`;
  return `${m.customer_name || "The customer"} went with someone else`;
}

export function TradeWaiting({ o: sent, onWithdraw, onClose }: { o: MyOffer; onWithdraw: () => void; onClose: () => void }) {
  const toast = useToast();
  const now = useNow(30000);
  const { trade } = useTrade();
  // Change quote reopens the same quote form, prefilled. A saved change shows here straight away.
  const [saved, setSaved] = useState<QuoteNow | null>(null);
  const [edit, setEdit] = useState<{ job: Offer; q: QuoteNow } | null>(null);
  const [opening, setOpening] = useState(false);
  const [creds, setCreds] = useState(false);
  const o: MyOffer = saved ? { ...sent, pay_cents: saved.price_cents, included: saved.included, can_come_at: saved.can_come_at } : sent;
  // The customer can ask a question before choosing. Once they've written, the tradie can open the chat and reply.
  const { session } = useSession();
  const me = session?.user.id;
  const [asked, setAsked] = useState(0);
  const [chat, setChat] = useState(false);
  useEffect(() => {
    if (!me || chat) return;
    sb.from("messages").select("id", { count: "exact", head: true }).eq("job_id", o.job_id).eq("thread_worker", me).neq("sender_id", me)
      .then(({ count }) => setAsked(count ?? 0));
  }, [me, o.job_id, chat, now]);
  async function openChange() {
    setOpening(true);
    try {
      const r = await rpc<(Offer & QuoteNow) | null>("quote_for_change", { p_job: o.job_id });
      if (!r) { toast("This quote can't be changed any more"); return; }
      const job = r.business_name ? { ...r, customer_name: r.business_name } : r;
      setEdit({ job, q: { price_cents: r.price_cents, included: r.included, can_come_at: r.can_come_at } });
    } catch (e) { toast(errText(e), "err"); } finally { setOpening(false); }
  }
  const hoursLeft = Math.max(0, Math.ceil((new Date(o.expires_at).getTime() - now) / 3600e3));
  // Once the job is cancelled, taken or closed, say so (it kept saying "Waiting" after the customer cancelled).
  if (o.status !== "pending" || !hoursLeft) return <QuoteClosed o={o} words={closedWords(o, hoursLeft)} onClose={onClose} />;
  return (
    <div className="screen" role="dialog" aria-label="Quote sent" style={{ background: "var(--card)" }}>
      <section className="hero cp-hero" style={{ paddingBottom: 26 }}>
        <div className="hero-top cp-top"><button className="back" onClick={onClose} aria-label="Back">{Icon.back("#fff")}</button></div>
        <h1 className="wj-title">{o.title}</h1>
        <span className="label">Waiting for {o.customer_name} to choose</span>
        <span className="trk-big lime">{money(o.pay_cents)}</span>
        <span className="sub" style={{ marginTop: 6 }}>Your quote is open for {hoursLeft} more hour{hoursLeft === 1 ? "" : "s"}.</span>
      </section>
      <div className="cp-sec">
        <h2 className="sh cp-title">Your quote</h2>
        <span className="t15 light muted">{[o.can_come_at ? `You can come ${dayTime(o.can_come_at)}.` : "", o.included ?? ""].filter(Boolean).join(" ") || `${money(o.pay_cents)} for the job.`}</span>
      </div>
      {asked > 0 && (
        <div className="cp-sec">
          <h2 className="sh cp-title">{o.customer_name} sent you a message</h2>
          <button className="btn primary" style={{ alignSelf: "flex-start", marginTop: 4 }} onClick={() => setChat(true)}>Read and reply</button>
        </div>
      )}
      <div className="cp-sec">
        <h2 className="sh cp-title">What happens next</h2>
        <span className="t15 light muted" style={{ lineHeight: 1.5 }}>If {o.customer_name} picks you, the job opens straight away.</span>
      </div>
      <div style={{ flex: 1 }} />
      {chat && me && <ChatScreen jobId={o.job_id} me={me} workerId={me} otherName={o.customer_name} sub={`${money(o.pay_cents)}, ${o.title}`} onBack={() => setChat(false)} />}
      <WithdrawBar name={o.customer_name} onWithdraw={onWithdraw}>
        <button className="btn primary" style={{ flex: 1 }} disabled={opening || !trade} onClick={openChange}>Change quote</button>
      </WithdrawBar>
      {edit && trade && <TradeJob o={edit.job} trade={trade} change={edit.q} onBack={() => setEdit(null)}
        onSent={(q) => { if (q) setSaved(q); setEdit(null); }} onGone={() => { setEdit(null); onClose(); }} onCreds={() => setCreds(true)} />}
      {creds && <Credentials onBack={() => setCreds(false)} />}
    </div>
  );
}

export function QuoteClosed({ o, words, onClose }: { o: MyOffer; words: string; onClose: () => void }) {
  return (
    <div className="screen" role="dialog" aria-label="Quote closed" style={{ background: "var(--card)" }}>
      <section className="hero cp-hero" style={{ paddingBottom: 26 }}>
        <div className="hero-top cp-top"><button className="back" onClick={onClose} aria-label="Back">{Icon.back("#fff")}</button></div>
        <h1 className="wj-title">{o.title}</h1>
        <span className="label">{words}</span>
        <span className="trk-big lime">{money(o.pay_cents)}</span>
        <span className="sub" style={{ marginTop: 6 }}>{o.trade ? "You're free to take other jobs." : "You haven't been charged anything. You're free to take other jobs."}</span>
      </section>
      <div style={{ flex: 1 }} />
      <div className="ps-foot"><button className="btn primary" style={{ width: "100%" }} onClick={onClose}>See other jobs</button></div>
    </div>
  );
}


/* A lead in Mahi Man Biz, laid out like hipages: who posted it, the job, then one section per fact with a dark heading
   and the answer under it, a thin line between. What they get and the price come last, above the lime button. */
export const WRENCH = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#101828" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" /></svg>;
export const initials = (n: string) => n.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const posted = (at?: string | null) => {
  if (!at) return "";
  const d = new Date(at); const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  const t = d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ").toLowerCase();
  return `Posted ${days <= 0 ? "today" : days === 1 ? "yesterday" : d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${t}`;
};
function LeadBody({ o, err, media, onView }: { o: Offer; err: string; media: { kind: string; url: string }[]; onView: (k: number) => void }) {
  const at = (o as Offer & { searching_at?: string }).searching_at;
  const fresh = at ? Date.now() - new Date(at).getTime() < 48 * 36e5 : false;
  const band = o.band ? `${money(Math.round(o.band[0] / 500) * 500)} to ${money(Math.round(o.band[1] / 500) * 500)}` : null;
  return (
    <div className="hp hp2">
      <div className="hp-tags">{fresh && <span className="hp-new">New</span>}{o.priority && <span className="hp-lv">{LEVEL_NAME[o.priority]}</span>}</div>
      <h1 className="hp-t">{o.job_name}</h1>
      <div className="hp-meta">
        <span>{Icon.pin("#101828")}{o.suburb}{o.distance_km != null && o.distance_km >= 1 ? `, ${o.distance_km} km` : ""}</span>
        {!!o.types?.length && <span>{WRENCH}{o.types.join(", ")}</span>}
      </div>
      <LeadFacts when={when(o)} band={band} />
      {media.length > 0 && <MediaStrip media={media} onView={onView} />}
      {o.details && <section className="hp-sec"><h3>About the job</h3><p>{o.details}</p></section>}
      <div className="hp-who hp-who2">
        <span className="hp-av">{initials(o.customer_name ?? "?")}</span>
        <span className="hp-wn"><b>{o.customer_name}{o.customer_verified && <i className="hp-vf"><VerifiedTick s={20} />ID verified</i>}</b><small>{posted(at)}</small></span>
      </div>
      <p className="hp-lock">{Icon.lock("#667085")}Phone and address come with the lead</p>
      {err && <p className="err" style={{ margin: "10px 0 0" }}>{err}</p>}
    </div>
  );
}

// Start by and the budget side by side on one dark card: the two things a tradie weighs first.
export function LeadFacts({ when, band }: { when: string; band: string | null }) {
  // "Sat, 19 Dec, 4 pm": the day on one line, the time under it, so it never breaks mid-date.
  const m = when.match(/^(.*), (\d{1,2}(?::\d{2})? ?[ap]m)$/i);
  return (
    <div className="hp-facts">
      <div><small>Start by</small><b>{m ? <>{m[1]}<span className="hp-tm">{m[2]}</span></> : when}</b></div>
      {band && <div><small>Budget</small><b>{band}</b></div>}
    </div>
  );
}

// The customer's own photos and videos, tap to see them full screen.
export function MediaStrip({ media, onView }: { media: { kind: string; url: string }[]; onView: (k: number) => void }) {
  return (
    <section className="hp-sec"><h3>Photos and videos</h3>
      <div className="hp-media">
        {media.map((m, k) => (
          <button key={k} onClick={() => onView(k)} aria-label={m.kind === "video" ? "Play video" : `Photo ${k + 1}`}>
            {m.kind === "video" ? <><video src={m.url} muted playsInline preload="metadata" /><i className="hp-play" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M7 4l13 8-13 8z" /></svg></i></> : <img src={m.url} alt="" />}
          </button>
        ))}
      </div>
    </section>
  );
}
