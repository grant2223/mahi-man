import { useState } from "react";
import { money } from "../lib/format";
import { leadLine, leadRange, type Leads } from "../lib/leads";
import { Icon } from "./kit";
import type { useSiteFees } from "./Landing";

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

/* The key facts of each way to pay, as figures: [icon, figure, what it means]. Never rows of text (Grant, 16 Dec). */
type Fact = [(c: string) => React.ReactNode, string, string];
type Way = { name: string; price: string; per: string; note: string; facts: Fact[] };
const bell = (c: string) => Icon.bell(c, 26), card = (c: string) => Icon.card(c), star = (c: string) => Icon.star(c);
export function ways(t: T, l: Leads | null): [Way, Way] {
  if (l?.on) {
    const top = l.tiers.filter((x) => x.upto != null).slice(-1)[0];
    const big = top ? whole(top.upto! + 1) : "$2,000";
    return [
      { name: "Pay per lead", price: "$0", per: "to join", note: "Pay only for the jobs you want, from your credit.", facts: [[bell, "Free", "job alerts"], [card, leadRange(l.tiers), "a lead"], [star, `Under ${big}`, "jobs you can get"]] },
      { name: "Premium", price: money(t.pyear), per: "a year", note: "Every lead is free. Billed yearly, no contract.", facts: [[bell, "Free", "job alerts"], [card, "$0", "a lead"], [star, "Every job", `including ${big} and up`]] },
    ];
  }
  return [
    { name: "Pay per job", price: "$0", per: "to join", note: "Pay only when a customer selects you.", facts: [[bell, "Free", "job alerts"], [card, `${t.wpct}%`, `of the job, up to ${money(t.wmax)}`], [star, "$0", "for quotes not selected"]] },
    { name: "Premium", price: money(t.pyear), per: "a year", note: "Keep every dollar. Billed yearly, no contract.", facts: [[bell, "Free", "job alerts"], [card, "0%", "of the job"], [star, "100%", "of every job is yours"]] },
  ];
}
// The lead price steps, as bars that grow with the job: [price, for which jobs].
const whole = (c: number) => "$" + Math.floor(c / 100).toLocaleString("en-AU");
function ladder(l: Leads | null): [string, string][] {
  if (!l?.on) return [];
  const out: [string, string][] = []; let from = 0;
  for (const x of l.tiers) {
    if (x.upto == null) break;
    out.push([money(x.cents), from === 0 ? `Jobs under ${whole(x.upto + 1)}` : `Jobs ${whole(from)} to ${whole(x.upto)}`]);
    from = x.upto + 1;
  }
  out.push(["Premium", `Jobs ${whole(from)} and up`]);
  return out;
}
const NEED_PICS = ["/hero/assembly.jpg", "/tradies/roofing.jpg", "/hero/electrical.jpg"];
const mail = "mailto:hello@mahiman.app?subject=Mahi%20Man%20for%20tradies";

function Trades1() {
  return (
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
  );
}

/* ---------- Option 1: two plan cards with big figures, photo cards, open answers ---------- */

export function Look1({ t, l, Setup }: { t: T; l: Leads | null; Setup: () => React.ReactElement }) {
  const w = ways(t, l);
  const groups = faqGroups(t, l);
  const [tab, setTab] = useState(0);
  return (
    <div className="tv tv1">
      <Trades1 />

      <section className="ld-wrap tv-sec">
        <Head k="Pricing" title="How you pay" line="Joining is free. Pick the way that suits how much work you want." />
        <div className="tv1-plans">
          {w.map((p, i) => (
            <div key={p.name} className={`tv-card tv1-plan${i ? " on" : ""}`}>
              <div className="tv1-ptop">
                <span className="tv1-pn">{p.name}</span>
                <div className="tv1-pp"><b>{p.price}</b><span>{p.per}</span></div>
                <p>{p.note}</p>
              </div>
              <div className="tv1-facts">
                {p.facts.map(([ic, fig, lab]) => <div key={lab}>{ic(i ? "var(--lime)" : "var(--emerald)")}<b>{fig}</b><small>{lab}</small></div>)}
              </div>
              <Setup />
            </div>
          ))}
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <Head k="Joining" title="What you need" line="We check each one by hand before you can quote." />
        <div className="tv1-need3">
          {NEED.map(([b, s, ic], i) => (
            <div key={b} className="tv-card">
              <img src={NEED_PICS[i]} alt="" loading="lazy" />
              <div>{ic("var(--emerald)")}<b>{b}</b><span>{s}</span></div>
            </div>
          ))}
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <Head k="Help" title="Common questions" />
        <div className="tv-tabs">{groups.map(([g], i) => <button key={g} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>{g}</button>)}</div>
        <div className="tv1-qa">
          {groups[tab][1].map(([q, a]) => <div key={q} className="tv-card"><b>{q}</b><p>{a}</p></div>)}
          <div className="tv-card tv1-ask">
            <img src="/mascot.png" alt="" />
            <b>Still have a question?</b>
            <span>Email us and we'll answer.</span>
            <a className="btn primary" href={mail}>{Icon.mail("#fff")} Email us</a>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ---------- Option 2: a dark money band with the lead price steps, numbered photos, one answer at a time ---------- */

export function Look2({ t, l, Setup }: { t: T; l: Leads | null; Setup: () => React.ReactElement }) {
  const w = ways(t, l);
  const steps = ladder(l);
  const groups = faqGroups(t, l);
  const all = groups.flatMap(([g, items]) => items.map(([q, a]) => ({ g, q, a })));
  const [pick, setPick] = useState(Math.max(0, all.findIndex((x) => /lead cost|Mahi Man take/.test(x.q))));
  const cur = all[pick];
  return (
    <div className="tv tv2">
      <Trades1 />

      <section className="tv2-money">
        <div className="ld-wrap">
          <Head k="Pricing" title="How you pay" line="Joining is free. Pick the way that suits how much work you want." />
          <div className="tv2-ways">
            <div className="tv2-way">
              <span className="tv2-pn">{w[0].name}</span>
              <div className="tv2-pp"><b>{w[0].price}</b><span>{w[0].per}</span></div>
              <p>{w[0].note}</p>
              {steps.length ? (
                <div className="tv2-ladder">
                  {steps.map(([fig, lab], i) => <div key={lab} className={`s${i}${i === steps.length - 1 ? " last" : ""}`}><i /><b>{fig}</b><small>{lab}</small></div>)}
                </div>
              ) : <div className="tv1-facts">{w[0].facts.map(([ic, fig, lab]) => <div key={lab}>{ic("var(--lime)")}<b>{fig}</b><small>{lab}</small></div>)}</div>}
            </div>
            <div className="tv2-way on">
              <span className="tv2-pn">{w[1].name}</span>
              <div className="tv2-pp"><b>{w[1].price}</b><span>{w[1].per}</span></div>
              <p>{w[1].note}</p>
              <div className="tv1-facts">{w[1].facts.map(([ic, fig, lab]) => <div key={lab}>{ic("#101828")}<b>{fig}</b><small>{lab}</small></div>)}</div>
            </div>
          </div>
          <div className="tv2-cta"><Setup /></div>
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <Head k="Joining" title="What you need" line="We check each one by hand before you can quote." />
        <div className="tv2-need3">
          {NEED.map(([b, s], i) => (
            <figure key={b}>
              <img src={NEED_PICS[i]} alt="" loading="lazy" />
              <figcaption><span className="tv2-n">{i + 1}</span><b>{b}</b><small>{s}</small></figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="ld-wrap tv-sec">
        <Head k="Help" title="Common questions" />
        <div className="tv2-ask">
          <div className="tv-card tv2-ans">
            <small>{cur.g}</small>
            <h3>{cur.q}</h3>
            <p>{cur.a}</p>
            <a className="tv2-mail" href={mail}>{Icon.mail("var(--emerald)")} Still stuck? Email us</a>
          </div>
          <div className="tv2-qs">
            {all.map((x, i) => <button key={x.q} className={i === pick ? "on" : ""} onClick={() => setPick(i)}>{x.q}</button>)}
          </div>
        </div>
      </section>
    </div>
  );
}
