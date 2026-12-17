import type { MyOffer, Offer } from "../worker/Work";
import type { LeadContact } from "../worker/Trade";
import type { LeadJob } from "./Lead";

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
    customer_name: "Sam", customer_rating: 5, customer_jobs: 7, priority: "better", band: [25000, 45000], types: ["Blocked drain"], lead_cents: 2000, quotes_in: 2, closes_at: inH(9) },
  { ...base, id: "demo-3", job_name: "Replace a gas hot water system", suburb: "Earlville", distance_km: 6, start_at: inH(96), cover_path: "/work/gas.jpg",
    details: "Old 135 L gas unit is leaking from the base. Want a like-for-like replacement.", included: ["Remove the old unit", "Supply and fit a new gas unit"],
    customer_name: "Priya", customer_rating: null, customer_jobs: 1, priority: "best", premium_only: true, band: [200000, 280000], types: ["Hot water, gas"], lead_cents: 0, quotes_in: 0, closes_at: inH(40) },
];

export const DEMO_QUOTES: MyOffer[] = [
  { job_id: "demo-q1", title: "Toilet keeps running", category: "Plumbing", icon: "", suburb: "Parramatta Park", pay_cents: 21000, eta_minutes: 0,
    expires_at: inH(30), status: "pending", customer_name: "Leah", trade: true, can_come_at: inH(48), included: "New inlet valve and flush washer", cover_path: "/work/tiling.jpg" },
  { job_id: "demo-q2", title: "Outdoor tap replacement", category: "Plumbing", icon: "", suburb: "Westcourt", pay_cents: 16500, eta_minutes: 0,
    expires_at: inH(-5), status: "accepted", customer_name: "Ben", trade: true, can_come_at: inH(24), included: null, cover_path: "/work/building.jpg" },
];

// The sample photos are plain site images, so the cover "path" is its own address.
export const DEMO_COVERS: Record<string, string> = Object.fromEntries([...DEMO_JOBS, ...DEMO_QUOTES].map((x) => [x.cover_path!, x.cover_path!]));

// Leads already got (the Customers tab). Names are made up; phone numbers are from the range kept for fiction (0491 570 xxx).
const got = new Set<string>(["demo-l1", "demo-l2"]);
const LEADS: LeadJob[] = [
  { id: "demo-l1", title: "Toilet keeps running", details: "Toilet cistern keeps filling and running after every flush. Two toilets, it's the main one.", customer: "Leah Turner",
    suburb: "Parramatta Park", postcode: "4870", got_at: inH(-3), cents: 2000, status: "searching", asap: false, start_at: inH(48), band: [15000, 25000],
    types: ["Toilet repair"], photos: ["/work/tiling.jpg"], won: false },
  { id: "demo-l2", title: "Outdoor tap replacement", details: "Garden tap at the back has snapped at the wall. Water is turned off at the meter for now.", customer: "Ben Walker",
    suburb: "Westcourt", postcode: "4870", got_at: inH(-30), cents: 2000, status: "accepted", asap: true, start_at: null, band: [12000, 20000],
    types: ["Taps"], photos: ["/work/building.jpg"], won: true },
  { id: "demo-l3", title: "Hot water runs cold", details: "Electric hot water system, about 10 years old. Hot water runs out after one shower.", customer: "Tom Price",
    suburb: "Whitfield", postcode: "4870", got_at: inH(-52), cents: 2000, status: "searching", asap: false, start_at: inH(72), band: [20000, 45000],
    types: ["Hot water, electric"], photos: ["/work/gas.jpg"], won: false },
];
const CONTACTS: Record<string, Omit<LeadContact, "job" | "got_at" | "cents">> = {
  "demo-l1": { name: "Leah Turner", first: "Leah", phone: "0491 570 156", email: null, address: "14 Grove Street", suburb: "Parramatta Park", postcode: "4870" },
  "demo-l2": { name: "Ben Walker", first: "Ben", phone: "0491 570 157", email: null, address: "3 Tamarind Close", suburb: "Westcourt", postcode: "4870" },
  "demo-l3": { name: "Tom Price", first: "Tom", phone: "0491 570 110", email: null, address: "6 Arthur Street", suburb: "Whitfield", postcode: "4870" },
  "demo-1": { name: "Nina Hart", first: "Nina", phone: "0491 570 158", email: null, address: "27 Pease Street", suburb: "Manunda", postcode: "4870" },
  "demo-2": { name: "Sam Reid", first: "Sam", phone: "0491 570 159", email: null, address: "9 Mansfield Street", suburb: "Edge Hill", postcode: "4870" },
};
export function demoLeads(): LeadJob[] {
  const extra = DEMO_JOBS.filter((j) => got.has(j.id)).map((j) => ({ id: j.id, title: j.job_name, details: j.details, customer: CONTACTS[j.id]?.name ?? j.customer_name ?? "",
    suburb: j.suburb, postcode: "4870", got_at: new Date().toISOString(), cents: j.lead_cents ?? 0, status: "searching", asap: j.asap, start_at: j.start_at,
    band: j.band ?? null, types: j.types ?? [], photos: [j.cover_path ?? ""], won: false }));
  return [...extra, ...LEADS];
}
export function demoContact(id: string): LeadContact {
  const l = demoLeads().find((x) => x.id === id);
  return { job: id, got_at: l?.got_at ?? new Date().toISOString(), cents: l?.cents ?? 2000, ...(CONTACTS[id] ?? { name: "", first: "", phone: null, email: null, address: null, suburb: null, postcode: null }) };
}
export async function demoGetLead(id: string): Promise<LeadContact> {
  await new Promise((r) => setTimeout(r, 400));
  got.add(id);
  return demoContact(id);
}
export const demoFresh = () => DEMO_JOBS.filter((j) => !got.has(j.id));
