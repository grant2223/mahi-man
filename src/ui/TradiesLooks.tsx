import { useState } from "react";
import { money } from "../lib/format";
import { leadLine, leadRange, type Leads } from "../lib/leads";
import { Icon } from "./kit";
import type { useSiteFees } from "./Landing";
import { Phone, BIZ_SHOTS } from "./AppFrames";

/* mahiman.app/tradies, the lower half redone to BRAND.md (16 Dec, Grant: "bad fonts, bad layouts, and empty text on
   white space"). MOCK: two looks, picked with ?look=1 or ?look=2. Every price comes from the live settings. */

export type T = ReturnType<typeof useSiteFees>;
export const cents2 = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const fee = (price: number, t: T) => Math.min(t.wmax, Math.round((price * t.wpct) / 100));
export const rule = (t: T) => `${t.wpct}%, up to ${money(t.wmax)}`;

export const TRADES: [string, string][] = [
  ["Electrical", "electrical"], ["Plumbing", "plumbing"], ["Carpentry", "carpentry"],
  ["Concreting", "concreting"], ["Roofing", "roofing"], ["Landscaping", "landscaping"],
];
export const MORE_TRADES = ["Air conditioning", "Painting", "Tiling", "Fencing", "Cleaning", "Mobile mechanic", "Appliance repair", "Locksmith"];

export const lookOpt = (): 0 | 1 | 2 => { const v = new URLSearchParams(location.search).get("look"); return v === "1" ? 1 : v === "2" ? 2 : 0; };

// The two ways to pay, as lists of what you get. [label, value, strong]
type Plan = { name: string; price: string; per: string; items: [string, string][] };
export function plans(t: T, l: Leads | null): [Plan, Plan] {
  const lo = !!l?.on;
  return lo ? [
    { name: "Pay per lead", price: "$0", per: "to join", items: [["Job alerts", "Instant"], ["See every job", "Free"], ["Each lead", leadRange(l!.tiers)], ["Jobs of $2,000 and up", "Premium only"], ["Billed", "Per lead, from your credit"]] },
    { name: "Premium", price: money(t.pyear), per: "a year", items: [["Job alerts", "Instant"], ["See every job", "Free"], ["Each lead", "Free"], ["Jobs of $2,000 and up", "Yes"], ["Billed", "Yearly"]] },
  ] : [
    { name: "Pay per job", price: "$0", per: "to join", items: [["Job alerts", "Instant"], ["Mahi Man takes", rule(t)], [`On a ${money(150000)} job`, money(fee(150000, t))], ["Billed", "Per job"]] },
    { name: "Premium", price: money(t.pyear), per: "a year", items: [["Job alerts", "Instant"], ["Mahi Man takes", "0%"], [`On a ${money(150000)} job`, "$0"], ["Billed", "Yearly"]] },
  ];
}

export const NEED: [string, string, (c: string) => React.ReactNode][] = [
  ["ABN", "Your Australian Business Number", (c) => Icon.doc(c, 28)],
  ["Public liability insurance", "A current certificate of currency", (c) => Icon.shieldTick(c, 28)],
  ["A trade licence, if the law requires one", "In Queensland, a QBCC licence for building work over $3,300", (c) => Icon.idcard(c)],
];

// Every answer is how the platform works (the terms say the same). Numbers come from the live settings.
export function faqGroups(t: T, l: Leads | null): [string, [string, string][]][] {
  const lo = !!l?.on;
  const g: [string, (false | [string, string])[]][] = [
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
  return g.map(([k, items]) => [k, items.filter((x): x is [string, string] => !!x)]);
}

const Head = ({ k, title, line }: { k?: string; title: string; line?: string }) => (
  <div className="tv-head">{k && <small>{k}</small>}<h2>{title}</h2>{line && <p>{line}</p>}</div>
);
const Q = ({ q, a }: { q: string; a: string }) => <details className="tv-q"><summary><span>{q}</span>{Icon.down("var(--emerald)")}</summary><p>{a}</p></details>;

/* ---------- Look 1: designed cards on a soft canvas (console style) ---------- */

export function Look1({ t, l, Setup }: { t: T; l: Leads | null; Setup: () => React.ReactElement }) {
  const [p1, p2] = plans(t, l);
  const groups = faqGroups(t, l);
  const [tab, setTab] = useState(0);
  return (
    <div className="tv tv1">
      <section className="ld-wrap tv-sec">
        <Head k="Trades" title="The trades we need" />
        <div className="tv1-trades">
          {TRADES.map(([label, f]) => <figure key={f}><img src={`/tradies/${f}.jpg`} alt={label} loading="lazy" /><figcaption>{label}</figcaption></figure>)}
        </div>
        <div className="tv-card tv1-more">
          <b>We also want</b>
          <ul>{MORE_TRADES.map((m) => <li key={m}>{Icon.tick("var(--emerald)", 20)}{m}</li>)}<li>{Icon.tick("var(--emerald)", 20)}And more</li></ul>
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <Head k="Pricing" title="How you pay" line="Joining is free. Pick the way that suits how much work you want." />
        <div className="tv1-plans">
          {[p1, p2].map((p, i) => (
            <div key={p.name} className={`tv-card tv1-plan${i ? " on" : ""}`}>
              <span className="tv1-pn">{p.name}</span>
              <div className="tv1-pp"><b>{p.price}</b><span>{p.per}</span></div>
              <ul>{p.items.map(([k, v]) => <li key={k}><span>{k}</span><b>{v}</b></li>)}</ul>
              <Setup />
            </div>
          ))}
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <div className="tv-card tv1-need">
          <img src="/hero/electrical.jpg" alt="An electrician at work" loading="lazy" />
          <div>
            <Head k="Joining" title="What you need" line="We check each one by hand before you can quote." />
            <ul>{NEED.map(([b, s, ic]) => <li key={b}>{ic("var(--emerald)")}<span><b>{b}</b><span>{s}</span></span></li>)}</ul>
          </div>
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <Head k="Help" title="Common questions" />
        <div className="tv1-faq">
          <div className="tv-card tv1-faq-main">
            <div className="tv-tabs">{groups.map(([g], i) => <button key={g} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>{g}</button>)}</div>
            {groups[tab][1].map(([q, a]) => <Q key={q} q={q} a={a} />)}
          </div>
          <div className="tv-card tv1-ask">
            <img src="/mascot.png" alt="" />
            <b>Still have a question?</b>
            <span>Email us and we'll answer.</span>
            <a className="btn primary" href="mailto:hello@mahiman.app?subject=Mahi%20Man%20for%20tradies">{Icon.mail("#fff")} Email us</a>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ---------- Look 2: white page, one dark money band with the app, facts across ---------- */

export function Look2({ t, l, Setup }: { t: T; l: Leads | null; Setup: () => React.ReactElement }) {
  const [p1, p2] = plans(t, l);
  const groups = faqGroups(t, l);
  return (
    <div className="tv tv2">
      <section className="ld-wrap tv-sec">
        <Head k="Trades" title="The trades we need" />
        <div className="tv2-trades">
          {TRADES.map(([label, f]) => <figure key={f}><img src={`/tradies/${f}.jpg`} alt={label} loading="lazy" /><figcaption>{label}</figcaption></figure>)}
        </div>
        <div className="tv2-more"><small>We also want</small><span>{MORE_TRADES.join(", ")}, and more.</span></div>
      </section>

      <section className="tv2-money">
        <div className="ld-wrap tv2-money-in">
          <div className="tv2-money-tx">
            <Head k="Pricing" title="How you pay" line="Joining is free. Pick the way that suits how much work you want." />
            <div className="tv2-plans">
              {[p1, p2].map((p, i) => (
                <div key={p.name} className={`tv2-plan${i ? " on" : ""}`}>
                  <span className="tv2-pn">{p.name}</span>
                  <div className="tv2-pp"><b>{p.price}</b><span>{p.per}</span></div>
                  <ul>{p.items.map(([k, v]) => <li key={k}><span>{k}</span><b>{v}</b></li>)}</ul>
                </div>
              ))}
            </div>
            <Setup />
          </div>
          <Phone shot={BIZ_SHOTS[1]} className="tv2-phone" />
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <div className="tv2-need-wrap">
          <img src="/hero/assembly.jpg" alt="A tradie at work" loading="lazy" />
          <div>
            <Head k="Joining" title="What you need" line="We check each one by hand before you can quote." />
            <div className="tv2-need">
              {NEED.map(([b, s, ic]) => <div key={b}>{ic("var(--emerald)")}<span><b>{b}</b><span>{s}</span></span></div>)}
            </div>
          </div>
        </div>
      </section>

      <section className="ld-wrap tv-sec tv2-faq">
        <div className="tv2-faq-side">
          <Head k="Help" title="Common questions" />
          <img src="/tradies/plumbing.jpg" alt="A plumber at work" loading="lazy" />
          <a className="btn stone" href="mailto:hello@mahiman.app?subject=Mahi%20Man%20for%20tradies">{Icon.mail("currentColor")} Email us a question</a>
        </div>
        <div className="tv2-faq-list">
          {groups.map(([g, items]) => <div key={g}><small className="tv2-gk">{g}</small>{items.map(([q, a]) => <Q key={q} q={q} a={a} />)}</div>)}
        </div>
      </section>
    </div>
  );
}
