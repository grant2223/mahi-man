import { useCallback, useEffect, useState } from "react";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { mediaUrls, rpc } from "../lib/supabase";
import { Empty, Icon } from "../ui/kit";
import { ln } from "../ui/ProfileV5";
import type { LeadContact } from "../worker/Trade";
import { Band, BizHero } from "./parts";

/* Leads (Grant, 16 Dec): a tradie pays for a lead and gets the customer's name, phone and address straight away. They
   call or text to arrange a visit and quote however they like. Up to 5 tradies can get each lead, and leads can't be
   refunded. The customer sees who has their job and that they'll be in touch. */

export interface LeadJob { id: string; title: string; details: string | null; customer: string; suburb: string | null; postcode: string | null; got_at: string; cents: number;
  status: string; asap: boolean; start_at: string | null; band: [number, number] | null; types: string[]; photos: string[]; won: boolean }

// Whether leads are switched on (Admin setting leads_on). Off, the app keeps the quote form. The dev sample data is always on.
let leadsCache: boolean | null = null;
export function useLeadMode() {
  const [on, setOn] = useState<boolean | null>(leadsCache);
  useEffect(() => {
    if (leadsCache != null) return;
    (async () => {
      if (import.meta.env.DEV && (await import("./demo")).demoOn) { leadsCache = true; setOn(true); return; }
      const r = await rpc<{ on: boolean }>("my_leads").catch(() => ({ on: false }));
      leadsCache = !!r.on; setOn(leadsCache);
    })();
  }, []);
  return on;
}

export function useMyLeads(on: boolean) {
  const [leads, setLeads] = useState<LeadJob[] | null>(null);
  const [pics, setPics] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    if (import.meta.env.DEV) {
      const d = await import("./demo");
      if (d.demoOn) { setLeads(d.demoLeads()); setPics(d.DEMO_COVERS); return; }
    }
    const x = await rpc<LeadJob[]>("my_lead_jobs").catch(() => null);
    if (!x) return;
    setLeads(x);
    const paths = x.map((j) => j.photos[0]).filter(Boolean);
    if (paths.length) mediaUrls(paths).then((u) => setPics((p) => ({ ...p, ...u })));
  }, []);
  useEffect(() => { if (on) load(); }, [on, load]);
  return { leads, pics, reload: load };
}

const PHONE = <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />;
const TEXT = <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>;
const MAP = <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>;
const MAIL = <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>;
const CHAT = <><path d="M4 5h16v11H9l-5 4z" /></>;

const dayWord = (iso: string) => {
  const d = new Date(iso), t = new Date();
  const y = new Date(t); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
};
// "today", "yesterday" or "Mon 14 Dec", to follow "Got".
const gotWord = (iso: string) => { const w = dayWord(iso); return /^(Today|Yesterday)$/.test(w) ? w.toLowerCase() : w.replace(",", ""); };
const whenText = (asap: boolean, at: string | null) => asap ? "As soon as possible" : at ? new Date(at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).replace(/:00/, "") : "Flexible";
const money = (c: number) => "$" + Math.round(c / 100).toLocaleString("en-AU");

// The Customers tab: everyone whose lead they've got, newest first.
export function CustomersTab({ leads, pics, onOpen }: { leads: LeadJob[] | null; pics: Record<string, string>; onOpen: (j: LeadJob) => void }) {
  const fresh = (leads ?? []).filter((j) => Date.now() - new Date(j.got_at).getTime() < 7 * 864e5).length;
  return <>
    <BizHero label="Customers" photo="/work/tiling.jpg" figure={`${leads?.length ?? 0} ${leads?.length === 1 ? "customer" : "customers"}`}
      line={leads?.length ? `${fresh} new this week. Call them to arrange a visit` : "Get a lead and their details show here"} />
    {leads && leads.length ? (
      <Band tone="em" title="Your leads" grow>
        <div className="tq">
          {leads.map((j) => (
            <button key={j.id} className="job-row tq-row cu-row" onClick={() => onOpen(j)}>
              <span className="pic" style={pics[j.photos[0]] ? { backgroundImage: `url("${pics[j.photos[0]]}")` } : undefined} />
              <span className="t">
                <b>{j.customer}</b>
                <span className="cu-job">{j.title}{j.suburb ? `, ${j.suburb}` : ""}</span>
                <span className={`tq-st ${j.won ? "won" : "wait"}`}>{j.won ? "Booked with you" : `Got ${gotWord(j.got_at)}`}</span>
              </span>
              {Icon.chevron("var(--faint)")}
            </button>
          ))}
        </div>
      </Band>
    ) : leads ? <Empty title="No customers yet" line="When you get a lead, their name, phone and address show here."><button className="btn primary" onClick={() => go("/leads", true)}>See leads</button></Empty> : null}
  </>;
}

// One customer, full screen: who they are, the ways to reach them, then the job they posted.
export function CustomerPage({ job, contact: given, pic, onBack }: { job: LeadJob; contact?: LeadContact | null; pic?: string; onBack: () => void }) {
  const [c, setC] = useState<LeadContact | null>(given ?? null);
  const me = useSession().session?.user.id;
  useEffect(() => {
    window.scrollTo(0, 0);
    if (given) return;
    (async () => {
      if (import.meta.env.DEV && job.id.startsWith("demo-")) { setC((await import("./demo")).demoContact(job.id)); return; }
      rpc<LeadContact>("lead_contact", { p_job: job.id }).then(setC).catch(() => {});
    })();
  }, [job.id, given]);
  const tel = c?.phone?.replace(/\s/g, "");
  const where = [c?.address, [c?.suburb ?? job.suburb, c?.postcode ?? job.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const acts: [string, React.ReactNode, string | undefined][] = [
    ["Call", PHONE, tel ? `tel:${tel}` : undefined],
    ["Text", TEXT, tel ? `sms:${tel}` : undefined],
    ["Directions", MAP, where ? `https://maps.apple.com/?daddr=${encodeURIComponent(where)}` : undefined],
    ["Email", MAIL, c?.email ? `mailto:${c.email}` : undefined],
  ];
  return (
    <div className="screen cu" role="dialog" aria-label={c?.name ?? job.customer}>
      <div className="screen-body" style={{ background: "var(--card)" }}>
        <div className="cu-top">
          <button className="back" onClick={onBack} aria-label="Back">{Icon.back("var(--ink)")}</button>
          <span className="cu-face">{(c?.name ?? job.customer).trim().charAt(0).toUpperCase()}</span>
          <h1>{c?.name ?? job.customer}</h1>
          <span className="cu-sub">{job.title}{job.suburb ? `, ${job.suburb}` : ""}</span>
          <div className="cu-acts">
            {acts.filter(([l, , h]) => h || l !== "Email").map(([label, icon, href]) => (
              <a key={label} className={href ? "" : "off"} href={href} target={label === "Directions" ? "_blank" : undefined} rel="noreferrer">{ln(icon, 26)}<span>{label}</span></a>
            ))}
          </div>
        </div>
        <section className="cu-sec">
          <h2>Contact</h2>
          <dl className="cu-dl">
            <div><dt>Phone</dt><dd>{c?.phone ?? "–"}</dd></div>
            <div><dt>Address</dt><dd>{where || "–"}</dd></div>
            {c?.email && <div><dt>Email</dt><dd>{c.email}</dd></div>}
          </dl>
          <p className="cu-tip">{ln(PHONE, 20)}Call {(c?.first ?? job.customer.split(" ")[0])} to arrange a visit, then send your quote your way.</p>
        </section>
        <section className="cu-sec">
          <h2>The job</h2>
          {pic && <span className="cu-pic" style={{ backgroundImage: `url("${pic}")` }} />}
          <dl className="cu-dl">
            {job.types.length > 0 && <div><dt>Job</dt><dd>{job.types.join(", ")}</dd></div>}
            {job.band && <div><dt>Customer's range</dt><dd>{money(job.band[0])} to {money(job.band[1])}</dd></div>}
            <div><dt>When</dt><dd>{whenText(job.asap, job.start_at)}</dd></div>
          </dl>
          {job.details && <p className="cu-d">{job.details}</p>}
          <button className="cu-msg" onClick={() => go(me && !job.id.startsWith("demo-") ? `/messages/${job.id}/${me}` : "/messages")}>{ln(CHAT, 22)}<span>Message in Mahi Man</span>{Icon.chevron("var(--faint)")}</button>
          <small className="cu-paid">Lead {c ? (c.cents ? `${money(c.cents)}, ` : "free on Premium, ") : ""}got {gotWord(job.got_at)}</small>
        </section>
      </div>
    </div>
  );
}
