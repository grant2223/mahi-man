import { useEffect, useState } from "react";
import { rpc } from "../lib/supabase";
import { go } from "../lib/router";
import { Icon, Screen } from "../ui/kit";

/* Your level: Top quality jobs go to Premium tradies whose numbers are there. Nobody applies and nobody at Mahi Man decides:
   rating from Mahi Man and Google reviews, jobs done in the last 12 months, and how often they answer a lead within 24 hours.
   It updates live (my_level / is_top_quality). Save money jobs go to tradies whose own quotes usually sit at or under the middle
   of the other quotes on the same jobs. The targets are set in Admin. */

export type CheckKey = "id" | "abn" | "licence" | "insurance" | "google" | "photos" | "refs";
export interface TopCheck { key: CheckKey; ok: boolean; detail: string | null }
export interface Ref { name: string; phone: string; job: string }
export interface TopStatus {
  status: "none" | "applied" | "approved" | "declined";
  google_link?: string | null; google_rating?: number | null; google_reviews?: number | null;
  refs: Ref[];
  need: { refs: number };
}
interface LevelStats { reviews: number; rating: number | null; mm_reviews: number; google_reviews: number; jobs_12m: number; leads: number; answered_pct: number | null; price_quotes: number; price_pct: number | null; premium: boolean }
interface MyLevel {
  stats: LevelStats; top: boolean; save: boolean;
  need: { rating: number; reviews: number; jobs_12m: number; answered_pct: number; save_price_pct: number };
  google_link: string | null; google_rating: number | null; google_reviews: number | null;
}

// What customers see on a Top quality tradie's quote.
export const CHECKS: Record<CheckKey, { customer: string }> = {
  id: { customer: "ID checked" }, abn: { customer: "ABN active" }, licence: { customer: "Licensed" }, insurance: { customer: "Insured" },
  google: { customer: "Google reviews" }, photos: { customer: "Work photos" }, refs: { customer: "Past customers" },
};
const ORDER: CheckKey[] = ["id", "abn", "licence", "insurance", "google", "photos"];

export function TopApply({ onBack }: { onBack: () => void }) {
  const [m, setM] = useState<MyLevel | null>(null);
  const [edit, setEdit] = useState(false);
  const load = () => rpc<MyLevel>("my_level").then(setM).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!m) return <div className="screen tt" role="dialog" aria-label="Your level" />;
  const s = m.stats, n = m.need;
  const rows: { k: string; ok: boolean; big: string; label: string; sub: string; go?: () => void }[] = [
    { k: "premium", ok: s.premium, big: s.premium ? "On" : "Off", label: "Premium", sub: s.premium ? "Your plan" : "Needed for Top quality jobs", go: s.premium ? undefined : () => go("/work?trade=premium") },
    { k: "rating", ok: (s.rating ?? 0) >= n.rating, big: s.rating != null ? `${s.rating}★` : "–", label: `Rating, ${n.rating}★ or more`, sub: s.reviews ? `From ${s.reviews} reviews` : "No reviews yet" },
    { k: "reviews", ok: s.reviews >= n.reviews, big: String(s.reviews), label: `Reviews, ${n.reviews} or more`, sub: `${s.mm_reviews} on Mahi Man, ${s.google_reviews} on Google`, go: () => setEdit(true) },
    { k: "jobs", ok: s.jobs_12m >= n.jobs_12m, big: String(s.jobs_12m), label: `Jobs done, ${n.jobs_12m} or more`, sub: "Mahi Man jobs, last 12 months" },
    { k: "answer", ok: s.answered_pct == null || s.answered_pct >= n.answered_pct, big: s.answered_pct != null ? `${s.answered_pct}%` : "–", label: `Leads answered in 24h, ${n.answered_pct}%+`, sub: s.answered_pct != null ? `Quote or pass, last ${s.leads} leads` : "Counts once you've had 5 leads" },
  ];
  const left = rows.filter((r) => !r.ok).length;
  return (
    <div className="screen tt" role="dialog" aria-label="Your level" style={{ background: "var(--card)" }}>
      <div className="screen-body">
        <section className="tt-hero">
          <div className="top"><button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button></div>
          {m.top && <span className="tt-badge">{Icon.star("var(--ink)", true)}Top quality</span>}
          <h1>{m.top ? "You get Top quality jobs" : `${left} to go for Top quality`}</h1>
          <span className="tt-sub">Updates live from your numbers. Nobody decides it.</span>
        </section>
        <section className="tt-sec">
          <h2>Top quality jobs</h2>
          {rows.map((r) => (
            <button key={r.k} className={`yl-row${r.ok ? " ok" : ""}`} disabled={!r.go} onClick={r.go}>
              <b className="yl-big">{r.big}</b>
              <span><b>{r.label}</b><small>{r.sub}</small></span>
              <i>{r.ok ? Icon.tick("#fff", 16) : null}</i>
            </button>
          ))}
        </section>
        <section className="tt-sec last">
          <h2>Save money jobs</h2>
          <div className={`yl-row${m.save ? " ok" : ""}`}>
            <b className="yl-big">{s.price_pct != null ? `${s.price_pct}%` : "–"}</b>
            <span><b>{m.save ? "You get these jobs" : "Your quotes run high for these"}</b>
              <small>{s.price_pct != null ? `Your quotes against the middle quote. ${n.save_price_pct}% or under gets them.` : "Counts after 3 jobs quoted against others"}</small></span>
            <i>{m.save ? Icon.tick("#fff", 16) : null}</i>
          </div>
        </section>
      </div>
      {edit && <GoogleEdit s={{ status: "none", google_link: m.google_link, google_rating: m.google_rating, google_reviews: m.google_reviews, refs: [], need: { refs: 0 } }}
        onBack={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} />}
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

// On a quote or a profile: the badge, and the checks behind it.
export function TopChecked({ checks }: { checks: TopCheck[] }) {
  return (
    <div className="tt-cust">
      <span className="tt-badge">{Icon.star("var(--ink)", true)}Top quality</span>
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
