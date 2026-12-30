import { useCallback, useEffect, useState } from "react";
import { errText, rpc } from "../lib/supabase";
import { Icon, useToast } from "../ui/kit";
import { BankPay, claimArgs, type PayDetails } from "../ui/Payments";
import { Band, BizHero } from "./parts";
import { sellsBusiness } from "../ui/BusinessAccount";
import { useLeads } from "../lib/leads";

/* Lead credit (16 Dec, approved by Grant): tradies top up first and each lead comes off their credit, so nothing is
   billed afterwards. Packs come from Admin (setting trade_topup_packs). Lead prices come from Admin (lead_prices).
   iPhone (Apple 3.1.3(c)): no packs, prices to buy or Top up; the balance and history only, and credit is added on the website. */

export interface Pack { pay: number; credit: number }
export interface TradeCredit {
  balance: number; premium: boolean; premium_over: number; packs: Pack[]; pay: PayDetails;
  open: { id: number; reference: string; pay_cents: number; credit_cents: number; status: "requested" | "claimed" } | null;
  log: { delta: number; kind: string; note: string | null; at: string }[];
}

// Bare line icons for the history rows, drawn like the Profile icons.
const ico = (d: React.ReactNode) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0b6b4f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I_LEAD = <><path d="M4 20V8l8-5 8 5v12z" /><path d="M9 20v-6h6v6" /></>;
const I_INFO = <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>;
const I_TICK = <path d="M5 12.5l4.5 4.5L19 7.5" />;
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
  const tiers = useLeads()?.tiers ?? [];
  // Credit is easier to judge in leads than in dollars: counted at the first lead price (Admin, lead_prices).
  const LEAD = tiers[0]?.cents ?? 0;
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
  const leads = (c: number) => (LEAD ? Math.floor(c / LEAD) : 0);
  const sell = sellsBusiness;
  return (
    <>
      <div className="app biz-app cr" role="dialog" aria-label="Credit">
        <button className="back cr-back" onClick={onBack} aria-label="Back">{Icon.back("#101828")}</button>
        {credit.premium ? (
          <BizHero label="Credit" photo="/work/building.jpg" figure={dollars(credit.balance)} line="Premium: leads cost you nothing" />
        ) : (
          <section className="crs-top">
            <h1>{sell ? "Top up" : "Lead credit"}</h1>
            <p>{need ? `This lead is ${dollars(need)}. ` : ""}You have <b>{dollars(credit.balance)}</b> in credit{LEAD && credit.balance >= LEAD ? `, about ${leads(credit.balance)} leads` : ""}.{sell ? "" : " Credit is added from the Mahi Man website."}</p>
          </section>
        )}

        {waiting && sell && (
          <Band tone="em" title={waiting.status === "claimed" ? "Checking your transfer" : "Waiting for your transfer"}>
            <div className="cr-wait">
              <span className="t"><b>{dollars(waiting.pay_cents)} for {dollars(waiting.credit_cents)} credit</b>
                <small>{waiting.status === "claimed" ? "Your credit goes on once it lands, usually within 24 hours" : `Reference ${waiting.reference}`}</small></span>
              {waiting.status === "requested" && <button className="btn small primary" onClick={() => setPaying(waiting)}>Pay now</button>}
            </div>
          </Band>
        )}

        {!credit.premium && sell && (
          <>
            {/* One credit card that shows what they get, and the three amounts to choose from under it. */}
            <section className="crg">
              {chosenPack && (
                <div className="crg-card" aria-live="polite">
                  <span className="crg-top"><img src="/mahi-head.png" alt="" /><span>Lead credit</span></span>
                  <b className="crg-amt">{dollars(chosenPack.credit)}</b>
                  <span className="crg-free">{chosenPack.credit > chosenPack.pay ? <>Includes <b>{dollars(chosenPack.credit - chosenPack.pay)} free</b></> : "Your starter top-up"}</span>
                  {LEAD > 0 && <span className="crg-leads">About {leads(chosenPack.credit)} leads{chosenPack.credit > chosenPack.pay
                    ? <> at <b>{dollars(Math.round((LEAD * chosenPack.pay) / chosenPack.credit))}</b> instead of {dollars(LEAD)}</> : ` at ${dollars(LEAD)} each`}</span>}
                </div>
              )}
              <div className="crg-amts" role="radiogroup" aria-label="Top-up amount">
                {credit.packs.map((p, n) => {
                  const on = p.pay === chosen, bonus = p.credit - p.pay, best = n === credit.packs.length - 1 && bonus > 0;
                  return (
                    <button key={p.pay} className={`crg-amt-b${on ? " on" : ""}`} role="radio" aria-checked={on} onClick={() => setPick(p.pay)}>
                      {best && <i>Best value</i>}
                      <b>{dollars(p.pay)}</b>
                      {bonus > 0 && <small>+{dollars(bonus)} free</small>}
                    </button>
                  );
                })}
              </div>
              <ul className="crg-why">
                <li>{ico(I_TICK)}Pay only for the leads you want</li>
                <li>{ico(I_TICK)}Jobs near you, straight to your phone</li>
                <li>{ico(I_TICK)}Free credit on bigger top-ups</li>
                <li>{ico(I_TICK)}No monthly bills, top up when you like</li>
              </ul>
            </section>
            <button className="cr-info-link" onClick={() => setCosts(true)}>{ico(I_INFO)}What does a lead cost?</button>
          </>
        )}

        {credit.log.length > 0 && (
          <Band tone="em" title="History" grow>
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
          </Band>
        )}
        {/* The one action stays in reach at the bottom, like a checkout. */}
        {!credit.premium && sell && (
          <div className="cr-go">
            <button className="btn primary block" disabled={busy || chosen == null} onClick={start}>
              {busy ? "One moment" : chosenPack ? (chosenPack.credit > chosenPack.pay ? `Pay ${dollars(chosenPack.pay)}, get ${dollars(chosenPack.credit)}` : `Top up ${dollars(chosenPack.pay)}`) : "Top up"}
            </button>
            <small>By bank transfer</small>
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
              {tiers.filter((_t, i, a) => (i === 0 ? 0 : (a[i - 1].upto ?? 0) + 1) <= credit.premium_over).map((t, i, a) => {
                const from = i === 0 ? 0 : (a[i - 1].upto ?? 0) + 1;
                const to = t.upto == null || t.upto > credit.premium_over ? credit.premium_over : t.upto;
                return <div key={i}><b>{dollars(t.cents)}</b><span><strong>{from === 0 ? `Jobs under ${dollars(to + 1)}` : `${dollars(from)} to ${dollars(Math.floor(to / 100) * 100)}`}</strong>{i === 0 ? "Small jobs and repairs" : "Bigger jobs"}</span></div>;
              })}
              <div><b className="p">Premium</b><span><strong>{dollars(credit.premium_over + 1)} and up</strong>Only Premium members, and every lead is free</span></div>
            </div>
          </section>
          <div className="cr-go"><button className="btn primary block" onClick={() => setCosts(false)}>Got it</button></div>
        </div>
      )}
      {paying && sell && (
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
