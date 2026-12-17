import { useCallback, useEffect, useState } from "react";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { mediaUrls, rpc, sb } from "../lib/supabase";
import { Empty, Icon } from "../ui/kit";
import { ln } from "../ui/ProfileV5";
import { LeadFacts, MediaStrip, WRENCH, initials, type LeadContact } from "../worker/Trade";
import { TabBar, type Tab } from "../ui/TabBar";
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
// "+61491570156" reads as "0491 570 156" in Australia; other countries keep their + number.
const showPhone = (p: string) => { const d = p.replace(/\s/g, ""); const m = d.match(/^(?:\+61|0)(4\d{2})(\d{3})(\d{3})$/); return m ? `0${m[1]} ${m[2]} ${m[3]}` : d; };
const money = (c: number) => "$" + Math.round(c / 100).toLocaleString("en-AU");

// The Customers tab: everyone whose lead they've got, newest first.
export function CustomersTab({ leads, pics, onOpen }: { leads: LeadJob[] | null; pics: Record<string, string>; onOpen: (j: LeadJob) => void }) {
  return <>
    <BizHero label="Customers" />
    {leads && leads.length ? (
      <Band tone="em" grow>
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
    ) : leads ? <Empty title="No customers yet" line="Leads you get show here."><button className="btn primary" onClick={() => go("/leads", true)}>See leads</button></Empty> : null}
  </>;
}

// One customer, full screen: who they are, the ways to reach them, then the job they posted.
export function CustomerPage({ job, contact: given, pic, onBack, tab }: { job: LeadJob; contact?: LeadContact | null; pic?: string; onBack: () => void; tab?: Tab }) {
  const [c, setC] = useState<LeadContact | null>(given ?? null);
  // Every photo and video the customer added, tap one for full screen (the top photo opens the first).
  const [media, setMedia] = useState<{ kind: string; url: string }[]>(pic ? [{ kind: "photo", url: pic }] : []);
  const [view, setView] = useState<number | null>(null);
  useEffect(() => {
    if (job.id.startsWith("demo-")) { if (pic) setMedia([pic, "/hero/plumbing.jpg", "/work/tiling.jpg"].map((url) => ({ kind: "photo", url }))); return; }
    sb.from("job_media").select("path,kind,sort").eq("job_id", job.id).in("kind", ["photo", "video"]).order("sort").then(async ({ data }) => {
      const rows = (data ?? []) as { path: string; kind: string }[];
      if (!rows.length) return;
      const urls = await mediaUrls(rows.map((r) => r.path));
      const all = rows.filter((r) => urls[r.path]).map((r) => ({ kind: r.kind, url: urls[r.path] }));
      if (all.length) setMedia(all.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "photo" ? -1 : 1)));
    });
  }, [job.id, pic]);
  const top = media.find((m) => m.kind === "photo")?.url ?? pic;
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
  const first = (c?.first ?? job.customer.split(" ")[0]);
  const msg = me && !job.id.startsWith("demo-") ? `/messages/${job.id}/${me}` : "/messages";
  // One row of ways to reach them; Email only when they gave one.
  const acts: [string, React.ReactNode, string | undefined, (() => void)?][] = [
    ["Call", PHONE, tel ? `tel:${tel}` : undefined],
    ["Text", TEXT, tel ? `sms:${tel}` : undefined],
    ["Directions", MAP, where ? `https://maps.apple.com/?daddr=${encodeURIComponent(where)}` : undefined],
    ["Message", CHAT, "#", () => go(msg)],
  ];
  const paid = c ? (c.cents ? money(c.cents) : "free") : null;
  const name = c?.name ?? job.customer;
  // Laid out like the lead itself (hipages style): who, the job, one lime Call button, then a section per fact.
  return (
    <div className="screen cu cu3" role="dialog" aria-label={name}>
      <div className="screen-body" style={{ background: "#fff" }}>
        <div className={`cu2-pic${top ? "" : " none"}`} style={top ? { backgroundImage: `url("${top}")` } : undefined}>
          {top && <button className="cu2-open" onClick={() => setView(Math.max(0, media.findIndex((m) => m.url === top)))} aria-label="See the photos full screen" />}
          <button className="back fq-back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button>
        </div>
        <div className="hp hp2">
          <div className="hp-who">
            <span className="hp-av">{initials(name)}</span>
            <span className="hp-wn"><b>{name}</b><small>Lead got {gotWord(job.got_at)}{paid ? `, ${paid}` : ""}</small></span>
          </div>
          <h1 className="hp-t">{job.title}</h1>
          <div className="hp-meta">
            {job.suburb && <span>{Icon.pin("#101828")}{job.suburb}</span>}
            {job.types.length > 0 && <span>{WRENCH}{job.types.join(", ")}</span>}
          </div>
          <div className="cu3-go">
            <a className={`btn primary hp-go block${tel ? "" : " off"}`} href={tel ? `tel:${tel}` : undefined}>{ln(PHONE, 20)}Call {first}</a>
            <div className="cu3-more">
              {acts.slice(1).map(([label, icon, href, on]) => (
                <a key={label} className={`btn stone small${href ? "" : " off"}`} href={href} target={label === "Directions" ? "_blank" : undefined} rel="noreferrer"
                  onClick={on ? (e) => { e.preventDefault(); on(); } : undefined}>{ln(icon, 18)}{label}</a>
              ))}
            </div>
          </div>
          <section className="hp-s"><h3>Contact details</h3>
            <p className="hp-ok">{ln(PHONE, 18)}{c?.phone ? showPhone(c.phone) : "–"}</p>
            <p className="hp-ok">{Icon.pin("#101828")}{where || "–"}</p>
            {c?.email && <p className="hp-ok">{ln(TEXT, 18)}{c.email}</p>}
          </section>
          <div style={{ marginTop: 24 }}><LeadFacts when={whenText(job.asap, job.start_at)} band={job.band ? `${money(job.band[0])} to ${money(job.band[1])}` : null} /></div>
          {job.details && <section className="hp-sec"><h3>About the job</h3><p>{job.details}</p></section>}
          {media.length > 0 && <MediaStrip media={media} onView={setView} />}
        </div>
        {tab && <TabBar on={tab} />}
      </div>
      {view != null && media[view] && (
        <div className="of3-view" role="dialog" aria-label="Photos and videos">
          <button className="of3-icon" onClick={() => setView(null)} aria-label="Close">{Icon.x("#fff")}</button>
          {media[view].kind === "video" ? <video src={media[view].url} controls autoPlay playsInline /> : <img src={media[view].url} alt="" />}
          {media.length > 1 && <div className="of3-dots">{media.map((m, k) => <button key={k} className={k === view ? "on" : ""} onClick={() => setView(k)} aria-label={`${m.kind === "video" ? "Video" : "Photo"} ${k + 1}`} />)}</div>}
        </div>
      )}
    </div>
  );
}

// Straight after Get the lead: what it cost, what credit is left, then on to the customer's details.
export function GotLead({ c, title, prem, onSee, onLeads }: { c: LeadContact; title: string; prem?: boolean; onSee: () => void; onLeads: () => void }) {
  const [left, setLeft] = useState<number | null>(null);
  // Dev sample leads charge nothing, so the figure is what a real charge would leave.
  useEffect(() => { rpc<{ balance: number }>("my_trade_credit").then((x) => setLeft(x.balance - (c.job?.startsWith("demo-") ? c.cents : 0))).catch(() => {}); }, [c]);
  const first = c.first ?? c.name.split(" ")[0];
  return (
    <div className="screen gl" role="dialog" aria-label="You got the lead">
      <div className="screen-body gl-body">
        <span className="gl-tick" aria-hidden="true"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#101828" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        <h1>You got the lead</h1>
        <p className="gl-job">{c.name}, {title}</p>
        <div className="gl-sum">
          <div><small>Paid</small><b>{c.cents ? money(c.cents) : "Free"}</b></div>
          {prem && !c.cents ? <div><small>Your plan</small><b>Premium</b></div> : <div><small>Credit left</small><b>{left == null ? "–" : money(left)}</b></div>}
        </div>
        <div className="gl-foot">
          <button className="btn primary hp-go block" onClick={onSee}>See {first}'s details</button>
          <button className="btn stone block" onClick={onLeads}>Back to leads</button>
        </div>
      </div>
    </div>
  );
}
