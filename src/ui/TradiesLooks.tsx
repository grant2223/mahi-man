import { web } from "../lib/webAsset";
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
export function ladder(l: Leads | null): [string, string][] {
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
export const NEED_PICS = [web("/site/tradie-need-abn.jpg"), web("/site/tradie-need-insurance.jpg"), web("/site/tradie-need-licence.jpg")];
export const mail = "mailto:hello@mahiman.app?subject=Mahi%20Man%20for%20tradies";

