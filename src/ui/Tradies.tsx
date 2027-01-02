import { web } from "../lib/webAsset";
import { Capacitor } from "@capacitor/core";
import { go } from "../lib/router";
import { Icon, Logo } from "./kit";
import { LdLinks, SiteFooter, useSiteFees } from "./Landing";
import { leadsFree, useLeads } from "../lib/leads";
import { AppsSection, BIZ_SHOTS } from "./AppFrames";
import { Hero, Questions, SHead, Steps } from "./SiteParts";
import { MORE_TRADES, NEED, NEED_PICS, TRADES, faqGroups, ladder, mail, ways } from "./TradiesLooks";

/* mahiman.app/tradies (redesign, 16 Dec). The pain: not enough work, and paying for leads that go nowhere.
   The answer: pick the jobs worth your time (title approved 18 Dec). Pay per lead is the way to start; Premium gets the big jobs.
   Same structure as /business, in Mahi Man for Business lime. Every price and number comes from the live settings. */

// On a computer, set up the business in the console (Get work); on a phone, get the app.
const onPhone = !Capacitor.isNativePlatform() && /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
const SETUP = onPhone ? "/get?app=business&utm_source=web&utm_campaign=tradies" : "/console?k=work";
const setup = (e: React.MouseEvent) => { e.preventDefault(); if (onPhone) location.href = SETUP; else go(SETUP); };
const SetupBtn = ({ dark }: { dark?: boolean }) => <a className={`btn lime${dark ? " sp-dark-btn" : ""}`} href={SETUP} onClick={setup}>{onPhone ? "Get the app" : "Set up your business"} {Icon.arrow(dark ? "#fff" : "var(--ink)")}</a>;

export function TradiesPage() {
  const t = useSiteFees();
  const l = useLeads();
  const w = ways(t, l);
  const steps = ladder(l);
  // Premium pays for itself after this many leads: its yearly price over the dearest and the cheapest lead.
  const cents = (l?.tiers ?? []).map((x) => x.cents).filter(Boolean);
  const payback = cents.length ? [Math.ceil(t.pyear / Math.max(...cents)), Math.ceil(t.pyear / Math.min(...cents))] : null;
  const big = (steps.length ? steps[steps.length - 1][1].match(/\$[\d,]+/)?.[0] : null) ?? "$1,000";
  const lf = !!l && leadsFree(l.tiers);
  // Prices show only once the live lead prices are in, so no old wording ever flashes up.
  if (!l) return null;

  return (
    <div className="ld td sp-page lime">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>

      <Hero h1="Pick the jobs worth your time" line="Free to join."
        slides={TRADES.map(([label, f]) => [label, web(`/site/trade-${f}.jpg`)])} cta={<SetupBtn />} />

      <Steps tone="lime" title="Your next job in three steps" items={[
        [web("/site/tradie-step-alert.jpg"), "Get a job alert", "A new job in your trade and area, the moment it's posted."],
        [web("/site/tradie-step-see.jpg"), "See the job and the budget", "Photos, the customer's price range and when they need it."],
        [web("/site/tradie-step-quote.jpg"), "Get the lead and quote", "Their name, phone and address. Call them and quote your way."],
      ]} />

      <AppsSection title="Never miss a good job" line="On your computer or the Mahi Man for Business app."
        shots={BIZ_SHOTS} lime points={["Leads in your trade and area", "See the job and the budget first", "Call and quote your way"]}
        desk={[web("/apps/biz-console-home.jpg"), "The Mahi Man for Business console: set up and taking leads, with 3 new leads"]} cta={<SetupBtn dark />} />

      <section className="ld-wrap sp-sec">
        <SHead k="Trades" title="The trades we need" tone="lime" />
        <div className="sp-trades">
          {TRADES.map(([label, f]) => <figure key={f}><img src={web(`/site/trade-${f}.jpg`)} alt={label} loading="lazy" /><figcaption>{label}</figcaption></figure>)}
        </div>
        <div className="sp-also"><small>We also want</small><ul>{MORE_TRADES.map((m) => <li key={m}>{Icon.tick("var(--emerald)", 20)}{m}</li>)}<li>{Icon.tick("var(--emerald)", 20)}And more</li></ul></div>
      </section>

      <section className="sp-money">
        <div className="ld-wrap">
          <SHead k="Pricing" title="How you pay" line={lf ? `Joining, job alerts and leads under ${big} are free. Go Premium for the big jobs.` : "Joining and job alerts are free. Start by paying per lead. Go Premium for the big jobs."} tone="lime" />
          <div className="sp-ways">
            <div className="sp-way prem">
              <span className="sp-badge">Premium tradies get the big jobs</span>
              <div className="sp-pp"><b>{w[1].price}</b><span>{w[1].per}</span></div>
              <p>{w[1].note}</p>
              <div className="sp-figs">
                {payback && <div><b>{payback[0]} to {payback[1]}</b><small>leads and it has paid for itself</small></div>}
                {!lf && <div><b>$0</b><small>for every lead</small></div>}
                <div><b>{big} and up</b><small>jobs for Premium only</small></div>
              </div>
              <SetupBtn dark />
            </div>
            <div className="sp-way">
              <span className="sp-pn">{lf ? "Free, the way to start" : `${w[0].name}, the way to start`}</span>
              <div className="sp-pp"><b>{w[0].price}</b><span>{w[0].per}</span></div>
              <p>{w[0].note}</p>
              {steps.length > 0 && (
                <div className="sp-ladder">
                  {steps.map(([fig, lab], i) => <div key={lab} className={i === steps.length - 1 ? "last" : `s${i}`}><i /><b>{fig}</b><small>{lab}</small></div>)}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="ld-wrap sp-sec">
        <SHead k="Joining" title="What you need" line="We check each one by hand before you can quote." tone="lime" />
        <div className="sp-steps lime">
          {NEED.map(([b, s], i) => (
            <figure key={b}><img src={NEED_PICS[i]} alt="" loading="lazy" /><figcaption><span className="sp-n">{i + 1}</span><b>{b}</b><small>{s}</small></figcaption></figure>
          ))}
        </div>
      </section>

      <Questions tone="lime" groups={faqGroups(t, l)} mail={mail} />

      <section className="sp-final lime">
        <div className="ld-wrap sp-final-in">
          <img src="/mascot.png" alt="Mahi Man" />
          <div><h2>Pick your next job</h2><p>Free to join.</p><SetupBtn dark /></div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
