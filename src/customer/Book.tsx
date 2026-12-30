import { web } from "../lib/webAsset";
import { tradePhoto } from "../lib/catPhotos";
import { connFee, pctLabel } from "../lib/fee";
import { Sym } from "../ui/Sym";
import { AlertsBell } from "../ui/Alerts";
import { areaSuburbs } from "../lib/suburbs";
import { FeePayScreen, OwedBanner, useOwed, type OwedFee } from "./Fees";
import { claimGifts, InvoiceBanner, useBookingPrices, useDueInvoices, usePayments } from "../ui/Payments";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { currentPosition } from "../lib/trip";
import { namesMatch, useJobNames } from "../lib/jobNames";
import { api, avatarUrl, firstPhoto, mediaUrls, rpc, sb, workPhotoUrls, type WorkPhoto, type Category, type JobType, type Suburb, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { usePlusRule } from "../lib/plusRule";
import { go, usePath } from "../lib/router";
import { money, money2, photoForReading, priceAbout, priceWords, shrinkImage } from "../lib/format";
import { draftMedia, type DraftItem } from "../lib/draftMedia";
import { CatIcon, Icon, Screen, SearchPicker, StepHero, useToast } from "../ui/kit";
import { AuthScreen } from "../ui/Auth";
import { PhoneField, QuickProfileForm } from "../ui/Profile";
import { DELIVERY_CATS } from "../ui/Delivery";
import { DIAL_CODES, badMobile } from "../lib/people";
import { VoiceScreen, voiceSupported } from "../ui/Voice";
import { JobCamera } from "../ui/JobCamera";
import { PayScreen } from "./Pay";
import { AddCardScreen, cardLabel } from "./Cards";
import { lc } from "../worker/Skills";
import { loadMapKit } from "../ui/LiveMap";
import { SetSide, SideSwitch } from "../ui/SideSwitch";
import { TabBar } from "../ui/TabBar";
import { UpsellScreen, upsellStatus, wantsPlusUpsell, type UpsellStatus } from "../ui/Upsell";
import { PlaceMap } from "../ui/PlaceMap";
import { AreaPin, ComingSoon, isSoon, useArea, useChangeArea, useHere } from "../lib/area";

/* Post a job: price, show the job, who can take it, where, when, check. */

interface Reused { path: string; kind: "photo" | "video" }
interface Draft {
  categoryId: number | null; priceCents: number; suburbId: number | null; address: string; notes: string; details: string;
  asap: boolean; startAt: string; invited: string[]; openAfter: number | null; reuse: Reused[];
  included: string[]; excluded: string[]; priceSet?: boolean; skills?: number[]; payMethod?: "cash" | "bank";
  budgetMin?: number | null; budgetMax?: number | null;
  // Step 1: a tradie (licensed work, they quote) or a helping hand (everyday jobs, they set the price).
  kind?: "trade" | "help";
  // The job's name ("Backyard clean-up") and its other kinds of work besides the main one.
  title?: string; extraCats?: number[];
  // What the price is for: fixed (the whole job), or an hour, a day, a visit; and about how many. priceCents is then the rate.
  priceUnit?: "fixed" | "hour" | "day" | "visit"; unitQty?: number; askPrice?: boolean;
  // 0 for just once; otherwise it posts itself again every 1, 2 or 4 weeks.
  repeatWeeks?: 0 | 1 | 2 | 4;
  // Best price (open to every worker nearby) or Best quality (proven workers only, budget at the typical price or more).
  // Good, Better, Best: the level of worker the customer wants. Only workers at that level or above get the job.
  priority?: Level;
  // How big the job is ("About 3 tonnes of gravel"), and getting in and parking.
  size?: string; access?: string;
  // The worker brings their own tools or vehicle: the gear and travel amount is in the price.
  gear?: boolean;
  // What the worker should bring (a trailer, a wheelbarrow): shown to workers as its own section.
  bring?: string[];
  // Women workers only: only workers whose ID check shows a woman are alerted, and only they ever see the job and address.
  womenOnly?: boolean;
  // Tradie jobs: the type of work under the trade (New metal roof, Gutters...). It sets the price guide and which tradies are told.
  workType?: number | null;
  typeSet?: boolean; // they picked a kind of job (or Something else) on this trade
  // How many people (1 to 5). More than one comes with Plus or a business account; the price is for each person.
  people?: number;
  // Pickup and delivery jobs: address and suburbId are the pickup; this is the drop-off, and who's at each end
  // when it isn't them (they get a live link). Mobile numbers are the digits after the +61.
  dropAddress?: string; dropSuburbId?: number | null;
  pickupOther?: boolean; pickupName?: string; pickupPhone?: string;
  dropOther?: boolean; dropName?: string; dropPhone?: string;
}
export interface WorkType { id: number; skill_id: number; name: string; sort: number; price_lo_cents?: number | null; price_mid_cents?: number | null; price_hi_cents?: number | null; price_note?: string | null }
const DRAFT_KEY = "mm-draft-3";
export const blank: Draft = { categoryId: null, priceCents: 8000, suburbId: null, address: "", notes: "", details: "", asap: true, startAt: "", invited: [], openAfter: 10, reuse: [], included: [], excluded: [], payMethod: "cash" };
const MAX_PHOTOS = 6;
// Every new job starts with the address empty: they use their current location or type it. Pay by always starts on cash.
// Older versions kept the last job's address on the phone and filled it in; clear it so it never shows again.
try { localStorage.removeItem("mm-last-job"); } catch { /* private mode */ }
const MAX_VIDEO_SECONDS = 60;

export interface PastWorker { worker_id: string; full_name: string; photo_path: string | null; id_verified: boolean; rating: number | null; jobs_for_me: number; last_job: string | null; online?: boolean }

const BRING_SAVED = false;

export function Book() {
  const path = usePath().split("?")[0];
  const { session, profile } = useSession();
  const toast = useToast();
  const [types, setTypes] = useState<JobType[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  // Trade skills, and under each the types of work with their price guide (low, typical, high), researched and kept in Admin.
  const [skillList, setSkillList] = useState<{ id: number; category_id: number; name: string; needs: string | null; licence: string | null; trade: boolean }[]>([]);
  const [workTypes, setWorkTypes] = useState<WorkType[]>([]);
  const [lists, setLists] = useState(0);
  useEffect(() => {
    sb.from("skills").select("id,category_id,name,sort,trade,credential_types(name,trade)").eq("kind", "skill").eq("active", true).order("sort")
      .then(({ data }) => { setSkillList(((data ?? []) as unknown as { id: number; category_id: number; name: string; trade: boolean; credential_types: { name: string; trade: boolean } | null }[])
        .map((k) => ({ id: k.id, category_id: k.category_id, name: k.name, needs: k.credential_types?.name ?? null, licence: k.credential_types?.trade ? k.credential_types.name : null, trade: !!k.trade }))); setLists((n) => n + 1); });
    sb.from("skill_types").select("id,skill_id,name,sort").eq("active", true).order("sort")
      .then(({ data }) => { setWorkTypes((data ?? []) as WorkType[]); setLists((n) => n + 1); });
  }, []);
  const [suburbs, setSuburbs] = useState<Suburb[]>([]);
  const [fee, setFee] = useState(20);
  const [pilot, setPilot] = useState(true);
  const [feeSetting, setFeeMode] = useState("off");
  // Fees always apply. During the pilot they're invoiced and paid by bank transfer; after it, the fee setting decides (card through Stripe).
  const feeMode = pilot ? "invoice" : feeSetting;
  const [cardScreen, setCardScreen] = useState(false);
  const cardAdded = useRef(false);
  const [feePct, setFeePct] = useState(20);
  const [feeMin, setFeeMin] = useState(500);
  const [feeMax, setFeeMax] = useState(1000);
  // The half-written job survives the app closing (its photos already do); a draft over a day old starts fresh.
  const [d, setD] = useState<Draft>(() => { try { const j = JSON.parse(localStorage.getItem(DRAFT_KEY) || sessionStorage.getItem(DRAFT_KEY) || "{}"); if (j.savedAt && Date.now() - j.savedAt > 864e5) { draftMedia.clear(); return blank; } delete j.savedAt; return { ...blank, ...j }; } catch { return blank; } });
  const [media, setMedia] = useState<(DraftItem & { url: string })[]>([]);
  const [reuseUrls, setReuseUrls] = useState<Record<string, string>>({});
  const [past, setPast] = useState<PastWorker[]>([]);
  const [payJob, setPayJob] = useState<string | null>(null);
  const [auth, setAuth] = useState(false);
  // No mobile on the account yet: tradies who get the lead have to be able to call, so it is asked before the job posts.
  const [needPhone, setNeedPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [discard, setDiscard] = useState(false);
  // "Keep it / Throw away" belongs to that one moment on Check and post: leaving the screen always puts Post my job back.
  useEffect(() => { if (path !== "/book/check") setDiscard(false); }, [path]);
  const [pickMethod, setPickMethod] = useState(false);
  const [pickWho, setPickWho] = useState<null | "people" | "after">(null);
  const [pickRepeat, setPickRepeat] = useState(false);
  // The price box while it's being typed: the digits as typed, so a price isn't clamped to the lowest one on every keystroke.
  const [priceText, setPriceText] = useState<string | null>(null);
  // A photo of real finished work for each level, from the best-rated worker at that level in this kind of work.
  const [levelShots, setLevelShots] = useState<(string | null)[]>([]);
  // How many tradies can take each level for this work (level_counts).
  const [levelN, setLevelN] = useState<Record<Level, number> | null>(null);
  useEffect(() => {
    const ids = d.kind === "trade" ? d.skills ?? [] : [];
    if (!ids.length) { setLevelN(null); return; }
    rpc<Record<Level, number>>("level_counts", { p_skills: ids }).then((x) => setLevelN(x && typeof x === "object" ? x : null)).catch(() => setLevelN(null));
  }, [d.kind, (d.skills ?? []).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each is a photo of finished work on Mahi Man ({ path, src }), or a stand-in picture from settings while there isn't one yet.
  useEffect(() => {
    if (!d.categoryId) return;
    rpc<(string | WorkPhoto | null)[]>("level_photos", { p_category: d.categoryId }).then(async (r) => {
      const list = Array.isArray(r) ? r : [];
      const real = list.filter((x): x is WorkPhoto => !!x && typeof x === "object");
      const signed = real.length ? await workPhotoUrls(real) : {};
      setLevelShots(list.map((x) => (!x ? null : typeof x === "string" ? x : signed[x.path] ?? null)));
    }).catch(() => {});
  }, [d.categoryId]);
  // Women workers only is offered to women customers (the gender on their profile). womenNear: ID-checked women workers nearby.
  const womenAllowed = (profile as { gender?: string | null } | null)?.gender === "woman";
  const [womenNear, setWomenNear] = useState<number | null>(null);
  useEffect(() => { if (womenAllowed) rpc<number>("women_workers_near", { p_suburb: d.suburbId ?? null }).then((n) => setWomenNear(typeof n === "number" ? n : null)).catch(() => {}); }, [womenAllowed, d.suburbId]);

  const { area } = useArea();
  // Only the suburbs of the area they're in.
  useEffect(() => {
    if (area) areaSuburbs<Suburb>(area.id, "id,name,area_id,lat,lng").then(setSuburbs).catch(() => {});
  }, [area?.id]);
  // Price ranges only where we know what the job costs in their area. Anywhere else, no number: tradies price it.
  const [areaPrices, setAreaPrices] = useState<Record<number, { lo: number; mid: number; hi: number; note: string | null }>>({});
  useEffect(() => {
    setAreaPrices({});
    if (area) rpc<{ id: number; lo: number; mid: number; hi: number; note: string | null }[]>("type_prices", { p_area: area.id })
      .then((x) => setAreaPrices(Object.fromEntries((x ?? []).map((p) => [p.id, p])))).catch(() => {});
  }, [area?.id]);
  useEffect(() => {
    sb.from("job_types").select("*").eq("active", true).eq("custom_price", true).order("sort").then(({ data }) => setTypes((data ?? []) as JobType[]));
    sb.from("categories").select("*").eq("active", true).order("sort").then(({ data }) => setCats((data ?? []) as Category[]));
    sb.from("settings").select("key,value").in("key", ["fee_percent", "pilot_mode", "booking_fee_percent", "booking_fee_min_cents", "booking_fee_max_cents", "fee_mode"]).then(({ data }) => {
      for (const r of data ?? []) {
        if (r.key === "fee_percent") setFee(Number(r.value)); if (r.key === "pilot_mode") setPilot(r.value === "true"); if (r.key === "fee_mode") setFeeMode(r.value);
        if (r.key === "booking_fee_percent") setFeePct(Number(r.value)); if (r.key === "booking_fee_min_cents") setFeeMin(Number(r.value)); if (r.key === "booking_fee_max_cents") setFeeMax(Number(r.value));
      }
    });
    draftMedia.all().then((items) => setMedia(items.map((m) => ({ ...m, url: URL.createObjectURL(m.blob) }))));
  }, []);
  // Book on a worker's page (mahiman.app/w/ID, then Book): start a job sent to that worker. Once signed in, they're saved,
  // so they show under "People you've used" and the job can go to them first.
  // The link can carry their id or their card name (mahiman.app/w/grant-goes); a name is looked up first.
  const scannedKey = path.match(/^\/w\/([A-Za-z0-9-]{2,60})\/book$/)?.[1] ?? null;
  const [scanned, setScanned] = useState<string | null>(null);
  useEffect(() => {
    if (!scannedKey) return;
    if (/^[0-9a-f-]{36}$/.test(scannedKey)) { setScanned(scannedKey); return; }
    rpc<{ id: string } | null>("worker_public", { p_key: scannedKey }).then((w) => setScanned(w?.id ?? null)).catch(() => {});
  }, [scannedKey]);
  useEffect(() => { if (scanned) { sessionStorage.setItem("mm-worker", scanned); startNew({ invited: [scanned] }); } }, [scanned]);
  useEffect(() => {
    if (!session) { setPast([]); return; }
    const pending = sessionStorage.getItem("mm-worker");
    (pending ? rpc("save_worker", { p_worker: pending }).catch(() => {}).finally(() => sessionStorage.removeItem("mm-worker")) : Promise.resolve())
      .then(() => rpc<PastWorker[]>("my_past_workers")).then(setPast).catch(() => setPast([]));
  }, [session?.user.id]);
  useEffect(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, savedAt: Date.now() })); } catch { /* private mode */ } }, [d]);
  useEffect(() => { if (d.reuse.length) mediaUrls(d.reuse.map((r) => r.path)).then(setReuseUrls); }, [d.reuse]);

  const cat = cats.find((c) => c.id === d.categoryId) ?? null;
  const jt = types.find((t) => t.category_id === d.categoryId) ?? null;
  const suburb = suburbs.find((s) => s.id === d.suburbId) ?? null;
  // A job with a trade in it (set per skill in Admin: landscaping, carpentry, electrical...) is a trade job: tradies send a fixed quote.
  const typeIds = [d.categoryId, ...(d.extraCats ?? [])].filter((x): x is number => x != null);
  const jobSkills = skillList.filter((k) => typeIds.includes(k.category_id) && (d.skills ?? []).includes(k.id));
  const tradeSkill = jobSkills.find((k) => k.trade && k.licence) ?? jobSkills.find((k) => k.trade) ?? null;
  const isTrade = d.kind ? d.kind === "trade" : !!tradeSkill;
  // Pickup and delivery: moving, deliveries, couriers, errands and vehicle transport ask for two ends and are tracked the whole way.
  const isDelivery = !isTrade && !!cat && DELIVERY_CATS.includes(cat.icon);
  const dropSuburb = suburbs.find((s) => s.id === d.dropSuburbId) ?? null;
  // The whole-job amount: the price itself if fixed, otherwise the rate times about how many hours, days or visits.
  const unit = d.priceUnit === "hour" || d.priceUnit === "day" || d.priceUnit === "visit" ? d.priceUnit : "fixed";
  const qty = unit === "fixed" ? 1 : d.unitQty ?? 1;
  const jobCents = unit === "fixed" ? d.priceCents : Math.round(d.priceCents * qty);
  const total = jobCents + Math.round((jobCents * fee) / 100);
  // Invoice mode: the booking fee is billed when the customer selects a worker, at the rate their plan gives them.
  const { p: payInfo } = usePayments(feeMode === "invoice" && !!session);
  const invoiceFee = (() => {
    if (feeMode !== "invoice" || isTrade) return null;
    const r = payInfo?.rates ?? { payg: feePct, payg_min: feeMin, payg_max: feeMax, plus: 0, plus_min: 0, plus_max: 0 };
    const amt = (pct: number, min: number, max?: number) => connFee(jobCents, pct, min, max);
    const plan = (payInfo?.plan ?? "now") as "now" | "weekly" | "fortnightly";
    if (payInfo?.senior) return { cents: 0, pct: 0, min: false, lo: 0, hi: 0, from: "senior" as const };
    if (payInfo?.business) return { cents: 0, pct: 0, min: false, lo: 0, hi: 0, from: "business" as const };
    if (payInfo && payInfo.plus_until && new Date(payInfo.plus_until) > new Date()) {
      const c = amt(r.plus, r.plus_min, r.plus_max);
      return { cents: c, pct: r.plus, min: c === r.plus_min && c > Math.round((jobCents * r.plus) / 100), lo: r.plus_min, hi: r.plus_max, from: payInfo.balance >= c ? "balance" as const : plan };
    }
    const c = amt(r.payg, r.payg_min, r.payg_max);
    const min = c === r.payg_min && c > Math.round((jobCents * r.payg) / 100);
    if (payInfo && payInfo.balance >= c) return { cents: c, pct: r.payg, min, lo: r.payg_min, hi: r.payg_max, from: "balance" as const };
    return { cents: c, pct: r.payg, min, lo: r.payg_min, hi: r.payg_max, from: plan };
  })();
  // The rule the shown booking fee comes from: its share of the job, its lowest amount and its cap.
  const feeRule = invoiceFee ? { pct: invoiceFee.pct, lo: invoiceFee.lo, hi: invoiceFee.hi ?? null } : { pct: feePct, lo: feeMin, hi: feeMax };
  const bookingFee = feeMode === "on_choose" && !isTrade ? connFee(jobCents, feePct, feeMin, feeMax) : 0;
  const plusNow = !!profile?.plus_until && new Date(profile.plus_until) > new Date();
  // Jobs of $100 or more are for Plus members (Business accounts count as Plus). Trade jobs are left out: tradies pay for leads.
  const rule = usePlusRule();
  const plusGate = !isTrade && rule.on && jobCents >= rule.from && !plusNow && invoiceFee?.from !== "business";
  const [plusAsk, setPlusAsk] = useState(false);
  const photos = media.filter((m) => m.kind === "photo");
  const video = media.find((m) => m.kind === "video") ?? null;
  const reusedPhotos = d.reuse.filter((r) => r.kind === "photo");
  const reusedVideo = d.reuse.find((r) => r.kind === "video") ?? null;
  const photoCount = photos.length + reusedPhotos.length;
  // The posting steps: what, photo, what matters most, price (not for trade jobs: businesses quote), when and where, check.
  // Tradie: kind, what, photo, who, when and where. Helping hand adds the price.
  // Tradie jobs whose trade has types of work get a step to pick one; it sets the price guide.
  const tradeTypes: WorkType[] = isTrade && tradeSkill ? workTypes.filter((t) => t.skill_id === tradeSkill.id).map((t) => {
    const p = areaPrices[t.id];
    return { ...t, price_lo_cents: p?.lo ?? null, price_mid_cents: p?.mid ?? null, price_hi_cents: p?.hi ?? null, price_note: p?.note ?? null };
  }) : [];
  const pickedType = tradeTypes.find((t) => t.id === d.workType) ?? null;
  const steps = 5;

  // A new job starts on the one-tap start screen; a job posted again goes straight to Check and post.
  async function startNew(prefill?: Partial<Draft>, to = "/book/kind") {
    setDiscard(false);
    try { sessionStorage.removeItem(RET); } catch { /* private mode */ }
    await draftMedia.clear();
    setMedia([]);
    setReuseUrls({});
    uploads.current = {};
    setErr(""); setNeedNumber(false); setAddrSug([]); // a new job never carries the last one's address hints
    setD({ ...blank, ...prefill, ...(prefill?.priceCents ? { priceCents: Math.max(prefill.priceCents, LO) } : {}), priceSet: !!prefill?.priceCents });
    go(to);
  }

  // Photos upload while they check the job, so Post is instant.
  const uploads = useRef<Record<string, Promise<string>>>({});
  const upload = (m: DraftItem) => {
    if (!session) return Promise.reject(new Error("Sign in first"));
    const uid = session.user.id;
    return (uploads.current[m.id] ??= (async () => {
      const ext = m.kind === "photo" ? "jpg" : (m.name.split(".").pop() || "mp4").toLowerCase();
      const p = `${uid}/${m.id}.${ext}`;
      const { error } = await sb.storage.from("job-media").upload(p, m.blob, { upsert: true, contentType: m.kind === "photo" ? "image/jpeg" : (m.blob.type || "video/mp4") });
      if (error) { delete uploads.current[m.id]; throw new Error("A photo didn't upload. Check your signal and try again."); }
      return p;
    })());
  };
  useEffect(() => {
    if (path === "/book/check" && session) for (const m of media) upload(m).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, session?.user.id, media]);
  const mediaIn = useRef<HTMLInputElement>(null);
  const [pickSuburb, setPickSuburb] = useState(false);
  const [pickDropSuburb, setPickDropSuburb] = useState(false);
  // A tradie job posts from Tell the tradies about it, once the details they typed are in the draft.
  const [postNow, setPostNow] = useState(false);
  // Pick a day and time, right here: the next 6 days, then a start time from 6am to 8pm, at least an hour away.
  const [pickDay, setPickDay] = useState(false);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const walkDays = Array.from({ length: 30 }, (_, i) => {
    const x = new Date(); x.setDate(x.getDate() + i);
    const nice = x.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
    return { id: `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`, label: i === 0 ? `Today, ${nice}` : i === 1 ? `Tomorrow, ${nice}` : nice };
  });
  const walkTimes = (day: string) => {
    const out: { id: string; label: string }[] = [];
    const earliest = Date.now() + 60 * 60 * 1000;
    for (let m = 6 * 60; m <= 20 * 60; m += 15) {
      const id = `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
      if (new Date(`${day}T${id}`).getTime() < earliest) continue;
      out.push({ id, label: new Date(2000, 0, 1, m / 60, m % 60).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase() });
    }
    return out;
  };
  // The suburb for a place: by name first, otherwise the nearest one we serve.
  const suburbFor = (locality: string | null | undefined, lat: number, lng: number) => {
    const byName = locality ? suburbs.find((x) => x.name.toLowerCase() === locality.toLowerCase()) : undefined;
    if (byName) return byName;
    const near = [...(suburbs as (Suburb & { lat: number; lng: number })[])].filter((x) => x.lat != null)
      .sort((a, b) => ((a.lat - lat) ** 2 + (a.lng - lng) ** 2) - ((b.lat - lat) ** 2 + (b.lng - lng) ** 2))[0];
    // Only when it's really close (about 20 km): a place far away never gets a suburb from the other side of the region.
    return near && (near.lat - lat) ** 2 + (near.lng - lng) ** 2 < 0.04 ? near : undefined;
  };
  // A place from Apple Maps into the draft: street number and street, and the suburb.
  type Place = { coordinate: { latitude: number; longitude: number }; subThoroughfare?: string; thoroughfare?: string; locality?: string; name?: string };
  const applyPlace = (pl: Place, chosen?: string) => {
    // Apple sometimes answers with a range of house numbers ("10-30" for 14 Pease St). That is not their house, so it is never used as one.
    const num = pl.subThoroughfare && !/\d\s*[-\u2013]\s*\d/.test(pl.subThoroughfare) ? pl.subThoroughfare : undefined;
    // The suggestion they tapped ("14 Pease St") is the address they chose: it goes in as they saw it.
    // Only a street goes in the street box. A place name from the map ("Cairns Harbour") is not an address, so the box stays empty for them to type the street.
    const street = (chosen && /^\d/.test(chosen) ? chosen : "") || [num, pl.thoroughfare].filter(Boolean).join(" ") || (/^\d/.test(pl.name ?? "") ? pl.name! : "");
    const sub = suburbFor(pl.locality, pl.coordinate.latitude, pl.coordinate.longitude);
    setD({ ...d, address: street, suburbId: sub?.id ?? d.suburbId }); // a new place never keeps the old street
    sugSeq.current++; setAddrSug([]); setErr("");
    // No house number: put the cursor at the start of the street so they just add it.
    if (!/^\d/.test(street)) { setNeedNumber(pl.thoroughfare ? "number" : "street"); window.setTimeout(() => { addrBox.current?.focus(); addrBox.current?.setSelectionRange(0, 0); }, 50); }
  };
  const [needNumber, setNeedNumber] = useState<false | "number" | "street">(false);
  const addrBox = useRef<HTMLInputElement>(null);
  // Current location: the phone's position, turned into the street address by Apple Maps (Uber's "Current location").
  const [locating, setLocating] = useState(false);
  const [locOff, setLocOff] = useState(false);
  const useMyLocation = () => {
    setLocOff(false);
    setLocating(true);
    // The app's own location request (it says Mahi Man, not "localhost"); the browser's on the website.
    currentPosition(10000).then(async (p) => {
      if (!p) { setLocating(false); setLocOff(true); window.setTimeout(() => addrBox.current?.focus(), 100); return; }
      const latitude = p.lat, longitude = p.lng;
      const mk = await loadMapKit();
      if (!mk) { const sub = suburbFor(null, latitude, longitude); if (sub) setD({ ...d, suburbId: sub.id }); setLocating(false); return; }
      new mk.Geocoder({ language: "en-AU" }).reverseLookup(new mk.Coordinate(latitude, longitude), (e: unknown, r: { results?: Place[] }) => {
        setLocating(false);
        if (e || !r?.results?.length) { const sub = suburbFor(null, latitude, longitude); if (sub) setD({ ...d, suburbId: sub.id }); return; }
        applyPlace(r.results[0]);
      });
    });
  };
  // Typing the address: Apple Maps suggestions under the box, the way Uber's "Enter destination" works.
  const [addrSug, setAddrSug] = useState<{ line1: string; line2: string; raw: unknown }[]>([]);
  const sugTimer = useRef<number | undefined>(undefined);
  const sugSeq = useRef(0); // only the newest search may fill the list: an older, slower answer must not wipe it
  const typeAddress = (q: string) => {
    setD({ ...d, address: q }); setErr("");
    window.clearTimeout(sugTimer.current);
    const seq = ++sugSeq.current;
    if (q.trim().length < 3) { setAddrSug([]); return; }
    sugTimer.current = window.setTimeout(async () => {
      const mk = await loadMapKit();
      if (!mk || seq !== sugSeq.current) return;
      const near = suburb as (Suburb & { lat?: number; lng?: number }) | null;
      // Addresses in their own country only, near their suburb, else near their area, else anywhere in the country.
      // Apple needs a region for limitToCountries to work; with neither it searches the whole world (England came first).
      const country = area?.country ?? "AU";
      const [lat, lng, span] = near?.lat != null && near.lng != null ? [near.lat, near.lng, 0.6] : area?.lat != null ? [area.lat, area.lng, 1.5]
        : country === "NZ" ? [-41, 173.5, 14] : [-27.5, 134, 45];
      const region = { region: new mk.CoordinateRegion(new mk.Coordinate(lat, lng), new mk.CoordinateSpan(span, span)) };
      const search = new mk.Search({ language: "en-AU", limitToCountries: country, ...region });
      search.autocomplete(q, (e: unknown, r: { results?: { displayLines: string[] }[] }) => {
        if (seq !== sugSeq.current) return;
        if (e || !r?.results) return setAddrSug([]);
        // Apple's region is only a hint, so drop places in another state (Doncaster, VIC came up for a Cairns job).
        const st = (area as { state?: string } | null)?.state;
        const inState = st ? r.results.filter((x) => !x.displayLines[1] || new RegExp(`\\b${st}\\b`, "i").test(x.displayLines[1]) || !/\b(NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\b/.test(x.displayLines[1])) : r.results;
        setAddrSug(inState.slice(0, 5).map((x) => ({ line1: x.displayLines[0] ?? "", line2: x.displayLines[1] ?? "", raw: x })));
      }, { language: "en-AU", limitToCountries: country, ...region });
    }, 250);
  };
  const pickSuggestion = async (raw: unknown, line1: string, line2 = "") => {
    const mk = await loadMapKit();
    if (!mk) return;
    // Look up exactly what they tapped ("12 Maple St, Holloways Beach, QLD"), near their area: a bare lookup found a
    // different 12 Maple St in the bush and set the suburb to Sundown.
    const country = area?.country ?? "AU";
    const region = area?.lat != null ? { region: new mk.CoordinateRegion(new mk.Coordinate(area.lat, area.lng), new mk.CoordinateSpan(3, 3)) } : {};
    const q = line2 ? `${line1}, ${line2}` : raw;
    new mk.Search({ language: "en-AU", limitToCountries: country, ...region }).search(q, (e: unknown, r: { places?: Place[] }) => { if (!e && r?.places?.length) applyPlace(r.places[0], line1); });
  };
  const addPicked = async (list: FileList | File[] | null) => {
    const all = Array.from(list ?? []);
    const ph = all.filter((f) => f.type.startsWith("image/")), vid = all.filter((f) => f.type.startsWith("video/")).slice(0, 1);
    if (ph.length) await addFiles(ph, "photo");
    if (vid.length) await addFiles(vid, "video");
  };

  async function addFiles(files: FileList | File[] | null, kind: "photo" | "video") {
    if (!files?.length) return;
    setErr("");
    const next: (DraftItem & { url: string })[] = [];
    for (const f of Array.from(files)) {
      if (kind === "photo") {
        if (photoCount + next.length >= MAX_PHOTOS) { toast(`You can add up to ${MAX_PHOTOS} photos.`); break; }
        let blob: Blob = f;
        try { blob = await shrinkImage(f); } catch { /* keep original */ }
        next.push({ id: crypto.randomUUID(), kind, blob, name: f.name, url: URL.createObjectURL(blob) });
      } else {
        const secs = await videoSeconds(f);
        if (secs > MAX_VIDEO_SECONDS + 1) { setErr(`Keep the video under ${MAX_VIDEO_SECONDS} seconds. Trim it in your Photos app and add it again.`); return; }
        if (f.size > 50 * 1024 * 1024) { setErr("That video is too big. Record a shorter one."); return; }
        if (video) { await draftMedia.remove(video.id); }
        if (reusedVideo) setD({ ...d, reuse: d.reuse.filter((r) => r.kind !== "video") });
        next.push({ id: crypto.randomUUID(), kind, blob: f, name: f.name, url: URL.createObjectURL(f) });
      }
    }
    for (const n of next) await draftMedia.put({ id: n.id, kind: n.kind, blob: n.blob, name: n.name });
    setMedia((m) => [...(kind === "video" ? m.filter((x) => x.kind !== "video") : m), ...next]);
  }

  // Photos from Snap it go straight into the job's photos.
  async function addBlobs(blobs: Blob[]) {
    const next: (DraftItem & { url: string })[] = [];
    for (const b of blobs) {
      if (photoCount + next.length >= MAX_PHOTOS) break;
      let blob: Blob = b;
      try { blob = await shrinkImage(b); } catch { /* keep original */ }
      next.push({ id: crypto.randomUUID(), kind: "photo", blob, name: "photo.jpg", url: URL.createObjectURL(blob) });
    }
    for (const n of next) await draftMedia.put({ id: n.id, kind: n.kind, blob: n.blob, name: n.name });
    setMedia((m) => [...m, ...next]);
  }

  async function removeMedia(id: string) {
    await draftMedia.remove(id);
    setMedia((m) => m.filter((x) => x.id !== id));
  }
  const removeReused = (p: string) => setD({ ...d, reuse: d.reuse.filter((r) => r.path !== p) });

  const upsellDone = useRef(false);
  const [upsell, setUpsell] = useState<UpsellStatus | null>(null);
  // Runs after the render that put the typed details in the draft, so book() reads them.
  useEffect(() => { if (postNow) { setPostNow(false); void book(); } }, [postNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // One post at a time: a second tap while the first is still checking (Plus, uploads) must never post the job twice.
  const posting = useRef(false);
  async function book() {
    if (posting.current) return;
    posting.current = true;
    try { await postJob(); } finally { posting.current = false; }
  }
  async function postJob() {
    setErr("");
    if (!jt) return go("/book/details");
    if (d.details.trim().length < 15) return go("/book/details");
    if (!photoCount && !video && !reusedVideo) { mediaIn.current?.click(); return; }
    if (!photoCount) { setErr("Add at least one photo. A video on its own isn't enough."); return; }
    if (!isTrade && (d.priceCents < LO || jobCents > HI)) { setErr(`Set a price from ${money(LO)} to ${money(HI)}.`); return; }
    if (plusGate) { setPlusAsk(true); return; }
    if (!suburb || d.address.trim().length < 3) return go("/book/where");
    if (isDelivery && (!d.dropSuburbId || (d.dropAddress ?? "").trim().length < 3)) return go("/book/when-where");
    if (!d.asap && !/T\d/.test(d.startAt)) return go("/book/when");
    if (!session) { setAuth(true); return; }
    if (isTrade) {
      const { data: pc } = await sb.from("profile_contact").select("phone").eq("id", session.user.id).maybeSingle();
      if (!pc?.phone) { setNeedPhone(true); return; }
    }
    // No selfie or ID before posting: both are asked on the Your job is posted screen, and the ID within the hours set in Admin.
    if (bookingFee > 0 && !profile?.card_last4 && !cardAdded.current) { setCardScreen(true); return; }
    // Customers can book a few jobs before verifying their ID (Admin, Settings); after that, verify first and the job posts straight after.
    // Their 2nd job this month: what they've paid in booking fees, and Plus. Once a month; Not now posts the job.
    if (!upsellDone.current) {
      upsellDone.current = true;
      const s = await upsellStatus().catch(() => null);
      if (wantsPlusUpsell(s)) { setUpsell(s); return; }
    }
    setBusy(true);
    try {
      const uid = session.user.id;
      const uploaded: { path: string; kind: string }[] = d.reuse.filter((r) => r.path.startsWith(`${uid}/`)).map((r) => ({ path: r.path, kind: r.kind }));
      // Most are already up: they started uploading when this screen opened.
      for (const m of media) uploaded.push({ path: await upload(m), kind: m.kind });
      const invited = d.invited.filter((w) => past.some((p) => p.worker_id === w));
      const id = await rpc<string>("create_job_v3", {
        p_job_type: jt.id, p_suburb: d.suburbId, p_address: d.address, p_notes: d.notes,
        p_asap: d.asap, p_start_at: d.asap ? new Date().toISOString() : new Date(d.startAt).toISOString(),
        p_details: d.details, p_media: uploaded, p_price_cents: jobCents,
        p_price_unit: unit, p_unit_price_cents: unit === "fixed" ? null : d.priceCents, p_unit_qty: qty,
        p_invited: invited, p_open_after_minutes: invited.length ? d.openAfter : null,
        // What's included: the list Claude wrote, or if there isn't one, the job itself (the list isn't on Check and post, so it can't block posting).
        p_included: (() => { const inc = (d.included ?? []).map((x) => x.trim()).filter(Boolean); return inc.length ? inc : [(d.title?.trim() || jt?.name || "The job as described").slice(0, 80)]; })(), p_excluded: (d.excluded ?? []).map((x) => x.trim()).filter(Boolean), p_skills: jobSkills.map((k) => k.id),
        p_title: d.title?.trim() || null, p_extra_categories: d.extraCats ?? [],
        p_budget_min_cents: null, p_budget_max_cents: null,
        p_pay_method: isTrade ? null : d.payMethod ?? "cash",
        p_priority: d.priority ?? "good", p_kind: d.kind ?? (isTrade ? "trade" : "help"), p_size: d.size?.trim() ?? null, p_access: d.access ?? null, p_women_only: !!d.womenOnly,
        p_skill_types: isTrade && d.workType ? [d.workType] : [],
        p_ask_price: !isTrade && !!d.askPrice,
      });
      // Pickup and delivery: the drop-off and who's at each end. If it fails the job is still posted, so say so plainly.
      if (isDelivery) {
        const au = (n?: string) => (n ? `+61${n.replace(/\D/g, "").replace(/^0+/, "")}` : null);
        await rpc("set_delivery", { p_job: id, p_drop_address: d.dropAddress?.trim() ?? "", p_drop_suburb: d.dropSuburbId ?? null,
          p_pickup_name: d.pickupOther ? d.pickupName?.trim() ?? null : null, p_pickup_phone: d.pickupOther ? au(d.pickupPhone) : null,
          p_drop_name: d.dropOther ? d.dropName?.trim() ?? null : null, p_drop_phone: d.dropOther ? au(d.dropPhone) : null })
          .catch(() => toast("Your job is posted, but the drop-off didn't save. Message your worker the drop-off address."));
      }
      // More than one person: saved on the listing; the customer picks each person from the replies.
      if (!isTrade && (d.people ?? 1) > 1) await rpc("set_team_size", { p_job: id, p_people: d.people }).catch((e) => toast(`Your job is posted for 1 person. ${errText(e)}`, "err"));
      // A repeat: set up now the job is posted. If it fails the job still stands; they can set it from Home.
      if (!isTrade && d.repeatWeeks) await rpc("repeat_set", { p_job: id, p_weeks: d.repeatWeeks }).catch(() => toast("Your job is posted, but the repeat didn't save. You can set the repeat from Home."));
      const finish = async () => {
        localStorage.removeItem(DRAFT_KEY); sessionStorage.removeItem(RET);
        await draftMedia.clear();
        go(`/job/${id}`);
      };
      if (isTrade || feeMode === "invoice") await finish(); else setPayJob(id);
    } catch (e) {
      const m = errText(e);
      if (m.startsWith("PLUS_NEEDED")) setPlusAsk(true); else setErr(m);
    } finally { setBusy(false); }
  }

  const bar = (label: string, onNext: () => void, disabled = false, nextName = "") => (
    <div className="bottombar">
      <span className="t15 light muted">{nextName ? `Next: ${nextName}` : ""}</span>
      <button className="btn primary" disabled={disabled} onClick={onNext}>{label} {Icon.arrow("#fff")}</button>
    </div>
  );

  // What posting can still ask for, on whichever screen has Post my job: a card, signing in, paying, Plus.
  const postOverlays = (<>
    {plusAsk && (
      <div className="app pq plus-ask" role="dialog" aria-label="Plus job">
        <button className="back pq-back" onClick={() => setPlusAsk(false)} aria-label="Back">{Icon.back("#101828")}</button>
        {/* The Plus member card, in their name: what they'd have. One title, one short line, one gold button. */}
        <div className="pq-card">
          <img src="/mascot.png" alt="" /><i className="pq-sheen" />
          <span className="pq-brand">MAHI MAN</span><span className="pq-word">Plus</span>
          <span className="pq-name">{profile?.full_name || "Member"}</span><span className="pq-since">Member</span>
        </div>
        <h1 className="pq-pt">{money(jobCents)} is a <em>Plus job</em></h1>
        <p className="pa-line">Jobs up to {money(rule.from - 100)} are free.</p>
        <div className="pq-foot">
          <button className="pq-gold" onClick={() => go("/plus")}><span>Join Plus, {money(rule.year)} a year</span></button>
          <button className="pa-later" onClick={() => { setPlusAsk(false); setPriceText(null); setD({ ...d, priceUnit: "fixed", unitQty: 1, priceCents: rule.from - 100, priceSet: true }); go("/book/w-price"); }}>Make it {money(rule.from - 100)} instead</button>
        </div>
      </div>
    )}
    {upsell && <UpsellScreen kind="plus" s={upsell} onSelect={() => { setUpsell(null); go("/plus"); }} onLater={() => { setUpsell(null); book(); }} />}
    {cardScreen && <AddCardScreen onBack={() => setCardScreen(false)} onSaved={() => { cardAdded.current = true; setCardScreen(false); window.setTimeout(book, 300); }} />}
    {needPhone && (
      <Screen title="Your mobile" onBack={() => setNeedPhone(false)}>
        <div className="screen-body" style={{ padding: "20px 16px" }}>
          <QuickProfileForm button="Post my job" onSaved={() => { setNeedPhone(false); window.setTimeout(book, 300); }} />
        </div>
      </Screen>
    )}
    {auth && (
      <AuthScreen title="Almost there" reason="Sign in, and your job will post straight away. Your photos are saved."
        onBack={() => setAuth(false)} onDone={() => { setAuth(false); window.setTimeout(book, 300); }} />
    )}
    {payJob && <PayScreen jobId={payJob} amountLabel={money2(total)} onBack={() => setPayJob(null)}
      onPaid={async () => { localStorage.removeItem(DRAFT_KEY); await draftMedia.clear(); go(`/job/${payJob}`); }} />}
  </>);

  // ---------- Screens ----------
  if (path === "/book/price" && isTrade) { go("/book/check", true); return null; }
  if (path === "/book/price") {
    return <PriceStep value={d.priceCents} catName={d.priceSet ? null : cat?.name ?? null} onChange={(v) => setD({ ...d, priceCents: v, priceSet: true })} />;
  }

  if (path === "/book/kind") {
    const pick = (k: "trade" | "help", extra: Partial<Draft> = {}) => { setD({ ...d, kind: k, ...(k !== d.kind ? { skills: [], categoryId: null, priority: undefined, workType: null } : {}), ...extra }); go("/book/when-where"); };
    return <KindStep onPick={(k) => pick(k)} of={steps} />;
  }
  if (path === "/book/start") {
    const urls = [...photos.map((m) => m.url), ...reusedPhotos.map((r) => reuseUrls[r.path]).filter(Boolean)];
    return <WalkWhat d={d} setD={setD} cats={cats} skillList={skillList.filter((k) => !d.kind || (d.kind === "trade" ? k.trade : !k.trade))} suggest={(id) => { const t = types.find((x) => x.category_id === id); return t?.range_lo_cents ? t.price_cents ?? null : null; }} of={steps}
      trade={isTrade} photoUrls={urls} videoUrl={video?.url ?? null} onPhotos={(l) => addPicked(l)} onRemove={(u) => { const m = photos.find((x) => x.url === u); if (m) return removeMedia(m.id); const r = reusedPhotos.find((x) => reuseUrls[x.path] === u); if (r) removeReused(r.path); }} onPost={() => { setErr(""); setPostNow(true); }}
      postErr={err} posting={busy} overlays={postOverlays} />;
  }

  // Step 2: a photo, shown big. One tap adds one (camera or library, the phone asks). Adding the first moves on by itself.
  if (path === "/book/photo" && !isTrade) { go("/book/w-people", true); return null; }
  if (path === "/book/photo") {
    const urls = [...photos.map((m) => m.url), ...reusedPhotos.map((r) => reuseUrls[r.path]).filter(Boolean)];
    const nextStep = "/book/check";
    // Copy the files first: the input is cleared straight after, which empties its live FileList.
    const take = async (list: FileList | null) => { const files = Array.from(list ?? []); const had = photoCount; await addPicked(files); if (!had && files.length) go(nextStep); };
    return (
      <WalkShell n={7} of={steps} title="Add photos or video" onBack={() => history.back()} err={err}
        onNext={() => { if (!photoCount) return setErr("Add a photo so tradies can see the job."); setErr(""); go(nextStep); }}>
        <label className={urls.length ? "wk-hero" : "wk-hero empty"} style={urls[0] ? { backgroundImage: `url("${urls[0]}")` } : undefined}>
          {!urls.length && <span>{Icon.camera("var(--emerald)")}<b>Add photos or video</b></span>}
          <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        </label>
        {urls.length > 0 && (
          <div className="wk-thumbs">
            {urls.slice(1).map((u) => <span key={u} style={{ backgroundImage: `url("${u}")` }} />)}
            {photoCount < MAX_PHOTOS && <label className="add" aria-label="Add another photo">{Icon.plus("var(--emerald)")}
              <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} /></label>}
          </div>
        )}
      </WalkShell>
    );
  }

  // Tradie jobs: what kind of job it is under the trade. Each type carries its researched price guide; tradies who do that type are told.
  // Tradie step 4: which trade. Every trade from Admin, searchable, each with its own photo and the jobs it covers.
  if (path === "/book/trade") {
    if (!isTrade) { go("/book/start", true); return null; }
    return <TradeStep trades={skillList.filter((k) => k.trade)} cats={cats} workTypes={workTypes} of={steps} value={tradeSkill?.id ?? null}
      onPick={(k) => { setD({ ...d, skills: [k.id], categoryId: k.category_id, extraCats: [], workType: null, typeSet: false }); go("/book/type"); }} />;
  }
  if (path === "/book/type") {
    if (lists < 2) return null;
    if (!tradeTypes.length) { go("/book/tier", true); return null; }
    const choose = (id: number | null) => { setD({ ...d, workType: id, typeSet: true }); go("/book/tier"); };
    return (
      <WalkShell n={3} of={steps} title={`What kind of ${tradeSkill!.name.replace(/ work$/i, "").toLowerCase()} job?`} onBack={() => history.back()}>
        {/* Each kind of job is a solid, tappable row: the job, what it usually costs, and Select on the right. */}
        <div className="jt">
          {[...tradeTypes.map((t) => ({ id: t.id as number | null, name: t.name, sub: t.price_lo_cents != null && t.price_hi_cents != null ? `Usually ${money(t.price_lo_cents)} to ${money(t.price_hi_cents)}` : "" })),
            { id: null as number | null, name: "Something else", sub: "Tradies send you a quote." }].map((t) => {
            const on = !!d.typeSet && d.workType === t.id;
            return (
              <button key={String(t.id)} className={on ? "on" : ""} onClick={() => choose(t.id)}>
                <span className="jt-t"><b>{t.name}</b>{t.sub && (t.id === null ? <small>{t.sub}</small> : <i>{t.sub}</i>)}</span>
                <span className="jt-tick">{on && Icon.tick("#fff", 18)}</span>
              </button>
            );
          })}
        </div>
      </WalkShell>
    );
  }

  // Step 4: what matters most. Tradie jobs: Save money, Good value or Top quality, each with its price range and who quotes.
  // Who gets the job is decided by the numbers (trade_open_to): Save money goes to tradies whose quotes usually sit low,
  // Top quality only to Premium tradies with 4.8 stars from 10+ reviews, 10+ jobs a year and fast replies, and only Plus customers post it.
  if (path === "/book/tier" && !isTrade) { go("/book/w-people", true); return null; }
  if (path === "/book/tier") {
    const r = isTrade ? (pickedType?.price_lo_cents && pickedType.price_mid_cents && pickedType.price_hi_cents ? [pickedType.price_lo_cents, pickedType.price_mid_cents, pickedType.price_hi_cents] : null) : jt?.range_lo_cents && jt.range_mid_cents && jt.range_hi_cents ? [jt.range_lo_cents, jt.range_mid_cents, jt.range_hi_cents] : null;
    const bands: [number, number][] | null = r ? [[r[0], r[1]], [r[1], Math.round((r[1] + r[2]) / 2)], [Math.round((r[1] + r[2]) / 2), r[2]]] : null;
    // Best quality comes with Plus and with Business.
    const bestLocked = isTrade && !plusNow && invoiceFee?.from !== "business";
    // A level nobody can take yet can't be picked, so the job never goes out to no one. While there are no tradies at all, nothing is held back.
    const none = (v: Level) => isTrade && !!levelN && levelN.better > 0 && levelN[v] === 0;
    const pick = (v: Level) => {
      if (none(v)) return;
      if (v === "best" && bestLocked) { go("/plus"); return; }
      const k = LEVELS.findIndex((x) => x.id === v);
      setD({ ...d, priority: v, ...(!isTrade && bands && d.priceCents < bands[k][0] ? { priceCents: bands[k][0], priceSet: true } : {}) });
      after(isTrade ? "/book/start" : "/book/w-people");
    };
    const jobName = d.title?.trim() || cat?.name || "Your job";
    const shot = (k: number) => levelShots[k] ?? null;
    if (isTrade) return (
      <WalkShell n={4} of={steps} title="Do you prefer a lower price or better quality?" onBack={() => history.back()}>
        {pickedType && <p className="lv4-for">{pickedType.name}{bands ? `, usually ${money(r![0])} to ${money(r![2])}` : ""}</p>}
        <div className="lv4">
          {TRADE_LEVELS.map((x, k) => {
            const off = none(x.id);
            const on = d.priority === x.id;
            const locked = x.id === "best" && bestLocked && !off;
            const n = levelN && levelN.better > 0 ? levelN[x.id] : null;
            // Where this level sits on the usual price for the job: the green part of the bar.
            const span = r ? r[2] - r[0] : 0;
            const left = bands && span ? ((bands[k][0] - r![0]) / span) * 100 : k * 33.3;
            const width = bands && span ? ((bands[k][1] - bands[k][0]) / span) * 100 : 33.4;
            return (
              <button key={x.id} className={on ? "on" : ""} disabled={off} onClick={() => pick(x.id)}>
                <span className="lv4-top">
                  <span className="lv4-i" aria-hidden="true">{LEVEL_ICON[x.id]}</span>
                  <span className="lv4-t"><b>{x.label}</b><small>{off ? "No tradies near you yet" : x.price}</small></span>
                  {bands && <span className="lv4-p">{money(r5(bands[k][0]))}<i>to {money(r5(bands[k][1]))}</i></span>}
                </span>
                <span className="lv4-bar" aria-hidden="true"><span style={{ left: `${left}%`, width: `${width}%` }} /></span>
                {(locked || n !== null) && (
                  <span className="lv4-foot">
                    {n !== null && <span>{n} {n === 1 ? "tradie does" : "tradies do"} this</span>}
                    {locked && <em className="lv4-plus">{Icon.star("#7a5c00")}For Plus members. Tap to join.</em>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </WalkShell>
    );
    return (
      <WalkShell n={4} of={steps} title="Who do you want?" onBack={() => history.back()} onNext={() => pick(d.priority ?? "good")}>
        <div className="lv-job">{photos[0] ? <span className="ph" style={{ backgroundImage: `url("${photos[0].url}")` }} /> : <span className="ic"><CatIcon name={cat?.icon} size={26} color="var(--emerald)" /></span>}<b>{jobName}</b></div>
        <div className="lv">
          {LEVELS.map((x, k) => (
            <button key={x.id} className={(d.priority ?? "good") === x.id ? "on" : ""} onClick={() => pick(x.id)}>
              <span className="lv-ph" style={shot(k) ? { backgroundImage: `url("${shot(k)}")` } : undefined} />
              <span className="lv-n"><b>{x.cost}</b>{x.label}</span>
              {bands && <span className="lv-p">{money(bands[k][0])}–{money(bands[k][1])}</span>}
            </button>
          ))}
        </div>
      </WalkShell>
    );
  }

  // Step 4: the price, Airbnb's price filter: what most people pay, the bars, the slider on them, then the boxes to type in.
  // Fixed, hourly, daily or per visit; for anything but fixed, about how many. Ranges are what Australians pay (cost guides in job_types).
  // How many people, then how long, then the price: the order people think about a job (Airtasker asks how many people
  // before the budget; Lugg picks the crew before the price). One question per screen, one tap moves on (GOV.UK "one thing per page").
  if (path === "/book/w-people") {
    if (isTrade) { go("/book/when-where", true); return null; }
    const team = plusNow || !!payInfo?.business;
    const n = d.people ?? 1;
    const setN = (v: number) => setD({ ...d, people: Math.min(10, Math.max(1, v)) });
    const next = () => { if (n > 1 && !team) { go("/plus"); return; } go("/book/w-price"); };
    return (
      <WalkShell n={4} of={steps} title="How many people do you need?" onBack={() => history.back()} onNext={next} next={n > 1 && !team ? "Get Plus" : "Next"}>
        <BigCount value={n} unit={n === 1 ? "person" : "people"} onLess={() => setN(n - 1)} onMore={() => setN(n + 1)} min={1} max={10} />
        {n > 1 && !team && <p className="px-note"><i>+</i>More than one person comes with Plus.</p>}
      </WalkShell>
    );
  }

  // How long it takes is now asked on the price screen, only when they pick an hourly rate.
  if (path === "/book/w-time") { go("/book/w-price", true); return null; }

  if (path === "/book/w-price") {
    if (isTrade) { go("/book/when-where", true); return null; }
    // First they pick how they pay, a fixed price or an hourly rate. Then how much, and for hourly, about how many hours.
    // Ask for prices (Plus): no amount here; each worker sends their own price, fixed or by the hour, and the customer picks.
    const asking = !!d.askPrice;
    const chosen = d.priceUnit != null || asking;
    const pickAsk = () => { setErr(""); if (!plusNow) { go("/plus"); return; } setD({ ...d, askPrice: true }); };
    const rateStart = jt?.hour_lo_cents && jt?.hour_hi_cents ? Math.round((jt.hour_lo_cents + jt.hour_hi_cents) / 2 / 500) * 500 : 4500;
    const jobStart = jt?.range_mid_cents ?? jt?.price_cents ?? 8000;
    const pickType = (t: "fixed" | "hour") => {
      setErr(""); setPriceText(null);
      if (t === "fixed") setD({ ...d, askPrice: false, priceUnit: "fixed", unitQty: 1, priceCents: chosen && unit === "fixed" ? d.priceCents : jobStart, priceSet: true });
      else setD({ ...d, askPrice: false, priceUnit: "hour", unitQty: unit === "fixed" ? 2 : qty, priceCents: chosen && unit !== "fixed" ? d.priceCents : rateStart, priceSet: true });
    };
    const setHours = (v: number) => setD({ ...d, priceUnit: "hour", unitQty: Math.min(12, Math.max(0.5, v)) });
    const max = unit === "hour" ? 20000 : unit === "day" ? 150000 : 100000;
    const min = 2500;
    const clamp = (c: number) => Math.min(HI, Math.max(min, c));
    const set = (c: number) => { setPriceText(null); setD({ ...d, priceCents: clamp(c), priceSet: true }); };
    const shownPrice = priceText ?? String(Math.round(d.priceCents / 100));
    // Post: the typed price is brought into range first, then the job posts with it.
    const postPrice = () => {
      if (!chosen) { setErr("Pick a fixed price, an hourly rate or Ask for prices."); return; }
      setErr(""); setPriceText(null);
      if (asking) { void book(); return; }
      const c = clamp(d.priceCents);
      if (c !== d.priceCents) { setD({ ...d, priceCents: c, priceSet: true }); setPostNow(true); } else void book();
    };
    // The scale runs far enough for big jobs but spreads out everyday prices: position is the square root of the share.
    const pct = (c: number) => Math.sqrt(Math.max(0, Math.min(1, (c - min) / (max - min)))) * 100;
    const fromPct = (p: number) => Math.round((min + (p / 100) ** 2 * (max - min)) / 500) * 500;
    return (
      <WalkShell n={5} of={steps} title="What will you pay?" onBack={() => history.back()} err={err} busy={busy} busyLabel="Posting…" onNext={postPrice} next="Post my job"
>
        {/* One question at a time: how they pay, how much, then the guide. Upwork asks hourly or fixed first; Airtasker shows one big budget. */}
        {/* By now they've said how many people and how long, so this asks one thing: the price. It reads as a sentence underneath. */}
        {(() => {
          const people = d.people ?? 1;
          const hourly = unit !== "fixed";
          const said = [people > 1 ? `${people} people` : "", hourly ? `${qty} hour${qty === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
          return <>
            <div className="px-pays px-kind" role="radiogroup" aria-label="How you pay">
              {([["fixed", "Fixed price", "receipt_long"], ["hour", "Hourly rate", "schedule"]] as const).map(([id, label, icon]) => {
                const on = chosen && !asking && (id === "fixed" ? !hourly : hourly);
                return <button key={id} role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => pickType(id)}><Sym name={icon} size={26} /><b>{label}</b></button>;
              })}
              {/* Without Plus it is greyed out and can't be picked; the gold Plus card underneath sells it. */}
              <button role="radio" aria-checked={asking} aria-disabled={!plusNow} className={"px-ask" + (asking ? " on" : "") + (plusNow ? "" : " locked")} onClick={plusNow ? pickAsk : undefined} tabIndex={plusNow ? 0 : -1}>
                <Sym name="request_quote" size={26} /><span className="px-ask-t"><b>Ask for prices</b><small>Workers send their price, you pick</small></span>
              </button>
            </div>
            {!plusNow && !chosen && (
              <button className="plus-band px-plusband" onClick={() => go("/plus")}>
                <i className="pb-glow" aria-hidden="true" />
                <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
                <span className="pb-t"><b>Ask for prices<br />comes with Plus.</b><small className="pb-price">{money(rule.year)} a year</small><span className="go">Join Plus</span></span>
              </button>
            )}
            {chosen && !asking && <>
            <span className="px-lab px-gap">{people > 1 ? "Each person gets" : "Your worker gets"}</span>
            <label className="px-field">
              <span className="px-cur">$</span>
              <input inputMode="numeric" value={shownPrice} aria-label="Your price"
                onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 5); setPriceText(v); setD({ ...d, priceCents: Number(v || 0) * 100, priceSet: true }); }}
                onBlur={() => set(d.priceCents)} />
              <span className="px-unit">{hourly ? "an hour" : "for the job"}</span>
            </label>
            <input className="px-range" type="range" min={0} max={100} step={0.5} value={pct(d.priceCents)} aria-label="Price" onChange={(e) => set(fromPct(Number(e.target.value)))} />
            {hourly && <>
              <span className="px-lab px-gap">About how many hours?</span>
              <div className="px-step">
                <button onClick={() => setHours(qty - 0.5)} disabled={qty <= 0.5} aria-label="Fewer hours">{Icon.minus("var(--ink)", 22)}</button>
                <b>{qty} {qty === 1 ? "hour" : "hours"}</b>
                <button onClick={() => setHours(qty + 0.5)} disabled={qty >= 12} aria-label="More hours">{Icon.plus("var(--ink)")}</button>
              </div>
            </>}
            {said && <p className="px-said">{money(jobCents * people)} in total for {said}.</p>}
            </>}
            {chosen && <>
            <span className="px-lab px-gap">How will you pay them?</span>
            <div className="px-pays" role="radiogroup">
              {PAY_METHODS.map((m) => {
                const on = (d.payMethod ?? "cash") === m.id;
                return <button key={m.id} role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => setD({ ...d, payMethod: m.id })}>
                  <Sym name={m.id === "cash" ? "payments" : "account_balance_wallet"} size={26} /><b>{m.id === "bank" ? "Bank" : m.short}</b></button>;
              })}
            </div>
            </>}
            {plusGate && !asking && <button className="pr-need" onClick={() => go("/plus")}><i>+</i>Plus job</button>}
          </>;
        })()}
        {(() => {
          const free = invoiceFee?.from === "senior" || invoiceFee?.from === "business" || plusNow || !(invoiceFee ? invoiceFee.cents > 0 : bookingFee > 0);
          // With the Plus rule on there's no booking fee: jobs under $100 are free and bigger ones come with Plus.
          if (rule.on) return null;
          return <FeeRow free={free} plan={invoiceFee?.from === "senior" || invoiceFee?.from === "business" || plusNow} cents={invoiceFee ? invoiceFee.cents : bookingFee} job={jobCents} rule={feeRule} />;
        })()}
        {postOverlays}
      </WalkShell>
    );
  }

  // Step 4: when and where, the Uber way: When is one quick select, starting on Now. Where is the address itself, typed straight in,
  // with Use my current location under it, and the pin on the map to confirm.
  if (path === "/book/when-where") {
    const later = !d.asap;
    const whenLabel = new Date(d.startAt).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    // Address and suburb problems show under their own field (BRAND.md 7a).
    const whereAt = /drop-off|person at the/.test(err) ? "dl" : /street address/.test(err) ? "addr" : /suburb/.test(err) ? "sub" : null;
    // The line under the field can sit behind the Next bar: bring it into view.
    const fail = (m: string) => { setErr(m); window.setTimeout(() => document.querySelector(".wk-badmsg")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); };
    const next = () => {
      if (d.address.trim().length < 3) return fail("Add the street address, or use your current location.");
      if (!suburb) return fail("Select your suburb.");
      if (isDelivery) {
        if ((d.dropAddress ?? "").trim().length < 3) return fail("Add the drop-off street address.");
        if (!d.dropSuburbId) return fail("Select the drop-off suburb.");
        for (const [on, nm, ph, where] of [[d.pickupOther, d.pickupName, d.pickupPhone, "pickup"], [d.dropOther, d.dropName, d.dropPhone, "drop-off"]] as [boolean | undefined, string | undefined, string | undefined, string][]) {
          if (!on) continue;
          if (!nm?.trim()) return fail(`Add the name of the person at the ${where}.`);
          const dg = (ph ?? "").replace(/\D/g, "").replace(/^0+/, "");
          if (!dg || badMobile("AU", dg)) return fail(`Add the mobile of the person at the ${where}.`);
        }
      }
      if (later && !/T\d/.test(d.startAt)) return setErr("Pick a day and time, or select Now.");
      setErr("");
      after(isTrade ? "/book/trade" : "/book/start");
    };
    return (
      <WalkShell n={2} of={steps} title="When and where?" onBack={() => history.back()} err={whereAt ? "" : err} onNext={next}>
        <h2 className="wk-h first sh">When</h2>
        <div className="ww-seg" role="radiogroup" aria-label="When">
          <button role="radio" aria-checked={!later} className={later ? "" : "on"} onClick={() => setD({ ...d, asap: true })}>{Icon.clock("currentColor", 20)}Now</button>
          <button role="radio" aria-checked={later} className={later ? "on" : ""} onClick={() => setPickDay(true)}>{Icon.cal("currentColor", 20)}Pick a date</button>
        </div>
        {/* What's locked in reads as a value, not as another button. */}
        <div className="ww-val">{Icon.tick("var(--emerald)", 20)}<span><small>Starts</small><b>{later && /T\d/.test(d.startAt) ? whenLabel : "As soon as possible"}</b></span></div>
        <h2 className="wk-h sh">{isDelivery ? "Pick up from" : "Where"}</h2>
        <div className="wk-where ww-map2"><div className="wk-map"><PlaceMap lat={(suburb as (Suburb & { lat?: number }) | null)?.lat ?? null} lng={(suburb as (Suburb & { lng?: number }) | null)?.lng ?? null} /></div>
          <button className="btn primary ww-loc2" onClick={useMyLocation} disabled={locating}>{Icon.pin("#fff")}{locating ? "Finding you…" : "Use my current location"}</button></div>
        {locOff && <p className="qp-off">Location is off for Mahi Man. Type the address below, or turn it on in your phone's Settings.</p>}
        <div className="ww-addr">
          <label className={whereAt === "addr" ? "field big bad" : "field big"}><input ref={addrBox} value={d.address} placeholder="Street address" autoComplete="street-address" onChange={(e) => { setNeedNumber(false); setErr(""); typeAddress(e.target.value); }} />
            {needNumber && <small className="em">{needNumber === "number" ? "Add your street number" : "Type your street address"}</small>}</label>
          {whereAt === "addr" && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
          {addrSug.length > 0 && (
          <div className="wk-sug">{addrSug.map((x, k) => <button key={k} onClick={() => pickSuggestion(x.raw, x.line1, x.line2)}>{Icon.pin("var(--muted)")}<span><b>{x.line1}</b><small>{x.line2}</small></span></button>)}</div>
          )}
          <button className={whereAt === "sub" ? "field big sel bad" : "field big sel"} onClick={() => { setAddrSug([]); setPickSuburb(true); }}><span className={suburb ? "v" : "v ph"}>{suburb?.name ?? "Suburb"}</span></button>
          {whereAt === "sub" && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
        </div>
        {isDelivery && <>
          <Who other={!!d.pickupOther} name={d.pickupName ?? ""} phone={d.pickupPhone ?? ""} label="Pick up from"
            onChange={(o, n, ph) => { setErr(""); setD({ ...d, pickupOther: o, pickupName: n, pickupPhone: ph }); }} />
          <h2 className="wk-h sh">Drop off at</h2>
          <div className="ww-addr">
            <label className={/drop-off street/.test(err) ? "field big bad" : "field big"}><input value={d.dropAddress ?? ""} placeholder="Street address" autoComplete="off" onChange={(e) => { setErr(""); setD({ ...d, dropAddress: e.target.value }); }} /></label>
            {/drop-off street/.test(err) && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
            <button className={/drop-off suburb/.test(err) ? "field big sel bad" : "field big sel"} onClick={() => setPickDropSuburb(true)}><span className={dropSuburb ? "v" : "v ph"}>{dropSuburb?.name ?? "Suburb"}</span></button>
            {/drop-off suburb/.test(err) && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
          </div>
          <Who other={!!d.dropOther} name={d.dropName ?? ""} phone={d.dropPhone ?? ""} label="Drop off at"
            onChange={(o, n, ph) => { setErr(""); setD({ ...d, dropOther: o, dropName: n, dropPhone: ph }); }} />
          {/person at the/.test(err) && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
        </>}
        {isDelivery && <p className="ww-private">{Icon.share("var(--emerald)")}<span>You'll see your worker on a map all the way, from the pickup to the drop-off. Anyone you add can follow on a live map you text them. No app needed.</span></p>}
        {/* Privacy, said where they type it: people looking at the job see only the suburb. */}
        <p className="ww-private">{Icon.lock("var(--emerald)")}<span>Workers looking at your job only see your suburb. Your street address and how to get in are shared only with the person you choose.</span></p>

        {pickDropSuburb && <SearchPicker title="Drop-off suburb" value={d.dropSuburbId ? [d.dropSuburbId] : []} options={suburbs.map((x) => ({ id: x.id, label: x.name }))}
          onClose={() => setPickDropSuburb(false)} onChange={(v) => { setPickDropSuburb(false); setD({ ...d, dropSuburbId: Number(v[0]) }); setErr(""); }} />}
        {pickSuburb && <SearchPicker title="Suburb" value={suburb ? [suburb.id] : []} options={suburbs.map((x) => ({ id: x.id, label: x.name }))}
          onClose={() => setPickSuburb(false)} onChange={(v) => { setPickSuburb(false); setD({ ...d, suburbId: Number(v[0]) }); setErr(""); }} />}
        {pickDay && <WhenPicker days={walkDays} times={walkTimes} value={!d.asap && /T\d/.test(d.startAt) ? d.startAt : ""}
          onClose={() => setPickDay(false)} onSet={(at) => { setPickDay(false); setD({ ...d, asap: false, startAt: at }); setErr(""); }} />}
      </WalkShell>
    );
  }

  if (path === "/book/details") {
    return <DetailsStep d={d} setD={setD} cats={cats} skillList={skillList} suggest={(id) => { const t = types.find((x) => x.category_id === id); return t?.range_lo_cents ? t.price_cents ?? null : null; }}
      driving={!!jt?.needs_driver} photoUrls={[...photos.map((m) => m.url), ...reusedPhotos.map((r) => reuseUrls[r.path]).filter(Boolean)]} photoCount={photoCount} addPhotos={addBlobs}
      err={err} setErr={setErr} bar={bar} />;
  }

  if (path === "/book/photos") {
    return <PhotosStep photos={photos} video={video} reused={d.reuse} reuseUrls={reuseUrls}
      photoCount={photoCount} addFiles={addFiles} removeMedia={removeMedia} removeReused={removeReused} err={err} setErr={setErr} bar={bar} />;
  }

  if (path === "/book/where" || path === "/book/when" || path === "/book/who") {
    return <WhereStep d={d} setD={setD} suburbs={suburbs} suburb={suburb} past={past} bar={bar} trade={isTrade} />;
  }

  if (path === "/book/check") {
    const chosen = past.filter((p) => d.invited.includes(p.worker_id));
    return (
      <div className="app wk">
        {(() => {
          // A tradie job is named by its trade and the kind of job picked, never by the category the trade sits under.
          // The job's own title comes first (a re-posted "Kitchen tap repair" showed as "Plumbing work").
          const jobName = d.title?.trim() || (isTrade && tradeSkill ? [tradeSkill.name, pickedType?.name].filter(Boolean).join(", ") : "") || jobSkills.map((k) => k.name).join(", ") || cat?.name || "The job";
          const when = d.asap ? "Now" : new Date(d.startAt).toLocaleString("en-AU", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
          // The booking fee Mahi Man charges. Invoiced (bank transfer) in the pilot, by card after it.
          const connCents = invoiceFee ? invoiceFee.cents : bookingFee > 0 ? bookingFee : connFee(jobCents, feePct, feeMin, feeMax);
          const connCharged = !isTrade && (invoiceFee ? true : bookingFee > 0);
          return (<>
            {/* Check and post: the job, then four plain rows. Lists, skills and the rest live in Edit. */}
            <div className="wk-head">
              <div className="wk-prog" style={{ gridTemplateColumns: `repeat(${steps}, 1fr)` }} aria-label={`Step ${steps} of ${steps}`}>{Array.from({ length: steps }, (_, k) => <i key={k} className="on" />)}</div>
              <h1>{isTrade ? "Confirm your job" : "Check and post"}</h1>
            </div>
            {/* The photos and video, straight under the job: a job needs at least one photo to post. */}
            <section className="ck-media seg seg-pad">
              <h2 className="sh">Photos and video</h2>
              {reusedPhotos.map((r) => reuseUrls[r.path] && (
                <span key={r.path} className="ck-tile" style={{ backgroundImage: `url("${reuseUrls[r.path]}")` }}>
                  <button onClick={() => removeReused(r.path)} aria-label="Remove photo">{Icon.x("#fff", 14)}</button></span>
              ))}
              {photos.map((m) => (
                <span key={m.id} className="ck-tile" style={{ backgroundImage: `url("${m.url}")` }}>
                  <button onClick={() => removeMedia(m.id)} aria-label="Remove photo">{Icon.x("#fff", 14)}</button></span>
              ))}
              {(video || (reusedVideo && reuseUrls[reusedVideo.path])) && (
                <VideoTile src={video ? video.url : reuseUrls[reusedVideo!.path]} onRemove={() => (video ? removeMedia(video.id) : removeReused(reusedVideo!.path))} />
              )}
              {photoCount === 0 ? (
                <button className="ck-addm need" onClick={() => mediaIn.current?.click()}>{Icon.camera("#14211c")}<span>Add a photo or video</span></button>
              ) : photoCount < MAX_PHOTOS && (
                <button className="ck-addm" onClick={() => mediaIn.current?.click()}>{Icon.camera("var(--emerald)")}<span>Add more</span></button>
              )}
              {photoCount === 0 && <p>Workers decide based on your photos. Add at least one photo to post your job.</p>}
              <input ref={mediaIn} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { addPicked(e.target.files); e.target.value = ""; }} />
            </section>

            <section className="cp2-job seg seg-pad">
              <h2 className="sh">Your job</h2>
              <div className="cp2-jh"><b className="cp2-t">{jobName}</b><button className="btn stone small" onClick={() => go("/book/details")}>Edit</button></div>
              <p>{d.details}</p>
              {(d.size || d.access) && <div className="cp2-facts">{d.size && <span>{Icon.layers("var(--emerald)")}{d.size}</span>}{d.access && <span>{Icon.home("var(--emerald)")}{d.access}</span>}</div>}
            </section>

            <section className="cp2-rows seg seg-pad">
              <h2 className="sh">The details</h2>
              <button className="qk-row" onClick={() => { retTo("/book/check"); go("/book/when-where"); }}>{Icon.clock("var(--emerald)", 22)}<span>When</span><b>{when}</b>{Icon.chevron("var(--muted)")}</button>
              <button className="qk-row" onClick={() => { retTo("/book/check"); go("/book/when-where"); }}>{Icon.pin("var(--emerald)")}<span>{isDelivery ? "From and to" : "Where"}</span><b className={d.address?.trim() ? "" : "ph"}>{isDelivery && d.address?.trim() ? `${suburb?.name ?? d.address.trim()} to ${dropSuburb?.name ?? "the drop-off"}` : [d.address?.trim(), suburb?.name].filter(Boolean).join(", ") || "Add the address"}</b>{Icon.chevron("var(--muted)")}</button>
              {isTrade && <button className="qk-row" onClick={() => { retTo("/book/check"); go("/book/tier"); }}>{Icon.star("var(--emerald)")}<span>Priority</span><b>{(TRADE_LEVELS.find((x) => x.id === d.priority) ?? TRADE_LEVELS[0]).label}</b>{Icon.chevron("var(--muted)")}</button>}
              {womenAllowed && <WomenSwitch on={!!d.womenOnly} near={womenNear} onChange={(v) => setD({ ...d, womenOnly: v })} />}
              {isTrade ? (<>
                <div className="qk-row cp2-line">{Icon.card("var(--emerald)")}<span>Price</span><b>Businesses send you quotes<small className="cp2-sub">Select a quote and pay the business directly.</small></b></div>
                <div className="cp2-fee">
                  {/* Tradie jobs are free for customers. */}
                  <span>Tradie jobs are <b>free for you</b>.</span>
                  <button className="ck-i" onClick={() => go("/pricing")} aria-label="How payment works">{Icon.help("currentColor", 20)}</button>
                </div>
              </>) : (<>
                {(d.people ?? 1) > 1 && <button className="qk-row" onClick={() => { retTo("/book/check"); go("/book/w-people"); }}>{Icon.person("var(--emerald)", 22)}<span>People</span><b>{d.people} people</b>{Icon.chevron("var(--muted)")}</button>}
                <button className="qk-row" onClick={() => { retTo("/book/check"); go("/book/w-price"); }}>{Icon.card("var(--emerald)")}<span>Price</span><b>{priceWords({ price_cents: jobCents, price_unit: unit, unit_price_cents: d.priceCents })}{(d.people ?? 1) > 1 ? " each" : ""}{unit !== "fixed" ? <small className="cp2-sub">{priceAbout({ price_cents: jobCents * (d.people ?? 1), price_unit: unit, unit_price_cents: d.priceCents, unit_qty: qty })}</small> : (d.people ?? 1) > 1 && <small className="cp2-sub">{money(jobCents * d.people!)} in all</small>}</b>{Icon.chevron("var(--muted)")}</button>
                <button className="qk-row" onClick={() => setPickMethod(true)}>{Icon.doc("var(--emerald)", 22)}<span>Pay by</span><b>{PAY_METHODS.find((m) => m.id === d.payMethod)?.short ?? ""}</b>{Icon.chevron("var(--muted)")}</button>
                {(() => {
                  const first = chosen[0];
                  return past.length > 0 && <button className="qk-row" onClick={() => setPickWho("people")}>{Icon.person("var(--emerald)")}<span>Who</span><b>{first ? `Ask ${chosen.map((p) => p.full_name.split(" ")[0]).join(", ")} first` : "Anyone nearby"}</b>{Icon.chevron("var(--muted)")}</button>;
                })()}
                <button className="qk-row" onClick={() => setPickRepeat(true)}>{Icon.repeat("var(--emerald)")}<span>Repeat</span><b className={d.repeatWeeks ? "" : "ph"}>{REPEATS.find((r) => r.v === (d.repeatWeeks ?? 0))!.label}</b>{Icon.chevron("var(--muted)")}</button>
                {!rule.on && <FeeRow free={invoiceFee?.from === "senior" || invoiceFee?.from === "business" || plusNow || !connCharged || connCents <= 0} plan={invoiceFee?.from === "senior" || invoiceFee?.from === "business" || plusNow} cents={connCents} job={jobCents} rule={feeRule} />}
                {bookingFee > 0 && session && <button className="qk-row" onClick={() => setCardScreen(true)}>{Icon.card("var(--emerald)")}<span>Card</span><b>{profile?.card_last4 ? cardLabel(profile) : "Add a card"}</b>{Icon.chevron("var(--muted)")}</button>}
              </>)}
            </section>
          </>);
        })()}

        {err && <p className="err" style={{ padding: "0 20px" }}>{err}</p>}
        <div style={{ flex: 1 }} />
        <div className="bottombar ck-bar">
          <div className="ck-btns">
            {discard
              ? <><button className="btn stone" onClick={() => setDiscard(false)}>{Icon.back("currentColor")}Keep it</button>
                <button className="btn out" onClick={async () => {
                  // Throw it all away: the saved draft, its photos, and this screen's state, so the next job starts clean.
                  localStorage.removeItem(DRAFT_KEY); await draftMedia.clear();
                  setDiscard(false); setMedia([]); setReuseUrls({}); uploads.current = {}; setErr(""); setNeedNumber(false); setAddrSug([]); setD(blank);
                  go("/post", true);
                }}>{Icon.cancel("currentColor")}Throw away</button></>
              : <><button className="btn stone" onClick={() => setDiscard(true)}>{Icon.cancel("currentColor")}Cancel</button>
                <button className="btn primary" disabled={busy} onClick={book}>
                  {busy ? "Posting…" : photoCount === 0 ? "Add a photo" : session && bookingFee > 0 && !profile?.card_last4 ? "Add a card" : <>Post my job {Icon.arrow("#fff")}</>}
                </button></>}
          </div>
          <span className="ck-terms">{discard ? "This job and its photos will be deleted." : <>By posting, you agree to the <a href="/terms" onClick={(e) => { e.preventDefault(); go("/terms"); }}>terms and conditions</a>.</>}</span>
        </div>
        {pickWho === "people" && <SearchPicker title="Ask first" multi placeholder="Search by name" value={d.invited}
          options={past.map((p) => ({ id: p.worker_id, label: p.full_name, hint: p.jobs_for_me ? `Did ${p.jobs_for_me} job${p.jobs_for_me === 1 ? "" : "s"} for you` : "Saved from their code" }))}
          onClose={() => setPickWho(null)} onChange={(v) => { setD({ ...d, invited: v.map(String) }); if (v.length) window.setTimeout(() => setPickWho("after"), 0); }} />}
        {pickWho === "after" && <SearchPicker title="If they can't take it" value={[OPEN_AFTER.find((o) => o.v === d.openAfter)?.id ?? "10"]}
          options={OPEN_AFTER.filter((o) => !d.asap || o.v != null).map((o) => ({ id: o.id, label: o.label }))}
          onClose={() => setPickWho(null)} onChange={(v) => setD({ ...d, openAfter: OPEN_AFTER.find((o) => o.id === v[0])?.v ?? null })} />}
        {pickRepeat && <SearchPicker title="Repeat" value={[d.repeatWeeks ?? 0]}
          options={REPEATS.map((r) => ({ id: r.v, label: r.label, hint: repeatHint(d, r.v) }))}
          onClose={() => setPickRepeat(false)} onChange={(v) => setD({ ...d, repeatWeeks: Number(v[0]) as Draft["repeatWeeks"] })} />}
        {pickMethod && <SearchPicker title="How will you pay?" value={d.payMethod ? [d.payMethod] : []} options={PAY_METHODS.map((m) => ({ id: m.id, label: m.label, hint: m.hint }))}
          onChange={(v) => setD({ ...d, payMethod: String(v[0]) as Draft["payMethod"] })} onClose={() => setPickMethod(false)} />}
        {postOverlays}
      </div>
    );
  }

  return <PostHome cats={cats} signedIn={!!session} uid={session?.user.id ?? null} onStart={startNew} />;
}



// Top workers only, and Women only: one switch each, the badge as the picture. Fiverr's Pro switch, TaskRabbit's Elite badge.
// Good, Better, Best: the trade's own three-option menu (ServiceTitan's Good, Better, Best), set by the worker's record in
// that kind of work. Every level is licensed, insured and ID checked; what rises is the rating and the jobs done.
type Level = "good" | "better" | "best";
// Shown the Houzz way: $$ to $$$$ beside a photo of real finished work by a worker at that level in this kind of work.
const LEVELS: { id: Level; label: string; cost: string; stars: string; jobs: number }[] = [
  { id: "good", label: "Low to mid", cost: "$$", stars: "4.0", jobs: 5 },
  { id: "better", label: "Mid to high", cost: "$$$", stars: "4.5", jobs: 20 },
  { id: "best", label: "The best", cost: "$$$$", stars: "4.8", jobs: 50 },
];

// Tradie jobs: what matters most to the customer. price shows until the price guide has this work's ranges.
// The range is a guide from the price guide, not a promise: each tradie quotes their own price.
// One symbol for each: a price tag for the lowest price, a thumbs up for good value, an award ribbon for the best quality.
// Level prices to the nearest $5, so a guide never reads like $442.50.
const r5 = (c: number) => Math.round(c / 500) * 500;
// Crafted, filled icons for the three levels: a green price tag with a dollar, a green thumbs up, and a gold quality seal.
const LEVEL_ICON: Record<string, ReactNode> = {
  good: (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
      <defs><linearGradient id="lvTag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1fb57e" /><stop offset="1" stopColor="#0a7a52" /></linearGradient></defs>
      <path d="M6 9.5A3.5 3.5 0 0 1 9.5 6h14.1a3.5 3.5 0 0 1 2.48 1.03l15.4 15.4a3.5 3.5 0 0 1 0 4.95L27.38 41.48a3.5 3.5 0 0 1-4.95 0l-15.4-15.4A3.5 3.5 0 0 1 6 23.6z" fill="url(#lvTag)" />
      <path d="M9.5 6h14.1a3.5 3.5 0 0 1 2.48 1.03l2.5 2.5H11A3 3 0 0 0 8 12.5v13.4l-.97-.97A3.5 3.5 0 0 1 6 23.6V9.5A3.5 3.5 0 0 1 9.5 6z" fill="#fff" opacity=".18" />
      <circle cx="14" cy="14" r="3.2" fill="#fff" />
      <text x="25" y="30" textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff" fontFamily="inherit">$</text>
    </svg>),
  better: (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
      <defs><linearGradient id="lvThumb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1fb57e" /><stop offset="1" stopColor="#0a7a52" /></linearGradient></defs>
      <rect x="5" y="20" width="9" height="22" rx="2.5" fill="#0a6644" />
      <path d="M17 21.5 24.6 7.2a3.4 3.4 0 0 1 6.3 2.3L29.6 18h9.2a4.2 4.2 0 0 1 4.1 5l-2.9 14.4A4.2 4.2 0 0 1 35.9 41H20a3 3 0 0 1-3-3z" fill="url(#lvThumb)" />
      <path d="M24.6 7.2a3.4 3.4 0 0 1 6.3 2.3L29.6 18h-4.2l1.3-8.6c.2-1.2-.6-2-1.4-2.1z" fill="#fff" opacity=".22" />
      <circle cx="9.5" cy="37" r="1.6" fill="#fff" opacity=".55" />
    </svg>),
  best: (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="lvSeal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd75e" /><stop offset="1" stopColor="#d99400" /></linearGradient>
        <linearGradient id="lvRib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#12a06d" /><stop offset="1" stopColor="#0a6644" /></linearGradient>
      </defs>
      <path d="M15 28 10.5 44l6.3-2.6L20.6 46l3.4-14zM33 28l4.5 16-6.3-2.6L27.4 46 24 32z" fill="url(#lvRib)" />
      <path d="M24 2.5l3.6 2.6 4.4-.3 1.6 4.1 3.9 2.1-.4 4.4 2.5 3.6-2.5 3.6.4 4.4-3.9 2.1-1.6 4.1-4.4-.3L24 35.5l-3.6-2.6-4.4.3-1.6-4.1-3.9-2.1.4-4.4L8.4 19l2.5-3.6-.4-4.4 3.9-2.1L16 4.8l4.4.3z" fill="url(#lvSeal)" />
      <circle cx="24" cy="19" r="10.5" fill="#fff" opacity=".28" />
      <circle cx="24" cy="19" r="8.6" fill="#e8a800" />
      <path d="m24 12.6 1.95 3.95 4.35.63-3.15 3.07.74 4.34L24 22.54l-3.89 2.05.74-4.34-3.15-3.07 4.35-.63z" fill="#fff" />
    </svg>),
};
const TRADE_LEVELS: { id: Level; label: string; price: string }[] = [
  { id: "good", label: "Lowest price", price: "Under the usual price" },
  { id: "better", label: "Good value", price: "The usual price" },
  { id: "best", label: "Best quality", price: "Premium tradies only" },
];

export const ProBadge = () => <span className="pro-badge">{Icon.star("currentColor", true)}PRO</span>;
function WomenSwitch({ on, near, onChange }: { on: boolean; near: number | null; onChange: (v: boolean) => void }) {
  return (
    <label className="sw-row">
      <span className="sw-ic">{Icon.person("currentColor")}</span>
      <span className="sw-t"><b>Women only</b>{near != null && <small>{near} near you</small>}</span>
      <button className={`ax-sw${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label="Women only" onClick={(e) => { e.preventDefault(); onChange(!on); }}><i /></button>
    </label>
  );
}

// Repeats: the job posts itself again every 1, 2 or 4 weeks, on the same weekday. An as-soon-as-possible job repeats at 8am.
const REPEATS = [{ v: 0, label: "Just once" }, { v: 1, label: "Every week" }, { v: 2, label: "Every 2 weeks" }, { v: 4, label: "Every 4 weeks" }] as const;
const fmtTime = (t: Date) => t.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\s?([ap])\.?m\.?/i, "$1m").toLowerCase();
function firstRepeatAt(d: Draft, weeks: number) {
  const start = d.asap || !/T\d/.test(d.startAt) ? new Date() : new Date(d.startAt);
  const t = new Date(start); t.setDate(t.getDate() + weeks * 7);
  if (d.asap || !/T\d/.test(d.startAt)) t.setHours(8, 0, 0, 0);
  return t;
}
const nextLabel = (t: Date) => `${t.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(t)}`;
function repeatHint(d: Draft, weeks: number) {
  if (!weeks) return "This job only";
  const t = firstRepeatAt(d, weeks);
  const day = t.toLocaleDateString("en-AU", { weekday: "long" });
  return weeks === 1 ? `${day}s, ${fmtTime(t)}` : `Every ${weeks === 2 ? "second" : "fourth"} ${day}, ${fmtTime(t)}`;
}

// A video in the photo row, with its length.
function VideoTile({ src, onRemove }: { src: string; onRemove: () => void }) {
  const [secs, setSecs] = useState<number | null>(null);
  return (
    <span className="ck-tile vid">
      <video src={src} muted playsInline preload="metadata" onLoadedMetadata={(e) => setSecs(Math.round(e.currentTarget.duration || 0))} />
      <svg width="26" height="26" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
      {secs != null && <em>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</em>}
      <button onClick={onRemove} aria-label="Remove video">{Icon.x("#fff", 14)}</button>
    </span>
  );
}


// ---------- Get help: one button, then your recent jobs ----------
// Jobs still under way, and what the customer sees about each one.
const LIVE: Record<string, string> = { searching: "Finding people near you", accepted: "Booked", in_progress: "Under way", finished: "Done. Check the job and confirm it.", disputed: "Problem reported" };

interface Recent {
  id: string; title: string | null; extra_categories: number[] | null; details: string; skill_ids: number[] | null; included: string[] | null; excluded: string[] | null; price_cents: number; price_unit: "fixed" | "hour" | "day" | "visit" | null; unit_price_cents: number | null; unit_qty: number | null; suburb_id: number; address: string; notes: string; created_at: string;
  status: string; worker_id: string | null; trade: boolean | null; job_type_id: number | null; skill_type_ids: number[] | null; priority: string | null; job_types: { category_id: number | null } | null; suburbs: { name: string } | null;
  job_media: { path: string; kind: "photo" | "video"; sort: number }[];
}

// How many workers are switched on and cover where the customer is. Shown only from 10 up.
function Available() {
  const here = useHere();
  const { area } = useArea();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!here && !area) return;
    let live = true;
    const args = here ? { p_lat: here.lat, p_lng: here.lng } : { p_area: area!.id };
    const load = () => rpc<number>("workers_available", args).then((c) => live && setN(c)).catch(() => {});
    load();
    const t = window.setInterval(load, 60000);
    return () => { live = false; window.clearInterval(t); };
  }, [here?.lat, here?.lng, area?.id]);
  // Under 10 says nothing. From 10 it rounds down: 10+, 20+, 50+, 100+.
  if (!n || n < 10) return null;
  const shown = n >= 100 ? "100+" : n >= 50 ? "50+" : n >= 20 ? "20+" : "10+";
  return (
    <span className="avail-now">
      <span className="avail-dot" />
      <span><b>{shown}</b> people available now</span>
    </span>
  );
}

function PostHome({ cats, signedIn, uid, onStart }: { cats: Category[]; signedIn: boolean; uid: string | null; onStart: (p?: Partial<Draft>, to?: string) => void }) {
  const soon = isSoon(useArea().area);
  const { profile: me } = useSession();
  const onPlus = !!me?.plus_until && new Date(me.plus_until) > new Date();
  const [signIn, setSignIn] = useState(false);
  const [signUp, setSignUp] = useState(false);
  const bp = useBookingPrices();
  const plusPrice = `${money(bp.year)} a year`;
  const [recent, setRecent] = useState<Recent[] | null>(null);
  useEffect(() => {
    if (!uid) { setRecent([]); return; }
    sb.from("jobs").select("id,title,extra_categories,details,skill_ids,included,excluded,price_cents,price_unit,unit_price_cents,unit_qty,suburb_id,address,notes,created_at,status,worker_id,trade,job_type_id,skill_type_ids,priority,job_types(category_id),suburbs!jobs_suburb_id_fkey(name),job_media(path,kind,sort)")
      .eq("customer_id", uid).neq("status", "awaiting_payment").order("created_at", { ascending: false }).limit(5)
      .then(({ data }) => setRecent((data ?? []) as unknown as Recent[]));
  }, [uid]);
  // Each recent job shows its own first photo, so it's recognisable at a glance. The category icon only fills in when there's no photo.
  const [pics, setPics] = useState<Record<string, string>>({});
  useEffect(() => { if (recent?.length) mediaUrls(recent.map((r) => firstPhoto(r.job_media)).filter(Boolean) as string[]).then(setPics); }, [recent]);
  // A job still finding people says how many can come once anyone replies, not "Finding people" with someone already waiting.
  const [replies, setReplies] = useState<Record<string, number>>({});
  useEffect(() => {
    (recent ?? []).filter((r) => r.status === "searching" && !r.trade).forEach((r) =>
      rpc<unknown[]>("offers_for_job_v2", { p_job: r.id }).then((o) => setReplies((m) => ({ ...m, [r.id]: (o ?? []).length }))).catch(() => {}));
  }, [recent]);
  // A booked job whose worker has left says so.
  const [onWay, setOnWay] = useState<Record<string, boolean>>({});
  useEffect(() => {
    (recent ?? []).filter((r) => r.status === "accepted").forEach((r) =>
      rpc<unknown[]>("job_location", { p_job: r.id }).then((t) => setOnWay((m) => ({ ...m, [r.id]: (t ?? []).length > 0 }))).catch(() => {}));
  }, [recent]);

  // Repeats: jobs that post themselves again.
  const [repeats, setRepeats] = useState<Repeat[]>([]);
  const [openRepeat, setOpenRepeat] = useState<Repeat | null>(null);
  const loadRepeats = () => { if (uid) rpc<Repeat[]>("my_repeats").then((r) => setRepeats(r ?? [])).catch(() => {}); else setRepeats([]); };
  useEffect(loadRepeats, [uid]);
  const [repPics, setRepPics] = useState<Record<string, string>>({});
  useEffect(() => { const ps = repeats.map((r) => r.photo).filter(Boolean) as string[]; if (ps.length) mediaUrls(ps).then(setRepPics); }, [repeats]);
  const toast = useToast();
  const [skipping, setSkipping] = useState<string | null>(null);
  const skipNext = async (r: Repeat) => {
    if (skipping) return;
    const day = localDay(r.next_at), skipped = r.skips.includes(day);
    setSkipping(r.id);
    try { await rpc("repeat_skip", { p_id: r.id, p_date: day, p_skip: !skipped }); toast(skipped ? "The next job is back on." : r.dates?.[1] ? `Skipped. The next one is ${nextLabel(new Date(r.dates[1]))}.` : "Skipped."); loadRepeats(); }
    catch (e) { toast(errText(e, "That didn't save. Try again."), "err"); } finally { setSkipping(null); }
  };

  const { owed, reload: reloadOwed } = useOwed(!!uid);
  const { invoices, paused } = useDueInvoices(!!uid);
  useEffect(() => { if (uid) claimGifts(); }, [uid]);
  const [paying, setPaying] = useState<OwedFee | null>(null);

  // A tradie job posts again as a tradie job: same trade, same kind of job, same priority.
  const again = (r: Recent) => onStart({ repeatWeeks: 0, kind: r.trade ? "trade" : "help",
    ...(r.trade ? { workType: r.skill_type_ids?.[0] ?? null, typeSet: true, priority: (r.priority ?? undefined) as Draft["priority"] } : {}),
    categoryId: r.job_types?.category_id ?? null, extraCats: r.extra_categories ?? [], title: r.title ?? "", priceCents: r.price_unit && r.price_unit !== "fixed" && r.unit_price_cents != null ? r.unit_price_cents : r.price_cents, priceUnit: r.price_unit ?? "fixed", unitQty: Number(r.unit_qty ?? 1), suburbId: r.suburb_id, address: r.address, notes: r.notes,
    details: r.details, skills: r.skill_ids ?? [], included: r.included ?? [], excluded: r.excluded ?? [], reuse: [...r.job_media].sort((a, b) => a.sort - b.sort).map((m) => ({ path: m.path, kind: m.kind })),
    invited: r.worker_id && ["finished", "confirmed"].includes(r.status) ? [r.worker_id] : [],
  }, "/book/check");
  // "Post again" on the job-cancelled screen: open the job just cancelled, filled in.
  useEffect(() => {
    if (!recent?.length) return;
    let want = false;
    let key: string | null = null;
    try { key = sessionStorage.getItem("mm-again"); sessionStorage.removeItem("mm-again"); } catch { /* private mode */ }
    want = !!key;
    const r = want ? (recent.find((x) => x.id === key) ?? recent.find((x) => x.status === "cancelled")) : undefined;
    if (r) again(r);
  }, [recent]);

  return (
    <div className="app" style={{ background: "var(--card)" }}>
      {/* Home top: your area and Sign in (or the bell), our line, and Post a job now. No logo, no explainer. */}
      <section className="hero home-top">
        <div className="hero-top" style={{ position: "relative", zIndex: 1 }}>
          <AreaPin />
          {signedIn ? <AlertsBell /> : <button className="btn white small hero-signin" onClick={() => setSignIn(true)}>Sign in</button>}
        </div>
        {signedIn ? <SetSide side="help" /> : <SideSwitch side="help" />}
        <img className="mascot" src="/mascot.png" alt="" />
        <h1 className="home-h">Get Help On Demand</h1>
        <p className="home-sub">Make your life easier</p>
        {!soon && <button className="post-btn home-post" onClick={() => (!signedIn ? setSignUp(true) : owed.length ? setPaying(owed[0]) : paused ? go(`/invoice/${paused.id}`) : onStart())}>
          <span>Post a job now</span>
          {Icon.arrow("#0b3d2c")}
        </button>}
        {!soon && <Available />}
      </section>

      <OwedBanner owed={owed} onPay={setPaying} />
      <InvoiceBanner invoices={invoices} />
      {paying && <FeePayScreen fee={paying} onBack={() => setPaying(null)} onPaid={() => { setPaying(null); reloadOwed(); }} />}
      {soon && <ComingSoon side="help" />}
      {/* In an area that isn't open yet you can't post, but your own jobs (live, repeats, recent) still show. */}
      <div className="post-body">
        {signedIn && !onPlus && !soon && (
          <button className="plus-band" onClick={() => go("/plus")}>
            {/* The gold Plus membership card from the Plus page, tilted off the right edge. */}
            <i className="pb-glow" aria-hidden="true" />
            <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
            <span className="pb-t"><b>Get the best.<br />Go Plus.</b><span className="go">Join Plus for {plusPrice}</span></span>
          </button>
        )}

        {repeats.length > 0 && (
          <div className="stack seg" style={{ gap: 0 }}>
            <h2 className="sh" style={{ margin: "0 0 4px" }}>Repeats</h2>
            {repeats.map((r) => {
              const skipped = r.skips.includes(localDay(r.next_at));
              return (
                <div key={r.id} className="recent-row">
                  <button className="rp-open" onClick={() => setOpenRepeat(r)}>
                    {r.photo && repPics[r.photo] ? <span className="sq pic" style={{ backgroundImage: `url("${repPics[r.photo]}")` }} /> : <span className="sq" />}
                    <span className="t">
                      <b>{r.title}</b>
                      <span>{REPEATS.find((x) => x.v === r.every_weeks)?.label}{r.worker_name ? `, ${r.worker_name.split(" ")[0]} is asked first` : ""}</span>
                      <span className="rp-next">{Icon.repeat("#c99a06", 18)}{r.held ? "Waiting on a payment" : skipped ? `Skipped: ${nextLabel(new Date(r.next_at))}` : `Next: ${nextLabel(new Date(r.next_at))}`}</span>
                    </span>
                  </button>
                  <button className="btn stone small" disabled={skipping === r.id} onClick={() => skipNext(r)}>{skipped ? "Undo" : "Skip next"}</button>
                </div>
              );
            })}
          </div>
        )}

        {/* Live jobs only, tappable, with what is happening. Past jobs are one tap away. */}
        {(() => {
          const live = (recent ?? []).filter((r) => LIVE[r.status]);
          return live.length > 0 && (
            <div className="stack seg" style={{ gap: 0 }}>
              <h2 className="sh" style={{ margin: "0 0 4px" }}>Your live jobs</h2>
              {live.map((r) => {
                const c = cats.find((x) => x.id === r.job_types?.category_id);
                const p = firstPhoto(r.job_media);
                return (
                  <button key={r.id} className="recent-row live" onClick={() => go(`/job/${r.id}`)}>
                    {p && pics[p] ? <span className="sq pic" style={{ backgroundImage: `url("${pics[p]}")` }} /> : <span className="sq"><CatIcon name={c?.icon} size={28} /></span>}
                    <span className="t">
                      <b>{r.title || r.details}</b>
                      <span className="live-st">{r.status === "searching" && <i className="live-dot" />}{r.status === "searching" && r.trade ? "Getting quotes" : r.status === "searching" && replies[r.id] ? `${replies[r.id]} ${replies[r.id] === 1 ? "person can" : "people can"} come. Choose now` : r.status === "accepted" && onWay[r.id] ? "On the way" : LIVE[r.status]}</span>
                    </span>
                    <span className="btn primary small">View</span>
                  </button>
                );
              })}
            </div>
          );
        })()}
        {/* Past jobs live on their own page: the home shows only what's happening now. */}
        {recent && recent.some((r) => !LIVE[r.status]) ? (
          <button className="seg seg-link" onClick={() => go("/jobs")}>
            <span className="t"><b>Your past jobs</b><span>See them, or post one again</span></span>
            {Icon.chevron("var(--muted)")}
          </button>
        ) : recent && !recent.length ? (
          // How it works (28 Dec, Grant): all three steps on one screen, side by side, each a picture of that step (someone
          // photographing the job, the customer on their phone setting what they'll pay, the worker doing it) and the step's name, nothing else.
          <section className="hw2" aria-label="How it works">
            <h2 className="hw2-h">How it works</h2>
            <ol className="hw2-steps">
              <li><img src={web("/site/biz-step-post.jpg")} alt="" loading="lazy" /><span className="hw2-n">Step 1</span><b>Show the job</b></li>
              <li><img src={web("/how/price.jpg")} alt="" loading="lazy" /><span className="hw2-n">Step 2</span><b>Set your price</b></li>
              <li><img className="hw2-worker" src="/hero/errands.jpg" alt="" loading="lazy" /><span className="hw2-n">Step 3</span><b>Select who does it</b></li>
            </ol>
          </section>
        ) : null}

      </div>
      {signIn && <AuthScreen title="Sign in" reason="Sign in, or create an account with your email." onBack={() => setSignIn(false)} onDone={() => setSignIn(false)} />}
      {signUp && <AuthScreen title="Post your first job" reason="Sign up or sign in first, and then you go straight to your job." quick="customer" nameTitle="About you"
        onBack={() => setSignUp(false)} onDone={() => { setSignUp(false); onStart(); }} />}
      <TabBar on="help" />
      {openRepeat && <RepeatScreen r={openRepeat} pic={openRepeat.photo ? repPics[openRepeat.photo] : undefined} onClose={() => setOpenRepeat(null)} onSaved={() => { setOpenRepeat(null); loadRepeats(); }} />}
    </div>
  );
}

interface Repeat {
  id: string; title: string; every_weeks: 1 | 2 | 4; next_at: string; price_cents: number; skips: string[]; worker_id: string | null;
  worker_name: string | null; worker_photo: string | null; photo: string | null; held: boolean; dates: string[];
}
// A repeat asks the person first, then opens to anyone nearby after this many minutes (repeats_due on the server).
const REPEAT_OPEN_AFTER = 10;
// Repeat prices: $5 steps to $300, $10 steps to $1,000, $50 steps to the highest price, and always the price it has now.
function repeatPrices(now: number) {
  const out: number[] = [];
  for (let c = LO; c <= HI; c += c < 30000 ? 500 : c < 100000 ? 1000 : 5000) out.push(c);
  if (!out.includes(now)) out.push(now);
  return out.sort((a, b) => a - b);
}
// The day a repeat falls on, in Queensland time (the same day the server skips).
const localDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });

// One repeat: how often, when, who first and the price; skip any of the next dates. Nothing changes until Save.
function RepeatScreen({ r, pic, onClose, onSaved }: { r: Repeat; pic?: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [weeks, setWeeks] = useState<number>(r.every_weeks);
  const [next, setNext] = useState(new Date(r.next_at));
  const [worker, setWorker] = useState<string | null>(r.worker_id);
  const [price, setPrice] = useState(r.price_cents);
  const [skips, setSkips] = useState<string[]>(r.skips);
  const [pick, setPick] = useState<null | "weeks" | "day" | "time" | "who" | "price">(null);
  const [past, setPast] = useState<PastWorker[]>([]);
  const [stop, setStop] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc<PastWorker[]>("my_past_workers").then(setPast).catch(() => {}); }, []);
  const dates = [0, 1, 2].map((g) => { const t = new Date(next); t.setDate(t.getDate() + weeks * 7 * g); return t; });
  const who = past.find((p) => p.worker_id === worker) ?? (worker ? { full_name: r.worker_name ?? "", photo_path: r.worker_photo } as PastWorker : null);
  const ph = who ? avatarUrl(who.photo_path) : null;
  const days = Array.from({ length: weeks * 7 }, (_, i) => { const t = new Date(); t.setDate(t.getDate() + i + 1); t.setHours(next.getHours(), next.getMinutes(), 0, 0); return t; });
  const times = Array.from({ length: 29 }, (_, i) => { const t = new Date(next); t.setHours(6 + Math.floor(i / 2), (i % 2) * 30, 0, 0); return t; });
  const save = async () => {
    setBusy(true);
    try {
      await rpc("repeat_save", { p_id: r.id, p_weeks: weeks, p_next_at: next.toISOString(), p_worker: worker, p_price_cents: price, p_skips: skips });
      toast("Saved"); onSaved();
    } catch (e) { toast(errText(e, "That didn't save. Try again."), "err"); } finally { setBusy(false); }
  };
  const stopIt = async () => {
    setBusy(true);
    try { await rpc("repeat_stop", { p_id: r.id }); toast("Repeat stopped. This job won't post again."); onSaved(); }
    catch (e) { toast(errText(e, "The repeat didn't stop. Please try again."), "err"); } finally { setBusy(false); }
  };
  return (
    <Screen title={r.title} onBack={onClose}>
      <div className="screen-body">
        {pic && <div className="rp-hero" style={{ backgroundImage: `url("${pic}")` }} />}
        <div className="seg seg-pad rp-seg">
          <h2 className="sh">This repeat</h2>
          <button className="ck-method rp-on" onClick={() => setPick("weeks")}>{Icon.repeat("#c99a06")}<span className="k">Repeat</span><span className="v">{REPEATS.find((x) => x.v === weeks)?.label}</span>{Icon.down("var(--muted)")}</button>
          <button className="ck-method" onClick={() => setPick("day")}><span className="k">Time</span><span className="v">{next.toLocaleDateString("en-AU", { weekday: "long" })}, {fmtTime(next)}</span>{Icon.down("var(--muted)")}</button>
          <button className="ck-method ck-who2" onClick={() => setPick("who")}>
            {who ? <>{ph ? <i style={{ backgroundImage: `url("${ph}")` }} /> : <i className="no">{who.full_name.charAt(0)}</i>}<span className="v">{who.full_name.split(" ")[0]} first<small>Then anyone nearby after {REPEAT_OPEN_AFTER} minutes</small></span></>
              : <><span className="k">Who</span><span className="v">Anyone nearby</span></>}
            {Icon.down("var(--muted)")}
          </button>
          <button className="ck-method" onClick={() => setPick("price")}><span className="k">Price</span><span className="v">{money(price)}</span>{Icon.down("var(--muted)")}</button>
        </div>
        <div className="seg seg-pad rp-seg">
          <h2 className="sh">Coming up</h2>
          {dates.map((t) => {
            const day = t.toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" }), off = skips.includes(day);
            return (
              <div key={day} className={off ? "rp-up skip" : "rp-up"}>
                <span className="n">{t.getDate()}<small>{t.toLocaleDateString("en-AU", { month: "short" })}</small></span>
                <span className="d"><b>{t.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}</b><span>{off ? "Skipped" : `Posts automatically at ${fmtTime(t)}`}</span></span>
                <button className="btn stone small" onClick={() => setSkips(off ? skips.filter((x) => x !== day) : [...skips, day])}>{off ? "Undo" : "Skip"}</button>
              </div>
            );
          })}
        </div>
        <div className="rp-body">
          {stop
            ? <div className="rp-stopask"><span>Stop repeating this job?</span>
                <div className="ps-btns"><button className="btn stone" onClick={() => setStop(false)}>{Icon.back("currentColor")}Keep it</button>
                <button className="btn out" disabled={busy} onClick={stopIt}>{Icon.cancel("currentColor")}Stop it</button></div></div>
            : <button className="btn stone rp-stop" onClick={() => setStop(true)}>{Icon.cancel("currentColor")}Stop repeating</button>}
        </div>
      </div>
      <div className="bottombar"><span /><button className="btn primary" disabled={busy} onClick={save}>Save</button></div>
      {pick === "weeks" && <SearchPicker title="Repeat" value={[weeks]} options={REPEATS.filter((x) => x.v).map((x) => ({ id: x.v, label: x.label }))} onClose={() => setPick(null)} onChange={(v) => setWeeks(Number(v[0]))} />}
      {pick === "day" && <SearchPicker title="Next date" placeholder="Search days" value={[]} options={days.map((t, i) => ({ id: i, label: t.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "short" }) }))}
        onClose={() => setPick(null)} onChange={(v) => { setNext(days[Number(v[0])]); window.setTimeout(() => setPick("time"), 0); }} />}
      {pick === "time" && <SearchPicker title="Start time" search={false} value={[]} options={times.map((t, i) => ({ id: i, label: fmtTime(t) }))}
        onClose={() => setPick(null)} onChange={(v) => setNext(times[Number(v[0])])} />}
      {pick === "who" && <SearchPicker title="Ask first" placeholder="Search by name" value={[worker ?? "any"]}
        options={[{ id: "any", label: "Anyone nearby" }, ...past.map((p) => ({ id: p.worker_id, label: p.full_name, hint: p.jobs_for_me ? `Did ${p.jobs_for_me} job${p.jobs_for_me === 1 ? "" : "s"} for you` : undefined }))]}
        onClose={() => setPick(null)} onChange={(v) => setWorker(v[0] === "any" ? null : String(v[0]))} />}
      {pick === "price" && <SearchPicker title="Price" placeholder="Search prices" value={[price]} options={repeatPrices(price).map((c) => ({ id: c, label: money(c) }))}
        onClose={() => setPick(null)} onChange={(v) => setPrice(Number(v[0]))} />}
    </Screen>
  );
}

// ---------- Step 1: Set your price ----------
const QUICK = [3000, 5000, 8000, 12000, 20000];
const LO = 2500, HI = 200000, SLIDER_MAX = 30000;

// Editing one thing from a step (where, when) comes back to that step; otherwise back to Check and post.
const RET = "mm-post-ret";
const retTo = (p: string) => { try { sessionStorage.setItem(RET, p); } catch { /* private mode */ } };
// The screen to go back to, used once. A marker pointing at the screen you're on is stale (left by a step you backed out of), so it's ignored.
const takeRet = (def: string) => {
  let to = def;
  try { const r = sessionStorage.getItem(RET); sessionStorage.removeItem(RET); if (r && r !== location.pathname) to = r; } catch { /* private mode */ }
  return to;
};
function stepOn(_from?: string, _trade?: boolean) {
  let to = "/book/check";
  go(takeRet(to));
}
const nextLabel2 = () => "Done";
// Where a step goes next: back to the screen it was opened from, or on to the given one.
const after = (def: string) => go(takeRet(def));

// The posting steps (what, photo, price, then Check and post with the extras already filled in): a big question, one thing to do, Back and Next side by side. Tapping a choice moves on by itself.
function WalkShell({ n, of = 6, title, children, onBack, onNext, next = "Next", busy = false, busyLabel, err, recap, total }: { n: number; of?: number; title: string; children: ReactNode; onBack: () => void; onNext?: () => void; next?: string; busy?: boolean; busyLabel?: string; err?: string; recap?: ReactNode; total?: ReactNode }) {
  // A message from Next sits at the end of the step, often under the Next bar: bring it into view.
  const errRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (err) errRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [err]);
  return (
    <div className="app wk">
      <div className="wk-head">
        <div className="wk-top">
          <button className="wk-auth-back" onClick={onBack} aria-label="Back">{Icon.back("var(--ink)")}</button>
          <div className="wk-prog" style={{ gridTemplateColumns: `repeat(${of}, 1fr)` }} aria-label={`Step ${n} of ${of}`}>{Array.from({ length: of }, (_, k) => k + 1).map((i) => <i key={i} className={i <= n ? "on" : ""} />)}</div>
        </div>
        {recap}
        <h1>{title}</h1>
      </div>
      <div className="wk-body">{children}{err && <p ref={errRef} className="err" style={{ margin: "12px 0 0" }}>{err}</p>}</div>
      {/* One button, full width, at the bottom. Back lives top left (Airbnb, Uber, Airtasker). */}
      {onNext && <div className={total ? "bottombar wk-bar1 px-bar" : "bottombar wk-bar1"}>{total}<button className="btn primary block" disabled={busy} onClick={onNext}>{busy ? busyLabel ?? "One sec…" : next}</button></div>}
    </div>
  );
}

// One number, big in the middle, with round minus and plus either side (Airbnb guests, OpenTable party size, Uber seats).
function BigCount({ value, unit, onLess, onMore, min, max }: { value: number; unit: string; onLess: () => void; onMore: () => void; min: number; max: number }) {
  return (
    <div className="px-count">
      <button onClick={onLess} disabled={value <= min} aria-label={`Fewer ${unit}`}>{Icon.minus("var(--ink)", 26)}</button>
      <span><b>{value}</b><small>{unit}</small></span>
      <button onClick={onMore} disabled={value >= max} aria-label={`More ${unit}`}>{Icon.plus("var(--ink)")}</button>
    </div>
  );
}

// Step 1: what do you need? Type it, or pick a helping hand or a qualified tradie. One tap moves on, there's no Next.
// Typing shows the kinds of work that match; picking one sets helping hand or tradie and carries the words into the next step.
// Pick a date: two scroll wheels, the day and the time, the way the phone's own calendar and clock pick them. One Set button.
export function Wheel({ items, value, onChange }: { items: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const H = 48;
  const idx = Math.max(0, items.findIndex((x) => x.id === value));
  useEffect(() => { if (ref.current) ref.current.scrollTop = idx * H; }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = useRef<number | undefined>(undefined);
  return (
    <div className="wh" ref={ref} onScroll={(e) => {
      const el = e.currentTarget; window.clearTimeout(t.current);
      t.current = window.setTimeout(() => { const i = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / H))); if (items[i] && items[i].id !== value) onChange(items[i].id); }, 90);
    }}>
      <div style={{ height: H * 2, flex: "none" }} />
      {items.map((x, i) => <button key={x.id} className={x.id === value ? "on" : ""} onClick={() => { ref.current?.scrollTo({ top: i * H, behavior: "smooth" }); onChange(x.id); }}>{x.label}</button>)}
      <div style={{ height: H * 2, flex: "none" }} />
    </div>
  );
}
export function WhenPicker({ days, times, value, onClose, onSet, verb = "Set" }: {
  days: { id: string; label: string }[]; times: (day: string) => { id: string; label: string }[]; value: string;
  onClose: () => void; onSet: (at: string) => void; verb?: string;
}) {
  const open = days.filter((x) => times(x.id).length > 0).map((x) => ({ id: x.id,
    label: x.id === days[0]?.id ? "Today" : x.id === days[1]?.id ? "Tomorrow" : new Date(`${x.id}T12:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) }));
  const [day, setDay] = useState(value ? value.slice(0, 10) : open[0]?.id ?? "");
  const slots = day ? times(day) : [];
  const [time, setTime] = useState(value ? value.slice(11, 16) : "");
  const t = slots.some((x) => x.id === time) ? time : slots.find((x) => x.id >= "09:00")?.id ?? slots[0]?.id ?? "";
  const label = day && t ? `${new Date(`${day}T${t}`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${slots.find((x) => x.id === t)?.label ?? ""}` : "";
  return (
    <div className="screen wp" role="dialog" aria-label="Pick a date and time">
      <div className="wp-head">
        <button className="wk-auth-back" onClick={onClose} aria-label="Back">{Icon.back("var(--ink)")}</button>
        <h1>When should it start?</h1>
      </div>
      <div className="wh-wrap">
        <div className="wh-band" aria-hidden="true" />
        <Wheel key="d" items={open} value={day} onChange={setDay} />
        <Wheel key={`t-${day}`} items={slots} value={t} onChange={setTime} />
      </div>
      <div style={{ flex: 1 }} />
      <div className="wp-foot">
        <button className="btn primary block" disabled={!day || !t} onClick={() => onSet(`${day}T${t}`)}>{label ? `${verb} ${label}` : verb}</button>
      </div>
    </div>
  );
}

// Ways to start the job, tapped in and then finished in their own words (Thumbtack's and hipages' popular jobs).
const QUICK_STARTS: [string, string][] = [["Moving", "Move a "], ["Rubbish", "Take away "], ["Cleaning", "Clean the "], ["Garden", "Mow and tidy the "], ["Flat-pack", "Build a flat-pack "], ["Anything else", "Help with "]];
function KindStep({ onPick, of }: { onPick: (k: "trade" | "help") => void; of: number }) {
  return (
    <WalkShell n={1} of={of} title="Who do you need?" onBack={() => history.back()}>
      <div className="kq2">
        <button onClick={() => onPick("help")}>
          <img src="/mascot.png" alt="" className="kq2-mascot" />
          <span className="kq2-t"><b>A helping hand</b><span>Everyday jobs. You set the price.</span></span>
          {Icon.chevron("var(--emerald)")}
        </button>
        <button onClick={() => onPick("trade")}>
          <img src="/tradies/crew.webp" alt="" className="kq2-crew" />
          <span className="kq2-t"><b>A qualified tradie</b><span>Businesses quote you a fixed price.</span></span>
          {Icon.chevron("var(--emerald)")}
        </button>
      </div>
    </WalkShell>
  );
}

// Tradie step 4: which trade. A search box, then every trade with its own photo and the jobs it covers.
function TradeStep({ trades, cats, workTypes, of, value, onPick, recap }: {
  trades: { id: number; category_id: number; name: string }[]; cats: Category[]; workTypes: WorkType[]; of: number; value: number | null;
  onPick: (k: { id: number; category_id: number; name: string }) => void; recap?: ReactNode;
}) {
  const [q, setQ] = useState("");
  const jobNames = useJobNames();
  const t = q.trim().toLowerCase();
  // Every trade on one screen, three across, A to Z: people see the whole range at a glance and spot theirs.
  // When searching, a trade whose own name matches comes first ("roof" puts Roofing on top), the A to Z rest after it.
  const rank = (k: { name: string }) => { const n = k.name.toLowerCase(); return !t ? 0 : n.startsWith(t) ? 0 : n.split(/\W+/).some((w) => w.startsWith(t)) ? 1 : n.includes(t) ? 2 : 3; };
  const list = [...trades].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .filter((k) => !t || k.name.toLowerCase().includes(t) || workTypes.some((w) => w.skill_id === k.id && w.name.toLowerCase().includes(t)) || namesMatch(jobNames[k.category_id], t));
  return (
    <WalkShell n={3} of={of} title="Which trade do you need?" onBack={() => history.back()} recap={recap}>
      <label className="kq-search">{Icon.search("var(--ink)")}
        <input value={q} placeholder="Search, like plumber or roof leak" onChange={(e) => setQ(e.target.value)} aria-label="Search trades" /></label>
      <div className="jt tr-rows">
        {list.map((k) => {
          return (
            <button key={k.id} className={value === k.id ? "on" : ""} onClick={() => onPick(k)}>
              {(() => { const img = tradePhoto(k.name, cats.find((c) => c.id === k.category_id)?.icon); return <span className="tr-thumb" style={img ? { backgroundImage: `url("${img}")` } : undefined} aria-hidden="true" />; })()}
              <span className="jt-t"><b>{k.name.replace(/ work$/i, "")}</b></span>
              {Icon.chevron("var(--emerald)")}
            </button>
          );
        })}
      </div>
      {!list.length && <p className="t15 light muted">No trade matches "{q}". Try another word, or go back and choose "A helping hand".</p>}
    </WalkShell>
  );
}

// Step 1: what needs doing, typed or said. Claude writes up the job and suggests a price.
function WalkWhat({ d, setD, cats, skillList, suggest, of, trade, photoUrls, videoUrl, onPhotos, onRemove, recap, onPost, postErr = "", posting = false, overlays }: {
  of: number; d: Draft; setD: (d: Draft) => void; cats: Category[]; skillList: { id: number; category_id: number; name: string }[]; suggest: (catId: number) => number | null;
  trade: boolean; photoUrls: string[]; videoUrl: string | null; onPhotos: (files: FileList | null) => Promise<void>; onRemove?: (url: string) => void; recap?: ReactNode; onPost?: () => void;
  // Posting a tradie job from this screen: its error, its busy state, and what posting can still ask for (sign in, Plus).
  postErr?: string; posting?: boolean; overlays?: ReactNode;
}) {
  const { fill, filling } = useFill(d, setD, cats, skillList, suggest);
  const [text, setText] = useState(d.details);
  const [size, setSize] = useState(d.size ?? "");
  const [voice, setVoice] = useState(false);
  const [err, setErr] = useState("");
  // Picked photos take a few seconds to shrink and save: say so, so it never looks like nothing happened.
  const [adding, setAdding] = useState(false);
  const pick = (l: FileList | null) => { setErr(""); setAdding(true); onPhotos(l).catch(() => setErr("That photo couldn't be added. Try another one.")).finally(() => setAdding(false)); };
  const go2 = async (t: string) => {
    if (t.trim().length < 15) return setErr("Tell us a little more, such as what's wrong and where.");
    if (!photoUrls.length) return setErr(videoUrl ? "Add a photo too. People see the photo first, then the video." : `Add a photo or video so ${trade ? "tradies" : "workers"} can see the job.`);
    setErr(""); await fill(t.trim(), [], { size: size.trim() || undefined });
    // A tradie job posts from here: the trade, kind of job, when, where and price or quality are already set.
    if (trade && onPost) onPost(); else go("/book/w-people");
  };
  // A problem shows right under the thing it is about (BRAND.md 7a), and is brought into view.
  const errAt = !err ? null : /^Tell us/.test(err) ? "say" : /photo|video/i.test(err) ? "media" : null;
  useEffect(() => { if (errAt) document.querySelector(".wk-badmsg")?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [err, errAt]);
  return (
    <WalkShell n={trade ? 5 : 3} of={of} title={trade ? "Tell the tradies about it" : "What needs doing?"} onBack={() => history.back()} onNext={() => go2(text)} busy={filling || posting} busyLabel={posting ? "Posting…" : undefined} err={errAt ? "" : err || (trade ? postErr : "")} recap={recap} next={trade ? "Post my job" : "Next"}>
      <label className={errAt === "say" ? "wk-say bad" : "wk-say"}>
        <textarea autoFocus value={text} rows={4} placeholder={trade ? "Like: kitchen sink drains slowly and the outside drain gurgles" : "Like: move a bar fridge from Edge Hill to Manunda"} onChange={(e) => { setText(e.target.value); setErr(""); }} />
        {voiceSupported() && <button type="button" className="wk-mic" onClick={() => setVoice(true)} aria-label="Say it">{Icon.mic("#fff")}</button>}
      </label>
      {errAt === "say" && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
      {!trade && !text.trim() && (
        <div className="ww-chips qs">
          {QUICK_STARTS.map(([l, t]) => <button key={l} onClick={() => { setText(t); setErr(""); }}>{l}</button>)}
        </div>
      )}
      {trade ? (<>
        <h2 className="wk-h sh">Size or measurements</h2>
        <label className="wk-say wk-size">
          <textarea value={size} rows={3} placeholder="Like: about 4 m of pipe from the sink to the outside drain, one storey, easy access under the house" onChange={(e) => { setSize(e.target.value); setErr(""); }} /></label>
      </>) : null}
      <>
        <h2 className="wk-h sh">Photos or video</h2>
        {photoUrls.length === 0 && !videoUrl ? (
          <label className="jp-big" aria-busy={adding}>{Icon.camera("var(--emerald)")}<b>{adding ? "Adding your photos…" : "Add photos or video"}</b><small>{adding ? "This takes a few seconds" : "A short video shows the job best"}</small>
            <input type="file" accept="image/*,video/*" multiple hidden disabled={adding} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} /></label>
        ) : (
          <div className="jp-row">
            {photoUrls.map((u) => <span key={u} style={{ backgroundImage: `url("${u}")` }}>{onRemove && <button onClick={() => onRemove(u)} aria-label="Remove photo">{Icon.x("#fff", 14)}</button>}</span>)}
            {videoUrl && <span className="jp-vid"><video src={videoUrl} muted playsInline preload="metadata" /><i>{Icon.play("#fff")}Video</i></span>}
            {photoUrls.length < MAX_PHOTOS && <label className="add" aria-label="Add another photo">{Icon.plus("var(--emerald)")}
              <input type="file" accept="image/*,video/*" multiple hidden disabled={adding} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} /></label>}
            {adding && <span className="t14 light muted" style={{ alignSelf: "center" }}>Adding…</span>}
          </div>
        )}
        {errAt === "media" && <p className="pf-badmsg wk-badmsg" role="alert">{err}</p>}
      </>
      {trade && <p className="wk-terms">By posting, you agree to the <button onClick={() => go("/terms")}>terms</button>.</p>}
      {voice && <VoiceScreen jobName="Job" onBack={() => setVoice(false)} raw onDone={(t) => { setVoice(false); setText(t); go2(t); }} />}
      {trade && overlays}
    </WalkShell>
  );
}

function PriceStep({ value, catName, onChange }: { value: number; catName: string | null; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(Math.round(value / 100)));
  const [err, setErr] = useState("");
  const dollars = Number(text) || 0;
  const set = (cents: number) => { setErr(""); setText(String(Math.round(cents / 100))); onChange(cents); };
  const pct = Math.max(0, Math.min(100, ((Math.min(dollars * 100, SLIDER_MAX) - LO) / (SLIDER_MAX - LO)) * 100));
  const next = () => {
    const c = Math.round(dollars) * 100;
    if (c < LO) return setErr(`The lowest price is ${money(LO)}.`);
    if (c > HI) return setErr(`The highest price is ${money(HI)}.`);
    onChange(c); stepOn("price");
  };
  return (
    <div className="app" style={{ background: "var(--card)" }}>
      <StepHero title="Set your price" sub="What will you pay?" onBack={() => history.back()} />
      <div className="price-body">
        <label htmlFor="amt" className="t15 muted">You pay</label>
        <div className="price-box">
          <span className="cur">$</span>
          <input id="amt" type="text" inputMode="numeric" pattern="[0-9]*" value={text} aria-label="Price in dollars"
            onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 4); setText(v); setErr(""); if (v) onChange(Number(v) * 100); }} />
          <span className="hint">tap to type</span>
        </div>
        <span className="t14 light muted">{catName ? `This is the suggested price for ${catName.toLowerCase()}. ` : ""}It's a fixed price. You pay your worker when the job is done.</span>
        <div className="price-slider">
          <input className="mm-range" type="range" min={LO / 100} max={SLIDER_MAX / 100} step={5} value={Math.min(Math.max(dollars, LO / 100), SLIDER_MAX / 100)} aria-label="Price"
            onChange={(e) => set(Number(e.target.value) * 100)}
            style={{ background: `linear-gradient(90deg, var(--emerald) ${pct}%, var(--stone-2) ${pct}%) center / 100% 10px no-repeat` }} />
          <div className="row between t13 light muted"><span>{money(LO)}</span><span>{money(SLIDER_MAX)}+</span></div>
        </div>
        <h2 className="sh" style={{ margin: "14px 0 0" }}>Quick pick</h2>
        <div className="quick-grid">
          {QUICK.map((q) => (
            <button key={q} className={dollars * 100 === q ? "on" : ""} onClick={() => set(q)}>{money(q)}</button>
          ))}
        </div>
        <div className="cp-note" style={{ padding: "22px 0 0" }}>
          {Icon.clockLine("var(--muted)")}
          <span>Help usually costs about $45 an hour. Jobs with fair prices get more replies.</span>
        </div>
        {err && <p className="err" style={{ margin: "12px 0 0" }}>{err}</p>}
      </div>
      <div style={{ flex: 1 }} />
      <div className="bottombar">
        <span />
        <button className="btn primary" onClick={next}>{nextLabel2()} {Icon.arrow("#fff")}</button>
      </div>
    </div>
  );
}



// ---------- Step 1: What's the job ----------
// Without the AI: pick the category whose name and skills share the most words, and turn each sentence into a task.
function guessJob(text: string, cats: Category[], skills: { id: number; category_id: number; name: string }[]) {
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  const score = (s: string) => (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => words.has(w) || words.has(w.replace(/s$/, ""))).length;
  let best: { id: number; n: number } | null = null;
  for (const c of cats) {
    const n = score(c.name) * 2 + skills.filter((k) => k.category_id === c.id).reduce((a, k) => a + score(k.name), 0);
    if (n > 0 && (!best || n > best.n)) best = { id: c.id, n };
  }
  const tidy = text.replace(/\s+/g, " ").trim();
  const details = tidy.charAt(0).toUpperCase() + tidy.slice(1) + (/[.!?]$/.test(tidy) ? "" : ".");
  const included = tidy.split(/(?<=[.!?])\s+|\s+and\s+(?=[a-z])/i).map((x) => x.replace(/[.!?]+$/, "").trim()).filter((x) => x.length > 3)
    .map((x) => (x.charAt(0).toUpperCase() + x.slice(1)).slice(0, 60)).slice(0, 6);
  return { details, category_id: best?.id ?? null, skill_ids: [] as number[], included, excluded: [] as string[] };
}
// Said, typed or photographed in; the whole job out: its name, kind of work, what's included and not, and a suggested price.
function useFill(d: Draft, setD: (d: Draft) => void, cats: Category[], skillList: { id: number; category_id: number; name: string }[], suggest: (catId: number) => number | null) {
  const [filling, setFilling] = useState(false);
  const [filledFrom, setFilledFrom] = useState<"said" | "photos" | null>(null);
  const filled = useRef(false);
  // What they said, typed or photographed in; the whole job out. Claude does it when it's switched on; otherwise a simple match on the words.
  async function fill(text: string, images: string[] = [], extra: Partial<Draft> = {}): Promise<boolean> {
    filled.current = true; setFilling(true);
    const payload = cats.map((c) => ({ id: c.id, name: c.name, skills: skillList.filter((k) => k.category_id === c.id).map((k) => ({ id: k.id, name: k.name })) }));
    let r: { ai: boolean; title?: string | null; details?: string; category_id?: number | null; extra_category_ids?: number[]; skill_ids?: number[]; included?: string[]; excluded?: string[] } = { ai: false };
    try { r = await api("fill_job", { text, images, categories: payload }); } catch { /* offline: the simple match below */ }
    if (!r.ai && !text.trim()) { setFilling(false); return false; }
    const out = r.ai ? r : { ...guessJob(text, cats, skillList), title: null, extra_category_ids: [] as number[] };
    // A tradie job keeps the trade the customer picked: the words only fill in the details, never swap the trade.
    const locked = d.kind === "trade" && (d.skills ?? []).length > 0;
    if (locked) { out.category_id = d.categoryId; out.extra_category_ids = d.extraCats ?? []; out.skill_ids = d.skills; }
    const catId = out.category_id ?? d.categoryId;
    const sp = catId ? suggest(catId) : null;
    setD({
      ...d, details: out.details || text, categoryId: catId,
      extraCats: out.category_id ? (out.extra_category_ids ?? []) : d.extraCats ?? [],
      title: d.title?.trim() ? d.title : out.title ?? d.title ?? "",
      skills: (out.skill_ids ?? []).length ? out.skill_ids! : d.skills,
      included: (d.included ?? []).length ? d.included : out.included ?? [],
      excluded: (d.excluded ?? []).length ? d.excluded : out.excluded ?? [],
      ...(!d.priceSet && sp && catId !== d.categoryId ? { priceCents: sp } : {}),
      ...extra,
    });
    if (r.ai) setFilledFrom(images.length && !text.trim() ? "photos" : "said");
    setFilling(false);
    return !!catId;
  }
  return { fill, filling, filledFrom, filled };
}


export function DetailsStep({ d, setD, cats, skillList, suggest, driving = false, photoUrls, photoCount, addPhotos, err, setErr, bar }: {
  d: Draft; setD: (d: Draft) => void; cats: Category[]; skillList: { id: number; category_id: number; name: string; needs: string | null; trade: boolean }[]; suggest: (catId: number) => number | null; driving?: boolean;
  photoUrls: string[]; photoCount: number; addPhotos: (b: Blob[]) => Promise<void>;
  err: string; setErr: (s: string) => void; bar: (label: string, onNext: () => void, disabled?: boolean, nextName?: string) => ReactNode;
}) {
  const detailsBox = useRef<HTMLTextAreaElement>(null);
  const [voice, setVoice] = useState(false);
  const [snap, setSnap] = useState(false);
  const [dictate, setDictate] = useState(false);
  const [pickCat, setPickCat] = useState(false);
  const jobNames = useJobNames();
  const [pickSkills, setPickSkills] = useState(false);
  const { fill, filling, filledFrom, filled } = useFill(d, setD, cats, skillList, suggest);
  // The job's kinds of work: the main one first, then any others (a backyard clean-up is garden and rubbish removal).
  const typeIds = [d.categoryId, ...(d.extraCats ?? [])].filter((x): x is number => x != null);
  const types = typeIds.map((id) => cats.find((c) => c.id === id)).filter(Boolean) as Category[];
  const setTypes = (ids: number[]) => {
    const main = ids[0] ?? null;
    const sp = main ? suggest(main) : null;
    setD({ ...d, categoryId: main, extraCats: ids.slice(1, 4), skills: (d.skills ?? []).filter((k) => skillList.some((x) => x.id === k && ids.includes(x.category_id))),
      ...(!d.priceSet && sp && main !== d.categoryId ? { priceCents: sp } : {}) });
    setErr("");
  };

  async function snapped(blobs: Blob[]) {
    setSnap(false);
    await addPhotos(blobs);
    const images = await Promise.all(blobs.slice(0, 6).map((b) => photoForReading(b, 1024).catch(() => "")));
    fill(d.details.trim(), images.filter(Boolean));
  }
  const catSkills = skillList.filter((k) => typeIds.includes(k.category_id));
  const chosen = catSkills.filter((k) => (d.skills ?? []).includes(k.id));
  const needs = [...new Set(chosen.map((k) => k.needs).filter(Boolean))] as string[];
  const next = () => {
    if (!d.categoryId) return setErr("Select the job type.");
    if (d.details.trim().length < 15) return setErr("Tell us what you want done.");
    if (!(d.included ?? []).filter((x) => x.trim()).length) return setErr("Add at least one task.");
    setErr("");
    setD({ ...d, included: (d.included ?? []).map((x) => x.trim()).filter(Boolean), excluded: (d.excluded ?? []).map((x) => x.trim()).filter(Boolean) });
    stepOn("details");
  };
  return (
    <div className="app">
      <StepHero title="What's the job?" sub="Be specific. The worker is held to what you write here." onBack={() => history.back()} />
      <div className="step-body">
        <div className="sec">
          <div className="fill-two">
            <button className="say" disabled={filling} onClick={() => {
              if (voiceSupported()) return setVoice(true);
              // Where the browser has no speech service (the iPhone app), the keyboard's own microphone does the same job.
              setDictate(true);
              detailsBox.current?.focus();
            }}>{Icon.mic("var(--lime)", 24)}<b>Just say it</b><span>Talk it through</span></button>
            <button className="snap" disabled={filling || photoCount >= MAX_PHOTOS} onClick={() => setSnap(true)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#14211c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
              <b>Snap it</b><span>Take photos of the job</span></button>
          </div>
          {filling && <span className="fill-note">{Icon.spark("#8a6d00")}Filling it in…</span>}
          {!filling && filledFrom && <span className="fill-note">{Icon.spark("#8a6d00")}Filled from {filledFrom === "photos" ? "your photos" : "what you said"}. Tap anything to change it.</span>}
          {dictate && !filling && !filledFrom && <span className="t15 em" style={{ lineHeight: 1.4 }}>Tap the microphone on your keyboard and talk. We'll fill in the rest when you finish.</span>}
          {photoUrls.length > 0 && (
            <div className="fill-strip">
              {photoUrls.slice(0, 5).map((u) => <span key={u} style={{ backgroundImage: `url("${u}")` }} />)}
              {photoCount < MAX_PHOTOS && <button onClick={() => setSnap(true)} aria-label="Add photos">{Icon.plus("var(--emerald)")}</button>}
            </div>
          )}
          <label className="field job-name">
            <span className="k">Job</span>
            <input value={d.title ?? ""} maxLength={60} placeholder="Give it a name, like Backyard clean-up" onChange={(e) => setD({ ...d, title: e.target.value })} />
          </label>
          <label className="field" style={{ cursor: "text" }}>
            <textarea ref={detailsBox} value={d.details} onChange={(e) => setD({ ...d, details: e.target.value })} style={{ minHeight: 96 }}
              onBlur={() => { if (!filled.current && d.details.trim().length >= 20 && !d.categoryId && !(d.included ?? []).length) fill(d.details); }}
              placeholder="Or type it. For example: The shower screen has build-up and needs a proper scrub. Degrease the benches and stovetop." />
          </label>
        </div>

        <div className="sec">
          <h2 className="sh">Job type</h2>
          <div className="type-tags">
            {types.map((c) => (
              <span key={c.id} className="type-tag">
                <CatIcon name={c.icon} size={22} color="var(--emerald)" />{c.name}
                <button onClick={() => setTypes(typeIds.filter((x) => x !== c.id))} aria-label={`Remove ${c.name}`}>{Icon.cross("var(--muted)")}</button>
              </span>
            ))}
            {types.length < 4 && (
              <button className={types.length ? "type-tag add" : "type-tag add first"} onClick={() => setPickCat(true)} aria-label="Add a job type">
                {Icon.plus("var(--emerald)")}{types.length ? null : <span>Select the job type</span>}
              </button>
            )}
          </div>
        </div>

        {catSkills.length > 0 && (
          <div className="sec">
            <h2 className="sh">Skills needed <span className="h-opt">Optional</span></h2>
            <button className="cp-select" onClick={() => setPickSkills(true)}>
              <span className={chosen.length ? "" : "ph"}>{chosen.length ? chosen.map((k) => k.name).join(", ") : "Select any that apply"}</span>
              {Icon.down("var(--ink)")}
            </button>
            {chosen.some((k) => k.trade)
              ? <span className="t15 em" style={{ lineHeight: 1.4 }}>This is a trade job. Tradies come to you and send a fixed quote.{needs.length ? ` Only tradies with a verified ${needs.map(lc).join(" and ")} can quote.` : ""}</span>
              : needs.length > 0 && <span className="t15 em" style={{ lineHeight: 1.4 }}>Only workers with a verified {needs.map(lc).join(" and ")} can take this job.</span>}
            {driving && <span className="t15 em" style={{ lineHeight: 1.4 }}>Only licensed drivers can take this job. It is for moving goods, not passengers.</span>}
          </div>
        )}

        <div className="sec">
          <h2 className="sh">What needs doing</h2>
          <TaskList items={d.included ?? []} onChange={(v) => { setD({ ...d, included: v }); setErr(""); }} addLabel="Add a task" placeholder="Like: Sweep the back porch" gold />
        </div>

        {/* "They need to bring" comes back once jobs.bring exists in the database: it isn't saved yet, so it's hidden in 1.0.8. */}
        {BRING_SAVED && <div className="sec">
          <h2 className="sh">They need to bring <span className="h-opt">Optional</span></h2>
          <TaskList items={d.bring ?? []} onChange={(v) => setD({ ...d, bring: v })} addLabel="Add" placeholder="Like: A trailer" />
        </div>}

        <div className="sec">
          <h2 className="sh">Not included <span className="h-opt">Optional</span></h2>
          <TaskList items={d.excluded ?? []} onChange={(v) => setD({ ...d, excluded: v })} addLabel="Add" placeholder="Like: Inside the oven" />
        </div>
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      </div>
      {bar(nextLabel2(), next, filling)}
      {pickCat && <SearchPicker title="Job type" multi placeholder="Search job types" value={typeIds}
        options={cats.map((c) => ({ id: c.id, label: c.name, keywords: jobNames[c.id] }))} onClose={() => setPickCat(false)}
        onChange={(v) => { const ids = v.map(Number); setTypes([...typeIds.filter((x) => ids.includes(x)), ...ids.filter((x) => !typeIds.includes(x))].slice(0, 4)); }} />}
      {pickSkills && <SearchPicker title="Skills needed" multi placeholder="Search skills" value={chosen.map((k) => k.id)}
        options={catSkills.map((k) => ({ id: k.id, label: k.name, hint: k.trade ? (k.needs ? `Tradies quote for this. Their ${lc(k.needs)} is checked.` : "Tradies quote for this job.") : k.needs ? `Only workers with a verified ${lc(k.needs)}` : undefined }))}
        onClose={() => setPickSkills(false)} onChange={(v) => setD({ ...d, skills: v.map(Number) })} />}
      {voice && <VoiceScreen jobName={types[0]?.name ?? "Job"} onBack={() => setVoice(false)}
        raw onDone={(text) => { setVoice(false); fill(d.details.trim() ? `${d.details.trim()} ${text}` : text); }} />}
      {snap && <JobCamera max={MAX_PHOTOS - photoCount} onBack={() => setSnap(false)} onDone={snapped} />}
    </div>
  );
}

// A list you change in place: tap a row to change its words, × removes it, the button adds a new row ready to type.
export function TaskList({ items, onChange, addLabel, placeholder, gold = false }: { items: string[]; onChange: (v: string[]) => void; addLabel: string; placeholder: string; gold?: boolean }) {
  const [focus, setFocus] = useState<number | null>(null);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { if (focus != null) refs.current[focus]?.focus(); }, [focus, items.length]);
  const set = (i: number, v: string) => onChange(items.map((x, n) => (n === i ? v : x)));
  const drop = (i: number) => onChange(items.filter((_, n) => n !== i));
  return (
    <div className="tasks">
      {items.map((x, i) => (
        <div key={i} className="task">
          <input ref={(el) => { refs.current[i] = el; }} value={x} maxLength={80} placeholder={placeholder} enterKeyHint="done"
            onChange={(e) => set(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
            onBlur={() => { setFocus(null); if (!x.trim()) drop(i); }} />
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => drop(i)} aria-label={`Remove ${x || "this one"}`}>{Icon.cross("var(--muted)")}</button>
        </div>
      ))}
      {items.length < 12 && (
        <button className={gold ? "task-add gold" : "task-add"} onClick={() => { onChange([...items.filter((x) => x.trim()), ""]); setFocus(items.filter((x) => x.trim()).length); }}>
          {Icon.plus(gold ? "#14211c" : "var(--emerald)")}{addLabel}
        </button>
      )}
    </div>
  );
}

function PhotosStep({ photos, video, reused, reuseUrls, photoCount, addFiles, removeMedia, removeReused, err, setErr, bar }: {
  photos: (DraftItem & { url: string })[]; video: (DraftItem & { url: string }) | null;
  reused: Reused[]; reuseUrls: Record<string, string>; photoCount: number;
  addFiles: (f: FileList | null, kind: "photo" | "video") => Promise<void>; removeMedia: (id: string) => Promise<void>; removeReused: (p: string) => void;
  err: string; setErr: (s: string) => void; bar: (label: string, onNext: () => void, disabled?: boolean, nextName?: string) => ReactNode;
}) {
  const photoIn = useRef<HTMLInputElement>(null);
  const videoIn = useRef<HTMLInputElement>(null);
  const reusedPhotos = reused.filter((r) => r.kind === "photo");
  const reusedVideo = reused.find((r) => r.kind === "video") ?? null;
  const next = () => {
    if (!photoCount) return setErr("Add at least one photo so workers can see the job.");
    setErr("");
    go("/book/check");
  };
  return (
    <div className="app">
      <StepHero title="Show the job" sub="Workers decide based on your photos." onBack={() => history.back()} />
      <div className="step-body">
        <div className="sec">
          <div className="row between" style={{ alignItems: "baseline" }}>
            <h2 className="sh">Photos</h2>
            <span className="small muted">At least 1 photo</span>
          </div>
          <div className="media-grid">
            {reusedPhotos.map((r) => (
              <div key={r.path} className="m">
                {reuseUrls[r.path] ? <img src={reuseUrls[r.path]} alt="" /> : null}
                <button className="x" onClick={() => removeReused(r.path)} aria-label="Remove photo">{Icon.x("#fff", 16)}</button>
              </div>
            ))}
            {photos.map((p) => (
              <div key={p.id} className="m">
                <img src={p.url} alt="" />
                <button className="x" onClick={() => removeMedia(p.id)} aria-label="Remove photo">{Icon.x("#fff", 16)}</button>
              </div>
            ))}
            {photoCount < MAX_PHOTOS && (
              <button className="add" onClick={() => photoIn.current?.click()}>{Icon.camera("var(--emerald)")}Add photo</button>
            )}
          </div>
          <input ref={photoIn} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files, "photo"); e.target.value = ""; }} />
          {video || reusedVideo ? (
            <div className="media-grid">
              <div className="m">
                {video ? <video src={video.url} muted playsInline /> : reuseUrls[reusedVideo!.path] ? <video src={reuseUrls[reusedVideo!.path]} muted playsInline /> : null}
                <button className="x" onClick={() => (video ? removeMedia(video.id) : removeReused(reusedVideo!.path))} aria-label="Remove video">{Icon.x("#fff", 16)}</button>
              </div>
              <span className="small light muted" style={{ gridColumn: "span 2", alignSelf: "center" }}>Video added.</span>
            </div>
          ) : (
            <button className="wide-btn" onClick={() => videoIn.current?.click()}>
              {Icon.video("var(--emerald)")}
              <span className="t"><b>Add a video walk-through</b><span>Recommended. Up to 60 seconds.</span></span>
            </button>
          )}
          <input ref={videoIn} type="file" accept="video/*" hidden onChange={(e) => { addFiles(e.target.files, "video"); e.target.value = ""; }} />
          <span className="small light muted">Show the worst part of the job.</span>
        </div>

        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      </div>
      {bar("Done", next)}
    </div>
  );
}

// What's included / not included: typed lines the worker is held to.
// ---------- Step 3: Where and when (and who, once you've used someone) ----------
const OPEN_AFTER: { id: string; label: string; v: number | null }[] = [
  { id: "10", label: "Open it to everyone after 10 minutes", v: 10 },
  { id: "15", label: "Open it to everyone after 15 minutes", v: 15 },
  { id: "30", label: "Open it to everyone after 30 minutes", v: 30 },
  { id: "60", label: "Open it to everyone after 1 hour", v: 60 },
  { id: "never", label: "Keep it just for them", v: null },
];

function WhereStep({ d, setD, suburbs, suburb, past, bar, trade }: {
  d: Draft; setD: (d: Draft) => void; suburbs: Suburb[]; suburb: Suburb | null; past: PastWorker[]; trade: boolean;
  bar: (label: string, onNext: () => void, disabled?: boolean, nextName?: string) => ReactNode;
}) {
  const { area } = useArea();
  const changeArea = useChangeArea();
  // Start on the suburb they're in now, if they haven't picked one.
  const here = useHere();
  useEffect(() => {
    if (!here || d.suburbId || !suburbs.length) return;
    const near = [...(suburbs as (Suburb & { lat: number; lng: number })[])].sort((a, b) => ((a.lat - here.lat) ** 2 + (a.lng - here.lng) ** 2) - ((b.lat - here.lat) ** 2 + (b.lng - here.lng) ** 2))[0];
    if (near) setD({ ...d, suburbId: near.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here?.lat, suburbs.length]);
  const [pick, setPick] = useState<null | "suburb" | "day" | "time" | "people" | "after">(null);
  const [err, setErr] = useState("");
  const pad = (n: number) => String(n).padStart(2, "0");
  const dayKey = (x: Date) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  const earliest = useMemo(() => new Date(Date.now() + 60 * 60 * 1000), []);
  const days = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const x = new Date(); x.setDate(x.getDate() + i);
    const nice = x.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
    return { id: dayKey(x), label: i === 0 ? `Today, ${nice}` : i === 1 ? `Tomorrow, ${nice}` : nice };
  }), []);
  const [selDay, selTime] = d.startAt ? d.startAt.split("T") : ["", ""];
  const times = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    for (let m = 6 * 60; m <= 20 * 60; m += 30) {
      const hh = pad(Math.floor(m / 60)), mm = pad(m % 60);
      const at = selDay ? new Date(`${selDay}T${hh}:${mm}`) : null;
      const label = new Date(2000, 0, 1, m / 60, m % 60).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();
      if (!at || at >= earliest) out.push({ id: `${hh}:${mm}`, label });
    }
    return out;
  }, [selDay, earliest]);
  const timeLabel = times.find((t) => t.id === selTime)?.label;
  const dayLabel = days.find((x) => x.id === selDay)?.label;
  const chosen = past.filter((p) => d.invited.includes(p.worker_id));
  const next = () => {
    if (d.address.trim().length < 3) return setErr("Add the street address.");
    if (!suburb) return setErr("Select the suburb.");
    if (!d.asap && (!selDay || !selTime)) return setErr("Select a day and a start time.");
    if (!d.asap && new Date(d.startAt) < earliest) return setErr("Select a time at least an hour from now.");
    setErr("");
    stepOn("where", trade);
  };
  return (
    <div className="app">
      <StepHero title="Where and when?" onBack={() => history.back()} />
      <div className="step-body">
        <div className="sec">
          <h2 className="sh">Where</h2>
          <label className="field"><span className="k">Street address</span>
            <input value={d.address} onChange={(e) => { setD({ ...d, address: e.target.value }); setErr(""); }} placeholder="Number and street" autoComplete="street-address" /></label>
          <button className="field sel" onClick={() => setPick("suburb")}>
            <span className="stack" style={{ gap: 2 }}><span className="k">Suburb</span><span className={suburb ? "v" : "v ph"}>{suburb?.name ?? "Select your suburb"}</span></span>
          </button>
          <label className="field" style={{ cursor: "text" }}><span className="k">Getting in <span className="h-opt" style={{ fontSize: 13, marginLeft: 2 }}>Optional</span></span>
            <textarea value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Gate code, parking, pets, where the key is" style={{ minHeight: 64 }} /></label>
          <span className="small light muted">Workers looking at your job only see your suburb. Your street address and how to get in are shared only with the person you choose.</span>
        </div>

        <div className="sec">
          <h2 className="sh">When</h2>
          <button className={`who-opt${d.asap ? " on" : ""}`} onClick={() => { setD({ ...d, asap: true }); setErr(""); }}>
            <span className="t"><b>As soon as possible</b><span>People who are free now reply, and you choose one.</span></span>
            <span className="box">{d.asap && Icon.tick("var(--emerald)", 16)}</span>
          </button>
          <button className={`who-opt${!d.asap ? " on" : ""}`} onClick={() => { setD({ ...d, asap: false }); setErr(""); }}>
            <span className="t"><b>Select a day and time</b><span>Up to 5 days ahead</span></span>
            <span className="box">{!d.asap && Icon.tick("var(--emerald)", 16)}</span>
          </button>
          {!d.asap && (
            <div className="row" style={{ gap: 10 }}>
              <button className="field sel" style={{ flex: 1.2 }} onClick={() => setPick("day")}>
                <span className="stack" style={{ gap: 2 }}><span className="k">Day</span><span className={dayLabel ? "v" : "v ph"}>{dayLabel ?? "Select a day"}</span></span>
              </button>
              <button className="field sel" style={{ flex: 1 }} onClick={() => setPick(selDay ? "time" : "day")}>
                <span className="stack" style={{ gap: 2 }}><span className="k">Start</span><span className={timeLabel ? "v" : "v ph"}>{timeLabel ?? "Select a time"}</span></span>
              </button>
            </div>
          )}
        </div>

        {past.length > 0 && !trade && (
          <div className="sec">
            <h2 className="sh">Who can take it?</h2>
            <button className="field sel" onClick={() => setPick("people")}>
              <span className="stack" style={{ gap: 2 }}>
                <span className="k">Send it to</span>
                <span className="v">{chosen.length ? chosen.map((p) => p.full_name).join(", ") : "Anyone nearby"}</span>
              </span>
            </button>
            {chosen.length > 0 && (
              <button className="field sel" onClick={() => setPick("after")}>
                <span className="stack" style={{ gap: 2 }}>
                  <span className="k">If they can't take it</span>
                  <span className="v">{OPEN_AFTER.find((o) => o.v === d.openAfter)?.label ?? OPEN_AFTER[0].label}</span>
                </span>
              </button>
            )}
            <span className="small light muted">Select someone you've used before, or leave it open to anyone nearby.</span>
          </div>
        )}
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      </div>
      {bar(nextLabel2(), next)}
      {changeArea.picker}
      {pick === "suburb" && <SearchPicker title="Suburb" placeholder={`Search ${area?.name ?? ""} suburbs`} value={d.suburbId ? [d.suburbId] : []}
        options={[...(changeArea.option ? [changeArea.option] : []), ...suburbs.map((s) => ({ id: s.id, label: s.name }))]} onChange={(v) => { setD({ ...d, suburbId: Number(v[0]) }); setErr(""); }} onClose={() => setPick(null)} />}
      {pick === "day" && <SearchPicker title="Day" placeholder="Search days" value={selDay ? [selDay] : []} options={days}
        onChange={(v) => { const t = selTime && new Date(`${v[0]}T${selTime}`) >= earliest ? selTime : ""; setD({ ...d, startAt: `${v[0]}T${t}` }); setErr(""); if (!t) setTimeout(() => setPick("time"), 0); }} onClose={() => setPick(null)} />}
      {pick === "time" && <SearchPicker title="Start time" search={false} value={selTime ? [selTime] : []} options={times}
        onChange={(v) => { setD({ ...d, startAt: `${selDay}T${v[0]}` }); setErr(""); }} onClose={() => setPick(null)} />}
      {pick === "people" && (
        <SearchPicker title="People you've used" multi placeholder="Search by name" value={d.invited}
          options={past.map((p) => ({ id: p.worker_id, label: p.full_name, hint: p.jobs_for_me ? `Did ${p.jobs_for_me} job${p.jobs_for_me === 1 ? "" : "s"} for you` : "Saved from their code" }))}
          onClose={() => setPick(null)} onChange={(v) => setD({ ...d, invited: v.map(String) })} />
      )}
      {pick === "after" && (
        <SearchPicker title="If they can't take it" value={[OPEN_AFTER.find((o) => o.v === d.openAfter)?.id ?? "30"]}
          options={OPEN_AFTER.filter((o) => !d.asap || o.v != null).map((o) => ({ id: o.id, label: o.label }))}
          onClose={() => setPick(null)} onChange={(v) => setD({ ...d, openAfter: OPEN_AFTER.find((o) => o.id === v[0])?.v ?? null })} />
      )}
    </div>
  );
}


function videoSeconds(f: File): Promise<number> {
  return new Promise((res) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); res(v.duration || 0); };
    v.onerror = () => res(0);
    v.src = URL.createObjectURL(f);
  });
}

const PAY_METHODS = [
  { id: "cash", label: "Pay by cash", short: "Cash", hint: "Have the cash ready when they finish." },
  { id: "bank", label: "Pay via bank transfer", short: "Bank transfer", hint: "Their PayID or bank account details appear when the job is done." },
] as const;

// The booking fee in plain words, as one row: what it is, and how it was worked out. Tap ? for How payment works.
function FeeRow({ free, plan = false, cents, job, rule }: { free: boolean; plan?: boolean; cents: number; job: number; rule: { pct: number; lo: number; hi?: number | null } }) {
  const none = free || cents <= 0;
  const share = Math.round((job * rule.pct) / 100);
  // The lowest fee or the cap decides the amount when the share of the job price is under or over them.
  const how = cents === rule.lo && cents > share ? `The lowest booking fee is ${money2(rule.lo)}.`
    : rule.hi != null && rule.hi > 0 && cents === rule.hi && cents < share ? `The booking fee is capped at ${money2(rule.hi)}.`
    : `This is ${pctLabel(rule.pct)} of the job price.`;
  return (
    <div className="tk-row fee-row">
      <Sym name="receipt_long" />
      <span className="t">
        <b>{none ? "No booking fee on this job" : `Booking fee: ${money2(cents)}`}</b>
        {none ? plan && <span>Your plan covers the booking fee.</span> : <span>{how}</span>}
      </span>
      <button className="ck-i" onClick={() => go("/pricing")} aria-label="How payment works">{Icon.help("currentColor", 22)}</button>
    </div>
  );
}

// Change a posted job while it's still open (nobody booked yet). The same fields as posting, filled in with the job.
// Photos stay as posted. Saving tells anyone who already said they're free what changed.
const pad2e = (n: number) => String(n).padStart(2, "0");
const localAt = (iso: string) => { const x = new Date(iso); return `${x.getFullYear()}-${pad2e(x.getMonth() + 1)}-${pad2e(x.getDate())}T${pad2e(x.getHours())}:${pad2e(x.getMinutes())}`; };
export const editDays = () => Array.from({ length: 6 }, (_, i) => {
  const x = new Date(); x.setDate(x.getDate() + i);
  const nice = x.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  return { id: `${x.getFullYear()}-${pad2e(x.getMonth() + 1)}-${pad2e(x.getDate())}`, label: i === 0 ? `Today, ${nice}` : i === 1 ? `Tomorrow, ${nice}` : nice };
});
export const editTimes = (day: string) => {
  const out: { id: string; label: string }[] = [];
  const earliest = Date.now() + 60 * 60 * 1000;
  for (let m = 6 * 60; m <= 20 * 60; m += 15) {
    const id = `${pad2e(Math.floor(m / 60))}:${pad2e(m % 60)}`;
    if (new Date(`${day}T${id}`).getTime() < earliest) continue;
    out.push({ id, label: new Date(2000, 0, 1, m / 60, m % 60).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase() });
  }
  return out;
};
const whenWords = (at: string) => `${new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${new Date(at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase()}`;

// Change time: the posting day and time wheels, straight onto the job.
// On a booked job (ask = the worker's first name) it asks the worker instead, and the job moves once they OK it.
export function ChangeTime({ jobId, startAt, asap, ask, onClose, onSaved }: { jobId: string; startAt: string; asap: boolean; ask?: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  return <WhenPicker verb={ask ? `Ask ${ask} for` : "Set"} days={editDays()} times={editTimes} value={!asap && new Date(startAt).getTime() > Date.now() + 3600000 ? localAt(startAt) : ""} onClose={onClose}
    onSet={async (at) => {
      try {
        if (ask) { await rpc("job_ask_time", { p_job: jobId, p_at: new Date(at).toISOString() }); toast(`We've asked ${ask} to move the job to ${whenWords(at)}.`); }
        else { await rpc("job_edit", { p_job: jobId, p: { asap: false, start_at: new Date(at).toISOString() } }); toast(`Your job now starts ${whenWords(at)}.`); }
        onSaved();
      }
      catch (e) { toast(errText(e), "err"); }
    }} />;
}

interface EditableJob { id: string; title: string | null; details: string; included?: string[]; excluded?: string[]; address: string; notes: string; suburb_id: number; asap: boolean; start_at: string }
export function EditJob({ job, onBack, onSaved }: { job: EditableJob; onBack: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(job.title ?? "");
  const [details, setDetails] = useState(job.details ?? "");
  const [included, setIncluded] = useState<string[]>(job.included ?? []);
  const [excluded, setExcluded] = useState<string[]>(job.excluded ?? []);
  const [address, setAddress] = useState(job.address ?? "");
  const [notes, setNotes] = useState(job.notes ?? "");
  const [suburbId, setSuburbId] = useState(job.suburb_id);
  const [asap, setAsap] = useState(job.asap);
  const [at, setAt] = useState(job.asap ? "" : localAt(job.start_at));
  const [suburbs, setSuburbs] = useState<{ id: number; name: string }[]>([]);
  const [pick, setPick] = useState<null | "suburb" | "when">(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    sb.from("suburbs").select("area_id").eq("id", job.suburb_id).single().then(({ data }) => {
      if (data?.area_id != null) areaSuburbs<{ id: number; name: string }>(data.area_id, "id,name").then(setSuburbs).catch(() => {});
    });
  }, [job.suburb_id]);
  const suburb = suburbs.find((x) => x.id === suburbId);
  // A time already passed (or under an hour away) has to be picked again.
  const timeOk = asap || (/T\d/.test(at) && new Date(at).getTime() >= Date.now() + 55 * 60000);
  async function save() {
    const inc = included.map((x) => x.trim()).filter(Boolean);
    if (details.trim().length < 15) return setErr("Tell us what you want done.");
    if (!inc.length) return setErr("Add at least one task.");
    if (address.trim().length < 3) return setErr("Add the street address.");
    if (!timeOk) return setErr("Select a day and a start time at least an hour from now.");
    setErr(""); setBusy(true);
    const timeSame = asap === job.asap && (asap || localAt(job.start_at) === at);
    try {
      await rpc("job_edit", { p_job: job.id, p: {
        title, details, included: inc, excluded: excluded.map((x) => x.trim()).filter(Boolean), address, notes, suburb_id: suburbId,
        ...(timeSame ? {} : asap ? { asap: true } : { asap: false, start_at: new Date(at).toISOString() }),
      } });
      toast("Your job is updated.");
      onSaved();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <Screen title="Edit job" onBack={onBack}>
      <div className="step-body">
        <div className="sec">
          <label className="field job-name">
            <span className="k">Job</span>
            <input value={title} maxLength={60} placeholder="Give it a name, like Backyard clean-up" onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field" style={{ cursor: "text" }}>
            <textarea value={details} onChange={(e) => { setDetails(e.target.value); setErr(""); }} style={{ minHeight: 96 }} placeholder="Say exactly what you want done." />
          </label>
        </div>
        <div className="sec">
          <h2 className="sh">What needs doing</h2>
          <TaskList items={included} onChange={(v) => { setIncluded(v); setErr(""); }} addLabel="Add a task" placeholder="Like: Sweep the back porch" gold />
        </div>
        <div className="sec">
          <h2 className="sh">Not included <span className="h-opt">Optional</span></h2>
          <TaskList items={excluded} onChange={setExcluded} addLabel="Add" placeholder="Like: Inside the oven" />
        </div>
        <div className="sec">
          <h2 className="sh">Where</h2>
          <label className="field"><span className="k">Street address</span>
            <input value={address} onChange={(e) => { setAddress(e.target.value); setErr(""); }} placeholder="Number and street" autoComplete="street-address" /></label>
          <button className="field sel" onClick={() => setPick("suburb")} disabled={!suburbs.length}>
            <span className="stack" style={{ gap: 2 }}><span className="k">Suburb</span><span className="v">{suburb?.name ?? ""}</span></span>
          </button>
          <label className="field" style={{ cursor: "text" }}><span className="k">Getting in <span className="h-opt" style={{ fontSize: 13, marginLeft: 2 }}>Optional</span></span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Gate code, parking, pets, where the key is" style={{ minHeight: 64 }} /></label>
        </div>
        <div className="sec">
          <h2 className="sh">When</h2>
          <button className={`who-opt${asap ? " on" : ""}`} onClick={() => { setAsap(true); setErr(""); }}>
            <span className="t"><b>As soon as possible</b><span>People who are free now reply, and you choose one.</span></span>
            <span className="box">{asap && Icon.tick("var(--emerald)", 16)}</span>
          </button>
          <button className={`who-opt${!asap ? " on" : ""}`} onClick={() => { setAsap(false); setErr(""); setPick("when"); }}>
            <span className="t"><b>Select a day and time</b><span>{!asap && timeOk ? whenWords(at) : "Up to 5 days ahead"}</span></span>
            <span className="box">{!asap && Icon.tick("var(--emerald)", 16)}</span>
          </button>
        </div>
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      </div>
      <div className="bottombar wk-bar1"><button className="btn primary block" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button></div>
      {pick === "suburb" && <SearchPicker title="Suburb" placeholder="Search suburbs" value={[suburbId]} options={suburbs.map((x) => ({ id: x.id, label: x.name }))}
        onChange={(v) => { setSuburbId(Number(v[0])); setPick(null); }} onClose={() => setPick(null)} />}
      {pick === "when" && <WhenPicker days={editDays()} times={editTimes} value={timeOk && !asap ? at : ""} onClose={() => setPick(null)} onSet={(v) => { setAt(v); setAsap(false); setPick(null); setErr(""); }} />}
    </Screen>
  );
}


// Who's at this end of a pickup and delivery: the customer, or someone else with a name and mobile (they get a live link).
function Who({ other, name, phone, label, onChange }: { other: boolean; name: string; phone: string; label: string; onChange: (other: boolean, name: string, phone: string) => void }) {
  const au = DIAL_CODES.find(([c]) => c === "AU") ?? DIAL_CODES[0];
  return (
    <>
      <p className="dl-q">Who's there?</p>
      <div className="ww-seg" role="radiogroup" aria-label={`${label}, who's there`}>
        <button role="radio" aria-checked={!other} className={other ? "" : "on"} onClick={() => onChange(false, name, phone)}>{Icon.person("currentColor")}Me</button>
        <button role="radio" aria-checked={other} className={other ? "on" : ""} onClick={() => onChange(true, name, phone)}>{Icon.share("currentColor")}Someone else</button>
      </div>
      {other && (
        <div className="dl-other">
          <label className="field big"><input value={name} placeholder="Their name" autoCapitalize="words" onChange={(e) => onChange(true, e.target.value, phone)} /></label>
          <PhoneField dc={au} number={phone} onPick={() => {}} onNumber={(n) => onChange(true, name, n)} />
        </div>
      )}
    </>
  );
}
