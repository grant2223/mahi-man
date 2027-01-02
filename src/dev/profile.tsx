/* Dev server only: /dev/profile shows the real Profile tab and every screen it opens, with a sample worker (Sam).
   Nothing is read from or saved to the database. ?o=money|work|public|card|licence|payid|tax|hours|skills|verify opens that screen. */
import { createRoot } from "react-dom/client";
import { sb } from "../lib/supabase";
import { SessionCtx } from "../lib/session";
import { ToastProvider } from "../ui/kit";
import { Settings } from "../ui/Settings";

const d = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const does = [
  { icon: "handyman", name: "Handyman" }, { icon: "rubbish", name: "Rubbish removal" }, { icon: "moving", name: "Moving" },
  { icon: "garden", name: "Garden" }, { icon: "assembly", name: "Assembly" },
];
const sec = (icon: string, category: string, id: number, jobs: number, photos: string[], reviews: { at: string; job: string; who: string; suburb: string; comment: string }[], skills: string[] = [], years: number | null = null) =>
  ({ gear: [], icon, jobs, years, photos: photos.map((p) => ({ src: "job", path: p, suburb: "Edge Hill" })), skills, reviews, category, reviewed: reviews.length, category_id: id, established: null, recommended: reviews.length });
const review = { at: d(-4), job: "Child-proof cabinet and mirror", who: "Aimi", suburb: "Yorkeys Knob", comment: "Sam did an amazing job. Great communicator, careful and tidy. Would happily hire again." };
const scores = { avg: { on_time: 5, quality: 5, prepared: 5, friendliness: 5, communication: 5 }, reviewed: 1, recommended: 1 };

export function devProfile() {
  const q = new URLSearchParams(location.search);
  const rpcs: Record<string, unknown> = {
    my_hub: { jobs: [], prefs: { jobs: true, updates: true, messages: true }, worker: { done: 3, last: ["ok", "ok", "late"], total: 3, payday: { on: null, cents: null }, skills: { n: 3, names: "Furniture moving, Heavy lifting" }, licences: { n: 0, next: null, pending: 0 }, turns_up: 100 }, balance: 0, jobs_total: 0, gift_balance: 0 },
    worker_home: { me: { lat: -16.932, lng: 145.756 }, area: "Cairns", busy: [1, 0, 3, 0, 2, 4, 1], does, done: 3, near: [{ lat: -16.92, lng: 145.77 }, { lat: -16.95, lng: 145.74 }], steps: { job: true, online: true, review: true, profile: true },
      badges: [{ id: 15, name: "Driver licence", status: "verified" }, { id: 5, name: "First aid", status: null }], online: true,
      popular: [{ n: 2, icon: "carpentry", mine: false, name: "Carpentry" }, { n: 3, icon: "handyman", mine: true, name: "Handyman" }, { n: 1, icon: "rubbish", mine: true, name: "Rubbish removal" }],
      suburbs: [{ n: 3, name: "Mooroobool" }, { n: 1, name: "Yorkeys Knob" }], reviewed: 1, turns_up: 100, busy_part: "morning", recommended: 1, earned_month: 8000 },
    my_work_hours: q.has("nohours") ? null : { on: true, days: [{ day: 1, start_min: 480, end_min: 960 }, { day: 3, start_min: 480, end_min: 960 }, { day: 6, start_min: 540, end_min: 780 }] },
    my_tax: { abn: null, bsb: "084472", payid: "0400000000", state: "QLD", street: "4 Lake Street", suburb: "Cairns City", tradie: false, area_id: 1, missing: [], abn_name: null, postcode: "4870", verified: true, last_name: "Walker", suburb_id: 21, abn_status: null, birth_date: "1995-03-08", first_name: "Sam", account_end: "149" },
    my_share_slug: "sam-walker",
    person_card: [{ full_name: "Sam Walker", photo_path: q.get("face"), rating: 5, jobs_done: 3, id_verified: true, member_since: d(-60), recommended: 1, reviewed: 1, turns_up: 100, age: 31 }],
    worker_portfolio_v2: { age: 31, jobs: 3, name: "Sam W.", creds: [{ name: "Driver licence" }], photo: q.get("face"), since: d(-60), online: true, scores, suburb: "Westcourt", business: null, turns_up: 100, verified: true, top_checks: null,
      sections: [
        sec("handyman", "Handyman", 10, 2, ["/hero/assembly.jpg", "/work/furniture.jpg"], [review], ["Flat-pack", "Picture hanging"], 3),
        sec("rubbish", "Rubbish removal", 11, 1, ["/work/trees.jpg"], [], [], 1),
        sec("moving", "Moving", 3, 0, [], [], ["Furniture moving", "Heavy lifting"], 1),
        sec("garden", "Garden", 2, 0, [], []), sec("assembly", "Assembly", 4, 0, [], []),
        // ?many: a worker who ticked every kind of work, like the real accounts that picked them all.
        ...(q.has("many") ? ["cleaning", "pets", "errands", "car", "pool", "events", "kids", "tech", "social", "design", "web", "writing", "camera", "admin"].map((ic, i) => sec(ic, ic[0].toUpperCase() + ic.slice(1), 100 + i, 0, [], [])) : []),
      ] },
    worker_public: { id: "w", age: 31, area: "Cairns", does, jobs: 3, name: "Sam W.", first: "Sam", photo: q.get("face"), suburb: "Westcourt", reviewed: 1, turns_up: 100, verified: true, recommended: 1 },
    worker_status: { steps: { photo: true, id_and_bank: true, abn: true, area: true, jobs: true }, approved: true, suspended: false, pilot: false, id_status: "verified", id_note: null },
    scores_of: scores, my_payments: null, gift_autoclaim: 0,
  };
  const tables: Record<string, unknown> = {
    workers: { payid: "0400 000 000", bsb: "084472", account_number: "12345149", vehicles: ["Car", "Ute"], radius_km: 20, approved: true },
    worker_credentials: [{ status: "verified", expiry: "2029-05-01", created_at: d(-30), credential_types: { name: "Driver licence" } }],
    profile_contact: { phone: "+61400000000", dial: "61", country: "AU", whatsapp: true },
    profiles: { first_name: "Sam", last_name: "Walker", birth_date: "1995-03-08", gender: "man", nationality: "Australian", home_suburb_id: 21, heard_from: "A friend" },
    suburbs: { name: "Westcourt", areas: { name: "Cairns" } },
    settings: [{ key: "plus_year_cents", value: "9900" }],
    job_photos: [{ kind: "before", path: "/hero/home-help.jpg" }, { kind: "after", path: "/work/trees.jpg" }],
    reviews: { comment: "Sam did an amazing job. Great communicator, careful and tidy. Would happily hire again.", recommend: true },
    jobs: [
      { id: "j1", customer_id: "c1", suburb_id: 21, pay_method: "cash", finished_at: d(0), included: ["Take down the umbrella", "Load it on the ute", "Drop it at the tip"], done_items: ["Take down the umbrella", "Load it on the ute", "Drop it at the tip"], status: "confirmed", title: "Shade umbrella removal", start_at: d(0), price_cents: 3000, extra_cents: 0, confirmed_at: d(0), job_types: { name: "Rubbish removal" }, job_media: [{ path: "/work/trees.jpg", kind: "after", sort: 0 }] },
      { id: "j2", customer_id: "c1", suburb_id: 21, status: "confirmed", title: "Child-proof cabinet and mirror", start_at: d(-4), price_cents: 5000, extra_cents: 0, confirmed_at: d(-4), job_types: { name: "Handyman" }, job_media: [{ path: "/hero/assembly.jpg", kind: "after", sort: 0 }] },
    ],
  };
  const chain = (t: string): unknown => {
    const c: Record<string, unknown> = {}; let one = false;
    for (const m of ["select", "eq", "in", "or", "order", "limit", "neq", "gte", "lte", "gt", "lt", "is", "not", "update", "insert", "upsert", "delete", "match", "filter", "ilike", "range", "contains"]) c[m] = () => c;
    c.single = () => { one = true; return c; }; c.maybeSingle = c.single;
    c.then = (f: (x: unknown) => unknown) => { const r = tables[t]; const data = one ? (Array.isArray(r) ? r[0] ?? null : r ?? null) : (Array.isArray(r) ? r : r ? [r] : []); return Promise.resolve({ data, error: null, count: Array.isArray(r) ? r.length : 0 }).then(f); };
    return c;
  };
  (sb as unknown as { rpc: unknown }).rpc = (fn: string) => Promise.resolve({ data: rpcs[fn] ?? null, error: null });
  // The lists every worker picks from (kinds of work, skills, licences) come from the real database: they're public.
  const realFrom = sb.from.bind(sb);
  (sb as unknown as { from: unknown }).from = (t: string) => ["job_types", "skills", "credential_types", "categories"].includes(t) ? realFrom(t) : chain(t);
  const realStorage = sb.storage.from.bind(sb.storage);
  (sb.storage as unknown as { from: unknown }).from = (b: string) => b === "job-media" || b === "job-photos"
    ? { createSignedUrls: (ps: string[]) => Promise.resolve({ data: ps.map((p) => ({ path: p, signedUrl: p })), error: null }), createSignedUrl: (p: string) => Promise.resolve({ data: { signedUrl: p }, error: null }) }
    : realStorage(b);
  const session = { user: { id: "w", email: "sam@example.com" } };
  const profile = { id: "w", first_name: "Sam", full_name: "Sam Walker", is_worker: true, id_status: "verified", photo_path: q.get("face"), plus_until: q.has("plus") ? d(300) : null, created_at: d(-60), home_suburb_id: 21, phone: null };
  const o = q.get("o");
  if (o) history.replaceState(null, "", `/settings${o === "money" || o === "work" || o === "tax" || o === "skills" ? `?${o}` : ""}`);
  // ?tap=Your page (or Payment details, Busy times…): taps that button once the page is up, to open the screen behind it.
  const tap = q.get("tap");
  if (tap) setTimeout(() => {
    const press = (t: string) => ([...document.querySelectorAll("button")] as HTMLButtonElement[]).find((b) => b.textContent?.includes(t))?.click();
    tap.split(">").forEach((t, i) => setTimeout(() => press(t), i * 600));
  }, 900);
  createRoot(document.getElementById("root")!).render(
    <SessionCtx.Provider value={{ session, profile, ready: true, reload: async () => {} } as never}><ToastProvider><Settings /></ToastProvider></SessionCtx.Provider>);
}
