import type { MyOffer, Offer } from "../worker/Work";

// Dev server only (?demo=1): sample leads and quotes so the screens can be shown with work on them. Never in a store build.
export const demoOn = import.meta.env.DEV && (() => {
  try {
    const q = new URLSearchParams(location.search).get("demo");
    if (q === "1" || q === "0") localStorage.setItem("mm-demo", q);
    return localStorage.getItem("mm-demo") === "1";
  } catch { return false; }
})();

// On the hour, in working hours, so sample times read like real bookings (never "1:34 am").
const inH = (h: number) => {
  const d = new Date(Date.now() + h * 3600e3);
  d.setMinutes(0, 0, 0);
  if (d.getHours() < 8 || d.getHours() > 16) d.setHours(9 + (Math.abs(h) % 7));
  return d.toISOString();
};
const base = { category: "Plumbing", earn_cents: 0, max_hours: 0, asap: false, photo_count: 3, video_path: null, customer_id: "demo",
  customer_photo: null, customer_verified: true, customer_since: "2026-11-02", others_keen: 0, invited_me: false, trade: true, quote_cap: 5, can_reply: true, excluded: [] as string[] };

export const DEMO_JOBS: Offer[] = [
  { ...base, id: "demo-1", job_name: "Fix a leaking kitchen tap", suburb: "Manunda", distance_km: 2, start_at: inH(50), cover_path: "/hero/plumbing.jpg",
    details: "Kitchen mixer tap drips all day, even when turned off hard. The tap is about 8 years old. Happy for it to be replaced if that is the better fix.",
    included: ["Fix or replace the kitchen mixer tap", "Check for leaks under the sink"], customer_name: "Nina", customer_rating: 4.9, customer_jobs: 3,
    priority: "good", band: [15000, 25000], types: ["Leaking tap"], lead_cents: 2000, quotes_in: 1, closes_at: inH(20), customer_card: true, customer_paid_jobs: 3 },
  { ...base, id: "demo-2", job_name: "Blocked shower drain", suburb: "Edge Hill", distance_km: 4, start_at: inH(26), cover_path: "/work/waterproofing.jpg",
    details: "Shower takes ages to drain and smells. Already tried drain cleaner.", included: ["Clear the shower drain", "Tell me if anything needs replacing"],
    customer_name: "Sam", customer_rating: 5, customer_jobs: 7, priority: "better", band: [25000, 45000], types: ["Blocked drain"], lead_cents: 3000, quotes_in: 2, closes_at: inH(9) },
  { ...base, id: "demo-3", job_name: "Replace a gas hot water system", suburb: "Earlville", distance_km: 6, start_at: inH(96), cover_path: "/work/gas.jpg",
    details: "Old 135 L gas unit is leaking from the base. Want a like-for-like replacement.", included: ["Remove the old unit", "Supply and fit a new gas unit"],
    customer_name: "Priya", customer_rating: null, customer_jobs: 1, priority: "best", locked: true, band: [200000, 280000], types: ["Hot water, gas"], lead_cents: 10000, quotes_in: 0, closes_at: inH(40) },
];

export const DEMO_QUOTES: MyOffer[] = [
  { job_id: "demo-q1", title: "Toilet keeps running", category: "Plumbing", icon: "", suburb: "Parramatta Park", pay_cents: 21000, eta_minutes: 0,
    expires_at: inH(30), status: "pending", customer_name: "Leah", trade: true, can_come_at: inH(48), included: "New inlet valve and flush washer", cover_path: "/work/tiling.jpg" },
  { job_id: "demo-q2", title: "Outdoor tap replacement", category: "Plumbing", icon: "", suburb: "Westcourt", pay_cents: 16500, eta_minutes: 0,
    expires_at: inH(-5), status: "accepted", customer_name: "Ben", trade: true, can_come_at: inH(24), included: null, cover_path: "/work/building.jpg" },
];

// The sample photos are plain site images, so the cover "path" is its own address.
export const DEMO_COVERS: Record<string, string> = Object.fromEntries([...DEMO_JOBS, ...DEMO_QUOTES].map((x) => [x.cover_path!, x.cover_path!]));
