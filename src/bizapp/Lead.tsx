import { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { avatarUrl, mediaUrls, rpc, sb } from "../lib/supabase";
import { Empty, Icon, Logo } from "../ui/kit";
import { ln } from "../ui/ProfileV5";
import { LeadFacts, MediaStrip, WRENCH, initials, type LeadContact } from "../worker/Trade";
import { TabBar, type Tab } from "../ui/TabBar";
import { BizHero } from "./parts";

/* Leads (Grant, 16 Dec): a tradie pays for a lead and gets the customer's name, phone and address straight away. They
   call or text to arrange a visit and quote however they like. Up to 5 tradies can get each lead, and leads can't be
   refunded. The customer sees who has their job and that they'll be in touch. */

export interface LeadJob { id: string; title: string; details: string | null; customer: string; suburb: string | null; postcode: string | null; got_at: string; cents: number;
  status: string; asap: boolean; start_at: string | null; band: [number, number] | null; types: string[]; photos: string[]; won: boolean;
  customer_id?: string; customer_photo?: string | null }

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

export const PHONE = <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />;
export const TEXT = <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>;
export const MAP = <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>;
export const MAIL = <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M4 7l8 6 8-6" /></>;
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
// Customers (29 Dec, Grant: "segmented and show their profile or the job"): one block per customer, their face and name,
// then each of their jobs as a listing with the job's photo and where it's at. Booked with you first, then the rest.
export function CustomersTab({ leads, pics, onOpen }: { leads: LeadJob[] | null; pics: Record<string, string>; onOpen: (j: LeadJob) => void }) {
  const people = new Map<string, LeadJob[]>();
  for (const j of leads ?? []) { const k = j.customer_id ?? j.customer; people.set(k, [...(people.get(k) ?? []), j]); }
  const all = [...people.values()];
  const groups: [string, LeadJob[][]][] = [["Booked with you", all.filter((js) => js.some((j) => j.won))], ["Waiting to hear", all.filter((js) => !js.some((j) => j.won))]];
  const person = (js: LeadJob[]) => {
    const c = js[0], face = avatarUrl(c.customer_photo ?? null);
    const where = [...new Set(js.map((j) => j.suburb).filter(Boolean))].join(", ");
    return (
      <section key={c.customer_id ?? c.customer} className="cu2">
        <div className="cu2-who">
          {face ? <img className="cu2-face" src={face} alt="" /> : <span className="cu2-face none">{initials(c.customer)}</span>}
          <span><b>{c.customer}</b><small>{js.length} job{js.length === 1 ? "" : "s"}{where ? `, ${where}` : ""}</small></span>
        </div>
        <div className="cu2-jobs">
          {js.map((j) => (
            <button key={j.id} className="jl2-job" onClick={() => onOpen(j)}>
              {pics[j.photos[0]] ? <span className="jl2-pic" style={{ backgroundImage: `url("${pics[j.photos[0]]}")` }} /> : <span className="jl2-pic none"><img src="/mascot.png" alt="" /></span>}
              <span className="jl2-top"><b>{j.title}</b></span>
              <span className="jl2-sub"><strong className={j.won ? "cu2-won" : "cu2-wait"}>{j.won ? "Booked with you" : "Lead"}</strong>Got {gotWord(j.got_at)}</span>
            </button>
          ))}
        </div>
      </section>
    );
  };
  return <>
    <BizHero label="Customers" />
    {leads && leads.length ? (
      <div className="cu2-list">
        {groups.filter(([, g]) => g.length).map(([name, g]) => (
          <div key={name} className="cu2-seg">
            <h2 className="cu2-h">{name}</h2>
            {g.map(person)}
          </div>
        ))}
      </div>
    ) : leads ? <Empty title="No customers yet" line="Leads you get show here."><button className="btn primary mm-empty-go" onClick={() => go("/leads", true)}>See leads</button></Empty> : null}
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
    ["Directions", MAP, where ? (Capacitor.getPlatform() === "android" ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}` : `https://maps.apple.com/?daddr=${encodeURIComponent(where)}`) : undefined],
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
            {avatarUrl(c?.photo) ? <img className="hp-av hp-pic" src={avatarUrl(c?.photo) ?? ""} alt="" /> : <span className="hp-av">{initials(name)}</span>}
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
          <div className="of3-vbar"><button className="of3-close" onClick={() => setView(null)} aria-label="Close">{Icon.x("#fff", 22)}<span>Close</span></button></div>
          <div className="of3-stage">{media[view].kind === "video" ? <video src={media[view].url} controls autoPlay playsInline /> : <img src={media[view].url} alt="" />}</div>
          {media.length > 1 && <div className="of3-dots">{media.map((m, k) => <button key={k} className={k === view ? "on" : ""} onClick={() => setView(k)} aria-label={`${m.kind === "video" ? "Video" : "Photo"} ${k + 1}`} />)}</div>}
        </div>
      )}
    </div>
  );
}

// Straight after Get the lead: what it cost, what credit is left, then on to the customer's details.
// Any mobile, any country: Australian numbers the way Australians write them, every other country in full with its flag,
// so a New Zealand or overseas number is never mangled into an Australian one.
const DIAL: [string, string, (n: string) => string][] = [
  ["+61", "AU", (n) => /^4\d{8}$/.test(n) ? `0${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : n.length === 9 ? `(0${n[0]}) ${n.slice(1, 5)} ${n.slice(5)}` : `0${n}`],
  ["+64", "NZ", (n) => `+64 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`],
  ["+44", "GB", (n) => `+44 ${n.slice(0, 4)} ${n.slice(4)}`],
  ["+1", "US", (n) => `+1 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`],
];
const flagOf = (cc: string) => String.fromCodePoint(...[...cc].map((ch) => 127397 + ch.charCodeAt(0)));
export function phoneParts(raw: string): { text: string; flag: string | null } {
  let d = raw.replace(/[^\d+]/g, "");
  if (/^04\d{8}$/.test(d)) d = "+61" + d.slice(1);
  for (const [code, cc, fmt] of DIAL) if (d.startsWith(code)) return { text: fmt(d.slice(code.length)).trim(), flag: cc === "AU" ? null : flagOf(cc) };
  return { text: d.startsWith("+") ? d.replace(/^(\+\d{2,3})(\d+)$/, (_, c, r) => `${c} ${r.replace(/(\d{3})(?=\d)/g, "$1 ")}`) : d, flag: null };
}

// You got the lead (17 Dec, v11). Standard: Mahi Man slides in on a turning sunburst while confetti fires from both corners.
// Premium: their Premium member card (the approved member card) rises and settles in gold light. Then the lead itself:
// who they are and how to reach them, each line a tap (call, email, directions). No job title, no price talk on Premium.
const CONF = ["#101828", "#ffffff", "#0d8a5f", "#eef7a8", "#7c8f12"];
const GOLD = ["#fde68a", "#f5c518", "#d9a520", "#ffffff", "#b8860b"];
export function Cannons({ gold, pal }: { gold?: boolean; pal?: string[] }) {
  const [bits] = useState(() => Array.from({ length: 64 }, (_, i) => {
    const left = i % 2 === 0, a = (left ? -62 : -118) + (Math.random() * 34 - 17), v = 380 + Math.random() * 260;
    const rad = (a * Math.PI) / 180;
    return { left, x: Math.cos(rad) * v, y: Math.sin(rad) * v, r: Math.random() * 900 - 450, c: (pal ?? (gold ? GOLD : CONF))[i % 5], w: 6 + Math.random() * 7, h: Math.random() > 0.5 ? 14 : 7, dl: 0.35 + Math.random() * 0.25 };
  }));
  return <div className="gc" aria-hidden="true">{bits.map((b, i) => <i key={i} className={b.left ? "l" : "r"} style={{ background: b.c, width: b.w, height: b.h, animationDelay: `${b.dl}s`,
    ["--x" as string]: `${b.x}px`, ["--y" as string]: `${b.y}px`, ["--r" as string]: `${b.r}deg` }} />)}</div>;
}

export function GotLead({ c, prem, free, km, onSee, onLeads, onPremium }: { c: LeadContact; title?: string; prem?: boolean; free?: boolean; was?: number; km?: number | null; until?: string | null; biz?: string | null; onSee: () => void; onLeads: () => void; onPremium?: () => void }) {
  const [left, setLeft] = useState<number | null>(null);
  // Dev sample leads charge nothing, so the figure is what a real charge would leave.
  useEffect(() => { rpc<{ balance: number }>("my_trade_credit").then((x) => setLeft(x.balance - (c.job?.startsWith("demo-") ? c.cents : 0))).catch(() => {}); }, [c]);
  const pm = !!prem && !c.cents;
  const ph = c.phone ? phoneParts(c.phone) : null;
  const face = avatarUrl(c.photo);
  const place = [c.suburb, km != null && km >= 1 ? `${km} km away` : null].filter(Boolean).join(", ");
  return (
    <div className={`screen gl3 gl3-lead3${pm ? " gl3-pm" : ""}`} role="dialog" aria-label="You got the lead">
      <span className="gl3-rays" aria-hidden="true" />
      <Cannons gold={pm} />
      <div className="screen-body gl3-body">
        <div className="gl3-hero">
          {pm ? (
            // Premium: the Mahi Man mark itself, in gold light, with the word Premium under the lockup.
            <div className="gl3-mark">
              <span className="gl3-ring" aria-hidden="true" /><span className="gl3-ring r2" aria-hidden="true" />
              <Logo w={112} />
              <span className="gl3-lock">Mahi Man</span>
              <span className="gl3-tier">PREMIUM</span>
              {free && <span className="gl3-free">Free until your first job</span>}
            </div>
          ) : <img className="gl3-mahi" src="/mascot.png" alt="" />}
        </div>
        <h1 className="gl3-h">{"You got the lead".split(" ").map((w, i) => <span key={i} style={{ animationDelay: `${0.55 + i * 0.09}s` }}>{w}</span>)}</h1>
        <div className="gl3-lead">
          {face ? <img className="gl3-ava gl3-pic" src={face} alt="" /> : <span className="gl3-ava">{initials(c.name)}</span>}
          <b className="gl3-name">{c.name}</b>
          {ph && <span className="gl3-ph">{ph.flag && <i aria-hidden="true">{ph.flag}</i>}{ph.text}</span>}
          {place && <span className="gl3-pl">{place}</span>}
        </div>
        {/* What the lead cost, on its own (like Confirmed price on You got the job). Call, Text and Directions are on the lead itself. */}
        {!pm && <div className="gl3-price"><small>Lead cost</small><b>{c.cents ? money(c.cents) : "Free"}</b>{!!c.cents && left != null && left >= 0 && <span>{money(left)} credit left</span>}</div>}
        <div className="gl3-foot">
          <button className={`btn block gl3-call${pm ? " gold" : ""}`} onClick={onSee}><span>Open the lead</span></button>
          <button className="gl3-link" onClick={onLeads}>Back to leads</button>
          {!pm && onPremium && <span className="gl3-paid"><button onClick={onPremium}>Go Premium</button></span>}
        </div>
      </div>
    </div>
  );
}
