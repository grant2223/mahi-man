import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://srcbzszaiorjztprleux.supabase.co";
export const SUPABASE_KEY = "sb_publishable_-Nuit5iYnfhztQZYu3KwvQ_wc68_Rh-";

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export type JobStatus =
  | "awaiting_payment" | "searching" | "accepted" | "in_progress"
  | "finished" | "confirmed" | "disputed" | "cancelled" | "refunded";

export interface Job {
  id: string;
  // Price vs quality, and the quotes window: the cap (5 to 8), when replies close, when the customer must select by, and
  // when the search was widened (once, when fewer than 2 came in). Set by the server.
  priority?: "good" | "better" | "best"; size?: string | null; access?: string | null; gear?: boolean;
  quote_cap?: number; closes_at?: string | null; decide_by?: string | null; widened_at?: string | null;
  customer_id: string;
  worker_id: string | null;
  job_type_id: number;
  suburb_id: number;
  address: string;
  notes: string;
  details: string;
  start_at: string;
  asap: boolean;
  price_cents: number;
  price_unit?: "fixed" | "hour" | "day" | "visit"; unit_price_cents?: number | null; unit_qty?: number | null;
  trade?: boolean; budget_min_cents?: number | null; budget_max_cents?: number | null;
  pay_method?: "cash" | "bank" | null;
  fee_cents: number; gift_cents?: number; fee_status?: "none" | "due" | "paid" | "refunded" | "invoice" | "invoiced" | "void"; fee_paid_at?: string | null; fee_refunded_at?: string | null;
  extra_cents: number;
  status: JobStatus;
  payment_intent_id: string | null;
  eta_at: string | null;
  // Pickup and delivery jobs: address is the pickup, drop_address the drop-off (Delivery.tsx).
  drop_address?: string | null; drop_suburb_id?: number | null; picked_up_at?: string | null; delivered_at?: string | null;
  // A job for more than one person: team_size on the listing; each person booked after the first gets a copy with team_id.
  team_size?: number; team_id?: string | null;
  on_way_at?: string | null; arrived_at?: string | null; eta_changed_at?: string | null; eta_reason?: string | null; eta_ok_at?: string | null;
  asked_at_time?: string | null; asked_at?: string | null;
  cancelled_by?: string | null; cancel_kind?: string | null; cancel_fee_cents?: number; cancel_reason?: string | null; cancelled_at?: string | null;
  created_at: string;
  searching_at: string | null;
  accepted_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  confirmed_at: string | null;
  customer_paid_at: string | null;
  title: string | null;
  invited: string[]; included?: string[]; excluded?: string[]; done_items?: string[]; boosted?: boolean; confirm_asked_at?: string | null; day_confirmed_at?: string | null;
  worker_received_at: string | null;
}

export interface Dispute {
  reporter_is_me: boolean; reporter_name: string; reason: string; fix: string | null; details: string; created_at: string;
  respond_by: string | null; response: string | null; responded_at: string | null; decide_by: string | null; resolved: boolean;
  outcome: string | null; amount_cents: number | null; decision_note: string | null; decided_at: string | null;
}

export interface JobType {
  id: number; name: string; description: string; price_cents: number; max_hours: number;
  needs_insurance: boolean; needs_vehicle: boolean; needs_driver?: boolean; active: boolean; sort: number;
  category_id: number | null; photo_path: string | null; included: string[]; excluded: string[];
  custom_price: boolean; min_price_cents: number; max_price_cents: number;
  // What Australians pay for this kind of job (cost guides), for the price slider and its bars.
  range_lo_cents?: number | null; range_mid_cents?: number | null; range_hi_cents?: number | null; hour_lo_cents?: number | null; hour_hi_cents?: number | null;
  // Work where the worker may need their own tools or a vehicle: the suggested amount to add for gear and travel (General labour: $25).
  gear_cents?: number | null;
}
export interface Category {
  id: number; name: string; icon: string; photo_path: string | null; sort: number; active: boolean;
  // Replies per job (5 to 8), and how long replies stay open: "I'm available" odd jobs and ASAP jobs in minutes,
  // trade quotes in business hours (7am to 7pm local, paused overnight). Closes at the cap or the window, whichever comes first.
  quote_cap?: number; avail_minutes?: number; asap_minutes?: number; trade_hours?: number;
}
export interface Suburb { id: number; name: string; area_id?: number; lat?: number; lng?: number }
export interface Area { id: number; name: string; state: string; country: "AU" | "NZ"; currency: string; lat: number; lng: number; active: boolean; coming_soon: boolean; sort: number }
export type IdStatus = "none" | "pending" | "verified" | "retake" | "rejected";
export interface Profile {
  id: string; full_name: string; phone: string | null; photo_path: string | null; is_worker: boolean; is_admin: boolean;
  id_status: IdStatus; id_note: string | null; suspended: boolean; created_at: string;
  first_name?: string | null; middle_names?: string | null; last_name?: string | null; area_id?: number | null;
  plus_until?: string | null; card_brand?: string | null; card_last4?: string | null; card_exp?: string | null;
}
export interface PersonCard { full_name: string; photo_path: string | null; rating: number | null; jobs_done: number; id_verified: boolean; member_since: string; recommended?: number | null; reviewed?: number | null; turns_up?: number | null; age?: number | null }

// Calls the server functions (payments, payouts, worker checks).
export async function api<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.functions.invoke("api", { body: { action, ...body } });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as unknown as { context?: Response }).context;
      if (ctx) { const j = await ctx.json(); if (j?.error) msg = j.error; }
    } catch { /* keep default */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

// The signed-in user's id. Tables let admins read everyone's rows, so every "my rows" query filters by this explicitly.
export async function myId(): Promise<string> {
  const { data } = await sb.auth.getSession();
  return data.session?.user.id ?? "00000000-0000-0000-0000-000000000000";
}

// A change only counts once the database confirms it. When a change isn't allowed (signed out, another account),
// the database changes nothing and reports no error, so a write that touched fewer rows than expected is a failed write.
// Use with .select() on the query: await confirmWrite(sb.from("x").update(v).eq("id", id).select("id")).
// Every message a person sees comes through here. A dropped connection reaches the app as the browser's own words
// ("Failed to fetch" on Android, "Load failed" on iPhone, "TypeError: ..." from the database client), so it's said plainly.
export const OFFLINE = "No internet connection. Check it, then try again.";
export const isOffline = (m: string) =>
  /failed to fetch|load failed|networkerror|network request failed|fetch failed|network connection was lost|internet connection appears to be offline|err_internet|err_name_not_resolved|retryablefetcherror/i.test(m);
export const plain = (m: string) => (isOffline(m) ? OFFLINE : m);
export const errText = (e: unknown, fallback?: string) =>
  plain(e instanceof Error ? e.message : typeof e === "string" ? e : fallback ?? String(e));

export async function confirmWrite(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, rows = 1): Promise<void> {
  const { data, error } = await q;
  if (error) throw new Error(plain(error.message));
  if ((data?.length ?? 0) < rows) throw new Error("That didn't save. Sign in again, then try once more.");
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(plain(error.message));
  return data as T;
}

// Pilot jobs: no card hold, the customer pays the worker directly.
// Direct pay: the job price goes from customer to worker (bank transfer or cash), never through a card hold. A booking fee charged
// when the worker was chosen doesn't change that.
// How the customer said they'd pay the worker when they posted the job.
export const payWay = (j: { pay_method?: "cash" | "bank" | null }) => (j.pay_method === "cash" ? "in cash" : j.pay_method === "bank" ? "by bank transfer" : "by bank transfer or cash");
export const isDirectPay = (j: { fee_cents: number; payment_intent_id: string | null }) => !j.payment_intent_id;

export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}

export function brandUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return sb.storage.from("brand").getPublicUrl(path).data.publicUrl;
}

// Private job photos and videos: short-lived signed links.
// The first photo of a job, which stands in for it wherever it is listed.
export const firstPhoto = (m: { path: string; kind: string; sort: number }[] | null | undefined) =>
  [...(m ?? [])].filter((x) => x.kind === "photo").sort((a, b) => a.sort - b.sort)[0]?.path ?? null;

// A worker's portfolio, one kind of work: from public.work_in.
export interface WorkPhoto { path: string; src: "job" | "work"; suburb: string | null }
export interface Work {
  category_id: number; category: string; icon: string; jobs: number; reviewed: number; recommended: number; years: number | null; established?: number | null;
  skills: string[]; gear: string[]; photos: WorkPhoto[]; reviews: { comment: string; who: string; job: string | null; suburb: string; at: string }[];
  // Top worker in this kind of work (recalculated nightly from the bars in Admin).
  top?: boolean;
}
// After photos from Mahi Man jobs live in job-photos; photos of past work the worker added live in job-media.
export async function workPhotoUrls(photos: WorkPhoto[]): Promise<Record<string, string>> {
  const job = photos.filter((p) => p.src === "job").map((p) => p.path), own = photos.filter((p) => p.src === "work").map((p) => p.path);
  const [a, b] = await Promise.all([
    job.length ? sb.storage.from("job-photos").createSignedUrls(job, 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
    own.length ? sb.storage.from("job-media").createSignedUrls(own, 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
  ]);
  const out: Record<string, string> = {};
  for (const d of [...(a.data ?? []), ...(b.data ?? [])]) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

export async function mediaUrls(paths: string[]): Promise<Record<string, string>> {
  const clean = paths.filter(Boolean);
  if (!clean.length) return {};
  const { data } = await sb.storage.from("job-media").createSignedUrls(clean, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}
