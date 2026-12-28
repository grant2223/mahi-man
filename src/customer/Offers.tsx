import { cardName } from "../lib/format";
import { recLine, type Scores } from "../ui/Ratings";
import { useEffect, useId, useState } from "react";
import { avatarUrl, rpc, sb, type Work, workPhotoUrls, errText } from "../lib/supabase";
import { CatIcon, Empty, Icon, Loading, Logo, Screen, SearchPicker, StepHero, sure, useNow, useToast } from "../ui/kit";
import { JobLeg, Note } from "../ui/Completion";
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
import { endsAnotherDay, inLine, timeLeft } from "../lib/quotes";

const fmtAt = (at: string) => new Date(at).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "");
// Top worker in a kind of work: earned, never bought. Shown on quotes, the profile and job cards.
export const TopBadge = ({ cat, trade = false }: { cat?: string; trade?: boolean }) => <span className="tw-badge">{Icon.star("currentColor", true)}{trade ? "Best quality" : "Top worker"}{cat ? `: ${cat}` : ""}</span>;

export interface Offer {
  worker_id: string; full_name: string; photo_path: string | null; id_verified: boolean; rating: number | null; jobs_done: number;
  jobs_for_me: number; eta_minutes: number; distance_km: number | null; expires_at: string; is_new: boolean;
  category: string | null; cat_rating: number | null; cat_jobs: number; local_customers: number; suburb: string;
  turns_up: number | null; scores: Scores | null;
  price_cents: number | null; price_unit?: "fixed" | "hour" | null; included: string | null; can_come_at: string | null; business_name: string | null; age?: number | null; gender?: string | null;
  // Top worker in this job's kind of work (recalculated nightly), and the server's ranking: category rating, category jobs,
  // Top worker, verified, distance, reply speed. The first is marked Recommended.
  top_worker?: string | null; rank?: number | null;
}

interface Extra { worker_id: string; skills: string[]; years: number | null; gear: string[]; creds: string[] }

// Gold verified tick: ID checked by the Mahi Man team.
// The verified seal (16 Dec, Grant chose the gem shield): one premium mark for everyone whose ID has been checked by hand.
// A shield cut like an emerald, a lit half and a shaded half, a fine inner edge and a white tick with a soft shadow.
// On photos and the emerald Plus card it gets a white outline so it stands clear.
export const SHIELD = "M12 1.4l8.6 3.1v6.7c0 5.4-3.6 9.4-8.6 11.4-5-2-8.6-6-8.6-11.4V4.5z";
export const SHIELD_LIT = "M12 1.4L3.4 4.5v6.7c0 5.4 3.6 9.4 8.6 11.4z";
export const SHIELD_EDGE = "M12 3.3l6.8 2.5v5.4c0 4.3-2.8 7.6-6.8 9.3-4-1.7-6.8-5-6.8-9.3V5.8z";
export const SHIELD_TICK = "M7.7 12.4l2.9 2.9 5.7-6.1";
export const VerifiedTick = ({ s = 24, on = "light" }: { s?: number; on?: "light" | "dark" }) => {
  const id = useId().replace(/:/g, "");
  const dark = on === "dark";
  return (
    <svg className={`v-tick${dark ? " on-dark" : ""}`} width={s} height={s} viewBox="0 0 24 24" role="img" aria-label="ID verified">
      <defs>
        <linearGradient id={`gl${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#34d29b" /><stop offset="1" stopColor="#0d7a59" /></linearGradient>
        <linearGradient id={`gr${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0f8a63" /><stop offset="1" stopColor="#043d2d" /></linearGradient>
      </defs>
      <path d={SHIELD} fill={`url(#gr${id})`} stroke={dark ? "#fff" : "none"} strokeWidth={dark ? 1 : 0} strokeOpacity=".85" />
      <path d={SHIELD_LIT} fill={`url(#gl${id})`} />
      <path d={SHIELD_EDGE} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".6" />
      <path d={SHIELD_TICK} fill="none" stroke="rgba(0,40,28,.45)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" transform="translate(0 .7)" />
      <path d={SHIELD_TICK} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};


const clock = (d: Date) => d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();

// The customer's job while it's open: people who say they're available, and Yes or Ignore on each.
const RAISE = 1000;

// A job for more than one person: how many, and who's booked so far. The customer picks each person from the same list.
export interface TeamPicks { size: number; booked: { worker_id: string; full_name: string; photo_path: string | null }[] }

export function OffersView({ jobId, title, price, priceCents = 0, asap, startAt, searchingAt, feeDue = 0, feeInvoice = 0, onChosen, onCancel, onEdit, onTime, onBoosted, trade, best = false, cap = 5, closesAt = null, decideBy = null, widenedAt = null, team }: {
  jobId: string; title: string; price: string; priceCents?: number; asap: boolean; startAt: string; searchingAt: string; feeDue?: number; feeInvoice?: number; onChosen: () => void; onCancel: () => void; onEdit: () => void; onTime: () => void; onBoosted: () => void;
  trade?: boolean; cap?: number; closesAt?: string | null; decideBy?: string | null; widenedAt?: string | null; best?: boolean; team?: TeamPicks;
}) {
  const { profile: me, reload } = useSession();
  const [verifying, setVerifying] = useState(false);
  const unverified = !!me && me.id_status !== "verified" && me.id_status !== "pending";
  const [needCard, setNeedCard] = useState<Offer | null>(null);
  const toast = useToast();
  const now = useNow(1000);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The list couldn't load: say so with Try again, never "nobody yet". A later refresh that works clears it.
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => rpc<Offer[]>("offers_for_job_v2", { p_job: jobId })
      .then((r) => { if (live) { setOffers(r ?? []); setFailed(false); } })
      .catch(() => { if (live) setFailed(true); });
    load();
    const t = window.setInterval(load, 8000);
    return () => { live = false; window.clearInterval(t); };
  }, [jobId, tries]);

  const shown = (offers ?? []).filter((o) => new Date(o.expires_at).getTime() > now);
  const [widenMin, setWidenMin] = useState(30);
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
    ? (decideLeft ? <span className="qx-st">{shown.length >= cap ? "The list is full" : `${trade ? "Quotes" : "Replies"} have closed`}. Select one by {fmtAt(decideBy!)}.</span> : null)
    : <span className="qx-st">{inLine(shown.length, word)}{left && <span className="qx-c">{Icon.clock("currentColor", 16)}{endsAnotherDay(closesAt, now) ? `${trade ? "Quotes" : "Replies"} close ${left}` : `${left} left`}</span>}</span>;
  const [rescueBusy, setRescueBusy] = useState(false);
  const [pickRaise, setPickRaise] = useState(false);
  async function rescue(run: () => Promise<unknown>, done: string) {
    setRescueBusy(true);
    try { await run(); toast(done); onBoosted(); }
    catch (e) { toast(errText(e), "err"); }
    finally { setRescueBusy(false); }
  }
  const [chat, setChat] = useState<Offer | null>(null);

  async function choose(o: Offer) {
    setBusy(o.worker_id);
    try {
      // A job for more than one person: each pick is booked on a job of its own (the listing itself is filled last).
      const slot = team ? await rpc<string>("team_slot", { p_job: jobId, p_worker: o.worker_id }) : jobId;
      if (feeDue > 0) {
        // The booking fee is charged to the saved card now; the worker is only booked once it goes through.
        let r = await api<{ booked?: boolean; action?: string; client_secret?: string; publishable_key?: string }>("choose_worker", { job_id: slot, worker_id: o.worker_id });
        if (r.action === "authenticate" && r.client_secret && r.publishable_key) {
          const stripe = await stripeFor(r.publishable_key);
          const res = await stripe?.handleNextAction({ clientSecret: r.client_secret });
          if (!res || res.error) throw new Error(res?.error?.message ?? "Your bank didn't approve the payment. Try another card.");
          r = await api("choose_worker", { job_id: slot, worker_id: o.worker_id });
        }
        if (!r.booked) throw new Error("The booking didn't go through. Please try again.");
      } else {
        await rpc("choose_offer", { p_job: slot, p_worker: o.worker_id });
      }
      const left = team ? team.size - team.booked.length - 1 : 0;
      toast(left > 0 ? `${o.business_name ?? o.full_name.split(" ")[0]} is booked. Pick ${left} more.` : `${o.business_name ?? o.full_name.split(" ")[0]} is booked`);
      if (left > 0) setOffers((x) => (x ?? []).filter((y) => y.worker_id !== o.worker_id));
      onChosen();
    } catch (e) {
      const msg = errText(e);
      if (/card|declined|bank/i.test(msg)) { setNeedCard(o); toast(msg, "err"); }
      else {
        toast(msg, "err");
        // Only a reply that has run out or been taken leaves the list. Any other error keeps it, so they can try again.
        if (/expired|no longer|taken|not available|isn't available|withdrawn|gone/i.test(msg)) setOffers((x) => (x ?? []).filter((y) => y.worker_id !== o.worker_id));
      }
    } finally { setBusy(null); }
  }
  async function ignore(o: Offer) {
    const who = o.business_name ?? o.full_name.split(" ")[0];
    if (!(await sure({ title: `Ignore ${who}?`, body: `${who} comes off your list for this job and can't reply to it again.`, yes: "Yes, ignore", no: "Keep them" }))) return;
    setOffers((x) => (x ?? []).filter((y) => y.worker_id !== o.worker_id));
    rpc("ignore_offer", { p_job: jobId, p_worker: o.worker_id }).catch(() => {
      // It didn't save: put them back and say so.
      setOffers((x) => (x ?? []).some((y) => y.worker_id === o.worker_id) ? x : [...(x ?? []), o]);
      toast(`That didn't save. ${o.business_name ?? o.full_name.split(" ")[0]} is still on your list.`, "err");
    });
  }

  if (failed && !offers) return <div className="app" style={{ background: "var(--card)" }}><StepHero title={trade ? "Quotes" : "Replies"} sub={title} onBack={() => go("/")} /><Loading failed onRetry={() => { setFailed(false); setTries((n) => n + 1); }} /></div>;
  if (!offers) return <div className="app" style={{ background: "var(--card)" }}><StepHero title={trade ? "Quotes" : "Replies"} sub={title} onBack={() => go("/")} /><Loading /></div>;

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
          // Empty state (BRAND.md 4): the mascot, one bold line, one short line. Never a grey paragraph on white.
          <Empty title="Waiting for quotes" line={`${best ? "Premium tradies" : "Tradies"} near you have your job. You'll get an alert for each quote.`} />
        )}
        {shown.length > 0 && <div className="offers seg seg-pad of-list">
          {/* With leads on, tradies who got the lead come here without a price: they'll call to arrange a visit, then quote (Grant, 16 Dec). */}
          <h2 className="sh">{shown.every((o) => o.price_cents == null) ? "Who's contacting you" : shown.length === 1 ? "Your quote" : "Your quotes"}</h2>
          {sortOffers(shown, sortBy, work).map((o) => {
            const all = extras[o.worker_id]?.creds ?? [];
            const creds = all.filter((c) => c !== "Insured");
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
                        : null}
                    </span>
                    {o.top_worker && <TopBadge cat={o.top_worker} trade />}
                    <span className="row" style={{ gap: "2px 12px", flexWrap: "wrap" }}>
                      {creds.map((c) => <span key={c} className="badge-ver">{Icon.shieldTick("var(--emerald)")}{c === "Driver licence" ? "Licensed driver" : c}</span>)}
                      {all.includes("Insured") && <span className="badge-ver">{Icon.shieldTick("var(--emerald)")}Insured</span>}
                    </span>
                    <span className="m">{o.business_name ? `${o.full_name}, ` : ""}{rec || (o.is_new ? "New to Mahi Man" : `${o.jobs_done} job${o.jobs_done === 1 ? "" : "s"} done`)}{work[o.worker_id]?.established ? `, in business since ${work[o.worker_id]!.established}` : ""}</span>
                    {o.included && <span className="m">{o.included}</span>}
                    {o.can_come_at && <span className="m em">Can come {dayTime(o.can_come_at)}</span>}
                    {o.price_cents == null && <span className="m em">Will contact you to arrange a visit or check the details, then give you an accurate quote</span>}
                  </span>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <button className="btn stone" style={{ flex: 1 }} onClick={() => setChat(o)} disabled={!!busy}>{Icon.msg("var(--ink)")} Message</button>
                  {o.price_cents != null && <button className="btn primary" style={{ flex: 1 }} onClick={() => choose(o)} disabled={!!busy}>{busy === o.worker_id ? "Booking…" : "Select"}</button>}
                </div>
              </div>
            );
          })}
        </div>}
        <Note icon="lock">You pay the business directly when the job is done. When you select one, we tell the others straight away.</Note>
        <div style={{ flex: 1 }} />
        <div className="ps-foot" style={{ paddingTop: 16 }}>
          <div className="ps-btns">
            <button className="btn stone" onClick={onEdit}>{Icon.doc("currentColor")}Edit job</button>
            <button className="btn stone" onClick={onTime}>{Icon.cal("currentColor")}Change time</button>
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
      <PostedView jobId={jobId} title={title} price={price} when={asap ? "as soon as possible" : startAt ? dayTime(startAt) : ""} onCancel={onCancel} onEdit={onEdit} onTime={onTime} />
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
            <button className={trade ? "btn primary" : "btn stone"} disabled={rescueBusy} onClick={onTime}>{Icon.clock("currentColor", 20)}{trade ? "Choose a later day" : "Later day"}</button>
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
            <button className="btn stone" onClick={onEdit}>{Icon.doc("currentColor")}Edit job</button>
            <button className="btn stone" onClick={shareJob}>{Icon.share("currentColor")}Share</button>
            <button className="btn out" onClick={onCancel}>{Icon.cancel("currentColor")}Cancel</button>
            <button className="btn primary" onClick={() => go("/", true)}>{Icon.home("currentColor")}Home</button>
          </div>
        </div>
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
        </div>
        {shown.length ? (
          <>
            {status && <div className="av-st">{status}</div>}
            <h1 className="wj-title">{title}</h1>
            <JobLeg from={["Posted", new Date(searchingAt).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase()]} to={team ? ["Picked", `${team.booked.length} of ${team.size}`] : [trade ? "Quotes so far" : "Offers so far", String(picked.length)]} />
            {!trade && shown.length > 1 && <div className="av-line jleg-tools"><button className="av-sort" onClick={() => setPickSort(true)}>{Icon.filter("#fff")}Filter{gender !== "any" && <i className="av-dot" />}</button></div>}
          </>
        ) : (
          <>
            <h1 className="wj-title">{title}</h1>
            <JobLeg from={["Posted", new Date(searchingAt).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase()]} to={[trade ? "Quotes so far" : "Offers so far", "0"]} />
            <span className="sub" style={{ marginTop: 14 }}>{widened ? "Nobody nearby is free yet, so workers further away can now see your job." : "People who are free will appear here. Then you choose one."}</span>
          </>
        )}
      </section>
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
          <span className="t15 light" style={{ flex: 1 }}>Selecting someone adds your <b className="w5">{money2(feeInvoice)}</b> booking fee. We take it from your credit first, and the rest goes on your next invoice. You get it back if the job doesn't go ahead.</span>
        </div>
      )}
      {team && (
        <div className="seg seg-pad tm-team">
          <h2 className="sh">Your team</h2>
          <div className="tm-faces">
            {Array.from({ length: team.size }, (_, k) => team.booked[k] ?? null).map((b, k) => b ? (
              <span key={b.worker_id} className="tm-face">
                <i style={avatarUrl(b.photo_path) ? { backgroundImage: `url(${avatarUrl(b.photo_path)})` } : undefined}>{!b.photo_path && b.full_name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</i>
                <b>{b.full_name.split(" ")[0]}</b><small>Booked</small>
              </span>
            ) : (
              <span key={`open-${k}`} className="tm-face open">
                <i>{k + 1}</i>
                <b>Still to pick</b>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="offers seg seg-pad of-list">
        <h2 className="sh">Who can come</h2>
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
            // One short line each: their record, then when and how far as two small facts. No sentences.
            const stars = o.cat_rating ?? o.rating;
            const done = jobs || o.jobs_done;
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
                  <button className="cr-main" onClick={() => setProfile(o.worker_id)} aria-label={`${first}'s profile and work`}>
                    <span className="cr-f" style={photo ? { backgroundImage: `url(${photo})` } : undefined}>{!photo && o.full_name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</span>
                    <span className="cr-t">
                      <b>{cardName(o.full_name)}{o.id_verified && <VerifiedTick s={20} />}</b>
                      {o.top_worker && <TopBadge cat={o.top_worker} />}
                      <span className="cr-see">View profile{Icon.chevron("var(--emerald)")}</span>
                    </span>
                    {!trade && o.price_cents != null && <span className="cr-price"><b>{money(o.price_cents)}</b><small>{o.price_unit === "hour" ? "an hour" : "for the job"}</small></span>}
                  </button>
                </div>
                {/* Three facts, each a value with its label: rating, jobs done, when they arrive. */}
                <div className="cr-figs">
                  <span><b>{stars != null && done > 0 ? <><i>★</i>{stars.toFixed(1)}</> : "New"}</b><small>Rating</small></span>
                  <span><b>{done}</b><small>{done === 1 ? "Job" : "Jobs"}</small></span>
                  <span><b>{at}</b><small>Arrives</small></span>
                </div>
                <div className="cr-btns">
                  <button className="btn stone small" onClick={() => ignore(o)} disabled={!!busy}>Ignore</button>
                  <button className="btn primary small" onClick={() => choose(o)} disabled={!!busy}>{busy === o.worker_id ? "Booking…" : "Select"}</button>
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
                  <span className="n"><span>{cardName(o.full_name)}</span>{o.id_verified && <VerifiedTick s={22} />}</span>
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
              {!trade && o.price_cents != null && <div className="ox-eta ox-price">Their price <b>{money(o.price_cents)}</b> {o.price_unit === "hour" ? "an hour" : "for the job"}</div>}
              <div className="ox-btns">
                <button className="btn stone" onClick={() => ignore(o)} disabled={!!busy}>Ignore</button>
                <button className="btn primary" onClick={() => choose(o)} disabled={!!busy}>{busy === o.worker_id ? "Booking…" : "Select"}</button>
              </div>
              <button className="arrow-link ox-see" onClick={() => setProfile(o.worker_id)}>See all of {first}'s work {Icon.arrow("currentColor")}</button>
            </section>
          );
        })}
      </div>

      <div className="cp-note">
        {Icon.msg("var(--muted)")}
        <span>You can message the person you choose. We tell everyone else that the job is taken.</span>
      </div>
      <div style={{ flex: 1 }} />
      <div className="ps-foot" style={{ paddingTop: 16 }}>
        <div className="ps-btns">
          <button className="btn stone" onClick={onEdit}>{Icon.doc("currentColor")}Edit job</button>
          <button className="btn stone" onClick={onTime}>{Icon.cal("currentColor")}Change time</button>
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

type SortKey = "best" | "cheap" | "rate" | "jobs" | "soon";
type GenderKey = "any" | "woman" | "man";
const SORTS: { id: SortKey; label: string }[] = [
  { id: "best", label: "Recommended" },
  { id: "cheap", label: "Cheapest" },
  { id: "rate", label: "Highest rated" },
  { id: "jobs", label: "Most jobs" },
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
  const by2 = (a: T, b: T) => (by === "soon" ? eta(a) - eta(b) : by === "cheap" ? cost(a) - cost(b) || byRate(a, b) : by === "jobs" ? jobs(b) - jobs(a) || byRate(a, b) : byRate(a, b)) || eta(a) - eta(b);
  return [...list].sort(by2);
}
