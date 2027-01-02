import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/montserrat";
import "./styles.css";
import "./styles-customer.css";
import "./styles-worker.css";
import "./styles-shared.css";
import App from "./App";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { go } from "./lib/router";

// Android: white status bar icons over the green header (iOS already does this).
if (Capacitor.getPlatform() === "android") {
  SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => {});
  // Android back button: back a screen, or tuck the app away from the first screen (never quits mid-task).
  // A screen opened on top (a job, cancel, a picker) isn't a page of its own: back closes it with its own Back or Close button first.
  import("@capacitor/app").then(({ App: Native }) => Native.addListener("backButton", ({ canGoBack }) => {
    const top = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].pop();
    const shut = top?.querySelector<HTMLButtonElement>('button[aria-label="Back"], button[aria-label="Close"]');
    if (shut) { shut.click(); return; }
    if (canGoBack) history.back(); else Native.minimizeApp();
  }));
}

// Typing never happens behind the keyboard: once the keyboard is up, the field being typed in scrolls into the middle of
// what's left of the screen (sign in, sign up, every form, in both apps). On the web it runs when a field is tapped.
const fieldInView = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el || !el.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select, [contenteditable=true]")) return;
  // The chat box sits on the keyboard already; scrolling would only move the conversation.
  if (el.closest(".chat-compose")) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
};
if (Capacitor.isNativePlatform()) {
  import("@capacitor/keyboard").then(({ Keyboard }) => { Keyboard.addListener("keyboardDidShow", () => setTimeout(fieldInView, 30)); }).catch(() => {});
}
document.addEventListener("focusin", () => setTimeout(fieldInView, 350));
// The app shrinks above the keyboard after the field is focused (native resize): bring the field back into view then too.
window.addEventListener("resize", () => setTimeout(fieldInView, 50));
window.visualViewport?.addEventListener("resize", () => setTimeout(fieldInView, 50));

// iPhone: follow the phone's own text size (Settings, Accessibility, Larger Text), like Android already does.
// Capped so the biggest sizes still fit the screens; re-read when the app comes back to the front.
if (Capacitor.getPlatform() === "ios") {
  Promise.all([import("@capacitor/text-zoom"), import("@capacitor/app")]).then(([{ TextZoom }, { App: Native }]) => {
    const fit = () => TextZoom.getPreferred().then(({ value }) => TextZoom.set({ value: Math.min(Math.max(value, 1), 1.35) })).catch(() => {});
    fit();
    Native.addListener("resume", fit);
  });
}

// Dev server only: /dev/workerjob opens the real worker job page on a sample accepted job (read only, nothing saved).
if (import.meta.env.DEV && location.pathname === "/dev/workerjob") {
  Promise.all([import("./worker/WorkerJob"), import("./lib/session"), import("./ui/kit")]).then(([{ WorkerJob }, { SessionProvider }, { ToastProvider }]) => {
    const job = { id: "00000000-0000-0000-0000-0000000000d1", status: "accepted", job_type_id: 8, suburb_id: 21, customer_id: "00000000-0000-0000-0000-0000000000c1",
      title: "Mow the lawn", address: "27 Pease Street", price_cents: 12000, extra_cents: 0, asap: false, eta_at: null, on_way_at: null, arrived_at: null,
      start_at: new Date(Date.now() + 2 * 3600000).toISOString(), done_items: [] };
    createRoot(document.getElementById("root")!).render(<SessionProvider><ToastProvider><div className="app wk-job"><WorkerJob job={job as never} onChanged={() => {}} onLeave={() => location.reload()} /></div></ToastProvider></SessionProvider>);
  });
} else
// Dev server only: /dev/profile shows the real Profile tab with a sample worker (src/dev/profile.tsx).
if (import.meta.env.DEV && location.pathname === "/dev/profile") {
  import("./dev/profile").then(({ devProfile }) => devProfile());
} else
// Dev server only: /dev/screens?s=offline|payments|offers|past|done shows that real screen with sample data (nothing is read or saved).
if (import.meta.env.DEV && location.pathname === "/dev/screens") {
  Promise.all([import("./lib/supabase"), import("./lib/session"), import("./ui/kit"), import("./worker/Offline"), import("./ui/Payments"), import("./ui/LocalOffers"), import("./worker/PastJobs"), import("./ui/Chat"), import("./customer/Book"), import("./customer/Track"), import("./bizapp/BizApp"), import("./worker/Work"), import("./worker/Signup"), import("./worker/Skills")])
    .then(([{ sb }, { SessionCtx }, { ToastProvider }, { Offline }, { PaymentsPage }, { OffersPage }, { WorkPastJobs: PastJobs }, { ChatScreen }, { Book }, { Track }, { BizApp }, { Work, OfferScreen }, { Signup }, { JobsAndSkills }]) => {
    const d = (n: number) => new Date(Date.now() + n * 86400e3).toISOString();
    const rows: Record<string, unknown> = {
      worker_offline_summary: { missed_count: 0, missed_cents: 0, missed: [], days: [6, 2, 1, 2, 3, 4, 1], busy_day: 1, busy_part: "evening", last_paid_cents: 5000, alarm_at: null, week_cents: 5000, week_jobs: 1, month_cents: 27000, month_jobs: 4 },
      jobs_if_online: [], my_work_hours: null, gift_autoclaim: 0, plus_rule: { on: true, from: 10000, year: 9900 },
      my_payments: { mode: "bank", card_live: false, rates: { payg: 0, payg_min: 0, topup: 0, topup_min: 0, plus: 9900, plus_min: 9900, plus_cents: 9900, plus_year: 9900, auto_topup: 0, auto_below: 0 },
        balance: 0, gift_balance: 0, gift_from: null, plus_until: "2027-11-22T23:49:18Z", plus_renew: false, plus_order: null, auto_topup: false, card: null,
        pay: {}, log: [], topups: [], gifts: [] },
      payment_history: [{ kind: "plus", title: "Mahi Man Plus", amount: 9900, at: "2026-11-22T23:49:18Z", via: "bank", note: "1 year" }],
      partner_offers: [{ id: 8, title: "10% off any canyoning trip", business: "Cairns Canyoning", type: "Tours", km: 2, photo: "partner-8-1796971231807.jpg", featured: true, until: "2027-03-31" },
        { id: 91, title: "Free coffee with any breakfast", business: "Sample cafe", type: "Cafe", km: 1.2, photo: "/work/hospitality.jpg", featured: false, until: null },
        { id: 92, title: "2 for 1 bunches of fresh flowers", business: "Sample florist", type: "Flowers", km: 3.4, photo: "/work/florist.jpg", featured: false, until: "2027-02-14" },
        { id: 93, title: "$10 off your first dance class", business: "Sample dance studio", type: "Classes", km: 4.8, photo: "/work/dance.jpg", featured: false, until: null }],
      areas: [{ id: 1, name: "Cairns", active: true }],
      // A worker (Do work, s=work): set up, with jobs near them.
      worker_status: { steps: { photo: true, id_and_bank: true, abn: true, area: true, jobs: true }, approved: true, suspended: false, pilot: false, id_status: "verified", id_note: null },
      available_jobs_v2: [
        { id: "o1", job_name: "Sort and pack a wardrobe", category: "Home help", suburb: "Edge Hill", distance_km: 2.7, earn_cents: 8000, max_hours: 2, asap: true, start_at: d(0), details: "Sort clothes into keep, give away and bin, then pack the keep pile into boxes.", included: ["Sorting", "Packing"], excluded: [], cover_path: "/work/organising.jpg", photo_count: 1, video_path: null, customer_id: "c1", customer_name: "Nina", customer_photo: null, customer_verified: true, customer_rating: 4.9, customer_jobs: 6, customer_since: d(-200), others_keen: 1, invited_me: false, pay_method: "bank" },
        { id: "o2", job_name: "Two-bedroom unit clean", category: "Cleaning", suburb: "Parramatta Park", distance_km: 1.7, earn_cents: 9000, max_hours: 3, asap: true, start_at: d(0), details: "", included: [], excluded: [], cover_path: "/hero/cleaning.jpg", photo_count: 1, video_path: null, customer_id: "c2", customer_name: "Sam", customer_photo: null, customer_verified: true, customer_rating: 5, customer_jobs: 3, customer_since: d(-90), others_keen: 0, invited_me: false },
        { id: "o3", job_name: "Build a flat-pack bookshelf", category: "Handy jobs", suburb: "Whitfield", distance_km: 3.3, earn_cents: 7000, max_hours: 2, asap: true, start_at: d(0), details: "", included: [], excluded: [], cover_path: "/hero/assembly.jpg", photo_count: 1, video_path: null, customer_id: "c3", customer_name: "Aroha", customer_photo: null, customer_verified: true, customer_rating: 4.8, customer_jobs: 2, customer_since: d(-30), others_keen: 0, invited_me: false }],
      job_types: [{ id: 1, name: "Handy jobs", slug: "handy", active: true }], suburbs: { name: "Cairns City", lat: -16.92, lng: 145.77, areas: { state: "QLD", country: "AU" } },
      person_card: [{ id: "x", full_name: "Grant Goes", avatar_url: null, rating: 5, jobs_done: 12 }], job_photos: [], extra_requests: [], reviews: null,
      // A set-up tradie on pay per lead (Business app Billing and Credit), with the live prices and packs.
      trade_status: { owed: [], plan: { premium: false }, trades: ["Plumbing"], business_name: "Sample Plumbing", abn: true, insured: true, licences: [], pending_licences: [], can_trade: true,
        block_cents: 5000, owing_cents: 0, offer: null, order: null, launch: null, premium_now: { n: 0, photos: [] }, won_this_month: 1, pay: { trading_name: "Mahi Man", legal_name: "Find Fit People Pty Ltd", abn: "17640157811", bsb: "084472", account: "815213488", account_name: "Find Fit People PTY LTD" },
        prices: { year_cents: 99900, month_cents: 9700, fee_pct: 0, block_cents: 5000 } },
      my_leads: { prices: [{ upto: 49999, cents: 2000 }, { upto: 199999, cents: 5000 }, { upto: null, cents: 5000 }], leads: [] },
      premium_examples: [{ name: "Bathroom renovation", skill: "Renovations", lo: 1080000, hi: 2160000 }, { name: "Queenslander exterior", skill: "Painting", lo: 970000, hi: 2590000 }, { name: "Medium deck", skill: "Decking", lo: 865000, hi: 1730000 }, { name: "Battery", skill: "Solar and battery", lo: 865000, hi: 1620000 }, { name: "Pool fence, glass", skill: "Fencing", lo: 487500, hi: 1297500 }, { name: "Tile roof restoration", skill: "Roofing", lo: 432500, hi: 1190000 }],
      my_trade_credit: { balance: 13500, premium: false, premium_over: 199999, open: null, packs: [{ pay: 10000, credit: 10000 }, { pay: 25000, credit: 27500 }, { pay: 50000, credit: 57500 }],
        pay: { trading_name: "Mahi Man", legal_name: "Find Fit People Pty Ltd", abn: "17640157811", bsb: "084472", account: "815213488", account_name: "Find Fit People PTY LTD" },
        log: [{ delta: 27500, kind: "topup", note: "Top-up TU-48", at: d(-10) }, { delta: -5000, kind: "lead", note: "Hot water system, Edge Hill", at: d(-8) }, { delta: -2000, kind: "lead", note: "Leaking tap, Manunda", at: d(-3) }, { delta: -7000, kind: "lead", note: "Blocked drain, Earlville", at: d(-1) }] },
      // Jobs near them they can't take yet (Do work, s=work&on), each with what's missing.
      all_jobs_for_worker: [
        { id: "r1", job_name: "Move a fridge and washing machine", category: "Moving", suburb: "Manunda", distance_km: 3.1, earn_cents: 12000, asap: false, start_at: new Date(new Date(Date.now() + 86400e3).setHours(9, 0, 0, 0)).toISOString(), cover_path: "/hero/moving.jpg", details: "Fridge and washing machine from a ground-floor unit to a house 2 km away. Trolley and ute needed.", included: ["Loading", "Driving", "Unloading"], excluded: [], customer_name: "Mere", customer_verified: true, customer_id: "c4", pay_method: "bank", can_take: false, missing: [{ key: "driver", label: "Driver licence", fix: "driver" }] },
        { id: "r2", job_name: "Mow and edge a big back yard", category: "Gardening", suburb: "Earlville", distance_km: 4.6, earn_cents: 9500, asap: true, start_at: d(0), cover_path: "/site/trade-landscaping.jpg", details: "Mow, edge and blow a big back yard.", included: [], excluded: [], customer_name: "Tama", customer_id: "c5", can_take: false, missing: [{ key: "vehicle", label: "A vehicle", fix: "vehicle" }] },
        { id: "r3", job_name: "Kids' party face painting", category: "Entertainment", suburb: "Redlynch", distance_km: 8.2, earn_cents: 18000, asap: false, start_at: new Date(new Date(Date.now() + 3 * 86400e3).setHours(14, 0, 0, 0)).toISOString(), cover_path: "/work/entertainment.jpg", details: "Face painting for ten kids at a 6th birthday, 2 hours.", included: [], excluded: [], customer_name: "Lena", customer_id: "c6", can_take: false, missing: [{ key: "cred:4", label: "Blue Card", fix: "credentials" }, { key: "insurance", label: "Public liability insurance", fix: "insurance" }] }],
      jobs: [{ id: "j1", title: "Child-proof cabinet and mirror", status: "confirmed", price_cents: 5000, extra_cents: 0, start_at: d(0), job_media: [{ path: "/hero/electrical.jpg", kind: "photo", sort: 0 }], worker_id: "w" }],
    };
    const chain = (table: string): unknown => { const r = q === "work" && table === "workers" && new URLSearchParams(location.search).has("on") ? { online: true } : q === "work" && table !== "settings" ? null : table === "settings" ? [{ key: "leads_on", value: "on" }, { key: "lead_prices", value: JSON.stringify((rows.my_leads as { prices: unknown }).prices) }] : table === "job_types" && q === "track" ? (rows.job_types as unknown[])[0] : table === "jobs" && q === "home" ? [{ ...(rows.jobs as Record<string, unknown>[])[0], status: "accepted", customer_id: "w", on_way_at: d(0) }] : table === "jobs" && q === "done" ? { worker_id: "w", status: "confirmed", confirmed_at: new Date(Date.now() - 15 * 60e3).toISOString() } : table === "messages" && q === "done" ? [{ id: "m1", sender_id: "w", body: "Photo", created_at: new Date(Date.now() - 20 * 60e3).toISOString(), photo_path: "/work/trees.jpg", thread_worker: "w" }, { id: "m2", sender_id: "w", body: "Collected", created_at: new Date(Date.now() - 19 * 60e3).toISOString(), photo_path: null, thread_worker: "w" }, { id: "m3", sender_id: "c", body: "Paid. Thanks mate", created_at: new Date(Date.now() - 16 * 60e3).toISOString(), photo_path: null, thread_worker: "w" }] : table === "jobs" && q === "track" ? { id: "j1", title: "Child-proof cabinet and mirror", status: "accepted", customer_id: "w", worker_id: "x", job_type_id: 1, suburb_id: 1, price_cents: 5000, extra_cents: 0, fee_cents: 0, accepted_at: d(0), on_way_at: d(0), start_at: d(0), asap: true, address: "4 Lake Street, Cairns City", lat: -16.92, lng: 145.77, profiles: { first_name: "Grant", full_name: "Grant G" } } : rows[table] ?? null;
      const c: Record<string, unknown> = {}; for (const m of ["select", "eq", "in", "or", "order", "limit", "neq", "gte", "lte", "gt", "lt", "is", "not", "update", "insert", "upsert", "delete", "match", "filter", "ilike", "range", "contains"]) c[m] = () => c;
      let one = false; c.single = () => { one = true; return c; }; c.maybeSingle = c.single;
      c.then = (f: (x: unknown) => unknown) => Promise.resolve({ data: q === "work" && r === null ? (one ? null : []) : r, error: null }).then(f); return c; };
    const q = new URLSearchParams(location.search).get("s") ?? "offline";
    // Do work test cases (s=work&on&case=...): none (nothing to take now), one (one of each), nopic, many (four things missing), odd (a key the app doesn't know), pending (a job waiting).
    const wcase = new URLSearchParams(location.search).get("case");
    // Business app on the free run (s=billing|credit&case=free&left=3): Premium free for the first 5 big-job quotes, no plan bought.
    // Business app states: default = leads free under $1,000 (2 Jan 2027); case=free (the free Premium run), paid (bought Premium), old (paid leads, the old prices).
    if (q === "billing" || q === "credit" || q === "leads") {
      if (wcase !== "old") {
        rows.my_leads = { prices: [{ upto: 99999, cents: 0 }, { upto: null, cents: 0 }], leads: [] };
        rows.my_trade_credit = { ...(rows.my_trade_credit as object), premium_over: 99999, leads_free: true, balance: 0, log: [] };
      }
      if (wcase === "paid") {
        rows.trade_status = { ...(rows.trade_status as object), plan: { plan: "premium", status: "active", billing: "year", renews_at: "2027-12-20", premium: true } };
        rows.my_trade_credit = { ...(rows.my_trade_credit as object), premium: true };
      }
    }
    if ((q === "billing" || q === "credit" || q === "leads") && wcase === "free") {
      rows.trade_status = { ...(rows.trade_status as object), free_premium: true, free_left: Number(new URLSearchParams(location.search).get("left") ?? 3), free_quotes: 5, plan: { plan: "standard", status: "active", billing: null, renews_at: null, premium: true } };
      rows.my_trade_credit = { ...(rows.my_trade_credit as object), balance: 0, premium: true, free_premium: true, free_left: Number(new URLSearchParams(location.search).get("left") ?? 3), free_quotes: 5, log: [] };
    }
    if (q === "work" && wcase) {
      const all = rows.all_jobs_for_worker as Record<string, unknown>[], av = rows.available_jobs_v2 as Record<string, unknown>[];
      if (wcase === "none") rows.available_jobs_v2 = [];
      if (wcase === "one") { rows.available_jobs_v2 = av.slice(0, 1); rows.all_jobs_for_worker = all.slice(0, 1); }
      if (wcase === "nopic") rows.all_jobs_for_worker = all.map((o) => ({ ...o, cover_path: null }));
      if (wcase === "many") rows.all_jobs_for_worker = [{ ...all[0], missing: [{ key: "id", label: "ID check", fix: "id" }, { key: "driver", label: "Driver licence", fix: "driver" }, { key: "bank", label: "Bank details so the customer can pay you", fix: "bank" }, { key: "insurance", label: "Public liability insurance", fix: "insurance" }] }];
      if (wcase === "offmatch") rows.all_jobs_for_worker = [{ ...all[0], missing: [{ key: "area", label: "In your travel area (5280 km away)", fix: "area" }] }, { ...all[1], missing: [{ key: "skill", label: "Add Moving to the jobs you do", fix: "skills" }, { key: "driver", label: "Driver licence", fix: "driver" }] }, all[2]];
      if (wcase === "odd") rows.all_jobs_for_worker = [{ ...all[0], missing: [{ key: "newthing", label: "Something new", fix: "newfix" }] }];
      if (wcase === "taken") rows.all_jobs_for_worker = [...all, { ...all[0], id: "o1", can_take: true, missing: [] }];
      if (wcase === "pending") rows.my_offers = [{ job_id: "o2", title: "Two-bedroom unit clean", status: "pending", expires_at: d(1), pay_cents: 9000, cover_path: "/hero/cleaning.jpg", customer_name: "Sam" }];
    }
    (sb as unknown as { rpc: unknown }).rpc = (fn: string) => Promise.resolve({ data: rows[fn] ?? (q === "work" ? [] : null), error: null });
    const realFrom = sb.from.bind(sb);
    const mineRows: Record<string, unknown> = { worker_job_types: [{ job_type_id: -1, years: 3 }], worker_skills: [], worker_credentials: [] };
    (sb as unknown as { from: unknown }).from = q === "skills" ? (t: string) => ["job_types", "skills", "credential_types", "categories"].includes(t) ? realFrom(t) : (() => { const c: Record<string, unknown> = {}; for (const m of ["select", "eq", "in", "order"]) c[m] = () => c; c.then = (f: (x: unknown) => unknown) => Promise.resolve({ data: mineRows[t] ?? [], error: null }).then(f); return c; })() : chain;
    if (q === "skills") (sb.auth as unknown as { getSession: unknown }).getSession = () => Promise.resolve({ data: { session: { user: { id: "w" } } }, error: null });
    const realStorage = sb.storage.from.bind(sb.storage);
    (sb.storage as unknown as { from: unknown }).from = (b: string) => b === "job-media" ? { createSignedUrls: (ps: string[]) => Promise.resolve({ data: ps.map((p) => ({ path: p, signedUrl: p })) }) } : realStorage(b);
    const session = { user: { id: "w", email: "dev@example.com" } };
    const profile = { id: "w", first_name: "Sam", is_worker: true, plus_until: q === "home" ? null : "2027-11-22T23:49:18Z" };
    const offer = (rows.available_jobs_v2 as never[])[0];
    const body = q === "work" ? <Work /> : q === "setup" ? <Signup steps={{ photo: false, id_and_bank: false, abn: true, area: true, jobs: false }} pilot={false} idStatus={"none" as never} idNote={null} onChanged={() => {}} />
      : q === "skills" ? <JobsAndSkills onBack={() => {}} />
      : q === "offer" ? <OfferScreen o={offer} pilot={false} trade={null as never} onBack={() => {}} onPass={() => {}} onOffered={() => {}} onGone={() => {}} onOwing={() => {}} />
      : q === "home" ? <Book /> : q === "track" ? <Track id="j1" /> : q === "payments" ? <PaymentsPage /> : q === "offers" ? <OffersPage /> : q === "past" ? <div className="screen-body p5"><PastJobs /></div>
      : q === "billing" || q === "credit" || q === "leads" ? <BizApp path={"/" + q} />
      : q === "done" ? <ChatScreen jobId="00000000-0000-0000-0000-000000000000" me="w" otherName="Aimi S." sub="Child-proof cabinet and mirror" quick={[]} onBack={() => {}} onViewJob={() => {}} />
      : <div className="screen-body"><Offline /></div>;
    createRoot(document.getElementById("root")!).render(<SessionCtx.Provider value={{ session, profile, ready: true, reload: async () => {} } as never}><ToastProvider>{q === "work" || q === "payments" || q === "offers" || q === "home" || q === "track" || q === "billing" || q === "credit" ? body : <div className="app">{body}</div>}</ToastProvider></SessionCtx.Provider>);
  });
} else
// Dev server only: /dev/chat shows the real message screen (nothing is sent: there is no job behind it).
// Dev server only: /dev/console?side=work|help&case=free|paid|after|new&p=home|leads|billing|premium|business
// The real business console with sample data (nothing is read or saved), for testing every page like a real business.
if (import.meta.env.DEV && location.pathname === "/dev/console") {
  Promise.all([import("./lib/supabase"), import("./lib/session"), import("./ui/kit"), import("./business/Console"), import("./bizapp/demo")])
    .then(([{ sb }, { SessionCtx }, { ToastProvider }, { Console }, demo]) => {
    const qs = new URLSearchParams(location.search), side = qs.get("side") ?? "work", c = qs.get("case") ?? "free", fresh = c === "new";
    const d = (n: number) => new Date(Date.now() + n * 86400e3).toISOString();
    try { localStorage.setItem("mm-console-use:dev", JSON.stringify({ work: side === "work" || side === "both", help: side === "help" || side === "both" })); localStorage.setItem("mm-console-kind:dev", side === "help" ? "book" : "work"); } catch { /* */ }
    const pay = { trading_name: "Mahi Man", legal_name: "Find Fit People Pty Ltd", abn: "17640157811", bsb: "084472", account: "815213488", account_name: "Find Fit People PTY LTD" };
    const prem = c === "paid", free = c === "free";
    const ts = { owed: [], trades: [1, 2], business_name: "Goes Plumbing", abn: true, insured: true, licences: ["Plumbing licence"], pending_licences: [], can_trade: true,
      free_premium: free, free_left: 3, free_quotes: 5, won_this_month: 2, premium_now: { n: 0, photos: [] },
      plan: prem ? { plan: "premium", status: "active", billing: "year", renews_at: "2027-12-20", premium: true } : free ? { plan: "standard", status: "active", billing: null, renews_at: null, premium: true } : null,
      order: null, pay, prices: { year_cents: 99900, month_cents: 9700, fee_pct: 0, block_cents: 5000 } };
    const jobs = demo.DEMO_JOBS.map((j) => ({ ...j, lead_cents: 0, premium_only: !!j.premium_only && !prem && !free, big: !!j.premium_only }));
    const rows: Record<string, unknown> = {
      my_leads: { on: true, month_cents: 0, month_count: 3, prices: [{ upto: 99999, cents: 0 }, { upto: null, cents: 0 }], bills: [], items: [], leads: [] },
      trade_status: ts,
      trade_business: fresh ? { kind: "sole", abn: "17640157811", name: "Goes Plumbing", address: null, dial: "61", phone: "0491570156", email: "dev@example.com", website: null, established: null }
        : { kind: "sole", abn: "17640157811", name: "Goes Plumbing", address: "12 Grafton Street, Cairns City QLD 4870", dial: "61", phone: "0491570156", email: "dev@example.com", website: "goesplumbing.com.au", established: 2015 },
      business_mine: side === "work" ? { price: 0, seats: 0, pay, account: null, order: null } : { price: 9900, seats: 5, pay, order: null,
        account: { id: 1, name: "Nina's Cafe", abn: "17640157811", abn_only: false, until: "2027-12-20", active: true, owner: true, owner_name: "Nina Hart", staff: [] } },
      my_areas: { base: { id: 1, name: "Cairns City", postcode: "4870" }, radius_km: 20, extra: [] },
      available_jobs_v2: jobs,
      my_lead_jobs: demo.demoLeads(),
      my_trade_credit: { balance: 0, premium: prem || free, free_premium: free, free_left: 3, free_quotes: 5, leads_free: true, premium_over: 99999, packs: [], pay, open: null,
        log: [{ delta: 0, kind: "lead", note: "Leaking kitchen tap, Manunda", at: d(-3) }, { delta: 0, kind: "lead", note: "Blocked shower drain, Edge Hill", at: d(-1) }] },
      premium_examples: [{ name: "Bathroom renovation", skill: "Renovations", lo: 1080000, hi: 2160000 }, { name: "Hot water system", skill: "Plumbing", lo: 180000, hi: 320000 }, { name: "Medium deck", skill: "Decking", lo: 865000, hi: 1730000 },
        { name: "Re-pipe a house", skill: "Plumbing", lo: 450000, hi: 900000 }, { name: "Pool fence, glass", skill: "Fencing", lo: 487500, hi: 1297500 }, { name: "Kitchen renovation", skill: "Renovations", lo: 1500000, hi: 3500000 }],
      business_jobs: [{ id: "b1", job: "Barista, Saturday morning", suburb: "Cairns City", status: "searching", trade: false, posted_by: "Nina", mine: true, worker: null, when: d(1), asap: false, posted_at: d(-2), cents: 18000, replies: 3 },
        { id: "b2", job: "Kitchen hand", suburb: "Cairns City", status: "finished", trade: false, posted_by: "Nina", mine: true, worker: "Sam Lee", when: d(-4), asap: false, posted_at: d(-5), cents: 16000 }],
      business_regulars: [], my_customers: [], trade_results: { leads: 5, quotes: 3, won: 2, cents: 480000, weeks: [] }, skill_types: [], my_skill_types: [], worker_status: { steps: {}, approved: true, id_status: "verified" },
      profile_contact: { phone: "0491570156", email: "dev@example.com" }, top_status: null, worker_work_photos: [], my_level: null, price_insight: null, quote_template_for: null, messages: [],
    };
    const tables: Record<string, unknown[]> = {
      worker_credentials: [{ id: 1, credential_type_id: 1, status: "verified", credential_types: { name: "Public liability insurance" } }],
      worker_skills: [], settings: [{ key: "leads_on", value: "on" }], suburbs: [{ id: 1, name: "Cairns City", postcode: "4870" }], skills: [], job_types: [], job_media: [], jobs: [], profiles: [], messages: [],
    };
    (sb as unknown as { rpc: unknown }).rpc = (fn: string, args?: { p_job?: string }) => Promise.resolve({ data: fn === "lead_contact" ? demo.demoContact(args?.p_job ?? "") : fn in rows ? rows[fn] : null, error: null });
    (sb as unknown as { from: unknown }).from = (t: string) => {
      const ch: Record<string, unknown> = {}; let one = false, job = "";
      for (const m of ["select", "in", "or", "order", "limit", "neq", "gte", "lte", "gt", "lt", "is", "not", "update", "insert", "upsert", "delete", "match", "filter", "ilike", "range", "contains"]) ch[m] = () => ch;
      ch.eq = (k: string, v: string) => { if (k === "job_id") job = v; return ch; };
      ch.single = () => { one = true; return ch; }; ch.maybeSingle = ch.single;
      const data = () => t === "job_media" ? jobs.filter((j) => j.id === job && j.cover_path).map((j) => ({ path: j.cover_path, sort: 0 })) : tables[t] ?? [];
      ch.then = (f: (x: unknown) => unknown) => Promise.resolve({ data: one ? data()[0] ?? null : data(), error: null }).then(f); return ch;
    };
    (sb.storage as unknown as { from: unknown }).from = () => ({ createSignedUrls: (ps: string[]) => Promise.resolve({ data: ps.map((x) => ({ path: x, signedUrl: x })), error: null }),
      getPublicUrl: (x: string) => ({ data: { publicUrl: x } }) });
    const session = { user: { id: "dev", email: "dev@example.com" } };
    const profile = { id: "dev", first_name: "Grant", last_name: "Goes", full_name: side === "help" ? "Nina Hart" : "Grant Goes", id_status: "verified", is_admin: false, is_worker: true, avatar_url: null };
    createRoot(document.getElementById("root")!).render(<SessionCtx.Provider value={{ session, profile, ready: true, reload: async () => {} } as never}><ToastProvider><Console /></ToastProvider></SessionCtx.Provider>);
  });
}
// Dev server only: /dev/site?p=tradies|terms shows the public tradies page or the terms, with the live lead prices.
if (import.meta.env.DEV && location.pathname === "/dev/site") {
  const p = new URLSearchParams(location.search).get("p");
  Promise.all([import("./ui/Tradies"), import("./ui/Legal"), import("./lib/session"), import("./ui/kit")]).then(([{ TradiesPage }, { Terms }, { SessionProvider }, { ToastProvider }]) => {
    createRoot(document.getElementById("root")!).render(<SessionProvider><ToastProvider>{p === "terms" ? <Terms /> : <TradiesPage />}</ToastProvider></SessionProvider>);
  });
} else
if (import.meta.env.DEV && location.pathname === "/dev/chat") {
  Promise.all([import("./ui/Chat"), import("./lib/session"), import("./ui/kit")]).then(([{ ChatScreen }, { SessionProvider }, { ToastProvider }]) => {
    createRoot(document.getElementById("root")!).render(<SessionProvider><ToastProvider><div className="app"><ChatScreen jobId="00000000-0000-0000-0000-000000000000" me="dev" otherName="Aimi" sub="Fix a leaking kitchen tap" quick={["I'm on my way", "Running 10 minutes late"]} onBack={() => {}} /></div></ToastProvider></SessionProvider>);
  });
} else
// Dev server only: /dev/customers shows Mahi Man for Business, Customers, with sample customers (read only).
if (import.meta.env.DEV && location.pathname === "/dev/customers") {
  Promise.all([import("./bizapp/Lead"), import("./lib/session"), import("./ui/kit")]).then(([{ CustomersTab }, { SessionProvider }, { ToastProvider }]) => {
    const t = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
    const L = (id: string, title: string, customer: string, cid: string, suburb: string, h: number, won: boolean, photo: string) => ({ id, title, details: null, customer, customer_id: cid, customer_photo: null,
      suburb, postcode: "4870", got_at: t(h), cents: 2000, status: won ? "accepted" : "searching", asap: false, start_at: null, band: null, types: [], photos: [photo], won });
    const leads = [L("a", "Fix a leaking kitchen tap", "Aroha Ngata", "c1", "Edge Hill", 2, true, "/hero/plumbing.jpg"), L("b", "Blocked shower drain", "Aroha Ngata", "c1", "Edge Hill", 30, false, "/work/waterproofing.jpg"),
      L("c", "Hot water system not heating", "Sam Tukino", "c2", "Manunda", 5, false, "/work/gas.jpg"), L("d", "New outdoor tap", "Nina Hart", "c3", "Whitfield", 50, true, "")];
    const pics = Object.fromEntries(leads.filter((l) => l.photos[0]).map((l) => [l.photos[0], l.photos[0]]));
    document.body.classList.add("biz");
    createRoot(document.getElementById("root")!).render(<SessionProvider><ToastProvider><div className="app biz-app"><CustomersTab leads={location.search.includes("empty") ? [] : leads} pics={pics} onOpen={() => {}} /></div></ToastProvider></SessionProvider>);
  });
} else
// Dev server only: /dev/job?plus=1 shows the Mahi Man app's You got the job on its own.
if (import.meta.env.DEV && location.pathname === "/dev/job") {
  import("./worker/GotJob").then(({ GotJob }) => {
    const plus = new URLSearchParams(location.search).has("plus");
    const Demo = () => { const [k, setK] = useState(0); return <div onDoubleClick={() => setK(k + 1)}><GotJob key={k} name="Nina Hart" suburb="Manunda" km={2} when="Sat 19 Dec, 10 am" earn={12000} address="27 Pease Street, Manunda 4870" plus={plus} onMessage={() => {}} onSee={() => setK(k + 1)} onJobs={() => setK(k + 1)} /></div>; };
    createRoot(document.getElementById("root")!).render(<Demo />);
  });
} else
// Dev server only: /dev/got?prem=1 shows You got the lead on its own (no sign-in), to record the animation. Tap to replay.
if (import.meta.env.DEV && location.pathname === "/dev/got") {
  import("./bizapp/Lead").then(({ GotLead }) => {
    const prem = new URLSearchParams(location.search).has("prem");
    const c = { job: "demo-1", name: "Nina Hart", first: "Nina", phone: "0491 570 158", email: "nina.hart@example.com", address: "27 Pease Street", suburb: "Manunda", postcode: "4870", got_at: new Date().toISOString(), cents: prem ? 0 : 2000 };
    const Demo = () => { const [k, setK] = useState(0); return <div onDoubleClick={() => setK(k + 1)}><GotLead key={k} c={c as never} title="Fix a leaking kitchen tap" prem={prem} was={2000} biz="App Review Plumbing" km={2} until="2027-12-17" onSee={() => setK(k + 1)} onLeads={() => setK(k + 1)} onPremium={() => {}} /></div>; };
    createRoot(document.getElementById("root")!).render(<Demo />);
  });
} else
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ("serviceWorker" in navigator && location.hostname !== "localhost") {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

// A mahiman.app link opened on a phone with the app installed (a scanned worker code, a shared link) opens that screen in the app.
if (Capacitor.isNativePlatform()) {
  import("@capacitor/app").then(({ App: Native }) => Native.addListener("appUrlOpen", ({ url }) => {
    try { const u = new URL(url); if (["mahiman.app", "www.mahiman.app", "mahiman.vercel.app"].includes(u.hostname)) go(u.pathname + u.search); } catch { /* not a link we know */ }
  }));
}
