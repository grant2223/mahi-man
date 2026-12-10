import { cardName } from "../lib/format";
import { recLine, type Scores } from "../ui/Ratings";
import { useEffect, useState } from "react";
import { avatarUrl, rpc, sb, type Work, workPhotoUrls, errText } from "../lib/supabase";
import { elapsed } from "../lib/format";
import { CatIcon, Icon, Logo, Screen, SearchPicker, StepHero, useNow, useToast } from "../ui/kit";
import { Note } from "../ui/Completion";
import { ChatScreen } from "../ui/Chat";
import { dayTime, money } from "../lib/format";
import { go } from "../lib/router";
import { shareLink, SITE } from "../lib/share";
import { WorkerProfile } from "../ui/WorkerProfile";
import { AddCardScreen, CardMark, cardLabel, stripeFor } from "./Cards";
import { useSession } from "../lib/session";
import { api } from "../lib/supabase";
import { money2 } from "../lib/format";
import { VerifyFlow } from "../ui/Verify";
import { JobLine, PostedView, postedAgo, useJobLook } from "./Posted";
import { inLine, pausedOvernight, timeLeft } from "../lib/quotes";

const fmtAt = (at: string) => new Date(at).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "");
// Top worker in a kind of work: earned, never bought. Shown on quotes, the profile and job cards.
export const TopBadge = ({ cat, trade = false }: { cat?: string; trade?: boolean }) => <span className="tw-badge">{Icon.star("currentColor", true)}{trade ? "Best quality" : "Top worker"}{cat ? `: ${cat}` : ""}</span>;

export interface Offer {
  worker_id: string; full_name: string; photo_path: string | null; id_verified: boolean; rating: number | null; jobs_done: number;
  jobs_for_me: number; eta_minutes: number; distance_km: number | null; expires_at: string; is_new: boolean;
  category: string | null; cat_rating: number | null; cat_jobs: number; local_customers: number; suburb: string;
  turns_up: number | null; scores: Scores | null;
  price_cents: number | null; included: string | null; can_come_at: string | null; business_name: string | null; age?: number | null; gender?: string | null;
  // Top worker in this job's kind of work (recalculated nightly), and the server's ranking: category rating, category jobs,
  // Top worker, verified, distance, reply speed. The first is marked Recommended.
  top_worker?: string | null; rank?: number | null;
}

interface Extra { worker_id: string; skills: string[]; years: number | null; gear: string[]; creds: string[] }

// Gold verified tick: ID checked by the Mahi Man team.
export const GoldTick = ({ s = 24 }: { s?: number }) => <svg className="gold-tick" width={s} height={s} viewBox="0 0 24 24" aria-label="ID verified"><path d="M12 1.5l2.6 1.9 3.2-.1 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3.1-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.1z" fill="#f5c518" /><path d="M7.8 12.2l2.8 2.8 5.6-6" fill="none" stroke="#2a2d32" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

const clock = (d: Date) => d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();

// The customer's job while it's open: people who say they're available, and Yes or Ignore on each.
const RAISE = 1000;

export function OffersView({ jobId, title, price, priceCents = 0, asap, startAt, searchingAt, feeDue = 0, feeInvoice = 0, onChosen, onCancel, onBoosted, trade, best = false, cap = 5, closesAt = null, decideBy = null, widenedAt = null }: {
  jobId: string; title: string; price: string; priceCents?: number; asap: boolean; startAt: string; searchingAt: string; feeDue?: number; feeInvoice?: number; onChosen: () => void; onCancel: () => void; onBoosted: () => void;
  trade?: boolean; cap?: number; closesAt?: string | null; decideBy?: string | null; widenedAt?: string | null; best?: boolean;
}) {
  const { profile: me, reload } = useSession();
  const [verifying, setVerifying] = useState(false);
  const unverified = !!me && me.id_status !== "verified" && me.id_status !== "pending";
  const [needCard, setNeedCard] = useState<Offer | null>(null);
  const toast = useToast();
  const now = useNow(1000);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => rpc<Offer[]>("offers_for_job_v2", { p_job: jobId }).then((r) => live && setOffers(r)).catch(() => live && setOffers([]));
    load();
    const t = window.setInterval(load, 8000);
    return () => { live = false; window.clearInterval(t); };
  }, [jobId]);

  const shown = (offers ?? []).filter((o) => new Date(o.expires_at).getTime() > now);
  const [widenMin, setWidenMin] = useState(30);
  const onPlus = !!me?.plus_until && new Date(me.plus_until) > new Date();
  const look = useJobLook(jobId);
  const shareThis = async () => {
    const r = await shareLink(`Paid job on Mahi Man: ${title}, ${price}.`, `${SITE}/work`);
    if (r === "copied") toast("Link copied. Paste it in a message.");
  };
  useEffect(() => {
    sb.from("settings").select("key,value").in("key", ["widen_after_minutes"]).then(({ data }) => (data ?? []).forEach((r) => setWidenMin(Number(r.value))));
  }, []);
  const [extras, setExtras] = useState<Record<string, Extra>>({});
  const [openCard, setOpenCard] = useState<string | null>(null);
  // How the customer wants the list: soonest there, closest, most recommended or most jobs. The top 10 show; ignoring one brings in the next.
  const [sortBy, setSortBy] = useState<SortKey>("best");
  const [gender, setGender] = useState<GenderKey>("any");
  const [pickSort, setPickSort] = useState(false);
  const picked = gender === "any" ? shown : shown.filter((o) => o.gender === gender);
  const [profile, setProfile] = useState<string | null>(null);
  const ids = (offers ?? []).map((o) => o.worker_id).join(",");
  useEffect(() => {
    if (!ids) return;
    rpc<Extra[]>("offer_extras", { p_job: jobId })
      .then((r) => setExtras(Object.fromEntries((r ?? []).map((x) => [x.worker_id, x])))).catch(() => {});
  }, [ids, jobId]);
  // Each worker's work in this job's kind of work: photos from finished jobs, reviews and numbers.
  const [work, setWork] = useState<Record<string, Work>>({});
  const [workUrls, setWorkUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!ids) return;
    rpc<{ worker_id: string; work: Work }[]>("offer_work", { p_job: jobId }).then(async (r) => {
      const m = Object.fromEntries((r ?? []).map((x) => [x.worker_id, x.work]));
      setWork(m);
      setWorkUrls(await workPhotoUrls(Object.values(m).flatMap((x) => x?.photos ?? [])));
    }).catch(() => {});
  }, [ids, jobId]);
  const widened = now - new Date(searchingAt).getTime() > widenMin * 60000;
  // The window: replies close at the cap or the window, whichever comes first. Fewer than 2 by then, the server widens the
  // search once and adds half the window. Still none after that: one-tap ways through instead of just waiting.
  const left = timeLeft(closesAt, now);
  const closed = !!closesAt && !left;
  const stuck = !shown.length && (closesAt ? closed && !!widenedAt : !trade && now - new Date(searchingAt).getTime() >= 10 * 60000);
  const decideLeft = timeLeft(decideBy, now);
  const word = trade ? "quotes" : "replies";
  // Where the replies are at: "3 quotes in" (never the limit) and the countdown, or once closed, how long they have to select.
  const status = shown.length >= cap || closed
    ? (decideLeft ? <span className="qx-st">{shown.length >= cap ? "The list is full" : "Replies have closed"}. Select one by {fmtAt(decideBy!)}.</span> : null)
    : <span className="qx-st">{inLine(shown.length, word)}{left && <span className="qx-c">{Icon.clock("currentColor", 16)}{pausedOvernight(closesAt, now) ? `${left} left, paused overnight` : `${left} left`}</span>}</span>;
  const [rescueBusy, setRescueBusy] = useState(false);
  const [pickWhen, setPickWhen] = useState<null | "day" | "time">(null);
  const [pickRaise, setPickRaise] = useState(false);
  const [day, setDay] = useState("");
  async function rescue(run: () => Promise<unknown>, done: string) {
    setRescueBusy(true);
    try { await run(); toast(done); onBoosted(); }
    catch (e) { toast(errText(e), "err"); }
    finally { setRescueBusy(false); }
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const days = Array.from({ length: 6 }, (_, i) => {
    const x = new Date(); x.setDate(x.getDate() + i);
    const nice = x.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
    return { id: `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`, label: i === 0 ? `Today, ${nice}` : i === 1 ? `Tomorrow, ${nice}` : nice };
  });
  const times = (d: string) => {
    const out: { id: string; label: string }[] = [];
    for (let m = 6 * 60; m <= 20 * 60; m += 30) {
      const hh = pad(Math.floor(m / 60)), mm = pad(m % 60);
      if (new Date(`${d}T${hh}:${mm}`).getTime() < Date.now() + 60 * 60000) continue;
      out.push({ id: `${hh}:${mm}`, label: new Date(2000, 0, 1, m / 60, m % 60).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase() });
    }
    return out;
  };
  const [chat, setChat] = useState<Offer | null>(null);

  async function choose(o: Offer) {
    setBusy(o.worker_id);
    try {
      if (feeDue > 0) {
        // The booking fee is charged to the saved card now; the worker is only booked once it goes through.
        let r = await api<{ booked?: boolean; action?: string; client_secret?: string; publishable_key?: string }>("choose_worker", { job_id: jobId, worker_id: o.worker_id });
        if (r.action === "authenticate" && r.client_secret && r.publishable_key) {
          const stripe = await stripeFor(r.publishable_key);
          const res = await stripe?.handleNextAction({ clientSecret: r.client_secret });
          if (!res || res.error) throw new Error(res?.error?.message ?? "Your bank didn't approve the payment. Try another card.");
          r = await api("choose_worker", { job_id: jobId, worker_id: o.worker_id });
        }
        if (!r.booked) throw new Error("The booking didn't go through. Please try again.");
      } else {
        await rpc("choose_offer", { p_job: jobId, p_worker: o.worker_id });
      }
      toast(`${o.business_name ?? o.full_name.split(" ")[0]} is booked`); onChosen();
    } catch (e) {
      const msg = errText(e);
      if (/card|declined|bank/i.test(msg)) { setNeedCard(o); toast(msg); }
      else { toast(msg); setOffers((x) => (x ?? []).filter((y) => y.worker_id !== o.worker_id)); }
    } finally { setBusy(null); }
  }
  async function ignore(o: Offer) {
    setOffers((x) => (x ?? []).filter((y) => y.worker_id !== o.worker_id));
    rpc("ignore_offer", { p_job: jobId, p_worker: o.worker_id }).catch(() => {});
  }

  if (trade && !stuck) {
    return (
      <div className="app" style={{ background: "var(--card)" }}>
        <StepHero title="Quotes" sub={title} onBack={() => go("/")} />
        {status && <div className="qx-bar">{status}</div>}
        {shown.length > 1 && (
          <div className="of-sortbar"><span>{status ? "Sort by" : `${shown.length} quotes`}</span>
            <button className="btn stone small" onClick={() => setPickSort(true)}>{Icon.filter("var(--ink)")}{SORTS.find((x) => x.id === sortBy)!.label}</button></div>
        )}
        {!shown.length && (
          <div className="cp-sec">
            <h2 className="sh cp-title">Waiting for quotes</h2>
            <span className="t15 light muted" style={{ lineHeight: 1.45 }}>{best ? "We've told premium tradies near you about your job." : "We've told tradies near you about your job."} Their quotes will appear here, and you'll get an alert for each one.</span>
          </div>
        )}
        <div className="offers">
          {sortOffers(shown, sortBy, work).map((o) => {
            const creds = (extras[o.worker_id]?.creds ?? []).filter((c) => c !== "Insured");
            const rec = recLine(o.scores, "customers");
            return (
              <div key={o.worker_id} className="offer">
                {o.rank === 1 && sortBy === "best" && <span className="qx-rec">{Icon.tick("currentColor", 16)}Recommended</span>}
                <div className="row" style={{ gap: 14, alignItems: "flex-start" }}>
                  <span className="ph">{avatarUrl(o.photo_path) ? <img src={avatarUrl(o.photo_path)!} alt="" /> : (o.business_name ?? o.full_name ?? "").trim().charAt(0).toUpperCase()}</span>
                  <span className="t">
                    <span className="row between" style={{ alignItems: "baseline", gap: 8 }}>
                      <button className="name-link" onClick={() => setProfile(o.worker_id)}>{o.business_name ?? o.full_name}{Icon.chevron("var(--muted)")}</button>
                      {o.price_cents != null ? <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.28 }}>{money(o.price_cents)}</span>
                        : <span className="t15 w5" style={{ color: "var(--emerald)" }}>Price to come</span>}
                    </span>
                    {o.top_worker && <TopBadge cat={o.top_worker} trade />}
                    <span className="row" style={{ gap: "2px 12px", flexWrap: "wrap" }}>
                      {creds.map((c) => <span key={c} className="badge-ver">{Icon.shieldTick("var(--emerald)")}{c === "Driver licence" ? "Licensed driver" : c}</span>)}
                      <span className="badge-ver">{Icon.shieldTick("var(--emerald)")}Insured</span>
                    </span>
                    <span className="m">{o.business_name ? `${o.full_name}, ` : ""}{rec || (o.is_new ? "New to Mahi Man" : `${o.jobs_done} job${o.jobs_done === 1 ? "" : "s"} done`)}{work[o.worker_id]?.established ? `, in business since ${work[o.worker_id]!.established}` : ""}</span>
                    {o.included && <span className="m">{o.included}</span>}
                    {o.can_come_at && <span className="m em">Can come {dayTime(o.can_come_at)}</span>}
                  </span>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <button className="btn stone" style={{ flex: 1 }} onClick={() => setChat(o)} disabled={!!busy}>{Icon.msg("var(--ink)")} Message</button>
                  <button className="btn primary" style={{ flex: 1 }} onClick={() => choose(o)} disabled={!!busy || o.price_cents == null}>{busy === o.worker_id ? "Booking…" : "Select"}</button>
                </div>
              </div>
            );
          })}
        </div>
        <Note icon="lock">You pay the business directly when the job is done. When you select one, we tell the others straight away.</Note>
        <div style={{ flex: 1 }} />
        <div className="ps-foot" style={{ paddingTop: 16 }}>
          <div className="ps-btns">
            <button className="btn stone" onClick={shareThis}>{Icon.share("currentColor")}Share</button>
            <button className="btn out" onClick={onCancel}>{Icon.cancel("currentColor")}Cancel job</button>
          </div>
        </div>
        {profile && <WorkerProfile workerId={profile} onBack={() => setProfile(null)} />}
        {pickSort && <SearchPicker title="Sort by" placeholder="Search" value={[sortBy]} options={SORTS.map((x) => ({ id: x.id, label: x.label }))} onClose={() => setPickSort(false)}
          onChange={(v) => { setSortBy(v[0] as SortKey); setPickSort(false); }} />}
        {chat && me && <ChatScreen jobId={jobId} me={me.id} workerId={chat.worker_id} otherName={chat.business_name ?? chat.full_name} otherPhoto={chat.photo_path}
          sub={chat.price_cents != null ? `${money(chat.price_cents)}, ${title}` : title} onBack={() => setChat(null)} />}
      </div>
    );
  }

  // Nobody free yet: the "job posted" screen. Once people say they're free, they show below instead.
  if (!shown.length && !stuck) return (
    <>
      <PostedView jobId={jobId} title={title} price={price} when={asap ? "As soon as possible" : startAt ? dayTime(startAt) : ""} onCancel={onCancel} />
      {verifying && <VerifyFlow onClose={() => { setVerifying(false); reload(); }} />}
    </>
  );

  // Nobody free after 10 minutes: the same look as the posted screen, ways to get it taken faster, and Share, Cancel, Home. No clock.
  if (!shown.length && stuck) {
    const shareJob = async () => {
      const r = await shareLink(`Paid job on Mahi Man: ${title}, ${price}.`, `${SITE}/work`);
      if (r === "copied") toast("Link copied. Paste it in a message.");
    };
    return (
      <div className="app ps cx" style={{ background: "var(--card)" }}>
        <section className="hero ps-hero">
          <div className="hero-top"><button className="brand" onClick={() => go("/")}><Logo /> Mahi Man</button></div>
          <h1 className="ps-h">{trade ? "No quotes yet." : "No replies yet."}</h1>
        </section>
        <div className="seg seg-pad">
          <h2 className="sh">Your job</h2>
          <JobLine photo={look.photo} title={title} parts={[price, look.suburb, asap ? "as soon as possible" : startAt ? dayTime(startAt) : ""]} />
          <span className="cx-when">{postedAgo(searchingAt)}</span>
        </div>
        <div className="rs seg seg-pad">
          <h2 className="sh">{trade ? "Get more quotes" : "Get more replies"}</h2>
          {/* A quote job has no budget to raise: tradies set the price. Only a later day helps there. */}
          <p>{trade
            ? (widenedAt ? "We've also asked tradies further away. Choosing a later day gets the most quotes." : "Tradies near you are busy right now. Choosing a later day gets the most quotes.")
            : (widenedAt ? "We've also asked workers further away. Raising your budget or choosing a later day gets the most replies." : "Workers near you are busy right now. Raising your budget or choosing a later day gets the most replies.")}</p>
          <div className={trade ? "nq-btns one" : "nq-btns"}>
            {!trade && <button className="btn primary" disabled={rescueBusy} onClick={() => setPickRaise(true)}>{Icon.plus("#fff")}Raise budget</button>}
            <button className={trade ? "btn primary" : "btn stone"} disabled={rescueBusy} onClick={() => setPickWhen("day")}>{Icon.clock("currentColor", 20)}{trade ? "Choose a later day" : "Later day"}</button>
          </div>
          {unverified && (
            <div className="rs-opt">
              <span className="t"><b>Verify your ID</b><small>Workers choose verified customers first.</small></span>
              <button className="btn stone" onClick={() => setVerifying(true)}>Verify</button>
            </div>
          )}
        </div>
        <div style={{ flex: 1 }} />
        <div className="ps-foot">
          <div className="ps-btns three">
            <button className="btn stone" onClick={shareJob}>{Icon.share("currentColor")}Share</button>
            <button className="btn out" onClick={onCancel}>{Icon.cancel("currentColor")}Cancel</button>
            <button className="btn primary" onClick={() => go("/", true)}>{Icon.home("currentColor")}Home</button>
          </div>
        </div>
        {pickWhen === "day" && <SearchPicker title="Which day?" placeholder="Search" value={[]} options={days} onClose={() => setPickWhen(null)}
          onChange={(v) => { setDay(String(v[0])); setPickWhen("time"); }} />}
        {pickWhen === "time" && <SearchPicker title="What time?" search={false} value={[]} options={times(day)} onClose={() => setPickWhen(null)}
          onChange={(v) => { setPickWhen(null); rescue(() => rpc("set_job_time", { p_job: jobId, p_start_at: new Date(`${day}T${v[0]}`).toISOString() }), "Your job is reposted for the new time."); }} />}
        {pickRaise && <SearchPicker title="Raise your budget" value={[]} options={[RAISE, 2 * RAISE, 3 * RAISE, 5 * RAISE].map((c) => ({ id: c, label: `${money(priceCents + c)}`, hint: `${money(c)} more` }))}
          onClose={() => setPickRaise(false)} onChange={(v) => { setPickRaise(false); const c = Number(v[0]); rescue(() => rpc("raise_job_price", { p_job: jobId, p_add_cents: c }), `Your budget is now ${money(priceCents + c)}. We've told the workers.`); }} />}
        {verifying && <VerifyFlow onClose={() => { setVerifying(false); reload(); }} />}
      </div>
    );
  }

  return (
    <div className="app" style={{ background: "var(--card)" }}>
      <section className="hero cp-hero" style={{ paddingBottom: 24 }}>
        <div className="hero-top cp-top">
          <button className="brand" onClick={() => go("/")}><Logo /> Mahi Man</button>
          <span className="jn">{title}, {price}</span>
        </div>
        {shown.length ? (
          <>
            {status && <div className="av-st">{status}</div>}
            <div className="av-line"><b>{picked.length} available</b>
              {!trade && shown.length > 1 && <button className="av-sort" onClick={() => setPickSort(true)}>{Icon.filter("#fff")}Filter{gender !== "any" && <i className="av-dot" />}</button>}</div>
          </>
        ) : (
          <>
            <span className="label" style={{ marginTop: 18 }}>Waiting for people who are free</span>
            <span className="big">{elapsed(searchingAt, now)}</span>
            <span className="sub" style={{ marginTop: 6 }}>{widened ? "Nobody nearby is free yet, so workers further away can now see your job." : "People who are free will appear here. Then you choose one."}</span>
          </>
        )}
      </section>
      {stuck && (
        <div className="rs">
          <h2 className="sh">Nobody's free yet</h2>
          <p>Workers near you are busy right now. Any of these options usually gets a quick reply.</p>
          <div className="rs-opt">
            <span className="t"><b>Pay {money(RAISE)} more</b><small>Your job would pay {money(priceCents + RAISE)} instead of {money(priceCents)}. Jobs that pay more get taken faster.</small></span>
            <button className="btn rs-gold" disabled={rescueBusy} onClick={() => rescue(() => rpc("raise_job_price", { p_job: jobId, p_add_cents: RAISE }), `Your budget is now ${money(priceCents + RAISE)}.`)}>Add {money(RAISE)}</button>
          </div>
          {!onPlus && (
            <div className="rs-opt">
              <span className="t"><b>Get the best. Go Plus.</b><small>Plus is made for people who use Mahi Man often.</small></span>
              <button className="btn rs-gold" onClick={() => go("/plus")}>See Plus</button>
            </div>
          )}
          {asap && (
            <div className="rs-opt">
              <span className="t"><b>Pick a time instead</b><small>More people are free later today or tomorrow.</small></span>
              <button className="btn stone" disabled={rescueBusy} onClick={() => setPickWhen("day")}>Pick a time</button>
            </div>
          )}
        </div>
      )}
      {pickWhen === "day" && <SearchPicker title="Which day?" placeholder="Search" value={[]} options={days} onClose={() => setPickWhen(null)}
        onChange={(v) => { setDay(String(v[0])); setPickWhen("time"); }} />}
      {pickWhen === "time" && <SearchPicker title="What time?" search={false} value={[]} options={times(day)} onClose={() => setPickWhen(null)}
        onChange={(v) => { setPickWhen(null); rescue(() => rpc("set_job_time", { p_job: jobId, p_start_at: new Date(`${day}T${v[0]}`).toISOString() }), "Your new time is set."); }} />}
      {unverified && !shown.length && (
        <div className="boost-row">
          <span className="stack" style={{ gap: 2, flex: 1 }}>
            <b>Get help faster</b>
            <span>Workers choose verified customers first.</span>
          </span>
          <button className="btn primary small" onClick={() => setVerifying(true)}>Verify</button>
        </div>
      )}
      {feeDue > 0 && shown.length > 0 && (
        <div className="row" style={{ gap: 10, padding: "14px 16px", alignItems: "center", background: "var(--card)" }}>
          {me?.card_last4 && <CardMark brand={me.card_brand} />}
          <span className="t15 light" style={{ flex: 1 }}>
            {me?.card_last4 ? <>Choosing someone charges the <b className="w5">{money2(feeDue)}</b> booking fee to {cardLabel(me)}.</> : <>Choosing someone charges the <b className="w5">{money2(feeDue)}</b> booking fee. You'll be asked to add a card first.</>}
          </span>
        </div>
      )}
      {feeInvoice > 0 && feeDue === 0 && shown.length > 0 && (
        <div className="row" style={{ gap: 10, padding: "14px 16px", alignItems: "center", background: "var(--card)" }}>
          <span className="t15 light" style={{ flex: 1 }}>Selecting someone adds your <b className="w5">{money2(feeInvoice)}</b> booking fee. You get the fee back if the job doesn't go ahead.</span>
        </div>
      )}
      <div className="offers">
        {shown.length > 0 && !picked.length && (
          <div className="av-none"><span>Nobody available matches your filter.</span><button className="btn stone small" onClick={() => setGender("any")}>Show everyone</button></div>
        )}
        {(trade ? picked : sortOffers(picked, sortBy, work)).slice(0, 10).map((o) => {
          const at = asap ? clock(new Date(Date.now() + o.eta_minutes * 60000)) : clock(new Date(startAt));
          const photo = avatarUrl(o.photo_path);
          const first = o.full_name.split(" ")[0];
          const ex = extras[o.worker_id];
          const w = work[o.worker_id];
          const kind = (w?.category ?? o.category ?? "").toLowerCase();
          const pics = (w?.photos ?? []).filter((x) => workUrls[x.path]);
          const ownOnly = pics.length > 0 && pics.every((x) => x.src === "work");
          const jobs = w?.jobs ?? 0;
          const years = w?.years ?? ex?.years ?? null;
          // A business shows the year it started (from its business profile); a person shows their years doing this work.
          const est = trade && w?.established ? w.established : null;
          const yrs = est ? `Est. ${est}` : years == null ? null : years >= 10 ? "10+ yrs" : years === 0 ? "<1 yr" : `${years} yr${years === 1 ? "" : "s"}`;
          const skills = w?.skills?.length ? w.skills : ex?.skills ?? [];
          const gear = w?.gear?.length ? w.gear : ex?.gear ?? [];
          const rv = w?.reviews?.[0];
          const lcFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
          const stats: [string, string][] = jobs > 0
            ? [[String(jobs), `${kind} job${jobs === 1 ? "" : "s"} on Mahi Man`],
               [w!.reviewed ? `${w!.recommended}` : "New", w!.reviewed ? "recommend" : "no reviews yet"],
               [yrs ?? `${o.jobs_done}`, est ? "in business" : yrs ? `${kind} experience` : "jobs done in all"]]
            : [["New", "first Mahi Man job"], [yrs ?? "–", est ? "in business" : `${kind} experience`], [o.id_verified ? "ID" : "No ID", o.id_verified ? "checked by Mahi Man" : "not checked yet"]];
          const creds = ex?.creds ?? [];
          // Everyone side by side first: their work, face, record and when they can be there. Tap to see the full card.
          if (openCard !== o.worker_id) {
            const line = jobs > 0
              ? `${jobs} ${kind ? `${kind} ` : ""}job${jobs === 1 ? "" : "s"}${w!.recommended ? `, ${w!.recommended} recommend` : ""}`
              : `New to Mahi Man${est ? `, in business since ${est}` : yrs ? `, ${yrs} ${kind} experience` : ""}`;
            return (
              <section key={o.worker_id} className="cr">
                {o.rank === 1 && sortBy === "best" && <span className="qx-rec">{Icon.tick("currentColor", 16)}Recommended</span>}
                {/* Their work first, when they have some. No photos: their face and record below say it. */}
                {pics.length > 0 && (
                  <button className={`cr-ph n${Math.min(pics.length, 3)}`} onClick={() => setOpenCard(o.worker_id)} aria-label={`${first}'s work`}>
                    {pics.slice(0, 3).map((x) => (
                      <i key={x.path} style={{ backgroundImage: `url("${workUrls[x.path]}")` }}><em>{x.src === "work" ? "Before Mahi Man" : x.suburb}</em></i>
                    ))}
                  </button>
                )}
                <div className="cr-b">
                  <button className="cr-main" onClick={() => setOpenCard(o.worker_id)}>
                    <span className="cr-f" style={photo ? { backgroundImage: `url(${photo})` } : undefined}>{!photo && o.full_name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</span>
                    <span className="cr-t">
                      <b>{cardName(o.full_name)}{o.id_verified && <GoldTick s={20} />}</b>
                      {o.top_worker && <TopBadge cat={o.top_worker} />}
                      <span className="g">{line}</span>
                      <span>Can be there at {at}{o.distance_km != null ? `, ${o.distance_km} km away` : ""}</span>
                    </span>
                  </button>
                </div>
                <div className="cr-btns">
                  <button className="btn stone" onClick={() => ignore(o)} disabled={!!busy}>Ignore</button>
                  <button className="btn primary" onClick={() => choose(o)} disabled={!!busy}>{busy === o.worker_id ? "Booking…" : "Select"}</button>
                </div>
              </section>
            );
          }
          return (
            <section key={o.worker_id} className="ox">
              {/* Their work in this kind of job comes first: photos from finished jobs, or their own past work, clearly marked. */}
              {pics.length > 0 ? (
                <button className={`ow${pics.length === 1 ? " one" : pics.length === 2 ? " two" : ""}`} onClick={() => setProfile(o.worker_id)} aria-label={`${first}'s work`}>
                  {pics.slice(0, 3).map((x, i) => (
                    <span key={x.path} className={i === 0 ? "p a" : "p"} style={{ backgroundImage: `url("${workUrls[x.path]}")` }}>
                      {i === 0 && <span>{x.src === "work" ? `${w!.category}, before Mahi Man` : x.suburb}</span>}
                    </span>
                  ))}
                  {jobs > 3 && <span className="more">{jobs} {kind ? `${kind} ` : ""}jobs</span>}
                </button>
              ) : (
                <button className="ox-pic" onClick={() => setProfile(o.worker_id)} style={photo ? { backgroundImage: `url(${photo})` } : undefined} aria-label={`${first}'s work`}>
                  {!photo && <span className="ox-ini">{o.full_name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</span>}
                </button>
              )}
              {ownOnly && <span className="ox-added">{Icon.camera("var(--ink)")}{first} added these photos. They are not from Mahi Man jobs.</span>}
              <button className="ox-who" onClick={() => setProfile(o.worker_id)}>
                <span className="ox-face" style={photo ? { backgroundImage: `url(${photo})` } : undefined}>{!photo && o.full_name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</span>
                <span>
                  <span className="n"><span>{cardName(o.full_name)}</span>{o.id_verified && <GoldTick s={22} />}</span>
                  <span className="s">{[o.distance_km != null ? `${o.distance_km} km away` : "", o.jobs_for_me > 0 ? `${o.jobs_for_me} job${o.jobs_for_me === 1 ? "" : "s"} for you` : ""].filter(Boolean).join(", ")}</span>
                </span>
              </button>
              {kind && <div className="ox-kind"><CatIcon name={w?.icon ?? null} size={18} color="var(--emerald)" />{w?.category ?? o.category} work</div>}
              <div className="ox-st">{stats.map(([b, s]) => <div key={s}><b>{b}</b><small>{s}</small></div>)}</div>
              {rv && <div className="ox-q"><q>{rv.comment}</q><span>{rv.who}{rv.job ? `, ${lcFirst(rv.job)}` : ""} in {rv.suburb}</span></div>}
              {(skills.length > 0 || gear.length > 0) && (
                <div className="ox-does">
                  {skills.length > 0 && <><b>Does:</b> {skills.map(lcFirst).join(", ")}. </>}
                  {gear.length > 0 && <><b>Brings:</b> {gear.map(lcFirst).join(", ")}.</>}
                </div>
              )}
              {(creds.length > 0 || o.turns_up != null) && (
                <div className="ox-ver">
                  {creds.map((c) => <span key={c} className="badge-ver">{Icon.shieldTick("var(--emerald)")}{c === "Driver licence" ? "Licensed driver" : c}</span>)}
                  {o.turns_up != null && <span className="badge-ver">{Icon.shieldTick("var(--emerald)")}Turns up {o.turns_up}% of the time</span>}
                </div>
              )}
              <div className="ox-eta">Can be there at <b>{at}</b></div>
              <div className="ox-btns">
                <button className="btn stone" onClick={() => ignore(o)} disabled={!!busy}>Ignore</button>
                <button className="btn primary" onClick={() => choose(o)} disabled={!!busy}>{busy === o.worker_id ? "Booking…" : "Select"}</button>
              </div>
              <button className="arrow-link ox-see" onClick={() => setProfile(o.worker_id)}>See all of {first}'s work {Icon.arrow("currentColor")}</button>
            </section>
          );
        })}
      </div>

      {!stuck && (
        <div className="cp-note">
          {Icon.msg("var(--muted)")}
          <span>You can message the person you choose. We tell everyone else that the job is taken.</span>
        </div>
      )}
      <div style={{ flex: 1 }} />
      <div className="ps-foot" style={{ paddingTop: 16 }}>
        <div className="ps-btns">
          <button className="btn stone" onClick={shareThis}>{Icon.share("currentColor")}Share</button>
          <button className="btn out" onClick={onCancel}>{Icon.cancel("currentColor")}Cancel job</button>
        </div>
      </div>
      {verifying && <VerifyFlow onClose={() => { setVerifying(false); reload(); }} />}
      {pickSort && <FilterScreen sortBy={sortBy} gender={gender} onClose={() => setPickSort(false)}
        onSave={(sb, g) => { setSortBy(sb); setGender(g); setOpenCard(null); setPickSort(false); }} />}
      {profile && <WorkerProfile workerId={profile} category={work[profile]?.category_id ?? null} onBack={() => setProfile(null)} />}
      {needCard && <AddCardScreen onBack={() => setNeedCard(null)} onSaved={() => { const o = needCard; setNeedCard(null); window.setTimeout(() => choose(o), 200); }} />}
    </div>
  );
}

type SortKey = "best" | "cheap" | "rate" | "soon";
type GenderKey = "any" | "woman" | "man";
const SORTS: { id: SortKey; label: string }[] = [
  { id: "best", label: "Recommended" },
  { id: "cheap", label: "Cheapest" },
  { id: "rate", label: "Highest rated" },
  { id: "soon", label: "Earliest arrival" },
];
const GENDER_OPTS: { id: GenderKey; label: string }[] = [
  { id: "any", label: "Any" },
  { id: "woman", label: "Women" },
  { id: "man", label: "Men" },
];
// Filter: how to order the list and who to show. Nothing changes until Save.
function FilterScreen(props: { sortBy: SortKey; gender: GenderKey; onClose: () => void; onSave: (s: SortKey, g: GenderKey) => void }) {
  const [sb, setSb] = useState(props.sortBy);
  const [g, setG] = useState(props.gender);
  const row = (on: boolean, label: string, pick: () => void) => (
    <button key={label} className="opt" onClick={pick}>
      <b>{label}</b>
      <span className="on" style={{ width: 22, display: "flex" }}>{on && Icon.tick("var(--emerald)")}</span>
    </button>
  );
  return (
    <Screen title="Filter" onBack={props.onClose} right={<button className="btn primary small" onClick={() => props.onSave(sb, g)}>Save</button>}>
      <div className="screen-body fl" style={{ background: "var(--card)" }}>
        <h2 className="sh fl-h">Sort by</h2>
        {SORTS.map((x) => row(sb === x.id, x.label, () => setSb(x.id)))}
        <h2 className="sh fl-h">Gender</h2>
        {GENDER_OPTS.map((x) => row(g === x.id, x.label, () => setG(x.id)))}
      </div>
    </Screen>
  );
}
function sortOffers<T extends { worker_id: string; eta_minutes: number; distance_km: number | null; can_come_at?: string | null; rating: number | null; cat_rating: number | null; price_cents: number | null }>(list: T[], by: SortKey, work: Record<string, Work | undefined>): T[] {
  const eta = (o: T) => (o.can_come_at ? new Date(o.can_come_at).getTime() : Date.now() + o.eta_minutes * 60000);
  const cost = (o: T) => o.price_cents ?? 0; // A worker's own price (a quote); otherwise everyone is at the job's price.
  const rec = (o: T) => work[o.worker_id]?.recommended ?? 0;
  const jobs = (o: T) => work[o.worker_id]?.jobs ?? 0;
  const rate = (o: T) => o.cat_rating ?? o.rating ?? 0;
  const byRate = (a: T, b: T) => rate(b) - rate(a) || rec(b) - rec(a) || jobs(b) - jobs(a);
  const rank = (o: T) => (o as { rank?: number | null }).rank ?? 999;
  if (by === "best") return [...list].sort((a, b) => rank(a) - rank(b) || byRate(a, b));
  const by2 = (a: T, b: T) => (by === "soon" ? eta(a) - eta(b) : by === "cheap" ? cost(a) - cost(b) || byRate(a, b) : byRate(a, b)) || eta(a) - eta(b);
  return [...list].sort(by2);
}
