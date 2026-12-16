import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { sb } from "../lib/supabase";
import { go } from "../lib/router";
import { money } from "../lib/format";
import { connFee } from "../lib/fee";
import { usePlusRule } from "../lib/plusRule";
import { CAT_PHOTO, UNS } from "../lib/catPhotos";
import { Icon, Logo } from "./kit";
import { LdLinks, SiteFooter } from "./Landing";
import { AppsSection, MM_SHOTS, Phone, appsOpt } from "./AppFrames";

/* mahiman.app/business: Mahi Man for Business. One yearly price, no booking fees, a few staff on one account
   and a statement every month. Get Business opens the Business screen (BusinessAccount.tsx), paid by bank transfer. */

// A phone on the website: everything happens in the app, so buttons go to the app store.
const onPhone = !Capacitor.isNativePlatform() && /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
const nav = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); go(to); };
const EMAIL = "hello@mahiman.app";

// The jobs businesses book most, shown one at a time in the hero. [use, photo, booking line, worker first name]
const USES: [string, string, string, string][] = [
  ["Cleaning", "/hero/cleaning.jpg", "Clean up after closing at 9 pm", "Ava"],
  ["Deliveries", "/hero/delivery.jpg", "Pick up stock from the supplier", "Liam"],
  ["Heavy lifting", "/hero/moving.jpg", "Two people to move the stockroom", "Tom"],
  ["Fit-outs and assembly", "/hero/assembly.jpg", "Put together the new shelving", "Ben"],
  ["Plumbing", "/hero/plumbing.jpg", "Fix the leak under the staff sink", "Jack"],
  ["Electrical", "/hero/electrical.jpg", "Two new power points in the office", "Sam"],
  ["Errands", "/hero/errands.jpg", "Collect the order from the market", "Mia"],
  ["Mobile mechanic", "/hero/mechanic.jpg", "Flat tyre on the work ute", "Noah"],
];

// Who uses it: [who, typical jobs, photo].
const WHO: [string, string, string][] = [
  ["Cafés and restaurants", "Kitchen hands, waiting staff, deliveries", CAT_PHOTO.cooking],
  ["Pubs, bars and venues", "Bar staff, glassies, set-up and pack-down", CAT_PHOTO.events],
  ["Holiday rentals and Airbnb hosts", "Turnover cleans, linen runs, pool care", CAT_PHOTO.pool],
  ["Hotels and backpackers", "Room cleans, laundry runs, small repairs", CAT_PHOTO.cleaning],
  ["Property managers", "Vacate cleans, mowing, rubbish removal", CAT_PHOTO.garden],
  ["Real estate agents", "Listing photos and video, styling help", CAT_PHOTO.camera],
  ["Builders and trades", "Labourers, site cleans, tip runs", CAT_PHOTO.handyman],
  ["Shops and retail", "Stocktake help, fit-outs, flat-pack builds", CAT_PHOTO.assembly],
  ["Offices", "Admin, data entry, desk moves, tech help", CAT_PHOTO.admin],
  ["Gyms and studios", "Trainers, class cover, social media", CAT_PHOTO.fitness],
  ["Salons and barbers", "Extra hands on busy days, bookings help", CAT_PHOTO.barber],
  ["Tour operators", "Vehicle cleans, drivers' runs, guest set-up", CAT_PHOTO.car],
  ["Online stores", "Product photos, social posts, packing orders", CAT_PHOTO.social],
  ["Accountants and professionals", "Data entry, filing, typing, bookkeeping", CAT_PHOTO.accounting],
  ["Schools and childcare", "Set-up for events, tutoring, cleaning", CAT_PHOTO.kids],
  ["Warehouses and removals", "Packing, heavy lifting, loading", CAT_PHOTO.moving],
];

export function BusinessPage() {
  const [s, setS] = useState({ price: 49900, pct: 10, min: 200, max: 1000, seats: 5 });
  const [jobs, setJobs] = useState(4);
  // With the Plus rule on there are no booking fees to save, so the savings sum would be untrue: it goes.
  const prule = usePlusRule();
  // The hero photo moves on every 2.5 seconds, and holds while the mouse is on it or someone picked one.
  const [slide, setSlide] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => { if (hold) return; const t = setInterval(() => setSlide((x) => (x + 1) % USES.length), 2500); return () => clearInterval(t); }, [hold]);
  const pickSlide = (k: number) => { setSlide(k); setHold(true); window.setTimeout(() => setHold(false), 6000); };
  useEffect(() => {
    sb.from("settings").select("key,value").in("key", ["business_year_cents", "business_seats", "booking_fee_percent", "booking_fee_min_cents", "booking_fee_max_cents"]).then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.key, Number(r.value)]));
      setS((c) => ({ price: m.business_year_cents || c.price, seats: m.business_seats || c.seats, pct: m.booking_fee_percent || c.pct, min: m.booking_fee_min_cents || c.min, max: m.booking_fee_max_cents || c.max }));
    });
  }, []);
  // A typical $150 job, booked this many times a month, for a year.
  const avg = 15000;
  const fees = connFee(avg, s.pct, s.min, s.max) * jobs * 12;
  const saved = fees - s.price;
  const mail = `mailto:${EMAIL}?subject=${encodeURIComponent("Mahi Man for Business")}`;

  return (
    <div className="ld bz-page">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={nav("/")}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>

      {/* Understood in a second: a full-width photo of what businesses book, changing every 2.5 seconds, with what it is in big type on it. */}
      <section className="bz-hero3" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
        {USES.map((u, k) => (
          <img key={u[0]} className={k === slide ? "on" : ""} src={u[1]} alt={u[0]} loading={k < 2 ? "eager" : "lazy"} />
        ))}
        <div className="bz-hero3-in ld-wrap">
          <h1>Extra hands for business</h1>
          <p className="bz-use" key={slide}>{USES[slide][0]}</p>
          {onPhone ? <a className="btn lime" href="/get">Get the app {Icon.arrow("var(--ink)")}</a>
            : <a className="btn lime" href="/console?k=book" onClick={nav("/console?k=book")}>Set up your business {Icon.arrow("var(--ink)")}</a>}
          <div className="bz-dots">{USES.map((u, k) => <button key={u[0]} className={k === slide ? "on" : ""} onClick={() => pickSlide(k)} aria-label={u[0]} />)}</div>
        </div>
      </section>

      <section className="bz-product">
        <div className="ld-wrap bz-product-in">
          <div>
            <h2>{appsOpt() === "b" ? "Run it from your desk or your phone" : "Run it from your desk"}</h2>
            <p>See who's coming today, which jobs need you, what you've spent and how much you've saved on fees. Book your regular workers again in one click.</p>
            <a className="btn stone" href="/console" onClick={nav("/console")}>Open the console {Icon.arrow("currentColor")}</a>
          </div>
          {appsOpt() === "b"
            ? <div className="af-desk"><img src="/business/console.jpg" alt="The Mahi Man console: jobs that need you, who's coming today, spend by week" loading="lazy" /><Phone shot={MM_SHOTS[1]} className="af-desk-ph" /></div>
            : <img src="/business/console.jpg" alt="The Mahi Man console: jobs that need you, who's coming today, spend by week" loading="lazy" />}
        </div>
      </section>
      {appsOpt() !== "b" && <AppsSection title="Or book from your phone" line="Or use the Mahi Man app. Post a job, select who comes, and pay them when it's done." shots={MM_SHOTS} />}

      <section className="ld-wrap bz-sec">
        <h2>Book often? Get Mahi Man for Business</h2>
        <div className="bz-price"><b>{money(s.price)}</b><span>a year</span></div>
        <div className="bz-get">
          {([
            ["Plus for everyone", "Your whole team posts jobs of any size, with no booking fees. You still pay your workers directly."],
            [`Up to ${s.seats} staff`, "Managers and staff post jobs and select workers on one business account."],
            ["A statement every month", "It lists every job and every worker's ABN, ready to download for your bookkeeper."],
            ["ABN-only workers", "You can choose to accept only workers with an ABN, so their invoices are in order."],
          ] as const).map(([b, t]) => (
            <div key={b} className="bz-get-i">{Icon.tick("var(--emerald)", 26)}<span><b>{b}</b><span>{t}</span></span></div>
          ))}
        </div>
        <a className="btn primary bz-get-btn" href={onPhone ? "/get" : "/console"} onClick={onPhone ? undefined : nav("/console")}>{onPhone ? "Get the app" : "Set up your business"} {Icon.arrow("#fff")}</a>
        <p className="bz-desk-line">On your computer at <a href="/console" onClick={nav("/console")}>mahiman.app/console</a>, and in the Mahi Man app on your phone.</p>
      </section>

      {!prule.on && <section className="bz-calc">
        <div className="ld-wrap bz-calc-in">
          <div>
            <h2>It pays for itself</h2>
            <p>How many jobs you book a month, at about $150 each</p>
            <div className="bz-jobs"><b>{jobs}</b><span>job{jobs === 1 ? "" : "s"} a month</span></div>
            <input className="mm-range" type="range" min={1} max={20} value={jobs} onChange={(e) => setJobs(Number(e.target.value))} aria-label="Jobs a month"
              style={{ background: `linear-gradient(90deg, var(--lime) ${((jobs - 1) / 19) * 100}%, rgba(255,255,255,.2) ${((jobs - 1) / 19) * 100}%) center / 100% 10px no-repeat` }} />
          </div>
          <div className="bz-calc-out">
            <div><span>Booking fees in a year</span><b>{money(fees)}</b></div>
            <div><span>Mahi Man for Business</span><b>{money(s.price)}</b></div>
            <div className="bz-save"><span>{saved > 0 ? "You save" : breakEven(s.price, s.max)}</span><b>{saved > 0 ? money(saved) : ""}</b></div>
          </div>
        </div>
      </section>}

      <section className="ld-wrap bz-sec">
        <h2>Who uses it</h2>
        <div className="bz-who">
          {WHO.map(([w, t, id]) => (
            <div key={w} className="bz-who-i">
              <img src={UNS(id, 700)} alt={w} loading="lazy" />
              <b>{w}</b><span>{t}</span>
            </div>
          ))}
        </div>
        <div className="sv-cta">
          <a className="btn primary" href={mail}>{Icon.mail("#fff")} Email us</a>
          <a className="btn stone" href="/services" onClick={nav("/services")}>See all services {Icon.arrow("currentColor")}</a>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}

// Where the yearly price pays for itself: the price over the most a booking fee can be, in jobs a year, put in words.
function breakEven(priceCents: number, feeMaxCents: number) {
  const perYear = Math.round(priceCents / Math.max(1, feeMaxCents));
  const perWeek = perYear / 52;
  const roughly = perWeek < 0.75 ? `roughly ${Math.max(1, Math.round(perYear / 12))} a month` : perWeek < 1.5 ? "roughly one a week" : `roughly ${Math.round(perWeek)} a week`;
  return `It pays for itself at about ${perYear} jobs a year, which is ${roughly}.`;
}
