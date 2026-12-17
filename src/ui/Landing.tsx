import { web } from "../lib/webAsset";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { rpc, sb, type Category } from "../lib/supabase";
import { money, jobPay } from "../lib/format";
import { pctLabel } from "../lib/fee";
import { usePlusRule, type PlusRule } from "../lib/plusRule";
import { go } from "../lib/router";
import { CatIcon, Icon, Logo } from "./kit";
import { CAT_PHOTO, UNS } from "../lib/catPhotos";

/* mahiman.app for first-time visitors on the web. Sells to locals with jobs on their list first,
   then to people who want extra work. The app itself opens straight on Get help. */

// The website is this page only. Every way in leads to the app section; only the legal pages open on the web.
const desktop = () => window.matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)").matches;
const toApp = () => document.getElementById("app")?.scrollIntoView({ behavior: "smooth" });
const link = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); if (["/privacy", "/terms", "/support"].includes(to)) go(to); else toApp(); };

// If a photo can't load, its frame shows a quiet label instead of a broken image.
function Photo({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [ok, setOk] = useState(true);
  return ok ? <img className={className} src={src} alt={alt} onError={() => setOk(false)} /> : <span className={`${className} ld-photo-empty`}>{alt}</span>;
}

// Free photos from Unsplash (Unsplash License), served by Unsplash at the size each frame needs.
// The three most booked kinds of job in Australia (Airtasker's own numbers: removals, cleaning, rubbish removal).
// People helping people: one photo at a time in the hero, each a real job on Mahi Man. Photos live in public/hero (Pexels and Pixabay, free to use).
const HERO: [string, string][] = [
  ["Errands", "/hero/errands.jpg"], ["Home help", "/hero/home-help.jpg"], ["Deliveries", "/hero/delivery.jpg"], ["Moving", "/hero/moving.jpg"],
  ["Cleaning", "/hero/cleaning.jpg"], ["Plumbing", "/hero/plumbing.jpg"], ["Electrical", "/hero/electrical.jpg"], ["Mobile mechanic", "/hero/mechanic.jpg"],
  ["Flat-pack", "/hero/assembly.jpg"], ["Personal training", "/hero/training.jpg"], ["Barber", "/hero/barber.jpg"], ["Baker", "/hero/baker.jpg"],
];
const USES: [string, string, string][] = [
  ["Moving", "Ask for an extra pair of hands to help you lift, carry and move the load. Or request a ute, van or trailer to help with the move.", "1769972557854-7eae6f95585b"],
  ["Cleaning", "Get the right cleaner for your job: bond cleans, regular cleans and Airbnb turnovers.", "1758273238415-01ec03d9ef27"],
  ["Rubbish removal", "Get someone to help you with tip runs, green waste and clean-outs.", "1670175035057-eec020c03eb9"],
];

// Every answer here is how the platform actually works (the terms and privacy policy say the same). Fees and windows come from the live settings.
type Fee = { pct: number; min: number; max: number; plus: number; plusYear: number; cancel: number; soon: number; late: number; wait: number; window: number; s30: number; off: number; s90: number; lc30: number; fc30: number; pause: number;
  wpct: number; wmax: number; pmonth: number; pyear: number; block: number; widen: number; tquiet: number; copyCustomer: string; copyWorker: string };
const FEE0: Fee = { pct: 10, min: 200, max: 1000, plus: 825, plusYear: 9900, cancel: 2000, soon: 1000, late: 15, wait: 15, window: 120, s30: 3, off: 7, s90: 5, lc30: 3, fc30: 3, pause: 14,
  wpct: 10, wmax: 15000, pmonth: 0, pyear: 99900, block: 5000, widen: 10, tquiet: 48,
  // Marketing lines lead with what people get, never with fees. Admin edits the live ones.
  copyCustomer: "Find available help immediately, at a price you can afford.",
  copyWorker: "Earn money in your spare time with real work." };
// The live prices and rules, from the settings Admin edits. Every number on the website comes from here.
export function useSiteFees() {
  const [fee, setFee] = useState<Fee>(FEE0);
  useEffect(() => {
    sb.from("settings").select("key,value").in("key", ["booking_fee_percent", "booking_fee_min_cents", "booking_fee_max_cents", "plus_cents", "plus_year_cents", "cancel_fee_cents", "worker_late_cancel_cents", "late_minutes",
      "noshow_wait_minutes", "worker_cancel_window_minutes", "strikes_offline_30", "offline_days", "strikes_review_90", "customer_late_cancels_30", "customer_free_cancels_30", "customer_cancel_pause_days",
      "provider_fee_percent", "provider_fee_max_cents", "premium_month_cents", "premium_year_cents", "provider_block_owing_cents", "widen_after_minutes", "trade_quiet_hours", "copy_customer_line", "copy_worker_line"]).then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.key, Number(r.value)]));
      const t = Object.fromEntries((data ?? []).map((r) => [r.key, String(r.value ?? "")]));
      setFee((f) => ({ pct: m.booking_fee_percent || f.pct, min: m.booking_fee_min_cents || f.min, max: m.booking_fee_max_cents || f.max, plus: m.plus_cents || f.plus, plusYear: m.plus_year_cents || f.plusYear,
        cancel: m.cancel_fee_cents || f.cancel, soon: m.worker_late_cancel_cents || f.soon, late: m.late_minutes || f.late, wait: m.noshow_wait_minutes || f.wait,
        window: m.worker_cancel_window_minutes || f.window, s30: m.strikes_offline_30 || f.s30, off: m.offline_days || f.off, s90: m.strikes_review_90 || f.s90,
        lc30: m.customer_late_cancels_30 || f.lc30, fc30: m.customer_free_cancels_30 || f.fc30, pause: m.customer_cancel_pause_days || f.pause, wpct: m.provider_fee_percent || f.wpct, wmax: m.provider_fee_max_cents || f.wmax, pmonth: m.premium_month_cents || f.pmonth, pyear: m.premium_year_cents || f.pyear,
        block: m.provider_block_owing_cents || f.block, widen: m.widen_after_minutes || f.widen, tquiet: m.trade_quiet_hours || f.tquiet,
        copyCustomer: t.copy_customer_line?.trim() || f.copyCustomer, copyWorker: t.copy_worker_line?.trim() || f.copyWorker }));
    });
  }, []);
  return fee;
}
// The two lines that say it all, wherever pricing is explained. The wording is edited in Admin, Settings, Wording;
// {min} {max} {plus} {pct} {wmax} {premium} fill in from the live prices.
const fill = (text: string, f: Fee) => text.replace(/\{(\w+)\}/g, (all, k: string) => ({ min: money(f.min), max: money(f.max), plus: money(f.plusYear), plusyear: money(f.plusYear),
  pct: pctLabel(f.wpct), wmax: money(f.wmax), premium: money(f.pyear), premiumyear: money(f.pyear) } as Record<string, string>)[k.toLowerCase()] ?? all);
export const customerLine = (f: Fee) => fill(f.copyCustomer, f);
export const workerLine = (f: Fee) => fill(f.copyWorker, f);
// With the Plus rule on (16 Dec): helping-hand jobs under the line are free for everyone, bigger ones need Plus. No booking fees.
const faq = (fee: Fee, pr: PlusRule): [string, [string, React.ReactNode][]][] => faqAll(fee, pr).map(([g, items]) => [g, items.filter((x): x is [string, React.ReactNode] => !!x)]);
const faqAll = (fee: Fee, pr: PlusRule): [string, ([string, React.ReactNode] | false)[]][] => [
  ["Getting help", [
    ["How fast can someone come?", `The moment you post, everyone available near you gets an alert at the same time. If nobody says they're available within ${fee.widen} minutes, workers further away are alerted too.`],
    ["What jobs can I post?", "You can post almost any job, including cleaning, gardening, moving, rubbish removal, handyman work, personal training, haircuts, beauty, cooking, social media, design, websites, photos and video, admin and bookkeeping. See every service at mahiman.app/services. You can't post passenger transport jobs."],
    ["Who sets the price?", "You set the price. It covers everything you list as included. Anything extra needs your approval in the app before it's done."],
    ["Do I get to choose who comes?", "Yes, you choose who comes. People who are available say so, and you see their photo, skills, verified licences, how often they turn up and how past customers rated them. You can sort them by cheapest, highest rated or earliest arrival, then choose."],
    ["Can I post jobs and do work?", "Yes. One account does both. You can switch between Get help and Do work at any time."],
  ]],
  ["Doing work", [
    ["Who can work on Mahi Man?", "Anyone aged 18 or over can work on Mahi Man, using their real name and photo. You verify your ID before you take your first job."],
    ["Do I need an ABN?", "No, you don't need an ABN. You can start without one."],
    pr.on && ["What does Mahi Man take?", `Nothing. You keep all of the price on every job. Jobs under ${money(pr.from)} are free to take. To take jobs of ${money(pr.from)} or more, you need Mahi Man Plus, ${money(pr.year)} a year.`],
    !pr.on && ["What does Mahi Man take?", `Mahi Man takes ${pctLabel(fee.wpct)} of the agreed price, never more than ${money(fee.wmax)} a job, and only when a customer selects you. We send you an invoice, and you have 7 days to pay it. If you owe ${money(fee.block)} or more, you can't take new jobs until it's paid. You can also go Premium for ${money(fee.pyear)} a year and keep 100%.`],
    ["How do I get paid?", "The customer pays you directly, by bank transfer or cash, when the job is finished."],
    ["Can I choose when I work?", "Yes, you choose when you work. Switch on when you're available, take only the jobs you want, and switch off when you're done."],
    ["What about jobs that need a licence?", "Jobs that need a licence, like electrical work or an RSA, only go to workers whose licence we've checked and found current."],
    ["Can I do deliveries?", "Yes, once we've checked your driver licence. Pick-up and delivery, moving and tip run jobs only go to licensed drivers. You carry goods only, never passengers."],
  ]],
  ["Tradies", [
    ["Do I need a tradie or a helping hand?", "You choose this first when you post a job. A tradie sends you a quote. A helping hand takes the price you set."],
    ["What's a tradie job?", "A tradie job is work done by a business, like plumbing, electrical work, air conditioning, painting, tiling, roofing, landscaping, cleaning, pest control, solar, mobile mechanic work, tax returns or catering. The business sends you a fixed quote."],
    ["Which jobs are a helping hand?", "Helping hand jobs include lawn mowing, yard tidy-ups, regular house cleaning, moving help, rubbish and tip runs, flat-pack assembly and small handyman jobs. You set the price, and a local worker takes the job."],
    ["Who can quote?", "A business can quote once its business profile is complete and we've checked its ABN and insurance. Licensed work, like electrical, plumbing, air conditioning or locksmith work, also needs the right licence. In Queensland, any quote over $3,300 for building work needs a QBCC licence."],
    ["What's Best quality?", "Best quality is one of three levels you can pick for a tradie job: Lowest price, Good value or Best quality. Best quality jobs go only to Premium tradies with the best record on Mahi Man. Plus members can ask for it."],
    ["How do I get a quote?", "To get a quote, post the job with photos. Every business available nearby is alerted at once. Each one can send a fixed quote that says what it includes and when they can come. You can select one, or say no to all of them."],
    ["What does it cost me?", "A tradie job has no booking fee. You pay the business their quote directly when the job is done."],
    ["I'm a business. How does it work?", <>{workerLine(fee)}{" "}
      <a className="arrow-link" href="/tradies" onClick={(e) => { e.preventDefault(); go("/tradies"); }}>See the business page {Icon.arrow("var(--emerald)")}</a></>],
    ["What if the customer goes quiet?", `Your quote stays open for ${fee.tquiet} hours. Sending a quote is free, and there's no contract.`],
  ]],
  ["Cancelling as a customer", [
    ["Can I cancel?", `Yes, you can cancel. It's free until your worker is on the way. After that, it costs ${money(fee.cancel)}, and all of it goes to your worker for their time.`],
    ["What if my worker is late?", `If your worker is more than ${fee.late} minutes later than the time they gave you, you can cancel for free. If they change their arrival time, you can accept the new time or cancel for free.`],
    ["What if my worker cancels or doesn't turn up?", "Your job goes straight back to the top of the list, and everyone who can take it is alerted. If your worker cancels close to the start time or doesn't turn up, you get credit and they get a strike."],
    ["What if I'm not home when they arrive?", `Your worker waits ${fee.wait} minutes. If they still can't get in, the job is cancelled, and the ${money(fee.cancel)} cancellation fee goes to them.`],
    !pr.on && ["Is the booking fee refunded?", "Yes, the booking fee is refunded if you cancel before your worker is on the way, or if your worker cancels. Once they're on the way, it isn't refunded."],
    ["What if I cancel a lot?", `If you cancel ${fee.fc30} posted jobs in 30 days, you can't post for ${fee.pause} days. Cancelling before you post never counts. After ${fee.lc30} late cancellations in 30 days, you pay for your next jobs upfront.`],
    ["What about storms or emergencies?", "If a storm or emergency stops a job, tell us through Get help. Nobody pays a cancellation fee."],
  ]],
  ["Cancelling as a worker", [
    ["Can I cancel a job I took?", `Yes. It's free if you cancel more than ${fee.window / 60} hour${fee.window === 60 ? "" : "s"} before the start. ${fee.soon === fee.cancel ? `Closer to the start, or once you're on the way, it costs ${money(fee.cancel)}.` : `Closer to the start, it costs ${money(fee.soon)}. Once you're on the way, it costs ${money(fee.cancel)}.`} A late cancellation also gives you a strike, and the fee goes to the customer as credit.`],
    ["I'm running late. What do I do?", "Change your arrival time in the app before it passes. You can do this once per job. The customer can accept the new time or cancel for free, and you don't get a strike."],
    ["What's a strike?", `A strike is a mark against your account. You get one for cancelling within ${fee.window / 60} hour${fee.window === 60 ? "" : "s"} of a job, cancelling while on the way, not turning up, or arriving more than ${fee.late} minutes late.`],
    ["What happens with strikes?", `If you get ${fee.s30} strikes in 30 days, you're offline for ${fee.off} days. If you get ${fee.s90} strikes in 90 days, we review your account. Each strike drops off after 90 days.`],
    ["What if the customer isn't home?", `Tap I'm here. If the customer still hasn't answered after ${fee.wait} minutes, you can cancel, and they pay you ${money(fee.cancel)} for your time.`],
    ["What if I have an emergency?", "Tell us what happened when you cancel. Your first emergency in 90 days has no fee and no strike."],
    ["What's my Turns up score?", "Your Turns up score shows how often you turn up on time for the jobs you take. Customers see it every time you say you're available."],
  ]],
  ["Payments and fees", [
    pr.on && ["What does it cost?", `Jobs under ${money(pr.from)} are free to post, with no booking fee. Jobs of ${money(pr.from)} or more need Mahi Man Plus, ${money(pr.year)} a year. Tradie jobs are always free for you. You pay your worker directly, by bank transfer or cash, when the job is done.`],
    pr.on && ["What does Plus give me?", `Jobs of ${money(pr.from)} or more, Best quality tradies, and local offers. Plus is ${money(pr.year)} a year, paid once, and doesn't renew by itself. If you're 60 or over, Plus is free once your ID confirms your age.`],
    !pr.on && ["What does it cost?", `When you select someone, you pay a booking fee of ${pctLabel(fee.pct)} of the job price, between ${money(fee.min)} and ${money(fee.max)}. Tradie jobs have no booking fee. You pay your worker directly, by bank transfer or cash.`],
    !pr.on && ["How do I pay the fee?", `You pay the booking fee by bank transfer. You can choose to get an invoice after each job, every week, or every 2 weeks on your payday. If you have credit, your fees come off it first.`],
    ["Is my card safe?", "Yes. Your card is stored by Stripe, our payment provider. We never see or keep your full card number."],
    !pr.on && ["Is there a way to pay less?", `Yes. Mahi Man Plus costs ${money(fee.plusYear)} a year. It gives you no booking fees on any job and access to Best quality tradies, so it suits people who book often. Customers aged 60 and over pay no booking fees.`],
    ["Can I give Mahi Man as a gift?", "Yes. A Mahi Man gift card of $50, $100 or $200 pays for any job on Mahi Man. You can text it from your phone, or we can email it on the day you pick, like Christmas morning. Buy one in the app under Profile, Money, Gift cards, or at mahiman.app/gift. Each gift card lasts 3 years."],
  ]],
  ["Local offers", [
    ["What are local offers?", "Local offers are local businesses saying thanks to the people who help each other: discounts in store or when you book, like money off a skip bin or at the hardware store. They come with Mahi Man Plus, for customers and workers, wherever you are. Tap Offers in the app to see them."],
    ["How do I use one?", "Open the offer and show the code at the counter, or quote it when you book. Each business sets its own terms."],
    ["I own a business. How do I join?", "Apply on our Partner with us page. We check your ABN and your offer, usually within a day. Your offer goes live once the first month is paid, and there's no contract. On Get work Premium or Mahi Man for Business, your offer is free: list it from your business console."],
  ]],
  ["Safety and trust", [
    ["Who's coming to my place?", "The person who comes has had their ID checked by hand. You see their photo, skills and how past customers rated them before you choose them."],
    ["Who sees my address?", "Only the worker who takes your job sees your address. Everyone else sees just your suburb."],
    ["Will they get my phone number?", "No. Phone numbers and emails are never shown. You message each other in the app."],
    ["Can I see when they're on the way?", "Yes. From when your worker taps \"I'm on my way\" until they arrive, you see them on a map. Their location is never shared at any other time."],
    ["What if it's not done right?", "Don't pay yet. Report it in the app and we'll sort it out with both of you."],
    ["How do reviews work?", "Only people who booked each other can leave a review. Customers rate workers on being on time, being prepared, quality, communication and friendliness. Workers rate customers on the job description, being ready, paying on time and respect. Neither of you sees the other's review until you've both left one, or until 7 days have passed."],
    ["What happens to my ID photos?", "Only the Mahi Man team sees your ID photos, and they're deleted as soon as your check is done."],
  ]],
];

export function Landing() {
  useEffect(() => { const id = location.hash.slice(1); if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 300); }, []);
  const [cats, setCats] = useState<Category[]>([]);
  // Every price and rule, from the live settings.
  const fee = useSiteFees();
  const pr = usePlusRule();
  const [open, setOpen] = useState<{ id: string; job_name: string; category: string | null; icon: string; suburb: string; asap: boolean; pay_cents: number }[]>([]);
  useEffect(() => {
    sb.from("categories").select("*").eq("active", true).order("sort").then(({ data }) => setCats((data ?? []) as Category[]));
    rpc<typeof open>("jobs_feed", {}).then((r) => setOpen((r ?? []).slice(0, 3))).catch(() => {});
  }, []);

  const [slide, setSlide] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => { if (hold) return; const t = setInterval(() => setSlide((x) => (x + 1) % HERO.length), 2500); return () => clearInterval(t); }, [hold]);
  const pickSlide = (k: number) => { setSlide(k); setHold(true); window.setTimeout(() => setHold(false), 6000); };

  return (
    <div className="ld">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={link("/")}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>

      {/* Understood in a second: a full-width photo of the help people book, changing every 2.5 seconds, the job named on it. */}
      <section className="bz-hero3 ld-home" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
        {HERO.map(([t, id], k) => <img key={t} className={k === slide ? "on" : ""} src={id} alt={t} loading={k < 2 ? "eager" : "lazy"} />)}
        <div className="bz-hero3-in ld-wrap">
          <h1>Get Help On Demand</h1>
          <p className="bz-use">Make your life easier</p>
          <div className="ld-home-ctas">
            <a className="btn lime" href="/post" onClick={link("/post")}>{Icon.plus("var(--ink)")}Post a job</a>
            <a className="btn white" href="/find" onClick={link("/find")}>{Icon.person("var(--ink)")}Find work</a>
          </div>
          <div className="bz-dots">{HERO.map(([t], k) => <button key={t} className={k === slide ? "on" : ""} onClick={() => pickSlide(k)} aria-label={t} />)}</div>
        </div>
      </section>

      <section className="ld-why" id="why">
        <div className="ld-wrap ld-why-in">
          <div className="ld-why-phone" aria-hidden="true">
            {["post", "find", "choose", "done"].map((f) => <img key={f} src={web(`/how/${f}.jpg`)} alt="" />)}
          </div>
          <div className="ld-why-text">
            <h2><img src="/mahi-head.png" alt="" />Why Mahi Man</h2>
            <div className="ld-why-row">
              {([["Fast help", "Post a job in a few taps. Everyone free nearby sees it straight away."], ["Clear price", "You set the price up front, so there are no surprises."],
                ["Verified help", "Every worker's ID is checked. You can see their past work and who recommends them."], ["Pay direct", "You pay your worker directly, by cash or bank transfer, once the job is done."]] as const).map(([t, x]) => (
                <div key={t} className="ld-why-item"><b>{t}</b><span>{x}</span></div>
              ))}
            </div>
            <div className="ld-why-bars" aria-hidden="true"><i /><i /><i /><i /></div>
          </div>
          <img className="ld-why-mascot" src="/mascot.png" alt="" aria-hidden="true" />
        </div>
      </section>

      <section className="ld-sec">
        <div className="ld-wrap">
          <h2>Whatever's on your list</h2>
          <h3 className="sh ld-sub">Most booked</h3>
          <div className="ld-uses">
            {USES.map(([t, d, id]) => (
              <a key={t} className="ld-use" href="/post" onClick={link("/post")}>
                <Photo className="ld-use-photo" src={UNS(id, 900)} alt={t} />
                <b>{t}</b>
                <span>{d}</span>
              </a>
            ))}
          </div>
          <h3 className="sh ld-sub ld-sub-more">More services</h3>
          <div className="ld-more">
            {cats.filter((c) => !USES.some(([t]) => t === c.name) && CAT_PHOTO[c.icon ?? ""]).slice(0, 8).map((c) => (
              <a key={c.id} href="/services" onClick={(e) => { e.preventDefault(); go("/services"); }}>
                <img src={UNS(CAT_PHOTO[c.icon!], 500)} alt="" loading="lazy" /><b>{c.name}</b>
              </a>
            ))}
          </div>
          <a className="btn stone ld-allbtn" href="/services" onClick={(e) => { e.preventDefault(); go("/services"); }}>{cats.length ? `See all ${cats.length} services` : "See all services"} {Icon.arrow("currentColor")}</a>
        </div>
      </section>

      <HowItWorks link={link} />

      <section className="ld-earn" id="earn">
        <div className="ld-wrap ld-earn-in">
          <div className="ld-earn-text">
            <h2>Make more mahi</h2>
            <p>{workerLine(fee)}</p>
            <ul>
              <li>{Icon.tick("var(--lime)", 18)} See every new job the moment it's posted</li>
              <li>{Icon.tick("var(--lime)", 18)} Get paid in cash or by bank transfer</li>
              <li>{Icon.tick("var(--lime)", 18)} You don't need an ABN to start</li>
            </ul>
            <a className="btn lime" href="/find" onClick={link("/find")}>See jobs near you {Icon.arrow("var(--ink)")}</a>
          </div>
          {open.length > 0 ? (
            <div className="ld-jobs">
              <h3 className="sh ld-jobs-k">Open now</h3>
              {open.map((j) => (
                <a key={j.id} className="ld-job" href="/find" onClick={link("/find")}>
                  <CatIcon name={j.icon} size={26} color="var(--lime)" />
                  <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}><b>{j.job_name}</b><span>{j.category}, {j.suburb}{j.asap ? ", needed now" : ""}</span></span>
                  <span className="p">{jobPay(j.pay_cents)}</span>
                </a>
              ))}
            </div>
          ) : <Photo className="ld-earn-photo" src={UNS("1724556295135-ff92b9aa0a55", 1000)} alt="A local doing yard work" />}
        </div>
      </section>

      <section className="ld-sec">
        <div className="ld-wrap ld-faq">
          <h2>Common questions</h2>
          <div className="ld-faq-groups">
            {faq(fee, pr).map(([group, items]) => (
              <div key={group} className="ld-faq-group">
                <h3 className="sh">{group}</h3>
                {items.map(([q, a]) => <details key={q}><summary>{q}{Icon.down("var(--muted)")}</summary><p>{a}</p></details>)}
              </div>
            ))}
          </div>
        </div>
      </section>

      <GetApp />

      <SiteFooter />
    </div>
  );
}

// Website frame for documents (terms, privacy, help, pricing) on a computer or phone browser: the site's own header,
// a green band with the title, one readable column, and the footer. In the app the same pages keep the app look.
export function WebDoc({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="ld wd-page">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>
      <section className="wd-hero"><div className="ld-wrap"><h1>{title}</h1>{sub && <p>{sub}</p>}</div></section>
      <main className="ld-wrap wd-body">{children}</main>
      <SiteFooter />
    </div>
  );
}

// Website frame for a short app flow opened in a browser (buy a gift card, set a new password): site header and footer, the flow in the middle.
export function WebShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ld ws-page">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>
      <main className="ws-main"><div className="ws-app">{children}</div></main>
      <SiteFooter />
    </div>
  );
}

// The one top menu for every page of the website. Never pass a page its own version.
export function LdLinks() {
  const urls = useStores();
  return (
    <>
      <nav className="ld-links"><a href="/#how" onClick={(e) => { if (location.pathname === "/") return; e.preventDefault(); go("/#how"); window.setTimeout(() => document.getElementById("how")?.scrollIntoView({ behavior: "smooth" }), 300); }}>How it works</a>
        <a href="/services" onClick={(e) => { e.preventDefault(); go("/services"); }}>Services</a>
        <a href="/business" onClick={(e) => { e.preventDefault(); go("/business"); }}>For business</a>
        <a className="ld-tr" href="/tradies" onClick={(e) => { e.preventDefault(); go("/tradies"); }}>For tradies</a></nav>
      {(urls && STORES.some(([, k]) => urls[k])
        ? <StoreBadges small />
        : <a className="btn small ld-nav-cta" href="#app" onClick={(e) => { e.preventDefault(); if (document.getElementById("app")) toApp(); }}>Join the launch</a>)}
    </>
  );
}

// The one way in. Before the app is in the stores: join the launch, and we email the TestFlight pilot link.
// Once listed: on a computer, scan the code; on a phone, the store buttons. Both go through /get.
const STORES: [string, string][] = [["App Store", "app_store_url"], ["Google Play", "play_store_url"]];
let storeCache: Record<string, string> | null = null;
function useStores() {
  const [urls, setUrls] = useState(storeCache);
  useEffect(() => {
    if (storeCache) return;
    sb.from("settings").select("key,value").in("key", [...STORES.map(([, k]) => k), "testflight_url"])
      .then(({ data }) => { storeCache = Object.fromEntries((data ?? []).filter((r) => r.value).map((r) => [r.key, r.value])); setUrls(storeCache); });
  }, []);
  return urls;
}

function GetApp({ full }: { full?: boolean }) {
  const urls = useStores();
  // Listed once either store has Mahi Man. Until the App Store does, iPhones get the TestFlight beta.
  const listed = !!urls && STORES.some(([, k]) => urls[k]);
  const links: [string, string][] = urls ? [
    ...(urls.app_store_url ? [["Get it on the App Store", urls.app_store_url]] : urls.testflight_url ? [["Get the iPhone beta", urls.testflight_url]] : []),
    ...(urls.play_store_url ? [["Get it on Google Play", urls.play_store_url]] : []),
  ] as [string, string][] : [];
  const [svg, setSvg] = useState("");
  useEffect(() => { if (listed) QRCode.toString(`${location.origin}/get`, { type: "svg", margin: 0, color: { dark: "#14211c", light: "#00000000" } }).then(setSvg); }, [listed]);
  if (!urls) return <section className={`ld-app${full ? " full" : ""}`} id="app" />;
  if (!listed) return <JoinLaunch full={full} />;
  return (
    <section className={`ld-app${full ? " full" : ""}`} id="app">
      <div className="ld-wrap ld-app-in">
        <div className="ld-app-text">
          <h2>Get the Mahi Man app</h2>
          <p>Post a job or find work near you.</p>
          {desktop()
            ? <span className="ld-app-how">{Icon.arrow("var(--emerald)")} Point your phone's camera at the code</span>
            : <div className="ld-stores">{links.map(([label, href]) => <a key={href} className="btn primary" href={href}>{label}</a>)}</div>}
        </div>
        {desktop() && <span className="ld-qr" aria-label="QR code to open Mahi Man on your phone" dangerouslySetInnerHTML={{ __html: svg }} />}
      </div>
    </section>
  );
}

const TESTFLIGHT_APP = "https://apps.apple.com/app/testflight/id899247664";

// The store buttons, in the header and the footer. Google Play, plus the App Store once listed (the TestFlight beta until then).
// In the header on a phone, only the button for that phone shows, so it fits beside the logo.
const PLAY_ICON = (
  <svg width="22" height="24" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3.6 2.2 13.4 12 3.6 21.8c-.4-.2-.6-.6-.6-1.1V3.3c0-.5.2-.9.6-1.1z" fill="#00d3ff" />
    <path d="M16.8 8.6 13.4 12 3.6 2.2c.3-.2.8-.2 1.2 0l12 6.4z" fill="#00f076" />
    <path d="M16.8 15.4 4.8 21.8c-.4.2-.9.2-1.2 0l9.8-9.8 3.4 3.4z" fill="#ff3a44" />
    <path d="M20.4 13.1 16.8 15.4 13.4 12l3.4-3.4 3.6 2.3c.8.5.8 1.7 0 2.2z" fill="#ffd500" />
  </svg>
);
const APPLE_ICON = (
  <svg width="22" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="#fff">
    <path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.97-3.46-1.07-1.57-2.74-1.78-3.33-1.8-1.42-.14-2.77.83-3.49.83-.72 0-1.83-.81-3.01-.79-1.55.02-2.98.9-3.78 2.29-1.61 2.8-.41 6.94 1.16 9.21.77 1.11 1.68 2.36 2.88 2.31 1.16-.05 1.59-.75 2.99-.75 1.4 0 1.79.75 3.01.72 1.24-.02 2.03-1.13 2.79-2.25.88-1.29 1.24-2.53 1.26-2.6-.03-.01-2.42-.93-2.45-3.71zM14.08 5.85c.64-.77 1.07-1.85.95-2.92-.92.04-2.03.61-2.69 1.38-.59.68-1.11 1.77-.97 2.82 1.03.08 2.07-.52 2.71-1.28z" />
  </svg>
);

export function StoreBadges({ small, stack }: { small?: boolean; stack?: boolean }) {
  const urls = useStores();
  if (!urls) return null;
  const apple = urls.app_store_url ? { href: urls.app_store_url, top: "Download on the", name: "App Store" }
    : urls.testflight_url ? { href: urls.testflight_url, top: "iPhone beta on", name: "TestFlight" } : null;
  const play = urls.play_store_url ? { href: urls.play_store_url, top: "Get it on", name: "Google Play" } : null;
  // Both stores always show, Google Play first. In the header on a phone they shrink to the store logos.
  const showPlay = play;
  const showApple = apple;
  return (
    <span className={`ld-badges${small ? " small" : ""}${stack ? " stack" : ""}`}>
      {showPlay && <a className="ld-badge" href={play.href} target="_blank" rel="noopener" aria-label={`${play.top} ${play.name}`}>{PLAY_ICON}<span><small>{play.top}</small><b>{play.name}</b></span></a>}
      {showApple && <a className="ld-badge" href={apple.href} target="_blank" rel="noopener" aria-label={`${apple.top} ${apple.name}`}>{APPLE_ICON}<span><small>{apple.top}</small><b>{apple.name}</b></span></a>}
    </span>
  );
}

// The footer on every web page: who we are and the store buttons on the left, the links on the right.
export function SiteFooter() {
  const nav = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); go(to); };
  return (
    <footer className="ld-foot">
      <div className="ld-wrap ld-foot-grid">
        <div className="ld-foot-brand">
          <a className="brand" href="/" onClick={nav("/")}><Logo /> Mahi Man</a>
          <p><b>Get Help On Demand</b><br />Make your life easier</p>
          <StoreBadges stack />
        </div>
        <nav className="ld-foot-col">
          <b>Mahi Man</b>
          <a href="/#how" onClick={(e) => { if (location.pathname === "/") return; e.preventDefault(); go("/#how"); window.setTimeout(() => document.getElementById("how")?.scrollIntoView({ behavior: "smooth" }), 300); }}>How it works</a>
          <a href="/services" onClick={nav("/services")}>All services</a>
          <a href="/business" onClick={nav("/business")}>For business</a>
          <a href="/tradies" onClick={nav("/tradies")}>For tradies</a>
          <a href="/partners" onClick={nav("/partners")}>Partner with us</a>
          <a href="/gift" onClick={nav("/gift")}>Buy a gift card</a>
          <a href="/support" onClick={nav("/support")}>Help</a>
        </nav>
        <nav className="ld-foot-col">
          <b>Legal</b>
          <a href="/terms" onClick={nav("/terms")}>Terms of use</a>
          <a href="/privacy" onClick={nav("/privacy")}>Privacy policy</a>
          <a href="/support#delete">Delete your account</a>
        </nav>
      </div>
      <div className="ld-wrap ld-foot-end">© {new Date().getFullYear()} Mahi Man, made in Australia</div>
    </footer>
  );
}

// Join the launch: name and email, then the link to get the app straight away (the iPhone pilot runs on TestFlight).
function JoinLaunch({ full }: { full?: boolean }) {
  const [f, setF] = useState({ first: "", last: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ first: string; link: string | null } | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { const link = await rpc<string | null>("join_launch", { p_first: f.first, p_last: f.last, p_email: f.email }); setDone({ first: f.first.trim(), link: link || null }); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  }
  return (
    <section className={`ld-app${full ? " full" : ""}`} id="app">
      <div className="ld-wrap">
        {done?.link ? <JoinedGetApp first={done.first} link={done.link} /> : (
          <>
            <div className="ld-app-text">
              <h2>Join the launch</h2>
              <p>Mahi Man is opening to a pilot group first. Join now to get the app straight away.</p>
            </div>
            {done ? (
              <div className="ld-joined">{Icon.shieldTick("var(--emerald)")}<span><b>You're on the list, {done.first}.</b><span>The app link is on its way.</span></span></div>
            ) : (
              <form className="ld-join" onSubmit={submit}>
                <input aria-label="First name" placeholder="First name" autoComplete="given-name" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} required />
                <input aria-label="Last name" placeholder="Last name" autoComplete="family-name" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} required />
                <input aria-label="Email" placeholder="Email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
                <button className="btn primary" disabled={busy}>{busy ? "Joining…" : "Join the launch"}</button>
              </form>
            )}
            {err && <p className="ld-join-err">{err}</p>}
          </>
        )}
      </div>
    </section>
  );
}

// After joining: three steps to the app. On a computer, a code to scan with the iPhone.
function JoinedGetApp({ first, link }: { first: string; link: string }) {
  const [svg, setSvg] = useState("");
  const onPc = desktop();
  const android = /Android/.test(navigator.userAgent);
  useEffect(() => { if (onPc) QRCode.toString(link, { type: "svg", margin: 0, color: { dark: "#14211c", light: "#00000000" } }).then(setSvg); }, [link, onPc]);
  if (android) return (
    <div className="ld-app-text"><h2>You're in, {first}.</h2><p>The pilot starts on iPhone. Mahi Man is coming to Android, and you're on the list for it.</p></div>
  );
  const steps: [string, string, string | null][] = [
    ["Get TestFlight", "Apple's free app for trying apps before they're in the App Store.", onPc ? null : TESTFLIGHT_APP],
    ["Get Mahi Man", "Mahi Man opens in TestFlight. Tap Accept, then tap Install.", onPc ? null : link],
    ["Open Mahi Man and sign up", "Add your photo and you're ready to post a job or find work.", null],
  ];
  return (
    <div className="ld-got">
      <div className="ld-got-text">
        <h2>You're in, {first}.</h2>
        <p>{onPc ? "Scan the code with your iPhone camera, then follow the steps." : "Follow these three steps to get on Mahi Man."}</p>
        <ol className="ld-got-steps">
          {steps.map(([t, x, href], i) => (
            <li key={t}>
              <span className="ld-n">{i + 1}</span>
              <span className="ld-got-t"><b>{t}</b><span>{x}</span></span>
              {href && <a className={`btn ${i === 1 ? "primary" : "stone"} small`} href={href}>{i === 0 ? "Get TestFlight" : "Get Mahi Man"}</a>}
            </li>
          ))}
        </ol>
      </div>
      {onPc && <span className="ld-qr" aria-label="QR code to get Mahi Man on your iPhone" dangerouslySetInnerHTML={{ __html: svg }} />}
    </div>
  );
}

// Any app screen opened in a browser (the website's Post a job and Find work lead here): get the app.
// Green hero like the app's Home: our line, the store buttons on a phone, the code to scan on a computer.
export function GetAppPage() {
  const urls = useStores();
  const [svg, setSvg] = useState("");
  const work = /^\/(find|work)/.test(location.pathname);
  const pc = desktop();
  useEffect(() => { if (pc) QRCode.toString(`${location.origin}/get`, { type: "svg", margin: 0, color: { dark: "#14211c", light: "#00000000" } }).then(setSvg); }, [pc]);
  return (
    <div className="ld">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go("/"); }}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>
      <section className="ga">
        <div className="ld-wrap ga-in">
          <div className="ga-text">
            <h1>{work ? "Find work near you" : "Get Help On Demand"}</h1>
            <p>{work ? "Get the Mahi Man app to see jobs near you." : "Make your life easier"}</p>
            {urls && !pc && <StoreBadges />}
            {urls && pc && <div className="ga-scan">
              <span className="ga-qr" aria-label="QR code to get Mahi Man on your phone" dangerouslySetInnerHTML={{ __html: svg }} />
              <span className="ga-how"><b>Scan with your phone's camera</b><StoreBadges stack /></span>
            </div>}
          </div>
          <img className="ga-mascot" src="/mascot.png" alt="" />
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}

// How it works: the real app screens for each step, customers and workers on their own tab.
const HOW = {
  help: { tab: "Get help", line: "Post a job, select your help and get the job done.", cta: ["Post a job", "/post"], steps: [
    ["Post a job", "Add a photo, say what needs doing and set your price.", web("/how/post.jpg")],
    ["Select help", "People who are free say they're available. Check their past work, reviews and ID check, then select one.", web("/how/choose.jpg")],
    ["Job done", "Check the after photos and pay when you're happy.", web("/how/done.jpg")]] },
  work: { tab: "Do work", line: "See the work, accept a job and get paid.", cta: ["See jobs near you", "/find"], steps: [
    ["See the work", "Switch on when you're available and see the jobs near you.", web("/how/find.jpg")],
    ["Accept the job", "Say you're available for the jobs you want. The customer selects who does the job.", web("/how/keen.jpg")],
    ["Get paid", "Do the job, add the after photos, and get paid in cash or by bank transfer.", web("/how/paid.jpg")]] },
} as const;
type Side = keyof typeof HOW;

function HowItWorks({ link }: { link: (to: string) => (e: React.MouseEvent) => void }) {
  const [side, setSide] = useState<Side>("help");
  const d = HOW[side];
  const tabs = (
    <div className="hw-tabs" role="tablist">
      {(Object.keys(HOW) as Side[]).map((k) => <button key={k} role="tab" aria-selected={side === k} className={side === k ? "on" : ""} onClick={() => setSide(k)}>{HOW[k].tab}</button>)}
    </div>
  );
  const cta = <a className="btn primary" href={d.cta[1]} onClick={link(d.cta[1])}>{d.cta[0]} {Icon.arrow("#fff")}</a>;
  return (
    <section className="ld-sec alt" id="how"><div className="ld-wrap">
      <div className="hw-head"><h2>How it works</h2>{tabs}</div>
      <p className="hw-line">{d.line}</p>
      <div className="hw-a">
        {d.steps.map(([t, x, img], i) => (
          <div key={t} className="hw-a-step">
            <div className="hw-phone"><img src={img} alt={t} /></div>
            <div className="hw-a-t"><span className="ld-n">{i + 1}</span><span><b>{t}</b><span>{x}</span></span></div>
          </div>
        ))}
      </div>
      {cta}
    </div></section>
  );
}
