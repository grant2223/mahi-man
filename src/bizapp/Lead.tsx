import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { mediaUrls, rpc, sb } from "../lib/supabase";
import { Empty, Icon, Logo } from "../ui/kit";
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

export function GotLead({ c, prem, km, onSee, onLeads, onPremium }: { c: LeadContact; title?: string; prem?: boolean; was?: number; km?: number | null; until?: string | null; biz?: string | null; onSee: () => void; onLeads: () => void; onPremium?: () => void }) {
  const [left, setLeft] = useState<number | null>(null);
  // Dev sample leads charge nothing, so the figure is what a real charge would leave.
  useEffect(() => { rpc<{ balance: number }>("my_trade_credit").then((x) => setLeft(x.balance - (c.job?.startsWith("demo-") ? c.cents : 0))).catch(() => {}); }, [c]);
  const pm = !!prem && !c.cents;
  const ph = c.phone ? phoneParts(c.phone) : null;
  const tel = c.phone?.replace(/[^\d+]/g, "");
  const where = [c.address, c.suburb].filter(Boolean).join(", ");
  const q = encodeURIComponent(where + (c.postcode ? ` ${c.postcode}` : ""));
  // Android opens Google Maps, iPhone opens Apple Maps.
  const dir = where ? (Capacitor.getPlatform() === "android" ? `https://www.google.com/maps/dir/?api=1&destination=${q}` : `https://maps.apple.com/?daddr=${q}`) : undefined;
  const place = [c.suburb, km != null && km >= 1 ? `${km} km away` : null].filter(Boolean).join(", ");
  const acts: [ReactNode, string, string | undefined][] = [
    [ln(PHONE, 26), "Call", tel ? `tel:${tel}` : undefined],
    [ln(TEXT, 26), "Text", tel ? `sms:${tel}` : undefined],
    [ln(MAIL, 26), "Email", c.email ? `mailto:${c.email}` : undefined],
    [ln(MAP, 26), "Directions", dir],
  ];
  return (
    <div className={`screen gl3${pm ? " gl3-pm" : ""}`} role="dialog" aria-label="You got the lead">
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
            </div>
          ) : <img className="gl3-mahi" src="/mascot.png" alt="" />}
        </div>
        <h1 className="gl3-h">{"You got the lead".split(" ").map((w, i) => <span key={i} style={{ animationDelay: `${0.55 + i * 0.09}s` }}>{w}</span>)}</h1>
        <div className="gl3-lead">
          <span className="gl3-ava">{initials(c.name)}</span>
          <b className="gl3-name">{c.name}</b>
          {ph && <span className="gl3-ph">{ph.flag && <i aria-hidden="true">{ph.flag}</i>}{ph.text}</span>}
          {place && <span className="gl3-pl">{place}</span>}
        </div>
        <div className="gl3-acts">
          {acts.map(([ic, label, href], i) => (
            <a key={label} className={`gl3-act${href ? "" : " off"}`} href={href} style={{ animationDelay: `${1.1 + i * 0.08}s` }} target={href?.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
              {ic}<span>{label}</span>
            </a>
          ))}
        </div>
        <div className="gl3-foot">
          <button className={`btn block gl3-call${pm ? " gold" : ""}`} onClick={onSee}><span>Open the lead</span></button>
          <button className="gl3-link" onClick={onLeads}>Back to leads</button>
          {!pm && <span className="gl3-paid">{`${money(c.cents)} paid${left != null && left >= 0 ? `, ${money(left)} credit left` : ""}`}
            {onPremium && <button onClick={onPremium}>Go Premium</button>}</span>}
        </div>
      </div>
    </div>
  );
}
