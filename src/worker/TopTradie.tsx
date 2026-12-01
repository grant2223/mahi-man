import { useEffect, useState } from "react";
import { mediaUrls, rpc } from "../lib/supabase";
import { go } from "../lib/router";
import { Icon, Screen, useToast } from "../ui/kit";

/* Top tradie: the only way onto $$$$ The best jobs. Never bought (Premium only saves commission).
   A business applies with proof it's a high quality company. Mahi Man checks each item by hand (ABN Lookup, the licence register,
   the insurance certificate, their Google reviews, a call to past customers, their own job photos) and approves.
   The same checks show to customers as "Checked by Mahi Man". The bar (years trading, rating, reviews, photos, references) is set in Admin. */

export type CheckKey = "id" | "abn" | "licence" | "insurance" | "google" | "photos" | "refs";
export interface TopCheck { key: CheckKey; ok: boolean; detail: string | null }
export interface Ref { name: string; phone: string; job: string }
export interface TopStatus {
  status: "none" | "applied" | "approved" | "declined";
  reason?: string | null;
  need: { years: number; google_rating: number; google_reviews: number; photos: number; refs: number };
  checks: TopCheck[];
  photos: string[];
  google_link?: string | null; google_rating?: number | null; google_reviews?: number | null;
  refs: Ref[];
}

// What each check is, in the tradie's words and in the customer's.
export const CHECKS: Record<CheckKey, { title: (n: TopStatus["need"]) => string; customer: string }> = {
  id: { title: () => "ID checked", customer: "ID checked" },
  abn: { title: (n) => `ABN, ${n.years} years trading or more`, customer: "ABN active" },
  licence: { title: () => "Licence for your trade, current", customer: "Licensed" },
  insurance: { title: () => "Public liability insurance", customer: "Insured" },
  google: { title: (n) => `Google rating ${n.google_rating}+ from ${n.google_reviews} reviews`, customer: "Google reviews" },
  photos: { title: (n) => `${n.photos} photos of your finished jobs`, customer: "Work photos" },
  refs: { title: (n) => `${n.refs} past customers we can call`, customer: "Past customers" },
};
const ORDER: CheckKey[] = ["id", "abn", "licence", "insurance", "google", "photos", "refs"];

export function TopApply({ onBack }: { onBack: () => void }) {
  const toast = useToast();
  const [s, setS] = useState<TopStatus | null>(null);
  const [pics, setPics] = useState<string[]>([]);
  const [edit, setEdit] = useState<null | "google" | "refs">(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc<TopStatus>("top_status").then(setS).catch(() => {}); }, []);
  useEffect(() => { if (s?.photos.length) mediaUrls(s.photos.slice(0, 6)).then((m) => setPics(s.photos.slice(0, 6).map((p) => m[p]).filter(Boolean))); }, [s]);
  if (!s) return <div className="screen tt" role="dialog" aria-label="Top tradie" />;

  const n = s.need;
  const by = Object.fromEntries(s.checks.map((c) => [c.key, c])) as Record<CheckKey, TopCheck>;
  const all = ORDER.every((k) => by[k]?.ok);
  const left = ORDER.filter((k) => !by[k]?.ok).length;
  const open = s.status === "none" || s.status === "declined";
  // Where each one is added: the business profile already holds ABN, licence and insurance; photos live on the business page.
  const fix = (k: CheckKey) => {
    if (!open) return;
    if (k === "google" || k === "refs") setEdit(k);
    else if (k === "photos") go("/work/page");
    else if (k !== "id") go("/work/trade");
  };
  async function apply() {
    setBusy(true);
    try { await rpc("top_apply"); toast("Sent. We'll check it within 2 days."); setS({ ...s!, status: "applied" }); }
    catch (e) { toast(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <div className="screen tt" role="dialog" aria-label="Top tradie" style={{ background: "var(--card)" }}>
      <div className="screen-body">
        <section className="tt-hero">
          <div className="top"><button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button></div>
          <span className="tt-badge">{Icon.star("var(--ink)", true)}Top tradie</span>
          <h1>{s.status === "approved" ? "You're a Top tradie" : s.status === "applied" ? "We're checking it" : "Get the $$$$ jobs"}</h1>
          <span className="tt-sub">{s.status === "approved" ? "Customers see every check below on your quotes." : s.status === "applied" ? "Within 2 days. You'll get an alert." : "Show us you're a top company. We check it, customers see it."}</span>
        </section>

        {s.status === "declined" && <div className="tt-dec"><b>Not this time</b><span>{s.reason || "Something didn't check out."} Fix it and apply again.</span></div>}

        <section className="tt-sec">
          <h2>{s.status === "approved" ? "Checked by Mahi Man" : "What we check"}</h2>
          {ORDER.map((k) => {
            const c = by[k];
            return (
              <button key={k} className={`tt-chk${c?.ok ? " ok" : ""}`} disabled={!open || k === "id"} onClick={() => fix(k)}>
                <i>{c?.ok ? Icon.tick("#fff", 18) : null}</i>
                <span><b>{s.status === "approved" ? CHECKS[k].customer : CHECKS[k].title(n)}</b><small>{c?.ok ? c.detail : "Add"}</small></span>
                {open && k !== "id" && Icon.chevron("var(--faint)")}
              </button>
            );
          })}
        </section>

        {pics.length > 0 && (
          <section className="tt-sec last">
            <h2>Your work</h2>
            <div className="tt-pics">{pics.map((u, i) => <span key={i} style={{ backgroundImage: `url("${u}")` }} />)}</div>
          </section>
        )}
      </div>
      {open && (
        <div className="bottombar"><button className="btn primary" style={{ width: "100%" }} disabled={busy || !all} onClick={apply}>
          {busy ? "Sending…" : all ? <>Apply {Icon.arrow("#fff")}</> : `${left} to go`}</button></div>
      )}
      {edit === "google" && <GoogleEdit s={s} onBack={() => setEdit(null)} onSaved={(x) => { setS(x); setEdit(null); }} />}
      {edit === "refs" && <RefsEdit s={s} onBack={() => setEdit(null)} onSaved={(x) => { setS(x); setEdit(null); }} />}
    </div>
  );
}

// Their Google Business profile: the link, so we can read the reviews ourselves, and what it says.
function GoogleEdit({ s, onBack, onSaved }: { s: TopStatus; onBack: () => void; onSaved: (s: TopStatus) => void }) {
  const [link, setLink] = useState(s.google_link ?? "");
  const [rating, setRating] = useState(s.google_rating ? String(s.google_rating) : "");
  const [reviews, setReviews] = useState(s.google_reviews ? String(s.google_reviews) : "");
  const [err, setErr] = useState("");
  async function save() {
    if (!/^https?:\/\/\S+\.\S+/.test(link.trim())) return setErr("Add the link to your Google Business profile.");
    if (!Number(rating) || !Number(reviews)) return setErr("Add your rating and how many reviews.");
    try { onSaved(await rpc<TopStatus>("top_save_google", { p_link: link.trim(), p_rating: Number(rating), p_reviews: Number(reviews) })); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }
  return (
    <Screen title="Google reviews" onBack={onBack}>
      <div className="screen-body tt-form">
        <label className="field"><span className="k">Google Business profile link</span><input value={link} placeholder="https://g.page/your-business" onChange={(e) => { setLink(e.target.value); setErr(""); }} /></label>
        <div className="tt-two">
          <label className="field"><span className="k">Rating</span><input inputMode="decimal" value={rating} placeholder="4.9" onChange={(e) => { setRating(e.target.value.replace(/[^0-9.]/g, "").slice(0, 3)); setErr(""); }} /></label>
          <label className="field"><span className="k">Reviews</span><input inputMode="numeric" value={reviews} placeholder="36" onChange={(e) => { setReviews(e.target.value.replace(/[^0-9]/g, "").slice(0, 5)); setErr(""); }} /></label>
        </div>
        {err && <p className="err">{err}</p>}
      </div>
      <div className="bottombar"><button className="btn primary" style={{ width: "100%" }} onClick={save}>Save</button></div>
    </Screen>
  );
}

// Past customers Mahi Man can call: name, phone and what you did for them.
function RefsEdit({ s, onBack, onSaved }: { s: TopStatus; onBack: () => void; onSaved: (s: TopStatus) => void }) {
  const blank = { name: "", phone: "", job: "" };
  const [refs, setRefs] = useState<Ref[]>(s.refs.length ? s.refs : Array.from({ length: s.need.refs }, () => ({ ...blank })));
  const [err, setErr] = useState("");
  const set = (i: number, k: keyof Ref, v: string) => { setRefs(refs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setErr(""); };
  async function save() {
    if (refs.some((r) => r.name.trim().length < 2 || r.phone.replace(/\D/g, "").length < 8 || r.job.trim().length < 3)) return setErr("Add a name, phone number and the job for each one.");
    try { onSaved(await rpc<TopStatus>("top_save_refs", { p_refs: refs })); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }
  return (
    <Screen title="Past customers" onBack={onBack}>
      <div className="screen-body tt-form">
        <p className="t15 light muted" style={{ margin: 0 }}>We call them to ask about your work. Ask them first.</p>
        {refs.map((r, i) => (
          <div key={i} className="tt-ref">
            <b>Customer {i + 1}</b>
            <label className="field"><span className="k">Name</span><input value={r.name} placeholder="Sarah King" onChange={(e) => set(i, "name", e.target.value)} /></label>
            <div className="tt-ph"><span className="field tt-cc"><span className="k">Code</span><span className="v">+61</span></span>
              <label className="field"><span className="k">Phone</span><input inputMode="tel" value={r.phone} placeholder="412 345 678" onChange={(e) => set(i, "phone", e.target.value)} /></label></div>
            <label className="field"><span className="k">What you did for them</span><input value={r.job} placeholder="Backyard and pool landscaping" onChange={(e) => set(i, "job", e.target.value)} /></label>
          </div>
        ))}
        {err && <p className="err">{err}</p>}
      </div>
      <div className="bottombar"><button className="btn primary" style={{ width: "100%" }} onClick={save}>Save</button></div>
    </Screen>
  );
}

// On a quote or a profile: the badge, and the checks behind it.
export function TopChecked({ checks }: { checks: TopCheck[] }) {
  return (
    <div className="tt-cust">
      <span className="tt-badge">{Icon.star("var(--ink)", true)}Top tradie</span>
      <b>Checked by Mahi Man</b>
      <div className="tt-cust-g">
        {ORDER.filter((k) => checks.some((c) => c.key === k && c.ok)).map((k) => {
          const c = checks.find((x) => x.key === k)!;
          return <span key={k}>{Icon.tick("var(--emerald)", 18)}<span><b>{CHECKS[k].customer}</b>{c.detail && <small>{c.detail}</small>}</span></span>;
        })}
      </div>
    </div>
  );
}
