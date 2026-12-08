import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { go } from "../lib/router";
import { money } from "../lib/format";
import { connFee } from "../lib/fee";
import { CAT_PHOTO, UNS } from "../lib/catPhotos";
import { Icon, Logo } from "./kit";
import { LdLinks, SiteFooter } from "./Landing";

/* mahiman.app/business: Mahi Man for Business. One yearly price, no booking fees, a few staff on one account
   and a statement every month. Get Business opens the Business screen (BusinessAccount.tsx), paid by bank transfer. */

const nav = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); go(to); };
const EMAIL = "hello@mahiman.app";

// Who books odd jobs every week, and what they book. [who, typical jobs, photo]
// The jobs businesses book most, shown one at a time in the hero. [use, photo, booking line, worker first name]
const USES: [string, string, string, string][] = [
  ["Kitchen hands for the rush", CAT_PHOTO.cooking, "Kitchen hand, lunch shift, 11 am", "Mia"],
  ["Cleaning after close or an event", CAT_PHOTO.cleaning, "Clean after close, 9 pm", "Ava"],
  ["Event set-up and pack-down", CAT_PHOTO.events, "Set-up for Saturday's function", "Jake"],
  ["Deliveries and pick-ups", CAT_PHOTO.delivery, "Pick up stock from the supplier", "Liam"],
  ["Moving stock and heavy lifting", CAT_PHOTO.moving, "Two people to move the stockroom", "Tom"],
  ["Social media posts and photos", CAT_PHOTO.social, "Three posts for this week's special", "Priya"],
  ["Flyer drops and promo staff", CAT_PHOTO.promo, "500 flyers around the suburb", "Sam"],
  ["Repairs and odd jobs", CAT_PHOTO.maintenance, "Fix the back door and two shelves", "Ben"],
  ["Admin and data entry", CAT_PHOTO.admin, "Enter last month's invoices", "Chloe"],
  ["Grounds and gardens", CAT_PHOTO.garden, "Tidy the garden beds out front", "Noah"],
];

const WHO: [string, string, string][] = [
  ["Cafés and restaurants", "Kitchen hands, waiting staff, deliveries", CAT_PHOTO.cooking],
  ["Pubs, bars and venues", "Bar staff, glassies, set-up and pack-down", CAT_PHOTO.events],
  ["Holiday rentals and Airbnb hosts", "Turnover cleans, linen runs, pool care", CAT_PHOTO.pool],
  ["Hotels and backpackers", "Room cleans, laundry runs, odd repairs", CAT_PHOTO.cleaning],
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
  // The hero photo moves on every 2.8 seconds, and holds while the mouse is on it or someone picked one.
  const [slide, setSlide] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => { if (hold) return; const t = setInterval(() => setSlide((x) => (x + 1) % USES.length), 2800); return () => clearInterval(t); }, [hold]);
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

      {/* What a business books, shown fast: the photo changes every few seconds, and the list beside it shows every use at once. */}
      <section className="bz-hero2">
        <div className="ld-wrap bz-hero2-in">
          <div className="bz-hero2-copy">
            <span className="bz-eyebrow">Mahi Man for Business</span>
            <h1>Extra hands for your business</h1>
            <p>Post it, people who are free reply, you pick who comes.</p>
            <ul className="bz-uses" aria-label="What businesses book">
              {USES.map((u, k) => (
                <li key={u[0]} className={k === slide ? "on" : ""}><button onClick={() => pickSlide(k)}>{u[0]}</button></li>
              ))}
            </ul>
            <div className="row ld-ctas">
              <a className="btn primary" href="/console" onClick={nav("/console")}>Set up your business {Icon.arrow("#fff")}</a>
              <a className="btn stone" href="/post" onClick={nav("/post")}>Post a job</a>
            </div>
          </div>
          <div className="bz-hero2-vis" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
            {USES.map((u, k) => (
              <img key={u[0]} className={k === slide ? "on" : ""} src={UNS(u[1], 1100)} alt={u[0]} loading={k < 2 ? "eager" : "lazy"} />
            ))}
            <div className="bz-float f1" key={slide}><span className="bz-fface">{USES[slide][3].charAt(0)}</span><span><b>{USES[slide][3]} is on the way</b><small>{USES[slide][2]}</small></span></div>
            <div className="bz-dots">{USES.map((u, k) => <i key={u[0]} className={k === slide ? "on" : ""} />)}</div>
          </div>
        </div>
      </section>

      <section className="ld-wrap bz-sec">
        <h2>Why businesses use Mahi Man</h2>
        <div className="bz-why">
          {([
            ["Extra hands on a busy day", "Kitchen help, bar staff, set-up and pack-down when it's flat out.", "1551529563-fce9529e67ac"],
            ["The jobs nobody has time for", "Cleans, deliveries, tip runs, flyers and social media posts.", CAT_PHOTO.delivery],
            ["No agency, no hiring", "Pick a checked local, pay them for the job, done.", "1688372199140-cade7ae820fe"],
          ] as const).map(([b, t, id]) => (
            <div key={b} className="bz-who-i">
              <img src={UNS(id, 700)} alt="" loading="lazy" />
              <b>{b}</b><span>{t}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="bz-product">
        <div className="ld-wrap bz-product-in">
          <div>
            <h2>Run it from your desk</h2>
            <p>See who's coming today, what needs you, what you've spent and the fees you've saved. Book your regulars again in one click.</p>
            <a className="btn stone" href="/console">Open the console {Icon.arrow("currentColor")}</a>
          </div>
          <img src="/business/console.jpg" alt="The Mahi Man console: jobs that need you, who's coming today, spend by week" loading="lazy" />
        </div>
      </section>

      <section className="ld-wrap bz-sec">
        <h2>Book often? Mahi Man for Business</h2>
        <div className="bz-price"><b>{money(s.price)}</b><span>a year</span></div>
        <div className="bz-get">
          {([
            ["$0 booking fees", "On every job, all year. You still pay workers directly."],
            [`Up to ${s.seats} staff`, "Managers and staff post and select on one business account."],
            ["A statement every month", "Every job and every worker's ABN, ready to download for your bookkeeper."],
            ["ABN-only workers", "Choose to only take workers with an ABN, so their invoices are in order."],
          ] as const).map(([b, t]) => (
            <div key={b} className="bz-get-i">{Icon.tick("var(--emerald)", 26)}<span><b>{b}</b><span>{t}</span></span></div>
          ))}
        </div>
        <a className="btn primary bz-get-btn" href="/business/account" onClick={nav("/business/account")}>Get Mahi Man for Business {Icon.arrow("#fff")}</a>
        <p className="bz-desk-line">Use it in the app, or on your computer at <a href="/console">mahiman.app/console</a>.</p>
      </section>

      <section className="bz-calc">
        <div className="ld-wrap bz-calc-in">
          <div>
            <h2>It pays for itself</h2>
            <p>Jobs a month, at about $150 each</p>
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
      </section>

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
  return `Pays for itself at about ${perYear} jobs a year, ${roughly}`;
}
