import { useEffect, useState, type ReactNode } from "react";
import { rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { money } from "../lib/format";
import { useCardsOn } from "../lib/cards";
import { useLeads } from "../lib/leads";
import { CatIcon, Icon, Screen } from "./kit";
import { useTax } from "./Tax";
import { WorkHours, hoursLine, type Hours } from "../worker/WorkHours";
import { Badge, LEVELS, NearMap, type Driving, type TradeWork, type WorkerHomeData } from "./ProfileHome";

/* The Profile tab and its four doors, built to the approved mock of 4 Dec 2026 (profile-flow-5):
   Profile tab (you, your numbers, QR card, four doors, the next step, Register as a tradie),
   Money, Work, Account, and the Register as a tradie screen. Grouped panels on cool grey, every status shown where it lives. */

const S = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const, strokeWidth: 1.8 };
export const ln = (d: ReactNode, s = 28, c = "var(--emerald)") => <svg width={s} height={s} viewBox="0 0 24 24" {...S} stroke={c} aria-hidden="true">{d}</svg>;
export const P = {
  // One clean, even icon set for the Profile tab rows (15 Dec): same stroke, same size, same style.
  iWallet: <><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" /><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" /></>,
  iWork: <><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /><rect width="20" height="14" x="2" y="6" rx="2" /></>,
  iUser: <><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></>,
  iJobs: <><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8" /></>,
  iLevel: <><path d="M22 7 13.5 15.5 8.5 10.5 2 17" /><path d="M16 7h6v6" /></>,
  iPage: <><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" /><circle cx="12" cy="12" r="3" /></>,
  iProof: <><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" /><path d="m9 12 2 2 4-4" /></>,
  iHelp: <><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01" /></>,
  money: <><rect x="2.5" y="6" width="19" height="13" rx="2" /><path d="M2.5 10h19M6.5 15h4" /></>,
  work: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18" /></>,
  me: <><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6v.4M12 17h.01" /></>,
  jobs: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 11h7M9 15h7" /></>,
  qr: <><path d="M3.5 3.5h6.5v6.5H3.5zM14 3.5h6.5v6.5H14zM3.5 14h6.5v6.5H3.5z" /><path d="M14 14h3v3M20.5 14v6.5H17" /></>,
  card: <><rect x="2.5" y="5.5" width="19" height="13" rx="2" /><path d="M2.5 10h19" /></>,
  gift: <><rect x="3.5" y="8.5" width="17" height="12" rx="1" /><path d="M2.5 8.5h19V12h-19zM12 8.5v12M12 8.5C10 4 6.5 4.5 7.5 7.2 8 8.4 12 8.5 12 8.5zM12 8.5c2-4.5 5.5-4 4.5-1.3-.5 1.2-4.5 1.3-4.5 1.3z" /></>,
  cert: <><rect x="3.5" y="3.5" width="17" height="12" rx="1" /><path d="M8 20.5v-4l2 1 2-1v4M7 8h10M7 11.5h6" /></>,
  car: <><path d="M4 16.5V12l2-5h12l2 5v4.5zM4 12h16" /><circle cx="7.5" cy="16.5" r="1.8" /><circle cx="16.5" cy="16.5" r="1.8" /></>,
  chart: <path d="M5 20V12M10 20V5M15 20v-9M20 20v-5" />,
  share: <path d="M12 15V3M7 8l5-5 5 5M5 13v8h14v-8" />,
  plus: <path d="M12 5v14M5 12h14" />,
  biz: <path d="M3.5 20.5h17M5 20.5V9l7-5 7 5v11.5M10 20.5v-5h4v5" />,
  quote: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h6M9 16h4" /></>,
  star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z" />,
  pin: <><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
};
const plusMark = <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l2.6 1.9 3.2-.1 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3.1-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.1z" fill="#f5c518" /><path d="M12 7.5v9M7.5 12h9" stroke="#14211c" strokeWidth="2.4" strokeLinecap="round" /></svg>;

// How far along something is: a ring with "2 of 4" in the middle. Red when the thing still blocks them.
export function Ring({ n, of, warn }: { n: number; of: number; warn?: boolean }) {
  const c = 2 * Math.PI * 23, f = of ? (c * Math.min(n, of)) / of : 0;
  return (
    <span className="p5-ring" aria-label={`${n} of ${of} done`}>
      <svg viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="23" fill="none" stroke="#e3ebe7" strokeWidth="5" />
        <circle cx="27" cy="27" r="23" fill="none" stroke={warn ? "var(--danger)" : "var(--emerald)"} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${f} ${c}`} transform="rotate(-90 27 27)" /></svg>
      {n}/{of}
    </span>
  );
}

// A big square door on the Profile tab: icon, name, and where you're at.
export function Door({ icon, name, line, tone, onClick }: { icon: ReactNode; name: string; line: string; tone?: "red" | "ok" | "gold"; onClick: () => void }) {
  return <button className={`p5-door${tone ? ` is-${tone}` : ""}`} onClick={onClick}><span className="p5-di">{ln(icon, 26)}</span><span className="p5-go" aria-hidden="true">{ln(<path d="M7 17 17 7M9 7h8v8" />, 16, "currentColor")}</span><span><b>{name}</b><small className={tone ?? ""}>{line}</small></span></button>;
}
// A small square quick button: icon, name, status.
export function Sq({ icon, name, line, tone, onClick }: { icon: ReactNode; name: string; line: string; tone?: "red" | "ok"; onClick: () => void }) {
  return <button className={`p5-sq${tone ? ` is-${tone}` : ""}`} onClick={onClick}><span className="p5-di">{icon}</span><span className="p5-go" aria-hidden="true">{ln(<path d="M7 17 17 7M9 7h8v8" />, 16, "currentColor")}</span><b>{name}</b><small className={tone ?? ""}>{line}</small></button>;
}
// A panel with progress on the left, what it is in the middle and one button on the right.
export function Step({ n, of, warn, title, line, tone, btn, soft, onClick, img }: { n: number; of: number; warn?: boolean; title: string; line: string; tone?: "red" | "ok"; btn?: string; soft?: boolean; onClick: () => void; img?: string }) {
  return (
    <button className="p5-step" onClick={onClick}>
      <Ring n={n} of={of} warn={warn} />
      <span className="t"><b>{title}</b><small className={tone ?? ""}>{line}</small></span>
      {img ? <i className="im" style={{ backgroundImage: `url(${img})` }} /> : btn && <span className={`btn small ${soft ? "p5-soft" : "primary"}`}>{btn}</span>}
    </button>
  );
}

/* ---------- Money ---------- */
type Pay = { payid: string | null; bsb: string | null; account_number: string | null };
// One row on the worker's Money and Your work pages: a bare icon, what it is, where it stands, and Edit or Add right there.
export function W2Row({ icon, title, line, act, red, gold, onClick }: { icon: ReactNode; title: string; line: string; act?: string; red?: boolean; gold?: boolean; onClick: () => void }) {
  return (
    <button className="w2-row" onClick={onClick}>
      {ln(icon, 26, gold ? "#b8860b" : "#101828")}
      <span className="t"><b>{title}</b>{line && <small className={red ? "red" : ""}>{line}</small>}</span>
      {act ? <em>{act}</em> : Icon.chevron("#98a2b3")}
    </button>
  );
}

export function MoneyPage({ balance, gift, plus, worker, earnedMonth, trade, onBack, onCards, onPayid, onTax }: {
  balance: number; gift: number; plus: boolean; worker: boolean; earnedMonth: number; trade: TradeWork | null; onBack: () => void; onCards: () => void; onPayid: () => void; onTax: () => void;
}) {
  const { session, profile } = useSession();
  const { tax } = useTax();
  const cardsOn = useCardsOn();
  const leadsOn = !!useLeads()?.on;
  // Leaving Money for another page: Back comes back here, not to the Profile front page.
  const leave = (to: string) => { go(`${location.pathname}?money`, true); go(to); };
  const [pay, setPay] = useState<Pay | null>(null);
  const [weeks, setWeeks] = useState<number[] | null>(null);
  useEffect(() => {
    if (!worker || !session) return;
    sb.from("workers").select("payid,bsb,account_number").eq("id", session.user.id).maybeSingle().then(({ data }) => setPay((data as Pay | null) ?? { payid: null, bsb: null, account_number: null }));
    // Earnings, the last 8 weeks: confirmed jobs, by the week they were confirmed.
    const from = new Date(Date.now() - 56 * 864e5);
    sb.from("jobs").select("price_cents,extra_cents,confirmed_at").eq("worker_id", session.user.id).eq("status", "confirmed").gte("confirmed_at", from.toISOString())
      .then(({ data }) => {
        const w = Array(8).fill(0) as number[];
        (data ?? []).forEach((j: { price_cents: number; extra_cents: number | null; confirmed_at: string }) => {
          const i = 7 - Math.floor((Date.now() - new Date(j.confirmed_at).getTime()) / (7 * 864e5));
          if (i >= 0 && i < 8) w[i] += j.price_cents + (j.extra_cents ?? 0);
        });
        setWeeks(w);
      });
  }, [worker, session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const paid = !!pay && (!!pay.payid?.trim() || ((pay.bsb ?? "").replace(/\D/g, "").length === 6 && (pay.account_number ?? "").replace(/\D/g, "").length >= 5));
  const taxLeft = tax?.missing.length ?? 0;
  const top = Math.max(1, ...(weeks ?? []));
  if (worker) return (
    // A worker's money (Grant, 2 Jan 2027: cleaner, like the Profile front). Uber Driver and DoorDash earnings: one dark card
    // with the month and the weeks, then how you get paid, each with Edit right there, then gift cards and Plus.
    <Screen title="Money" tone="lime" onBack={() => { if (location.search.includes("money")) history.replaceState(null, "", location.pathname); onBack(); }}>
      <div className="screen-body w2">
        <section className="w2-dark">
          <small>Earned this month</small>
          <b className="big">{money(earnedMonth)}</b>
          <span className="w2-bars" aria-hidden="true">{(weeks ?? Array(8).fill(0)).map((c, i) => (
            <span key={i}><em>{c ? `$${Math.round(c / 100)}` : ""}</em><i className={i === 7 ? "on" : ""} style={{ height: `${c ? Math.max(8, (c / top) * 100) : 4}%` }} /></span>
          ))}</span>
          <span className="w2-axis"><small>8 weeks ago</small><small>This week</small></span>
          {(balance > 0 || gift > 0) && <span className="w2-pair"><small>Credit</small><b>{money(balance)}</b></span>}
        </section>

        <h2 className="w2-h">Getting paid</h2>
        <div className="w2-rows">
          <W2Row icon={P.money} title={pay?.payid ? "PayID" : pay?.bsb ? "Bank account" : "PayID or bank"}
            line={pay == null ? "" : pay.payid ? pay.payid : pay.bsb ? `BSB ${String(pay.bsb).replace(/^(\d{3})(\d{3})$/, "$1-$2")}, account ending ${String(pay.account_number ?? "").slice(-3)}` : "Cash for now. Add one for bank transfers."}
            act={paid ? "Edit" : "Add"} onClick={onPayid} />
          <W2Row icon={P.jobs} title="Tax details" line={taxLeft ? `${tax!.missing[0].replace(/^./, (c) => c.toUpperCase())} needed` : "All done"} red={taxLeft > 0} act={taxLeft ? "Add" : "Edit"} onClick={onTax} />
          <W2Row icon={<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" />} title="Receipts" line="Every job and payment" onClick={() => leave("/payments")} />
          {trade?.tradie && <W2Row icon={P.biz} title={trade.plan === "premium" ? "Premium" : "How you pay"} line={trade.plan === "premium" ? (leadsOn ? "Every lead is free" : "Quoting is free") : trade.plan ? (leadsOn ? "You pay per lead" : "You pay per job") : "Choose how you pay to start quoting"}
            red={!trade.plan} act={trade.plan ? "Edit" : "Choose"} onClick={() => leave("/work?trade=plan")} />}
        </div>

        <h2 className="w2-h">Gift cards and Plus</h2>
        <div className="w2-rows">
          <W2Row icon={P.gift} title="Buy a gift card" line="Send help to someone you know" onClick={() => leave("/gift")} />
          <W2Row icon={<path d="M4 12h16M14 6l6 6-6 6" />} title="Redeem a gift card" line="Add a code to your credit" onClick={() => leave("/gift-code")} />
          <W2Row icon={P.star} title="Plus" line={plus ? "You're a member" : "Get the best. Go Plus."} gold onClick={() => leave("/plus")} />
        </div>
      </div>
    </Screen>
  );
  return (
    <Screen title="Money" onBack={() => { if (location.search.includes("money")) history.replaceState(null, "", location.pathname); onBack(); }} right={<button className="p5-hist" onClick={() => leave("/payments")}>Payments</button>}>
      <div className="screen-body p5">
        <section className={`p5-money${worker ? "" : " one"}`}>
          <div><small>Credit</small><b>{money(balance)}</b><span>{gift > 0 ? `Gift card balance ${money(gift)}` : "Pays for Plus"}</span></div>
          {worker && <div><small>Earned this month</small><b>{money(earnedMonth)}</b><span>From jobs you finished</span></div>}
        </section>
        <div className="p5-sqs">
          {(cardsOn || profile?.card_last4) && <Sq icon={ln(P.card)} name="Card" line={profile?.card_last4 ? `Ends in ${profile.card_last4}, change` : "Add a card"} onClick={onCards} />}
          <Sq icon={ln(P.gift)} name="Buy a gift card" line="Send help to someone you know" onClick={() => leave("/gift")} />
          <Sq icon={ln(<path d="M4 12h16M14 6l6 6-6 6" />)} name="Redeem a gift card" line="Add a code to your credit" onClick={() => leave("/gift-code")} />
          <Sq icon={plusMark} name="Plus" line={plus ? "On Plus, manage" : "Not on Plus"} tone={plus ? "ok" : undefined} onClick={() => leave("/plus")} />
        </div>
        {worker && <>
          <Step n={paid ? 1 : 0} of={1} warn={false} title="Getting paid" line={pay == null ? "" : paid ? (pay.payid ? "PayID set" : "Bank account set") : "You're paid in cash for now. Add a PayID to get bank transfers."} tone={paid ? "ok" : undefined}
            btn={paid ? "Change" : "Add"} soft={paid} onClick={onPayid} />
          <Step n={3 - Math.min(3, taxLeft)} of={3} warn={taxLeft > 0} title="Tax details" line={taxLeft ? `${tax!.missing[0].replace(/^./, (c) => c.toUpperCase())} needed` : "All done"} tone={taxLeft ? "red" : "ok"}
            btn={taxLeft ? "Add" : "Change"} soft={!taxLeft} onClick={onTax} />
          {trade?.tradie && <Step n={trade.plan ? 1 : 0} of={1} title={trade.plan === "premium" ? "Premium" : "How you pay"} line={trade.plan === "premium" ? (leadsOn ? "Every lead is free" : "Quoting is free") : trade.plan ? (leadsOn ? "You pay per lead" : "You pay per job") : "Choose how you pay so you can start quoting"}
            tone={trade.plan ? undefined : "red"} btn={trade.plan ? "Change" : "Choose"} soft={!!trade.plan} onClick={() => leave("/work?trade=plan")} />}
          <section className="p5-panel p5-chart">
            <h2 className="sh" style={{ margin: "0 0 4px" }}>Earnings</h2>
            <p className="muted" style={{ margin: "0 0 14px", fontSize: 15 }}>{weeks && weeks.some(Boolean) ? `Last 8 weeks. This week: ${money(weeks[7] ?? 0)}` : "Your earnings show here after your first job"}</p>
            <div className="bars">{(weeks ?? Array(8).fill(0)).map((c, i) => <i key={i} className={i === 7 ? "on" : ""} style={{ height: `${Math.max(4, (c / top) * 100)}%` }} title={money(c)} />)}</div>
          </section>
        </>}
      </div>
    </Screen>
  );
}

/* ---------- Work ---------- */
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function WorkPage({ d, drive, radius, alertsOn, onBack, onSkills, onCreds, onDrive, onArea, onReliability, onOnline, onlineBusy, onFinish }: {
  d: WorkerHomeData; drive: Driving | null; radius: number | null; alertsOn: boolean; onBack: () => void; onSkills: () => void; onCreds: () => void; onDrive: () => void; onArea: () => void; onReliability: () => void; onOnline: () => void; onlineBusy: boolean; onFinish?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [hrs, setHrs] = useState<Hours | null>(null);
  useEffect(() => { rpc<Hours | null>("my_work_hours").then(setHrs).catch(() => {}); }, []);
  let li = LEVELS.length - 1; while (li > 0 && d.done < LEVELS[li][0]) li--;
  const next = LEVELS[li + 1] ?? null;
  const recPct = d.reviewed ? Math.round((d.recommended / d.reviewed) * 100) : null;
  const creds = d.badges.filter((b) => b.status === "verified").length, checking = d.badges.filter((b) => b.status === "pending").length;
  const driveLine = !drive ? "" : drive.status === "verified" ? "Licensed" : drive.status === "pending" ? "Being checked" : drive.status === "expired" ? "Expired" : drive.status ? "Send again" : "Add licence";
  const busyMax = Math.max(0, ...(d.busy ?? []));
  return (
    // Your work (Grant, 2 Jan 2027: clean and clear like the Profile front). Uber Pro and DoorDash Dasher ratings: the level on
    // one dark card, then the skills as bare icons, where you work on the map, and your details with Edit on each.
    <Screen title="Your work" tone="lime" onBack={onBack} whyTitle="How your level grows" why="Your level grows with every job you do well. Customers see your Turns up score and reviews. You only get jobs for the skills you add.">
      <div className="screen-body w2">
        {!d.steps.profile && onFinish && <Step n={0} of={1} title="Finish your profile" line="Jobs reach you once it's done" tone="red" btn="Finish" onClick={onFinish} />}
        <section className="w2-dark">
          <span className="w2-lv"><Badge name="tick" on={d.done > 0} s={44} /><span><small>Your level</small><b>{d.done > 0 ? LEVELS[li][1] : "New"}</b></span></span>
          {next && <span className="w2-next">{next[0] - d.done} more job{next[0] - d.done === 1 ? "" : "s"} to {next[1]}</span>}
          <span className="w2-meters">
            <button onClick={onReliability}><small>Turns up</small><b>{d.turns_up == null ? "New" : `${d.turns_up}%`}</b><i><u style={{ width: `${d.turns_up ?? 0}%` }} /></i></button>
            <span><small>Recommend</small><b>{recPct == null ? "New" : `${recPct}%`}</b><i><u style={{ width: `${recPct ?? 0}%` }} /></i></span>
            <span><small>Jobs done</small><b>{d.done}</b><i><u style={{ width: `${next ? Math.min(100, (d.done / next[0]) * 100) : 100}%` }} /></i></span>
          </span>
        </section>

        <h2 className="w2-h">Your skills<button onClick={onSkills}>Edit</button></h2>
        <div className="w2-skills">
          {d.does.slice(0, 7).map((c) => <button key={c.name} onClick={onSkills}><CatIcon name={c.icon} size={30} color="#101828" /><b>{c.name.replace(" removal", "")}</b></button>)}
          <button className="more" onClick={onSkills}>{d.does.length > 7 ? <><b className="n">+{d.does.length - 7}</b><b>more</b></> : <>{ln(P.plus, 30, "#101828")}<b>Add skill</b></>}</button>
        </div>

        <h2 className="w2-h">Where you work<button onClick={onArea}>Edit</button></h2>
        <button className="w2-map" onClick={onArea}>
          <NearMap me={d.me} near={d.near} />
          <span className="t"><b>{d.area ?? "Your area"}{radius ? `, ${radius} km` : ""}</b><small>{d.near.length ? `${d.near.length} job${d.near.length === 1 ? "" : "s"} near you now` : "No open jobs right now"}</small></span>
        </button>
        {!d.online && <div className="w2-go"><button className="btn primary" disabled={onlineBusy} onClick={onOnline}>{onlineBusy ? "Going online…" : "Go online"}</button></div>}

        <h2 className="w2-h">Your details</h2>
        <div className="w2-rows">
          <W2Row icon={P.car} title="Driver licence" line={driveLine === "Add licence" ? "Add it to take driving jobs" : drive?.status === "verified" && drive.expiry ? `Licensed until ${new Date(drive.expiry).toLocaleDateString("en-AU", { month: "short", year: "numeric" })}` : driveLine}
            red={drive?.status === "expired" || drive?.status === "retake" || drive?.status === "rejected"} act={drive?.status ? "Edit" : "Add"} onClick={onDrive} />
          <W2Row icon={P.cert} title="Licences and tickets" line={creds ? `${creds} verified` : checking ? "Being checked" : "White Card, RSA, first aid and more"} act={creds || checking ? "Edit" : "Add"} onClick={onCreds} />
          <W2Row icon={<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>} title="Work hours" line={hoursLine(hrs) || "Go online on a schedule"} act={hrs?.on ? "Edit" : "Add"} onClick={() => setHoursOpen(true)} />
          <W2Row icon={P.chart} title="Busy times" line="When and where the work is" onClick={() => setBusy(true)} />
        </div>
      </div>
      {hoursOpen && <WorkHours onBack={() => setHoursOpen(false)} onSaved={setHrs} />}
      {busy && (
        <Screen title="Busy times" tone="lime" onBack={() => setBusy(false)}>
          <div className="screen-body w2">
            <section className="w2-dark">
              <small>Busiest</small>
              <b className="big">{busyMax > 0 ? `${DAY_NAMES[(d.busy ?? []).indexOf(busyMax)]}${d.busy_part ? ` ${d.busy_part}s` : "s"}` : "Not enough jobs yet"}</b>
              {busyMax > 0 && <span className="w2-bars" aria-hidden="true">{(d.busy ?? []).map((n, i) => (
                <span key={i}><em>{n || ""}</em><i className={n === busyMax ? "on" : ""} style={{ height: `${n ? Math.max(8, (n / busyMax) * 100) : 4}%` }} /><small className="w2-day">{DAYS[i]}</small></span>
              ))}</span>}
            </section>
            {d.popular.length > 0 && <>
              <h2 className="w2-h">Popular this week</h2>
              <div className="w2-rows">{d.popular.map((p) => (
                <button key={p.name} className="w2-row" onClick={onSkills}><CatIcon name={p.icon} size={26} color="#101828" /><span className="t"><b>{p.name}</b><small>{p.n} job{p.n === 1 ? "" : "s"}</small></span>{p.mine ? <small className="w2-yours">Yours</small> : <em>Add</em>}</button>
              ))}</div>
            </>}
            {d.suburbs.length > 0 && <>
              <h2 className="w2-h">Where the work is</h2>
              <div className="w2-rows">{d.suburbs.map((p) => <div key={p.name} className="w2-row">{ln(P.pin, 26, "#101828")}<span className="t"><b>{p.name}</b><small>{p.n} job{p.n === 1 ? "" : "s"}</small></span></div>)}</div>
            </>}
          </div>
        </Screen>
      )}
    </Screen>
  );
}

/* ---------- Register as a tradie ---------- */
// From helping hand to tradie: the four steps of the business profile, each with where they're at. Nothing shows to customers until it's checked.
type Biz = { business_kind: string | null; abn: string | null; business_name: string | null; insurance_path: string | null };
export function TradieHub({ onBack }: { onBack: () => void }) {
  const { session } = useSession();
  const [b, setB] = useState<Biz | null>(null);
  const [trades, setTrades] = useState(0);
  const [insured, setInsured] = useState(false);
  useEffect(() => {
    if (!session) return;
    sb.from("workers").select("business_kind,abn,business_name,insurance_path").eq("id", session.user.id).maybeSingle().then(({ data }) => setB((data as Biz | null) ?? { business_kind: null, abn: null, business_name: null, insurance_path: null }));
    rpc<{ trades?: number[] }>("trade_status").then((t) => setTrades(t?.trades?.length ?? 0)).catch(() => {});
    sb.from("worker_credentials").select("id,credential_types!inner(name)").eq("worker_id", session.user.id).eq("credential_types.name", "Public liability insurance").limit(1)
      .then(({ data }) => setInsured(!!data?.length));
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = [!!b?.business_kind, !!b?.abn && !!b?.business_name, trades > 0, insured || !!b?.insurance_path];
  const at = done.findIndex((x) => !x);
  const steps: [string, string][] = [["How you trade", "Sole trader or company"], ["Your business", "ABN, business name, address and contact details"], ["Your trades", "Each trade and the jobs you do in it"], ["Licences and insurance", "Public liability insurance, plus the licence or card for each trade"]];
  return (
    <Screen title="Register as a tradie" onBack={onBack} why="Customers pay a tradie's own price, so we check your ABN, insurance and licences before you quote. Customers only see your details once they're checked.">
      <div className="screen-body p5">
        <div className="p5-photo" style={{ backgroundImage: "url(/tradies/electrical.jpg)" }} />
        <div className="p5-lead"><b>From helping hand to tradie</b><small>We check everything before you quote, so customers can trust your price.</small></div>
        {steps.map(([t, s], i) => (
          <button key={t} className="p5-panel p5-num" onClick={() => go(`/work/trade?edit=${["kind", "business", "trades", "licences"][i]}`)}>
            <span className={`n${done[i] ? " done" : i === at ? " now" : ""}`}>{done[i] ? Icon.tick("#fff", 16) : i + 1}</span>
            <span className="t"><b>{t}</b><small>{s}</small></span>
            {i === at && <span className="btn small primary">{at === 0 ? "Start" : "Continue"}</span>}
          </button>
        ))}
        <p className="p5-note">{at === -1 ? "Everything is sent. We'll tell you when you can start quoting." : "You can keep doing your normal jobs while we check."}</p>
      </div>
    </Screen>
  );
}
