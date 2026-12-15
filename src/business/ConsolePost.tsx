import { useEffect, useMemo, useRef, useState } from "react";
import { rpc, sb, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { Icon, SearchPicker, useToast } from "../ui/kit";
import { lc } from "../worker/Skills";
import { useJobNames } from "../lib/jobNames";
import { go } from "../lib/router";
import { usePlusRule } from "../lib/plusRule";

/* Post a job from the computer, on one screen: who you need, what, photos, when, where and the price, with the job
   summed up on the right and one Post button. Built for speed: the last address is filled in, photos drop straight in,
   and Book again fills the whole job in from the last one, with that worker asked first. Same job as the app posts. */

interface Cat { id: number; name: string }
interface JT { id: number; category_id: number; range_lo_cents: number | null; range_mid_cents: number | null; range_hi_cents: number | null; hour_lo_cents: number | null; hour_hi_cents: number | null }
interface Skill { id: number; category_id: number; name: string; trade: boolean; needs: string | null }
interface Kind { id: number; skill_id: number; name: string; price_lo_cents: number | null; price_mid_cents: number | null; price_hi_cents: number | null }
interface Sub { id: number; name: string; area: string; state: string }
interface Photo { id: string; url: string; blob?: Blob; path?: string }

export interface PostPrefill { jobId?: string; workerId?: string; workerName?: string }

const LO = 2500, HI = 200000;
const $ = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { maximumFractionDigits: 0 });
const LEVELS = [["good", "Lowest price"], ["better", "Good value"], ["best", "Best quality"]] as const;

export function ConsolePost({ prefill, business, onPosted, onCancel }: { prefill?: PostPrefill | null; business: boolean; onPosted: (id: string) => void; onCancel: () => void }) {
  const toast = useToast();
  const prule = usePlusRule();
  const { session } = useSession();
  const uid = session?.user.id ?? "";
  const [cats, setCats] = useState<Cat[]>([]);
  const [types, setTypes] = useState<JT[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [kinds, setKinds] = useState<Kind[]>([]);
  useEffect(() => {
    sb.from("categories").select("id,name").eq("active", true).order("sort").then(({ data }) => setCats((data ?? []) as Cat[]));
    sb.from("job_types").select("id,category_id,range_lo_cents,range_mid_cents,range_hi_cents,hour_lo_cents,hour_hi_cents").eq("active", true).eq("custom_price", true).order("sort").then(({ data }) => setTypes((data ?? []) as JT[]));
    sb.from("skills").select("id,category_id,name,trade,credential_types(name)").eq("kind", "skill").eq("active", true).order("sort")
      .then(({ data }) => setSkills(((data ?? []) as unknown as (Omit<Skill, "needs"> & { credential_types: { name: string } | null })[])
        .map((k) => ({ id: k.id, category_id: k.category_id, name: k.name, trade: !!k.trade, needs: k.credential_types?.name ?? null }))));
    sb.from("skill_types").select("id,skill_id,name,price_lo_cents,price_mid_cents,price_hi_cents").eq("active", true).order("sort").then(({ data }) => setKinds((data ?? []) as Kind[]));
  }, []);

  const [trade, setTrade] = useState(false);
  const [catId, setCatId] = useState<number | null>(null);
  const [skillId, setSkillId] = useState<number | null>(null);
  const [helpSkills, setHelpSkills] = useState<number[]>([]); // the skills a helping-hand job needs; a skill with a licence limits it to verified workers
  const [kindId, setKindId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [asap, setAsap] = useState(true);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("09:00");
  const [address, setAddress] = useState("");
  const [sub, setSub] = useState<Sub | null>(null);
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState<"fixed" | "hour">("fixed");
  const [hours, setHours] = useState(3);
  const [pay, setPay] = useState<"cash" | "bank">("cash");
  const [level, setLevel] = useState<"good" | "better" | "best">("better");
  const [invited, setInvited] = useState<{ id: string; name: string } | null>(prefill?.workerId ? { id: prefill.workerId, name: prefill.workerName ?? "" } : null);
  const [pick, setPick] = useState<"cat" | "skills" | "trade" | "kind" | "time" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // The last address they posted to, so a business never types it twice. Book again fills in the whole job.
  useEffect(() => {
    if (!uid) return;
    const fromJob = async (id: string, all: boolean) => {
      const { data: j } = await sb.from("jobs").select("id,title,details,address,suburb_id,job_type_id,trade,price_cents,price_unit,unit_price_cents,unit_qty,pay_method,skill_ids,skill_type_ids,priority,worker_id,status").eq("id", id).maybeSingle();
      if (!j) return;
      // Book again: the same person is asked first (that's what the button promises).
      if (all && !prefill?.workerId && j.worker_id && ["confirmed", "finished", "refunded"].includes(j.status)) setInvited({ id: j.worker_id, name: prefill?.workerName ?? "" });
      setAddress(j.address ?? "");
      if (j.suburb_id) sb.from("suburbs").select("id,name,postcode").eq("id", j.suburb_id).maybeSingle().then(({ data: s }) => {
        if (s) setSub({ id: s.id, name: s.name, state: "", area: "" });
      });
      if (!all) return;
      setTrade(!!j.trade); setTitle(j.title ?? ""); setDetails(j.details ?? "");
      const jt = (await sb.from("job_types").select("category_id").eq("id", j.job_type_id).maybeSingle()).data;
      setCatId(jt?.category_id ?? null);
      if (j.trade) { setSkillId((j.skill_ids ?? [])[0] ?? null); setKindId((j.skill_type_ids ?? [])[0] ?? null); setLevel((j.priority as "good" | "better" | "best") ?? "better"); }
      else {
        const per = j.price_unit === "hour";
        setUnit(per ? "hour" : "fixed"); setPrice(String(((per ? j.unit_price_cents : j.price_cents) ?? 0) / 100)); if (per && j.unit_qty) setHours(Number(j.unit_qty));
        setPay(j.pay_method === "bank" ? "bank" : "cash");
        setHelpSkills(j.skill_ids ?? []);
      }
      const { data: m } = await sb.from("job_media").select("path,kind,sort").eq("job_id", id).eq("kind", "photo").order("sort");
      const own = (m ?? []).filter((x) => x.path.startsWith(`${uid}/`));
      if (own.length) {
        const { data: signed } = await sb.storage.from("job-media").createSignedUrls(own.map((x) => x.path), 3600);
        setPhotos(own.map((x, i) => ({ id: x.path, path: x.path, url: signed?.[i]?.signedUrl ?? "" })));
      }
    };
    if (prefill?.jobId) void fromJob(prefill.jobId, true);
    else sb.from("jobs").select("id").eq("customer_id", uid).order("created_at", { ascending: false }).limit(1).then(({ data }) => { if (data?.[0]) void fromJob(data[0].id, false); });
  }, [uid, prefill?.jobId]);

  const tradeSkills = skills.filter((k) => k.trade);
  const catSkills = skills.filter((k) => !k.trade && k.category_id === catId);
  const chosenSkills = catSkills.filter((k) => helpSkills.includes(k.id));
  const needs = [...new Set(chosenSkills.map((k) => k.needs).filter(Boolean))] as string[];
  const skill = skills.find((k) => k.id === skillId) ?? null;
  const kindList = kinds.filter((k) => k.skill_id === skillId);
  const kind = kinds.find((k) => k.id === kindId) ?? null;
  const jobNames = useJobNames();
  // Businesses mostly book staff and labour, so those kinds of work come first. Search also finds everyday job names
  // and skill names ("barista", "kitchen hand", "stocktake"), not just the kind of work's own name.
  const BIZ_FIRST = ["Hospitality staff", "Cleaning", "General labour", "Warehouse and stocktake", "Retail and sales help", "Reception and customer service", "Promo and event staff", "Event set-up and AV", "Pick-up and delivery", "Admin and data entry"];
  const bizRank = (n: string) => { const i = BIZ_FIRST.indexOf(n); return i < 0 ? BIZ_FIRST.length : i; };
  const helpCats = cats.filter((c) => !skills.some((k) => k.category_id === c.id && k.trade) || skills.some((k) => k.category_id === c.id && !k.trade));
  const cat = cats.find((c) => c.id === (trade ? skill?.category_id : catId)) ?? null;
  const jt = types.find((t) => t.category_id === cat?.id) ?? null;
  const cents = Math.round(Number(price.replace(/[^\d.]/g, "") || 0) * 100);
  const jobCents = unit === "hour" ? cents * hours : cents;
  // The price guide follows how they pay: an hourly range when paying by the hour, the job range when paying for the job.
  const guide = trade ? "" : unit === "hour"
    ? (jt?.hour_lo_cents && jt.hour_hi_cents ? `Most pay ${$(jt.hour_lo_cents)} to ${$(jt.hour_hi_cents)} an hour for this kind of work.` : "")
    : (jt?.range_lo_cents && jt.range_hi_cents ? `Most pay ${$(jt.range_lo_cents)} to ${$(jt.range_hi_cents)} for this kind of job.` : "");
  // The three levels, priced from the kind of job's price guide, as on the phone.
  const bands = kind?.price_lo_cents && kind.price_mid_cents && kind.price_hi_cents
    ? [[kind.price_lo_cents, kind.price_mid_cents], [kind.price_mid_cents, Math.round((kind.price_mid_cents + kind.price_hi_cents) / 2)], [Math.round((kind.price_mid_cents + kind.price_hi_cents) / 2), kind.price_hi_cents]] : null;

  const times = useMemo(() => Array.from({ length: 57 }, (_, i) => { const m = 6 * 60 + i * 15; const h = Math.floor(m / 60), mm = m % 60; const v = `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`; return { id: v, label: new Date(2000, 0, 1, h, mm).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) }; }), []);
  const today = new Date().toISOString().slice(0, 10);

  // Suburb search as they type.
  const [subQ, setSubQ] = useState("");
  const [subs, setSubs] = useState<Sub[]>([]);
  useEffect(() => {
    const t = subQ.trim(); if (t.length < 2) { setSubs([]); return; }
    const id = window.setTimeout(() => rpc<Sub[]>("suburb_find", { p_q: t, p_lat: -25.3, p_lng: 133.8, p_limit: 8, p_km: null }).then((r) => setSubs(r ?? [])).catch(() => setSubs([])), 200);
    return () => window.clearTimeout(id);
  }, [subQ]);

  const fileIn = useRef<HTMLInputElement>(null);
  const [flag, setFlag] = useState("");
  const addFiles = (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 6 - photos.length);
    setPhotos((p) => [...p, ...list.map((f) => ({ id: crypto.randomUUID(), url: URL.createObjectURL(f), blob: f }))]);
  };

  const missing = !(trade ? skill : catId) ? "Select what you need" : details.trim().length < 15 ? "Say a little more about the job" : !photos.length ? "Add a photo"
    : !sub || address.trim().length < 3 ? "Add the address" : !asap && !day ? "Select a day" : !trade && (jobCents < LO || jobCents > HI) ? (unit === "hour" ? `${hours} hours at ${$(cents)} comes to ${$(jobCents)}. The job needs to come to ${$(LO)} to ${$(HI)}.` : `Set a price from ${$(LO)} to ${$(HI)}`) : "";

  // A missing step is named plainly and scrolled into view (Post used to look like it did nothing).
  // Fixing what was missing clears its message straight away (it used to stay after the photo was added).
  useEffect(() => { setErr(""); setFlag(""); }, [missing]);
  const note = (step: string) => flag === step && err ? <p className="err cp-flag">{err}</p> : null;
  const stepOf = (m: string) => m === "Add a photo" ? "photo" : m.startsWith("Select what") || m.startsWith("Say a little") ? "what" : m.startsWith("Set a price") || m.includes("needs to come to") ? "price" : "when";
  const post = async () => {
    if (missing) {
      const step = stepOf(missing);
      setErr(step === "photo" ? (trade ? "Add a photo of the job first. Tradies quote from what they see." : "Add a photo of the job first. Workers see the photos before they reply.") : missing);
      setFlag(step);
      document.querySelector(step === "photo" ? ".cp-drop" : `[data-step="${step}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!jt) { setErr("That kind of job can't be posted yet."); return; }
    setBusy(true); setErr("");
    try {
      const media: { path: string; kind: string }[] = [];
      for (const p of photos) {
        if (p.path) { media.push({ path: p.path, kind: "photo" }); continue; }
        const path = `${uid}/${p.id}.jpg`;
        const { error } = await sb.storage.from("job-media").upload(path, p.blob!, { upsert: true, contentType: p.blob!.type || "image/jpeg" });
        if (error) throw new Error("A photo didn't upload. Try again.");
        // Remember it's uploaded, so trying again after a refused post doesn't upload it twice (storage won't overwrite).
        p.path = path;
        setPhotos((ps) => ps.map((x) => (x.id === p.id ? { ...x, path } : x)));
        media.push({ path, kind: "photo" });
      }
      const start = asap ? new Date() : new Date(`${day}T${time}:00`);
      const id = await rpc<string>("create_job_v3", {
        p_job_type: jt.id, p_suburb: sub!.id, p_address: address.trim(), p_notes: null,
        p_asap: asap, p_start_at: start.toISOString(), p_details: details.trim(), p_media: media,
        p_price_cents: trade ? 0 : jobCents, p_price_unit: trade ? "fixed" : unit, p_unit_price_cents: !trade && unit === "hour" ? cents : null, p_unit_qty: !trade && unit === "hour" ? hours : null,
        // Trade jobs always go out for quotes to every matching tradie, so no one is asked first.
        p_invited: invited && !trade ? [invited.id] : [], p_open_after_minutes: invited && !trade ? 15 : null,
        p_included: [(title.trim() || kind?.name || cat?.name || "The job as described").slice(0, 80)], p_excluded: [],
        p_skills: trade ? (skill ? [skill.id] : []) : chosenSkills.map((k) => k.id), p_title: title.trim() || (trade ? kind?.name ?? null : null), p_extra_categories: [],
        p_budget_min_cents: null, p_budget_max_cents: null, p_pay_method: trade ? null : pay,
        p_priority: trade ? level : "good", p_kind: trade ? "trade" : "help", p_size: null, p_access: null, p_women_only: false,
        p_skill_types: trade && kind ? [kind.id] : [],
      });
      toast("Job posted");
      onPosted(id);
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };

  const whenText = asap ? "As soon as possible" : day ? `${new Date(`${day}T${time}:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${times.find((t) => t.id === time)?.label}` : "Select a day";
  return (
    <div className="cp">
      <div className="cp-form">
        <section className="cx-panel cp-sec">
          <h2 className="sh">Who do you need?</h2>
          <div className="cp-seg">
            <button className={!trade ? "on" : ""} onClick={() => setTrade(false)}><b>A helping hand</b><small>For cleaning, kitchen help, moving or deliveries. You set the price.</small></button>
            <button className={trade ? "on" : ""} onClick={() => setTrade(true)}><b>A qualified tradie</b><small>For plumbing, electrical or building work. Tradies send you a quote.</small></button>
          </div>
        </section>

        <section className="cx-panel cp-sec" data-step="what">
          <h2 className="sh">What needs doing?</h2>
          {note("what")}
          <div className="cp-row">
            {trade ? <>
              <button className="field big sel" onClick={() => setPick("trade")}><span className="k">Which trade?</span><span className="v">{skill?.name.replace(/ work$/, "") ?? "Select"}</span></button>
              <button className="field big sel" disabled={!skill} onClick={() => setPick("kind")}><span className="k">What kind of job?</span><span className="v">{kind?.name ?? (skill ? "Select" : "Select a trade first")}</span></button>
            </> : <>
              <button className="field big sel" onClick={() => setPick("cat")}><span className="k">Type of work</span><span className="v">{cat?.name ?? "Select"}</span></button>
              <button className="field big sel" disabled={!catId} onClick={() => setPick("skills")}><span className="k">Skills needed</span><span className="v">{chosenSkills.length ? chosenSkills.map((k) => k.name).join(", ") : catId ? "Select" : "Select the type first"}</span></button>
            </>}
          </div>
          {!trade && <label className="field big"><span className="k">Job title</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example, kitchen hand for the lunch shift" /></label>}
          {!trade && needs.length > 0 && <p className="cp-note">Only workers with a verified {needs.map(lc).join(" and ")} can take this job.</p>}
          <label className="field big"><span className="k">Details</span><textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="What needs doing, how big it is and anything they should bring" /></label>
          <h3 className="cp-ph-h">Photos{photos.length ? "" : <span>{trade ? "You need at least one photo to post. Tradies quote from what they see." : "You need at least one photo to post. Workers see the photos before they reply."}</span>}</h3>
          <div className={`cp-drop${photos.length ? " has" : ""}${flag === "photo" && !photos.length ? " need" : ""}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
            {photos.map((p) => (
              <span key={p.id} className="cp-ph" style={{ backgroundImage: `url("${p.url}")` }}><button onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))} aria-label="Remove photo">{Icon.cross("#fff")}</button></span>
            ))}
            {photos.length < 6 && (photos.length
              ? <button className="cp-add" onClick={() => fileIn.current?.click()}>{Icon.camera("var(--emerald)")}<b>Add more</b></button>
              : <div className="cp-add0"><button className="btn primary" onClick={() => fileIn.current?.click()}>{Icon.camera("#fff")}Add photos</button><small>or drag them here</small></div>)}
            <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </div>
          {note("photo")}
        </section>

        <section className="cx-panel cp-sec" data-step="when">
          <h2 className="sh">When and where?</h2>
          {note("when")}
          <div className="cp-row">
            <div className="cp-seg small">
              <button className={asap ? "on" : ""} onClick={() => setAsap(true)}><b>Now</b></button>
              <button className={!asap ? "on" : ""} onClick={() => { setAsap(false); if (!day) setDay(today); }}><b>Pick a date</b></button>
            </div>
            {!asap && <div className="cp-row tight">
              <label className="field big"><span className="k">Day</span><input type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} /></label>
              <button className="field big sel" onClick={() => setPick("time")}><span className="k">Start</span><span className="v">{times.find((t) => t.id === time)?.label}</span></button>
            </div>}
          </div>
          <div className="cp-row">
            <label className="field big"><span className="k">Street address</span><input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="For example, 14 Grove St" autoComplete="street-address" /></label>
            <div className="cp-sub">
              <label className="field big"><span className="k">Suburb</span><input value={sub && !subQ ? [sub.name, sub.state].filter(Boolean).join(", ") : subQ} onChange={(e) => { setSubQ(e.target.value); setSub(null); }} placeholder="Start typing" /></label>
              {subs.length > 0 && !sub && <ul className="cp-subs">{subs.map((s) => <li key={s.id}><button onClick={() => { setSub(s); setSubQ(""); setSubs([]); }}><b>{s.name}</b><small>{s.area}, {s.state}</small></button></li>)}</ul>}
            </div>
          </div>
        </section>

        <section className="cx-panel cp-sec" data-step="price">
          {trade ? <>
            <h2 className="sh">Do you prefer a lower price or better quality?</h2>
            <div className="cp-levels">
              {LEVELS.map(([k, l], i) => (
                <button key={k} className={level === k ? "on" : ""} onClick={() => setLevel(k)}>
                  <b>{l}</b><small>{k === "good" ? "Below the usual price" : k === "better" ? "The usual price" : "Best quality tradies only"}</small>
                  {bands && <strong>{$(Math.round(bands[i][0] / 500) * 500)} to {$(Math.round(bands[i][1] / 500) * 500)}</strong>}
                </button>
              ))}
            </div>
          </> : <>
            <h2 className="sh">What will you pay?</h2>
            <div className="cp-row">
              <div className="cp-seg small"><button className={unit === "fixed" ? "on" : ""} onClick={() => setUnit("fixed")}><b>For the job</b></button><button className={unit === "hour" ? "on" : ""} onClick={() => setUnit("hour")}><b>By the hour</b></button></div>
              <div className="cp-row tight">
                <label className="field big"><span className="k">{unit === "hour" ? "Per hour" : "Price"}</span><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="$" /></label>
                {unit === "hour" && <label className="field big"><span className="k">Hours</span><input type="number" min={1} max={12} value={hours} onChange={(e) => setHours(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} /></label>}
              </div>
            </div>
            {guide && <p className="cp-note">{guide}</p>}
            <div className="cp-seg small"><button className={pay === "cash" ? "on" : ""} onClick={() => setPay("cash")}><b>Cash</b></button><button className={pay === "bank" ? "on" : ""} onClick={() => setPay("bank")}><b>Bank transfer</b></button></div>
          </>}
        {note("price")}
        </section>
      </div>

      <aside className="cx-panel cp-sum">
        <h2 className="sh">Your job</h2>
        {photos[0] && <span className="cp-sum-ph" style={{ backgroundImage: `url("${photos[0].url}")` }} />}
        <dl>
          <div><dt>Job</dt><dd>{(trade ? kind?.name ?? skill?.name : title || cat?.name) ?? "Not set"}</dd></div>
          <div><dt>When</dt><dd>{whenText}</dd></div>
          <div><dt>Where</dt><dd>{sub ? `${address ? address + ", " : ""}${sub.name}` : "Not set"}</dd></div>
          {trade ? <div><dt>Quotes</dt><dd>{LEVELS.find((x) => x[0] === level)?.[1]}</dd></div>
            : <div><dt>Price</dt><dd>{jobCents ? `${$(jobCents)}${unit === "hour" ? `, ${hours} hours at ${$(cents)}` : ""}` : "Not set"}</dd></div>}
          {!trade && <div><dt>Booking fee</dt><dd>{business ? "None on your Business plan" : prule.on ? "None" : "Charged only when you select someone"}</dd></div>}
        </dl>
        {invited && !trade && <p className="cp-inv">{Icon.person("var(--emerald)")}<span>{invited.name || "Your regular"} is asked first. If they don't take it within 15 minutes, the job opens to everyone.</span><button className="btn stone small" onClick={() => setInvited(null)}>Remove</button></p>}
        {err && (/Verify your ID/.test(err)
          ? <p className="err cp-verify"><span>Verify your ID to keep posting jobs.</span><button className="btn primary small" onClick={() => go("/verify")}>Verify</button></p>
          : <p className="err">{err}</p>)}
        <button className="btn primary block" disabled={busy} onClick={post}>{busy ? "Posting…" : <>Post job {Icon.arrow("#fff")}</>}</button>
        {missing && !err && <p className="cp-left">{missing}</p>}
        <button className="btn stone block" onClick={onCancel}>Cancel</button>
      </aside>

      {pick === "cat" && <SearchPicker title="Type of work" value={catId ? [catId] : []} options={[...helpCats].sort((x, y) => bizRank(x.name) - bizRank(y.name)).map((c) => ({ id: c.id, label: c.name, keywords: [...(jobNames[c.id] ?? []), ...skills.filter((k) => k.category_id === c.id && !k.trade).map((k) => k.name)] }))} onClose={() => setPick(null)} onChange={(v) => { const id = Number(v[0]); if (id !== catId) setHelpSkills([]); setCatId(id); setPick(null); }} />}
      {pick === "skills" && <SearchPicker title="Skills needed" multi placeholder="Search skills" value={chosenSkills.map((k) => k.id)}
        options={catSkills.map((k) => ({ id: k.id, label: k.name, hint: k.needs ? `Only workers with a verified ${lc(k.needs)}` : undefined }))}
        onClose={() => setPick(null)} onChange={(v) => setHelpSkills(v.map(Number))} />}
      {pick === "trade" && <SearchPicker title="Which trade?" value={skillId ? [skillId] : []} options={tradeSkills.map((k) => ({ id: k.id, label: k.name.replace(/ work$/, "") }))} onClose={() => setPick(null)} onChange={(v) => { setSkillId(Number(v[0])); setKindId(null); setPick(null); }} />}
      {pick === "kind" && <SearchPicker title="What kind of job?" value={kindId ? [kindId] : []} options={kindList.map((k) => ({ id: k.id, label: k.name }))} onClose={() => setPick(null)} onChange={(v) => { setKindId(Number(v[0])); setPick(null); }} />}
      {pick === "time" && <SearchPicker title="Start time" search={false} value={[time]} options={times} onClose={() => setPick(null)} onChange={(v) => { setTime(String(v[0])); setPick(null); }} />}
    </div>
  );
}
