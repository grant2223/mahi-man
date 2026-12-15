import { useCallback, useEffect, useRef, useState } from "react";
import { errText, rpc } from "../lib/supabase";
import { Icon, useToast } from "../ui/kit";
import { BankPay, claimArgs, type PayDetails } from "../ui/Payments";
import { Band, BizHero } from "./parts";

/* Lead credit (16 Dec, approved by Grant): tradies top up first and each lead comes off their credit, so nothing is
   billed afterwards. Packs come from Admin (setting trade_topup_packs): $100, $250 for $275, $500 for $575. */

export interface Pack { pay: number; credit: number }
export interface TradeCredit {
  balance: number; premium: boolean; premium_over: number; packs: Pack[]; pay: PayDetails;
  open: { id: number; reference: string; pay_cents: number; credit_cents: number; status: "requested" | "claimed" } | null;
  log: { delta: number; kind: string; note: string | null; at: string }[];
}

const LEAD = 2000;
// A real job photo on each pack.
const PACK_PHOTOS = ["/tradies/plumbing.jpg", "/tradies/electrical.jpg", "/tradies/carpentry.jpg"];
// Bare line icons for the history rows, drawn like the Profile icons.
const ico = (d: React.ReactNode) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0b6b4f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I_LEAD = <><path d="M4 20V8l8-5 8 5v12z" /><path d="M9 20v-6h6v6" /></>;
const I_INFO = <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>;
const I_ADD = <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>;
export const dollars = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });

export function useTradeCredit(on = true) {
  const [credit, setCredit] = useState<TradeCredit | null>(null);
  const load = useCallback(() => rpc<TradeCredit>("my_trade_credit").then(setCredit).catch(() => {}), []);
  useEffect(() => { if (on) load(); }, [on, load]);
  return { credit, reload: load };
}

// The Credit page, full screen: what they have, the three ways to top up, and what it's been spent on.
export function CreditPage({ onBack, need }: { onBack: () => void; need?: number }) {
  const toast = useToast();
  const { credit, reload } = useTradeCredit();
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<TradeCredit["open"]>(null);
  const [costs, setCosts] = useState(false);
  const shelf = useRef<HTMLDivElement>(null);
  // Open with the middle pack in the centre, so the bigger and smaller ones peek in either side.
  const loaded = !!credit;
  useEffect(() => {
    const el = shelf.current;
    const card = el?.querySelector<HTMLElement>(".crs-card.on");
    if (el && card) el.scrollLeft = card.offsetLeft - (el.clientWidth - card.clientWidth) / 2;
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!credit) return <div className="app biz-app cr" role="dialog" aria-label="Credit" />;
  // The middle pack is picked first: the one most tradies take.
  const chosen = pick ?? credit.packs[Math.min(1, credit.packs.length - 1)]?.pay ?? null;
  const chosenPack = credit.packs.find((p) => p.pay === chosen) ?? null;
  const start = async () => {
    if (chosen == null) return;
    setBusy(true);
    try { const t = await rpc<NonNullable<TradeCredit["open"]>>("trade_topup_request", { p_pay: chosen }); await reload(); setPaying(t); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const waiting = credit.open;
  // Credit is easier to judge in leads than in dollars: counted at the most common lead price, $20.
  const leads = (c: number) => Math.floor(c / LEAD);
  return (
    <>
      <div className="app biz-app cr" role="dialog" aria-label="Credit">
        <button className="back cr-back" onClick={onBack} aria-label="Back">{Icon.back("#101828")}</button>
        {credit.premium ? (
          <BizHero label="Credit" photo="/work/building.jpg" figure={dollars(credit.balance)} line="Premium: leads cost you nothing" />
        ) : (
          <section className="crs-top">
            <h1>Top up</h1>
            <p>{need ? `This lead is ${dollars(need)}. ` : ""}You have <b>{dollars(credit.balance)}</b> in credit{credit.balance >= LEAD ? `, about ${leads(credit.balance)} leads` : ""}.</p>
          </section>
        )}

        {waiting && (
          <Band tone="em" title={waiting.status === "claimed" ? "Checking your transfer" : "Waiting for your transfer"}>
            <div className="cr-wait">
              <span className="t"><b>{dollars(waiting.pay_cents)} for {dollars(waiting.credit_cents)} credit</b>
                <small>{waiting.status === "claimed" ? "Your credit goes on once it lands, usually within 24 hours" : `Reference ${waiting.reference}`}</small></span>
              {waiting.status === "requested" && <button className="btn small primary" onClick={() => setPaying(waiting)}>Pay now</button>}
            </div>
          </Band>
        )}

        {!credit.premium && (
          <>
            {/* The packs, like a shop shelf: swipe across, tap one to pick it. The free credit is the loudest thing on each. */}
            <div className="crs" ref={shelf} role="radiogroup" aria-label="Top-up amount" onScroll={(e) => {
              // Swiping picks: the pack nearest the middle is the one they buy.
              const el = e.currentTarget, mid = el.scrollLeft + el.clientWidth / 2;
              const cards = [...el.querySelectorAll<HTMLElement>(".crs-card")];
              let best = 0, gap = Infinity;
              cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft + c.clientWidth / 2 - mid); if (d < gap) { gap = d; best = i; } });
              const p = credit.packs[best];
              if (p && p.pay !== chosen) setPick(p.pay);
            }}>
              {credit.packs.map((p, n) => {
                const on = p.pay === chosen, bonus = p.credit - p.pay, pct = Math.round((bonus / p.pay) * 100);
                const last = n === credit.packs.length - 1;
                const tag = bonus <= 0 ? "Get started" : last ? "Best value" : `${pct}% extra`;
                return (
                  <button key={p.pay} className={`crs-card${on ? " on" : ""}${last && bonus > 0 ? " best" : ""}`} role="radio" aria-checked={on}
                    onClick={(e) => { setPick(p.pay); e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); }}>
                    <span className="ph" style={{ backgroundImage: `url(${PACK_PHOTOS[n % PACK_PHOTOS.length]})` }} aria-hidden="true" />
                    <span className="tag">{tag}</span>
                    <span className="body">
                      <b className="amt">{dollars(p.credit)}</b>
                      <span className="of">of lead credit</span>
                      {bonus > 0 ? <span className="free">{dollars(bonus)} free</span> : <span className="free none">No bonus</span>}
                      <span className="meta"><span>You pay <b>{dollars(p.pay)}</b></span><span>About <b>{leads(p.credit)}</b> leads</span></span>
                    </span>
                    <span className="tick" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            <div className="crs-dots" aria-hidden="true">{credit.packs.map((p) => <i key={p.pay} className={p.pay === chosen ? "on" : ""} />)}</div>
            <button className="cr-info-link" onClick={() => setCosts(true)}>{ico(I_INFO)}What does a lead cost?</button>
          </>
        )}

        <Band tone="em" title="History" grow>
          {credit.log.length ? (
            <div className="cr-log">
              {credit.log.map((x, i) => (
                <div key={i} className="cr-row">
                  <span className="i">{ico(x.delta > 0 ? I_ADD : I_LEAD)}</span>
                  <span className="t"><b>{x.kind === "lead" ? `Lead: ${x.note ?? "job"}` : x.kind === "topup" ? "Top-up" : x.note ?? "Change"}</b>
                    <small>{new Date(x.at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}{x.kind === "topup" && x.note?.includes("bonus") ? `, ${x.note.replace(/^.*includes /, "")}` : ""}</small></span>
                  <span className={`a${x.delta > 0 ? " up" : ""}`}>{x.delta > 0 ? "+" : "-"}{dollars(Math.abs(x.delta))}</span>
                </div>
              ))}
            </div>
          ) : <p className="cr-line">Top-ups and leads show here.</p>}
        </Band>
        {/* The one action stays in reach at the bottom, like a checkout. */}
        {!credit.premium && (
          <div className="cr-go">
            <button className="btn primary block" disabled={busy || chosen == null} onClick={start}>
              {busy ? "One moment" : chosenPack ? (chosenPack.credit > chosenPack.pay ? `Pay ${dollars(chosenPack.pay)}, get ${dollars(chosenPack.credit)}` : `Top up ${dollars(chosenPack.pay)}`) : "Top up"}
            </button>
            <small>Paid by bank transfer. Credit goes on once it lands.</small>
          </div>
        )}
      </div>
      {costs && (
        <div className="app biz-app cr cr-costs" role="dialog" aria-label="What a lead costs">
          <button className="back cr-back" onClick={() => setCosts(false)} aria-label="Close">{Icon.back("#101828")}</button>
          <section className="crc">
            <h1>What a lead costs</h1>
            <p>A lead is a job you quote on. It comes off your credit when you send your first quote.</p>
            <div className="crc-list">
              <div><b>$20</b><span><strong>Jobs under $500</strong>Small jobs and repairs</span></div>
              <div><b>$50</b><span><strong>$500 to {dollars(credit.premium_over + 1 - 100)}</strong>Bigger jobs</span></div>
              <div><b className="p">Premium</b><span><strong>{dollars(credit.premium_over + 1)} and up</strong>Only Premium members can quote, with no lead fees</span></div>
            </div>
          </section>
          <div className="cr-go"><button className="btn primary block" onClick={() => setCosts(false)}>Got it</button></div>
        </div>
      )}
      {paying && (
        <div className="app pq tp-paying">
          <button className="back pq-back" onClick={() => setPaying(null)} aria-label="Back">{Icon.back("#101828")}</button>
          <BankPay title={`${dollars(paying.credit_cents)} of lead credit`} sub={`Pay ${dollars(paying.pay_cents)}`} amount={paying.pay_cents} pay={credit.pay} reference={paying.reference}
            note="Your credit goes on once your transfer lands, usually within 24 hours."
            onConfirm={async (c) => { await rpc("trade_topup_claim_paid", { p_id: paying.id, ...claimArgs(c) }); setPaying(null); toast("Thanks. We're checking your transfer."); reload(); }} />
        </div>
      )}
    </>
  );
}
