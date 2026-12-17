import { web } from "../lib/webAsset";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { sb } from "../lib/supabase";
import { go } from "../lib/router";
import { money } from "../lib/format";
import { usePlusRule } from "../lib/plusRule";
import { Icon, Logo } from "./kit";
import { LdLinks, SiteFooter } from "./Landing";
import { AppsSection, MM_SHOTS } from "./AppFrames";
import { Hero, Questions, SHead, Steps } from "./SiteParts";

/* mahiman.app/business (redesign, 16 Dec). The pain: short-staffed, or the owner doing every job. The answer: reliable
   help when you need it, without hiring and without an agency. Post it, pick who comes from their profile and reviews,
   pay them direct. Lead with the businesses that book again and again; the Mahi Man for Business plan is the second sell.
   Same structure as /tradies, in Mahi Man green. Never "no booking fees" (the Plus copy rule). */

const onPhone = !Capacitor.isNativePlatform() && /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
// The iPhone app never shows the Business price or a way to buy it (Apple 3.1.3(c)).
const iosApp = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
const nav = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); go(to); };
const mail = `mailto:hello@mahiman.app?subject=${encodeURIComponent("Mahi Man for Business")}`;
const SetUp = ({ label = "Set up your business" }: { label?: string }) => onPhone
  ? <a className="btn lime" href="/get">Get the app {Icon.arrow("var(--ink)")}</a>
  : <a className="btn lime" href="/console?k=book" onClick={nav("/console?k=book")}>{label} {Icon.arrow("var(--ink)")}</a>;

// What businesses book most, one at a time in the hero: [what, photo].
const USES: [string, string][] = [
  ["Cafés and restaurants", web("/site/biz-venues.jpg")], ["Gyms and studios", web("/site/biz-gyms.jpg")], ["Holiday rental turnovers", web("/site/biz-turnover.jpg")],
  ["Bars and venues", web("/site/biz-bars.jpg")], ["Salons", web("/site/biz-salons.jpg")], ["Offices", web("/site/biz-offices.jpg")],
];

// The businesses that need help again and again: [who, what they book, photo].
const LEAD: [string, string, string][] = [
  ["Cafés, pubs and venues", "Kitchen hands, glassies, set-up and pack-down, cleaning after close", web("/site/biz-lead-cafe.jpg")],
  ["Holiday rentals and property managers", "Turnover cleans, linen runs, mowing, vacate cleans", web("/site/biz-lead-rentals.jpg")],
  ["Gyms and studios", "Cleaning between classes, set-up and pack-down, front desk cover", web("/site/biz-lead-gyms.jpg")],
];
// And more: [who, photo].
const MORE: [string, string][] = [
  ["Offices", "offices"], ["Shops", "shops"], ["Salons and barbers", "salons"], ["Builders", "builders"],
  ["Tour operators", "tours"], ["Online stores", "online"], ["Schools and childcare", "schools"], ["Warehouses", "warehouses"],
];

export function BusinessPage() {
  const [s, setS] = useState({ price: 49900, seats: 5 });
  const pr = usePlusRule();
  useEffect(() => {
    sb.from("settings").select("key,value").in("key", ["business_year_cents", "business_seats"]).then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.key, Number(r.value)]));
      setS((c) => ({ price: m.business_year_cents || c.price, seats: m.business_seats || c.seats }));
    });
  }, []);

  // Every answer is how the platform works. Numbers come from the live settings.
  const groups: [string, [string, string][]][] = [
    ["Booking", [
      ["What can I book?", "Cleaning, kitchen and bar help, deliveries, heavy lifting, set-up and pack-down, fit-outs, admin and more. Trade work like plumbing and electrical goes to licensed businesses, who quote."],
      ["How do I choose who comes?", "People nearby reply to your job. You see their photo, profile, reviews and whether their ID is checked. Then you select who comes."],
      ["Do I have to hire anyone?", "No. You book help by the job. There's no hiring, no rosters and no agency."],
      ["Can I book the same person again?", "Yes. Your regular workers are saved, so you can book them again in one click."],
    ]],
    ["Paying", [
      ["How do I pay them?", "You pay them direct when the job's done, by bank transfer or cash."],
      ["What does it cost to post a job?", pr.on
        ? `Posting a job is free. Jobs under ${money(pr.from)} are free to book. From ${money(pr.from)}, you need Plus. Get the best. Go Plus.`
        : "Posting a job is free. You see who can come and what they charge before you select anyone."],
    ]],
    ["Business plan", [
      ["What is Mahi Man for Business?", `One account for your team, for businesses that book often. It's ${money(s.price)} a year, with Plus for up to ${s.seats} staff and a statement every month.`],
      ["Can my managers post jobs?", "Yes. Managers and staff post jobs and select workers on one business account."],
      ["What's on the monthly statement?", "Every job and every worker's ABN, ready to download for your bookkeeper."],
    ]],
  ];

  return (
    <div className="ld bz-page sp-page green">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={nav("/")}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>

      <Hero h1="Reliable help for your business" line="No hiring and no agency. Post the job, pick who comes from their profile and reviews, and pay them direct."
        slides={USES} cta={<SetUp />} />

      <Steps tone="green" title="Help in three steps" items={[
        [web("/site/biz-step-post.jpg"), "Post a job", "Say what you need, where and when."],
        [web("/site/biz-step-select.jpg"), "Select who comes", "See their profile, reviews and ID check, then choose."],
        [web("/site/biz-step-pay.jpg"), "Pay them when it's done", "Pay them direct, by bank transfer or cash."],
      ]} />

      <AppsSection title="Get Help On Demand" line="Make your life easier. Run it from the console on your computer or the Mahi Man app on your phone."
        shots={MM_SHOTS} points={["See who's coming today", "Book your regulars again in one click", "Every job and what you spent, in one place"]}
        desk={["/business/console.jpg", "The Mahi Man console: jobs that need you, who's coming today, spend by week"]}
        cta={onPhone ? <SetUp /> : <a className="btn lime" href="/console?k=book" onClick={nav("/console?k=book")}>Open the console {Icon.arrow("var(--ink)")}</a>} />

      <section className="ld-wrap sp-sec">
        <SHead k="Who it's for" title="Made for businesses that need help again and again" tone="green" />
        <div className="sp-lead">
          {LEAD.map(([w, t, src]) => (
            <figure key={w}><img src={src} alt={w} loading="lazy" /><figcaption><b>{w}</b><span>{t}</span></figcaption></figure>
          ))}
        </div>
        <div className="sp-more">
          <small>And more</small>
          <div>{MORE.map(([w, id]) => <figure key={w}><img src={web(`/site/biz-more-${id}.jpg`)} alt="" loading="lazy" /><figcaption>{w}</figcaption></figure>)}</div>
        </div>
      </section>

      <section className="ld-wrap sp-sec">
        <div className="sp-plan">
          <div className="sp-plan-tx">
            <small>For teams that book often</small>
            <h2>Mahi Man for Business</h2>
            <p>One account for your team, and every job in one place.</p>
            {!iosApp && <div className="sp-plan-price"><b>{money(s.price)}</b><span>a year</span></div>}
            {!iosApp && <div className="sp-plan-btns"><SetUp /><a className="btn stone" href={mail}>{Icon.mail("currentColor")} Email us</a></div>}
          </div>
          <div className="sp-plan-facts">
            <div>{Icon.star("var(--gold)", true)}<b>Plus for your team</b><span>Get the best. Go Plus.</span></div>
            <div>{Icon.person("var(--emerald)")}<b>Up to {s.seats} staff</b><span>Managers and staff on one account</span></div>
            <div>{Icon.doc("var(--emerald)", 30)}<b>A monthly statement</b><span>Every job and every worker's ABN</span></div>
            <div>{Icon.shieldTick("var(--emerald)", 30)}<b>ABN-only workers</b><span>If you choose, so invoices are in order</span></div>
          </div>
        </div>
      </section>

      <Questions tone="green" groups={groups} mail={mail} />

      <section className="sp-final green">
        <div className="ld-wrap sp-final-in">
          <img src="/mascot.png" alt="Mahi Man" />
          <div><h2>Get Help On Demand</h2><p>Make your life easier.</p><SetUp /></div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
