import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { money } from "../lib/format";
import { go } from "../lib/router";
import { Icon, Logo } from "./kit";
import { LdLinks, SiteFooter, useSiteFees } from "./Landing";
import { leadLine, leadRange, useLeads, type Leads } from "../lib/leads";
import { AppsSection, BIZ_SHOTS } from "./AppFrames";
import { Look1, Look2, lookOpt } from "./TradiesLooks";

/* mahiman.app/tradies: one job, get businesses and tradespeople to download Mahi Man and finish a business profile.
   Every price and number comes from the live settings. */

// Like the business page: on a computer, set up the business in the console (Get work); on a phone, get the app.
const onPhone = !Capacitor.isNativePlatform() && /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
const SETUP = onPhone ? "/get?utm_source=web&utm_campaign=tradies" : "/console?k=work";
const SETUP_LABEL = onPhone ? "Get the app" : "Set up your business";
const TRADES: [string, string][] = [
  ["Electrical", "electrical"], ["Plumbing", "plumbing"], ["Carpentry", "carpentry"],
  ["Concreting", "concreting"], ["Roofing", "roofing"], ["Landscaping", "landscaping"],
];
const MORE = "We also want air conditioning, painting, tiling, fencing, cleaning, mobile mechanic, appliance repair and locksmith businesses, and more.";

type T = ReturnType<typeof useSiteFees>;
const cents2 = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const fee = (price: number, t: T) => Math.min(t.wmax, Math.round((price * t.wpct) / 100));
const rule = (t: T) => `${t.wpct}%, up to ${money(t.wmax)}`;

const setup = (e: React.MouseEvent) => { e.preventDefault(); if (onPhone) location.href = SETUP; else go(SETUP); };
const SetupBtn = () => <a className="btn lime" href={SETUP} onClick={setup}>{SETUP_LABEL} {Icon.arrow("var(--ink)")}</a>;

export function TradiesPage() {
  const t = useSiteFees();
  const l = useLeads();
  return (
    <div className={`ld td${lookOpt() ? " tvon" : ""}`}>
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>
      <Hero />
      <AppsSection title="Get work on your desk and your phone" line="See every new job in your trade and area, in the console or the Mahi Man for Business app. Get the lead, then call the customer and quote your way."
        shots={BIZ_SHOTS} lime desk={["/apps/biz-console-home.jpg", "The Mahi Man for Business console: new leads, leads this month and this month's bill"]} cta={<SetupBtn />} />
      {/* How it works, the trades we need, then the money. MOCK: ?look=1 or 2 shows the redesigned lower half. */}
      {lookOpt() ? <>
        <div className="td-flow"><Steps /></div>
        {lookOpt() === 1 ? <Look1 t={t} l={l} Setup={SetupBtn} /> : <Look2 t={t} l={l} Setup={SetupBtn} />}
      </> : <>
      <div className="td-flow">
        <Steps />
        <Trades />
        <Plans t={t} l={l} />
      </div>
      <div className="td-flow">
        <Need />
        <Faq t={t} l={l} />
      </div></>}
      <Final />
      <SiteFooter />
    </div>
  );
}

// The same hero as the business page: a full-width photo of the work, changing every 2.5 seconds, the trade named on it.
function Hero() {
  const [slide, setSlide] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => { if (hold) return; const t = setInterval(() => setSlide((x) => (x + 1) % TRADES.length), 2500); return () => clearInterval(t); }, [hold]);
  const pick = (k: number) => { setSlide(k); setHold(true); window.setTimeout(() => setHold(false), 6000); };
  return (
    <section className="bz-hero3" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      {TRADES.map(([label, f], k) => <img key={f} className={k === slide ? "on" : ""} src={`/tradies/${f}.jpg`} alt={label} loading={k < 2 ? "eager" : "lazy"} />)}
      <div className="bz-hero3-in ld-wrap">
        <h1>Job alerts for your trade</h1>
        <p className="bz-use" key={slide}>{TRADES[slide][0]}</p>
        <SetupBtn />
        <div className="bz-dots">{TRADES.map(([label], k) => <button key={label} className={k === slide ? "on" : ""} onClick={() => pick(k)} aria-label={label} />)}</div>
      </div>
    </section>
  );
}

function Trades() {
  return (
    <section className="td-sec">
      <div className="ld-wrap">
        <h2>Businesses wanted</h2>
        <div className="td-strip">
          {TRADES.map(([label, f]) => (
            <figure key={f} className="td-trade"><img src={`/tradies/${f}.jpg`} alt={label} loading="lazy" /><figcaption>{label}</figcaption></figure>
          ))}
        </div>
        <p className="td-more">{MORE}</p>
      </div>
    </section>
  );
}

function Steps() {
  const s: [string, string][] = [["Alert", "Receive a job alert"], ["Quote", "Send your quote"], ["Work", "Complete the job"]];
  return (
    <section className="td-sec">
      <div className="ld-wrap">
        <h2>How it works</h2>
        <div className="td-arrows down">
          {s.map(([b, l], i) => <div key={b} className={`td-arrow a${i}`}><b>{b}</b><span>{l}</span></div>)}
        </div>
      </div>
    </section>
  );
}

function Plans({ t, l }: { t: T; l: Leads | null }) {
  const lo = !!l?.on;
  const rows: [string, React.ReactNode, React.ReactNode][] = lo ? [
    ["Job alerts", <b className="em">Instant</b>, <b className="gd">Instant</b>],
    ["Each lead", leadRange(l!.tiers), <b className="gd">Free</b>],
    ["Jobs of $2,000 and up", "No", <b className="gd">Yes</b>],
    ["Billed", "Per lead, from your credit", "Yearly"],
  ] : [
    ["Job alerts", <b className="em">Instant</b>, <b className="gd">Instant</b>],
    ["Mahi Man takes", rule(t), <b className="gd">0%</b>],
    [`On a ${money(150000)} job`, money(fee(150000, t)), "$0"],
    ["Billed", "Per job", "Yearly"],
  ];
  return (
    <section className="td-sec">
      <div className="ld-wrap">
        <h2>How you pay</h2>
        <div className="td-plans">
          <div className="td-ph"><span /></div>
          <div className="td-ph"><span>{lo ? "Pay per lead" : "Pay per job"}</span><b>$0</b><small>to join</small></div>
          <div className="td-ph on"><span>Premium</span><b>{money(t.pyear)}</b><small>a year</small></div>
          {rows.map(([k, a, c], i) => (
            <div key={k} className={`td-pr${i % 2 ? "" : " z"}`}>
              <span className="k">{k}</span><span>{a}</span><span className="on">{c}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Need() {
  const items: [string, string][] = [
    ["ABN", "Your Australian Business Number"],
    ["Public liability insurance", "A current certificate of currency"],
    ["A trade licence, if the law requires one", "In Queensland, a QBCC licence for building work over $3,300"],
  ];
  return (
    <section className="td-sec">
      <div className="ld-wrap">
        <h2>What you need</h2>
        <div className="td-need">
          {items.map(([b, s]) => <div key={b}>{Icon.tick("var(--emerald)", 26)}<span><b>{b}</b><span>{s}</span></span></div>)}
        </div>
      </div>
    </section>
  );
}

// Every answer is how the platform works (the terms say the same). Numbers come from the live settings.
function Faq({ t, l }: { t: T; l: Leads | null }) {
  const lo = !!l?.on;
  const groups: [string, (false | [string, string])[]][] = [
    ["Joining", [
      ["Who can join as a business?", "Sole traders and companies with an ABN and public liability insurance can join. Work that always needs a licence, like electrical, plumbing, gas, air conditioning or locksmithing, also needs that licence."],
      ["How do I sign up?", "Tap Set up your business on a computer and sign in with your email. Then add whether you're a sole trader or a company, your business details, your trades and where you work, and your licences and insurance. You can also do it in the Mahi Man app, under Register as a tradie on your Profile. We check your ABN, insurance and any licence by hand before you can quote. Then see jobs and send quotes from the console or the app."],
      ["What does it cost to join?", "It costs nothing. Joining, job alerts and quoting are all free."],
      ["What kind of work comes through?", "The work is done at the customer's place. It includes electrical, plumbing, gas, carpentry, concreting, roofing, landscaping, painting, tiling, fencing, decking, air conditioning, bond and carpet cleaning, pressure washing, window cleaning, mobile mechanic work, appliance repairs and locksmithing. You always go to the customer."],
      ["Can I still do normal jobs?", "Yes. Lawn mowing, yard tidy-ups, moving help and similar work stay as normal jobs at the customer's price, and your account can take them too."],
    ]],
    ["Jobs and quotes", [
      ["How do job alerts work?", "Every business available nearby gets an alert the moment a job is posted. Everyone gets it at the same time, so nobody gets a head start."],
      ["How do I quote?", "Send a fixed price and say when you can come. Add a note if you need to."],
      ["How long does my quote stay open?", `Your quote stays open for ${t.tquiet} hours, unless the customer selects someone before then.`],
      ["What happens when I'm selected?", "Your quote becomes the job's fixed price. You do the job, and the customer pays you."],
    ]],
    ["Money", [
      ["How do I get paid?", "The customer pays you directly, by bank transfer or cash, when the job's done. Mahi Man never holds your money."],
      lo ? ["What does a lead cost?", `You see every job in your trades for free. To get the customer's details and quote, you pay for the lead: ${leadLine(l!.tiers)}. Top up your credit by bank transfer and each lead comes off it. Jobs of $2,000 or more are for Premium members. Mahi Man takes nothing from the job itself.`] :
      ["What does Mahi Man take?", `Mahi Man takes ${t.wpct}% of the agreed price, never more than ${money(t.wmax)} a job. We invoice you when a customer selects you. On a $170 job, the fee is ${cents2(fee(17000, t))}. Quotes that aren't selected cost nothing. You have 7 days to pay.`],
      !lo && ["What if I don't pay?", `If you owe ${money(t.block)} or more, you can't take new jobs or send quotes until it's paid. You can pay it in the app.`],
      ["How much is Premium?", lo ? `Premium costs ${money(t.pyear)} a year. Every lead is free, and jobs of $2,000 or more are Premium only.` : `Premium costs ${money(t.pyear)} a year, and you keep 100% of every job.`],
      ["How do I pay for Premium?", "You pay by bank transfer for now. Premium starts once your first payment arrives."],
      ["Can I cancel Premium?", `Yes, you can cancel at any time. There's no contract. Premium runs until the end of the period you've paid for. If a renewal isn't paid within 7 days, you go back to paying per ${lo ? "lead" : "job"}.`],
    ]],
  ];
  return (
    <section className="td-sec">
      <div className="ld-wrap">
        <h2>Common questions</h2>
        <div className="td-faq">
          {groups.map(([g, items]) => (
            <div key={g} className="td-faq-g">
              <h3 className="sh">{g}</h3>
              {items.filter((x): x is [string, string] => !!x).map(([q, a]) => <details key={q} className="td-q"><summary>{q}{Icon.down("var(--emerald)")}</summary><p>{a}</p></details>)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Final() {
  return (
    <section className="td-final">
      <div className="ld-wrap td-final-in">
        <img src="/mascot.png" alt="Mahi Man" />
        <div>
          <h2>Get your first job alert</h2>
          <SetupBtn />
        </div>
      </div>
    </section>
  );
}
