import { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { rpc, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { Icon, Loading, SearchPicker, useToast } from "./kit";
import { BankPay, claimArgs, fmtAbn, type PayDetails } from "./Payments";

/* Mahi Man for Business: one yearly plan. The owner and up to the plan's number of staff post and select on one account,
   with Plus on every job, ABN-only workers if they switch it on (worker_eligible), and a statement
   for every month with every job and every worker's ABN. Paid by bank transfer, checked by the money team, like Plus. */

interface Staff { email: string; name: string | null; joined: boolean }
export interface Account { id: number; name: string | null; abn: string | null; abn_only: boolean; until: string | null; active: boolean; owner: boolean; owner_name: string | null; staff: Staff[] }
export interface Mine { price: number; seats: number; pay: PayDetails; account: Account | null; order: { id: number; reference: string; amount: number; status: string } | null }
interface StatementJob { date: string; job: string; suburb: string | null; posted_by: string; worker: string | null; abn: string | null; cents: number; paid_by: string | null; status: string }
interface Statement { business: string | null; abn: string | null; month: string; jobs: StatementJob[] }

/* Business is sold to a business for its staff, on the website only on iPhone (Apple 3.1.3(c), like Uber for Business):
   the iPhone app shows no price and no way to buy or renew it, and anyone already on Business uses it as normal. */
// The dev server can show the iPhone version with localStorage mm-ios=1 (never in a real build).
const devIos = import.meta.env.DEV && (() => { try { return localStorage.getItem("mm-ios") === "1"; } catch { return false; } })();
export const sellsBusiness = !((Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios") || devIos);

const TZ = "Australia/Brisbane";
const money = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: TZ });
const longDay = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
// The last 12 months, newest first, as the first day of each month.
const months = () => Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; });
const monthName = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", { month: "long", year: "numeric" });

const PERKS: [string, string][] = [
  ["Plus for everyone", "Your whole team posts jobs of any size."],
  ["Your staff on one account", "Your staff post jobs and select workers, and you see everything."],
  ["A statement every month", "It lists every job and every worker's ABN."],
  ["ABN-only workers", "Switch it on so only workers with an ABN can take your jobs."],
];

export function BusinessAccountPage() {
  const toast = useToast();
  const { profile, reload: reloadMe } = useSession();
  const [m, setM] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => rpc<Mine>("business_mine").then((x) => { setM(x); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  const [paying, setPaying] = useState<{ id: number; reference: string; amount: number; pay: PayDetails } | null>(null);
  const [saved, setSaved] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const flash = () => { setSaved(true); window.setTimeout(() => setSaved(false), 4000); };

  if (!m) return <Shell title="Mahi Man for Business"><Loading failed={failed} onRetry={load} /></Shell>;
  const a = m.account;

  if (paying) return (
    <div className="app pq">
      <button className="back pq-back" onClick={() => setPaying(null)} aria-label="Back">{Icon.back("#101828")}</button>
      <BankPay title="Mahi Man for Business" sub={`12 months, ${paying.reference}`} amount={paying.amount} pay={paying.pay} reference={paying.reference}
        note="Your Business plan starts as soon as you confirm. We check your payment within 24 hours."
        onConfirm={async (c) => { await rpc("business_claim", { p_id: paying.id, ...claimArgs(c) }); setPaying(null); await load(); reloadMe(); toast("Your Business plan is on. We'll confirm your payment within 24 hours."); }} />
    </div>
  );

  const pay = async () => {
    if (payBusy) return;
    setPayBusy(true);
    try { setPaying(await rpc<{ id: number; reference: string; amount: number; pay: PayDetails }>("business_request")); }
    catch (e) { toast(errText(e), "err"); }
    finally { setPayBusy(false); }
  };

  // Staff on someone else's account: what it means for them, nothing to manage.
  if (a && !a.owner) return (
    <Shell title="Mahi Man for Business">
      <div className="ba-body">
        <section className="ba-status on">
          {Icon.shieldTick("var(--emerald)", 34, 1.8)}
          <span><b>You're on {a.name ?? "a business account"}</b><small>{a.active ? "You can post jobs of any size." : `${a.owner_name ?? "The owner"} needs to renew the plan.`}</small></span>
        </section>
        <p className="ba-note">{a.owner_name ?? "The owner"} can see the jobs you post on the monthly statement.</p>
      </div>
    </Shell>
  );

  // iPhone app, and this account isn't on Business: nothing to buy here.
  if (!sellsBusiness && !a?.active) return (
    <Shell title="Mahi Man for Business">
      <div className="ba-body">
        <section className="ba-status">
          {Icon.shieldTick("var(--faint)", 34, 1.8)}
          <span><b>{a ? `${a.name ?? "Your business"}'s plan has ended` : "This account doesn't have a Business plan"}</b><small>{a ? "Your new jobs are back on the normal prices." : "Your jobs are on the normal prices."}</small></span>
        </section>
      </div>
    </Shell>
  );

  return (
    <Shell title="Mahi Man for Business">
      {saved && <div className="ba-saved" role="status">{Icon.tick("#fff", 20)}Saved</div>}
      <div className="ba-body">
        {a?.active ? (
          <section className="ba-status on">
            {Icon.shieldTick("var(--emerald)", 34, 1.8)}
            <span><b>{a.name ?? "Your business"} is on the Business plan</b><small>{a.until ? `Until ${longDay(a.until)}` : ""}</small></span>
          </section>
        ) : (
          <section className="ba-hero">
            <p className="ba-price"><b>{money(m.price)}</b><span>a year</span></p>
            <ul className="ba-perks">
              {PERKS.map(([b, s]) => <li key={b}>{Icon.tick("var(--emerald)", 22)}<span><b>{b}</b><small>{s}</small></span></li>)}
            </ul>
          </section>
        )}

        {m.order && !a?.active && (
          <button className="ba-wait" disabled={payBusy} onClick={pay}>
            {Icon.clock("var(--emerald)")}
            <span><b>{m.order.status === "claimed" ? "We're checking for your transfer." : `Waiting for your ${money(m.order.amount)} transfer`}</b><small>{m.order.reference}</small></span>
            {Icon.chevron("var(--faint)")}
          </button>
        )}

        {a && <p className="ba-desk">{Icon.frame("var(--emerald)")}<span><b>On a computer?</b><small>Go to mahiman.app/console and sign in with this account.</small></span></p>}

        <Details a={a} onSaved={async (first) => { await load(); flash(); if (first) await pay(); }} paid={!!a?.active || !!m.order} />

        {a && <StaffList a={a} seats={m.seats} onChanged={load} />}
        {a && <StatementView />}
        {!profile && <p className="ba-note">Sign in to set up a Business plan.</p>}
      </div>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="app ba" style={{ background: "#fff" }}>
      <div className="ba-head"><button className="ba-back" onClick={() => (history.length > 1 ? history.back() : go("/settings"))} aria-label="Back">{Icon.back("var(--ink)")}</button><h1>{title}</h1></div>
      {children}
    </div>
  );
}

// Business name, ABN and the ABN-only switch. The first save creates the account and goes straight to paying.
export function Details({ a, onSaved, paid }: { a: Account | null; onSaved: (first: boolean) => Promise<void>; paid: boolean }) {
  const toast = useToast();
  const [name, setName] = useState(a?.name ?? "");
  const [abn, setAbn] = useState(a?.abn ? fmtAbn(a.abn) : "");
  const [only, setOnly] = useState(!!a?.abn_only);
  const [busy, setBusy] = useState(false);
  const changed = !a || name !== (a.name ?? "") || abn.replace(/\D/g, "") !== (a.abn ?? "") || only !== a.abn_only;
  const save = async () => {
    setBusy(true);
    try { await rpc("business_save", { p_name: name, p_abn: abn, p_abn_only: only }); await onSaved(!a && !paid); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  return (
    <section className="ba-sec">
      <h2 className="sh">Your business</h2>
      <p className="ba-why">Your business details appear on your statement and are shown to workers on your jobs.</p>
      {/* The plan lives here, in the account, not in the menu. */}
      {a && <p className="ba-plan"><b>{a.active ? "Business plan" : "Plan not active"}</b>{a.active && a.until ? <span>Until {longDay(a.until)}</span> : null}</p>}
      <label className="field big"><span className="k">Business name</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" /></label>
      <label className="field big"><span className="k">ABN</span><input value={abn} inputMode="numeric" maxLength={14} onChange={(e) => setAbn(e.target.value)} placeholder="11 digits" /></label>
      <div className="ba-switch">
        <span><b>ABN-only workers</b><small>Only workers with a valid ABN can take your jobs.</small></span>
        <button className={`ax-sw${only ? " on" : ""}`} role="switch" aria-checked={only} aria-label="ABN-only workers" onClick={() => setOnly(!only)}><i /></button>
      </div>
      {(changed || !paid) && (
        <button className="btn primary block" disabled={busy || !name.trim()} onClick={save}>
          {busy ? "Saving…" : !a ? "Save and pay" : !paid ? "Save and pay" : "Save"}
        </button>
      )}
    </section>
  );
}

export function StaffList({ a, seats, onChanged }: { a: Account; seats: number; onChanged: () => Promise<void> | void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const left = seats - 1 - a.staff.length;
  const add = async () => {
    setBusy(true);
    try { await rpc("business_add_staff", { p_email: email }); setEmail(""); await onChanged(); toast("Staff member added"); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const remove = async (em: string) => {
    setGone(true);
    try { await rpc("business_remove_staff", { p_email: em }); setRemoving(null); await onChanged(); toast("Staff member removed"); }
    catch (e) { toast(errText(e), "err"); } finally { setGone(false); }
  };
  return (
    <section className="ba-sec">
      <h2 className="sh">Your staff</h2>
      <p className="ba-why">Your staff post jobs of any size and select workers. The plan covers {seats} people, including you.</p>
      <ul className="ba-staff">
        <li><span className="ba-av">{(a.owner_name ?? "Y").charAt(0)}</span><span><b>{a.owner_name ?? "You"}</b><small>Owner</small></span></li>
        {a.staff.map((s) => (
          <li key={s.email}>
            <span className="ba-av">{(s.name ?? s.email).charAt(0).toUpperCase()}</span>
            <span><b>{s.name ?? s.email}</b><small>{s.joined ? s.email : "They're not on Mahi Man yet. They'll be added when they sign up with this email."}</small></span>
            {removing === s.email
              ? <span className="ba-confirm"><button className="btn stone small" onClick={() => setRemoving(null)}>Keep</button><button className="btn danger small" disabled={gone} onClick={() => remove(s.email)}>{gone ? "Removing…" : "Remove"}</button></span>
              : <button className="ba-x" onClick={() => setRemoving(s.email)} aria-label={`Remove ${s.name ?? s.email}`}>{Icon.cross("var(--muted)")}</button>}
          </li>
        ))}
      </ul>
      {left > 0 ? (
        <div className="ba-add">
          <label className="field big"><span className="k">Staff member's email</span><input type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button className="btn primary" disabled={busy || !email.includes("@")} onClick={add}>{Icon.plus("#fff")}Add</button>
        </div>
      ) : <p className="ba-note">Your plan is full. Remove someone to add another person.</p>}
    </section>
  );
}

// The month's statement: every job your business booked, who did it and their ABN, with a download for the bookkeeper.
export function StatementView() {
  const list = months();
  const [month, setMonth] = useState(list[0]);
  const [pick, setPick] = useState(false);
  const [s, setS] = useState<Statement | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => { setS(null); setFailed(false); rpc<Statement | null>("business_statement", { p_month: month }).then((x) => setS(x ?? { business: null, abn: null, month, jobs: [] })).catch(() => setFailed(true)); }, [month, tries]);
  const total = (s?.jobs ?? []).reduce((t, j) => t + (j.cents ?? 0), 0);
  const download = () => {
    if (!s) return;
    const q = (v: string | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date", "Job", "Suburb", "Posted by", "Worker", "Worker ABN", "Price", "Paid by"].map(q).join(","),
      ...s.jobs.map((j) => [day(j.date), j.job, j.suburb, j.posted_by, j.worker, j.abn ? fmtAbn(j.abn) : "", (j.cents / 100).toFixed(2), j.paid_by === "bank" ? "Bank transfer" : j.paid_by === "cash" ? "Cash" : j.paid_by].map(q).join(","))];
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    const el = document.createElement("a"); el.href = url; el.download = `Mahi Man statement ${s.month}.csv`; el.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <section className="ba-sec">
      <h2 className="sh">Monthly statement</h2>
      <button className="field big sel" onClick={() => setPick(true)}><span className="k">Month</span><span className="v">{monthName(month)}</span></button>
      {!s ? <Loading failed={failed} onRetry={() => setTries((n) => n + 1)} /> : s.jobs.length === 0 ? <p className="ba-note">No jobs in {monthName(month)}.</p> : <>
        <ul className="ba-jobs">
          {s.jobs.map((j, i) => (
            <li key={i}>
              <span className="ba-d">{day(j.date)}</span>
              <span className="ba-j"><b>{j.job}</b><small>{j.worker ?? "Worker"}{j.abn ? `, ABN ${fmtAbn(j.abn)}` : ", no ABN"}. Posted by {j.posted_by}.</small></span>
              <b className="ba-c">{money(j.cents)}</b>
            </li>
          ))}
        </ul>
        <p className="ba-total"><span>{s.jobs.length} job{s.jobs.length === 1 ? "" : "s"}</span><b>{money(total)}</b></p>
        <button className="btn stone block" onClick={download}>{Icon.down("currentColor")}Download for your bookkeeper</button>
      </>}
      {pick && <SearchPicker title="Month" value={[month]} options={list.map((x) => ({ id: x, label: monthName(x) }))} onClose={() => setPick(false)} onChange={(v) => { setMonth(String(v[0])); setPick(false); }} />}
    </section>
  );
}
