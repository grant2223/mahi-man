import { cardName, priceWords, rateLine } from "../lib/format";
import { PhotoLink } from "../ui/PhotoView";
import { Sym } from "../ui/Sym";
import { AfterJobOffer } from "../ui/LocalOffers";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, avatarUrl, isDirectPay, payWay, rpc, sb, type Job, type JobType, type PersonCard, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { useRules } from "../lib/rules";
import { go } from "../lib/router";
import { useUnreadFor } from "../lib/unread";
import { Capacitor } from "@capacitor/core";
// In the app, Home is the app's home. In a browser (a business opening its job from the console) it is the console.
const HOME = Capacitor.isNativePlatform() ? "/" : "/console";
import { elapsed, firstName, initials, money, money2 } from "../lib/format";
import { Icon, InfoButton, Loading, Logo, Screen, SearchPicker, Tile, sure, useNow, useToast } from "../ui/kit";
import { JobLine, postedAgo, useJobLook } from "./Posted";
import { ReportScreen as ReportUser } from "../ui/Report";
import { ChatScreen } from "../ui/Chat";
import { PayScreen } from "./Pay";
import { OffersView } from "./Offers";
import { ChangeTime, EditJob } from "./Book";
import { LiveMap, useTrip } from "../ui/LiveMap";
import { Stops, textLink, trackUrl, useDelivery } from "../ui/Delivery";
import { AlertsAsk } from "../ui/AlertsAsk";
import { alertsState, askedFor } from "../lib/push";
import { FeePayScreen, useOwed, type OwedFee } from "./Fees";
import { GiftPaidSection, JobFeeSection, useJobFee } from "../ui/Payments";
import { ActionBar, DisputeView, DoneHero, JobLeg, Note, PriceRows, ProblemScreen, ReviewView, reviewSkipped, showPayid } from "../ui/Completion";

interface PayDetails { payid: string | null; bsb: string | null; account_number: string | null; account_name: string }

interface Extra { id: string; amount_cents: number; reason: string; status: string }

const clock = (d: string) => new Date(d).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();

export function Track({ id }: { id: string }) {
  const { session, profile } = useSession();
  const [verifyHours, setVerifyHours] = useState<number | null>(null);
  useEffect(() => { sb.from("settings").select("value").eq("key", "verify_within_hours").maybeSingle().then(({ data }) => data && setVerifyHours(Number(data.value))); }, []);
  const toast = useToast();
  const now = useNow(1000);
  const [job, setJob] = useState<Job | null>(null);
  const [jt, setJt] = useState<JobType | null>(null);
  // A job for more than one person: everyone booked on it so far (each on a job of their own).
  const [mates, setMates] = useState<{ worker_id: string; full_name: string; photo_path: string | null; job_id: string }[]>([]);
  const [suburb, setSuburb] = useState("");
  const [region, setRegion] = useState("Australia");
  const [nearPt, setNearPt] = useState<{ lat: number; lng: number } | null>(null);
  const [askAlerts, setAskAlerts] = useState(false);
  const searching = job?.status === "searching";
  useEffect(() => {
    if (!searching || askedFor("post")) return;
    alertsState().then((s) => { if (s === "prompt") setAskAlerts(true); }).catch(() => {});
  }, [searching]);
  const [worker, setWorker] = useState<PersonCard | null>(null);
  const [biz, setBiz] = useState("");
  const [photos, setPhotos] = useState<{ kind: string; url: string }[]>([]);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [screen, setScreen] = useState<null | "chat" | "report" | "cancel" | "edit" | "time" | "pay" | "reportUser" | "help" | { extra: Extra }>(null);
  const unreadMsgs = useUnreadFor(id, screen);
  const look = useJobLook(id);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState<boolean | null>(null);
  const [pay, setPay] = useState<PayDetails | null>(null);
  const payid = pay?.payid ?? null;
  const bank = !payid && pay?.bsb && pay?.account_number ? pay : null;
  const [later, setLater] = useState(false);
  // A disputed or refunded job shows its dispute. Where there is no dispute record (or it can't load), a plain page says where it's up to.
  const [hasDispute, setHasDispute] = useState<boolean | null>(null);
  const disputeOpen = job?.status === "disputed" || job?.status === "refunded";
  useEffect(() => {
    if (!disputeOpen) return;
    rpc<unknown[]>("my_dispute", { p_job: id }).then((r) => setHasDispute(Array.isArray(r) && r.length > 0)).catch(() => setHasDispute(false));
  }, [id, disputeOpen, job?.status]);
  const dlJob = !!job?.drop_address;
  const trip = useTrip(id, job?.status === "accepted" || (dlJob && job?.status === "in_progress"));
  const dl = useDelivery(job ?? { id, status: "" });
  const [route, setRoute] = useState<{ minutes: number; km: number } | null>(null);
  const [mapOn, setMapOn] = useState(false);
  // What cancelling would cost right now, and whether the worker is late or has changed their time.
  const [terms, setTerms] = useState<CancelTerms | null>(null);
  const accepted = job?.status === "accepted";
  useEffect(() => {
    if (!accepted) { setTerms(null); return; }
    const get = () => rpc<CancelTerms>("cancel_preview", { p_job: id }).then(setTerms).catch(() => {});
    get();
    const t = window.setInterval(get, 30000);
    return () => window.clearInterval(t);
  }, [id, accepted, job?.eta_at, job?.on_way_at, job?.eta_changed_at, job?.eta_ok_at, job?.arrived_at]);
  const { owed, reload: reloadOwed } = useOwed(job?.status === "cancelled");
  const owedHere = owed.find((f) => f.job_id === id) ?? null;
  const [paying, setPaying] = useState(false);
  const rules = useRules();
  // The Mahi Man booking fee on this job, once it's been billed.
  const jobFee = useJobFee(id, !!job && ["invoiced", "paid"].includes(job.fee_status ?? ""));

  const load = useCallback(async () => {
    const { data } = await sb.from("jobs").select("*").eq("id", id).single();
    if (!data) return;
    const j = data as Job;
    setJob(j);
    if ((j.team_size ?? 1) > 1 || j.team_id) rpc<typeof mates>("job_team", { p_job: j.id }).then((r) => setMates(r ?? [])).catch(() => {});
    if (!jt) {
      const { data: t } = await sb.from("job_types").select("*").eq("id", j.job_type_id).single();
      setJt(t as JobType);
      const { data: s } = await sb.from("suburbs").select("name, lat, lng, areas(state, country)").eq("id", j.suburb_id).single();
      setSuburb(s?.name ?? "");
      if (s?.lat != null && s?.lng != null) setNearPt({ lat: Number(s.lat), lng: Number(s.lng) });
      const a = s?.areas as unknown as { state: string; country: string } | null;
      setRegion(a ? `${a.state}, ${a.country === "NZ" ? "New Zealand" : "Australia"}` : "Australia");
    }
    if (j.worker_id) {
      const card = await rpc<PersonCard[]>("person_card", { p_person: j.worker_id });
      setWorker(card[0] ?? null);
      // Trade jobs show the business the customer chose from the quotes, not only the person.
      if (j.trade) rpc<string | null>("trade_business_name", { p_job: id }).then((b) => setBiz(b || "")).catch(() => {});
    }
    const { data: ph } = await sb.from("job_photos").select("kind,path").eq("job_id", id).order("created_at");
    const signed = await Promise.all((ph ?? []).map(async (p) => ({ kind: p.kind, url: (await sb.storage.from("job-photos").createSignedUrl(p.path, 3600)).data?.signedUrl ?? "" })));
    setPhotos(signed);
    const { data: ex } = await sb.from("extra_requests").select("id,amount_cents,reason,status").eq("job_id", id).order("created_at");
    setExtras((ex ?? []) as Extra[]);
    if (["finished", "disputed", "confirmed"].includes(j.status) && j.worker_id) {
      rpc<PayDetails[]>("job_pay_details", { p_job: id }).then((r) => setPay(r?.[0] ?? null)).catch(() => {});
    }
    if (j.status === "confirmed") {
      const { data: me } = await sb.auth.getUser();
      const { data: rv } = await sb.from("reviews").select("job_id").eq("job_id", id).eq("from_id", me.user?.id ?? "").maybeSingle();
      setReviewed(!!rv);
    }
  }, [id, jt]);

  useEffect(() => {
    load();
    const ch = sb.channel(`job-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `id=eq.${id}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "extra_requests", filter: `job_id=eq.${id}` }, () => load())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "job_photos", filter: `job_id=eq.${id}` }, () => load())
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [id, load]);

  if (!job || !jt || !session) return <div className="app"><section className="hero short"><button className="brand" onClick={() => go(HOME)}><Logo /> Mahi Man</button></section><Loading /></div>;

  const eta = job.eta_at;
  const jobName = job.title || jt.name;
  const direct = isDirectPay(job);
  const wName = biz || (worker ? firstName(worker.full_name) : "Your worker");
  const pendingExtra = extras.find((e) => e.status === "pending");
  // What the job costs. On direct-pay jobs the booking fee was charged separately when the worker was chosen.
  const total = job.price_cents + job.extra_cents + (direct ? 0 : job.fee_cents);

  async function confirm() {
    setBusy(true);
    try { await api("confirm_job", { job_id: id }); toast(direct ? "The job is confirmed. Thanks for using Mahi Man." : "Payment released. Thanks for using Mahi Man."); await load(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }

  const approved = extras.filter((e) => e.status === "approved");
  const overlays = (
    <>
      {screen === "report" && <ProblemScreen job={job} jobName={jobName} otherName={wName} isWorker={false} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); }} />}
      {screen === "chat" && <ChatScreen jobId={id} me={session.user.id} otherName={biz || (worker?.full_name ?? wName)} otherPhoto={worker?.photo_path} sub={jobName} onBack={() => setScreen(null)} />}
      {screen === "help" && <JobHelp job={job} wName={job.worker_id ? wName : null} onBack={() => setScreen(null)}
        onPick={(k) => { if (k === "support") { setScreen(null); go("/support"); } else setScreen(k); }} />}
      {screen === "reportUser" && job.worker_id && <ReportUser name={wName} userId={job.worker_id} jobId={id} onBack={() => setScreen(null)} onDone={() => setScreen(null)} />}
    </>
  );

  if (job.status === "searching") {
    return (
      <>
        <OffersView best={job.priority === "best"} jobId={id} title={jobName} price={priceWords(job)} priceCents={job.price_cents} feeDue={job.fee_status === "due" ? job.fee_cents : 0} feeInvoice={job.fee_status === "invoice" ? job.fee_cents : 0} asap={job.asap} startAt={job.start_at}
          searchingAt={job.searching_at ?? job.created_at} onBoosted={load} onChosen={load} onCancel={() => setScreen("cancel")} onEdit={() => setScreen("edit")} onTime={() => setScreen("time")}
          trade={!!job.trade} cap={job.quote_cap ?? 5} closesAt={job.closes_at ?? null} decideBy={job.decide_by ?? null} widenedAt={job.widened_at ?? null}
          team={(job.team_size ?? 1) > 1 && !job.team_id ? { size: job.team_size!, booked: mates } : undefined} />
        {screen === "cancel" && <CancelScreen job={job} title={jobName} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); }} />}
        {screen === "edit" && <EditJob job={job} onBack={() => setScreen(null)} onSaved={() => { setScreen(null); load(); }} />}
        {screen === "time" && <ChangeTime jobId={id} startAt={job.start_at} asap={job.asap} onClose={() => setScreen(null)} onSaved={() => { setScreen(null); load(); }} />}
        {askAlerts && <AlertsAsk role="post" onDone={() => setAskAlerts(false)} />}
      </>
    );
  }

  if (job.status === "disputed" || job.status === "refunded") {
    if (hasDispute === null) return <div className="app"><section className="hero short"><button className="brand" onClick={() => go(HOME)}><Logo /> Mahi Man</button></section><Loading /></div>;
    if (hasDispute) return <>{<DisputeView job={job} jobName={jobName} otherName={wName} isWorker={false} onChanged={load} />}{overlays}</>;
    const refunded = job.status === "refunded";
    return (
      <div className="app ps cx" style={{ background: "var(--card)" }}>
        <section className="hero ps-hero">
          <div className="hero-top"><button className="brand" onClick={() => go(HOME)}><Logo /> Mahi Man</button><HelpButton onClick={() => setScreen("help")} /></div>
          <h1 className="ps-h">{refunded ? "Job refunded." : "Problem reported."}</h1>
          <JobLine photo={look.photo} title={jobName} parts={[priceWords(job), suburb]} />
        </section>
        <div className="seg seg-pad">
          <h2 className="sh">{refunded ? "What happened" : "What happens next"}</h2>
          <span className="t16 light" style={{ lineHeight: 1.5 }}>{refunded
            ? "This job was closed and refunded. If you have a question about it, tap Help and talk to us."
            : `We're looking into this job with you and ${wName}. We'll send you an alert when it's decided. If you want to add anything, tap Help and talk to us.`}</span>
        </div>
        <div style={{ flex: 1 }} />
        <div className="ps-foot">
          <div className="ps-btns one">
            <button className="btn primary" onClick={() => go(HOME, true)}>{Icon.home("currentColor")}Home</button>
          </div>
        </div>
        {overlays}
      </div>
    );
  }

  if (job.status === "confirmed" && reviewed === false && !later && !reviewSkipped(id)) {
    return <ReviewView jobId={id} jobName={jobName} done={direct ? "Done" : "Paid and done"} person={worker} other={wName} isWorker={false}
      about={`Tell others about ${wName}`} onDone={() => { setLater(true); load(); }}
      leg={{ from: [`${wName} got it`, clock(job.worker_received_at ?? job.confirmed_at ?? job.finished_at!)], to: ["Next", `Review ${wName}`] }} />;
  }

  if (job.status === "finished" && direct) {
    const paid = !!job.customer_paid_at;
    const before = photos.filter((p) => p.kind === "before");
    const after = photos.filter((p) => p.kind === "after");
    const owed = job.price_cents + approved.reduce((a, e) => a + e.amount_cents, 0);
    // A Mahi Man gift card pays the worker first; the customer pays any rest directly.
    const gift = Math.min(job.gift_cents ?? 0, owed);
    const rest = owed - gift;
    const giftAll = gift > 0 && rest === 0;
    return (
      <div className="app">
        <DoneHero jobName={jobName} step={3} leg={paid
          ? { from: ["You paid", clock(job.customer_paid_at!)], to: ["Next", `${wName} confirms`] }
          : { from: ["Job done", clock(job.finished_at ?? job.started_at!)], to: giftAll ? ["To pay", "Nothing"] : [`Pay ${wName}`, money(rest)] }} />
        {(job.included?.length ?? 0) > 0 && (
          <div className="seg seg-pad" style={{ gap: 8 }}>
            <h2 className="sh">What {wName} did</h2>
            <div className="ticks">{job.included!.map((x) => (
              <span key={x} style={{ fontSize: 15 }}>{(job.done_items ?? []).includes(x) ? Icon.tick("var(--emerald)", 20) : Icon.cross("var(--faint)")}{x}</span>
            ))}</div>
          </div>
        )}
        {(before.length > 0 || after.length > 0) && (
          <div className="seg seg-pad" style={{ gap: 10 }}>
            <h2 className="sh">Before and after</h2>
            {[["Before", before], ["After", after]].map(([k, list]) => (list as typeof photos).length > 0 && (
              <div key={k as string} className="stack" style={{ gap: 6 }}>
                <span className="t14 light muted">{k as string}</span>
                <div className="cp-photos">{(list as typeof photos).map((p) => <PhotoLink key={p.url} url={p.url}><img src={p.url} alt={`${k} photo`} /></PhotoLink>)}</div>
              </div>
            ))}
          </div>
        )}
        {/* The price is already in the header; the breakdown only when there's more than the job price. */}
        {(approved.length > 0 || gift > 0) && <PriceRows jobName={jobName} priceCents={job.price_cents} extras={approved} totalLabel={gift > 0 ? "Job price" : `Pay ${wName}`} rate={rateLine(job)} />}
        {gift > 0 && <GiftPaidSection worker={wName} gift={gift} rest={rest} fee={jobFee} />}
        {!giftAll && job.pay_method !== "cash" && <div className="seg seg-pad">
          <h2 className="sh">How to pay {wName}</h2>
          <div className="cp-payid">
          {Icon.card("var(--emerald)")}
          <span className="stack" style={{ flex: 1, gap: 2, minWidth: 0 }}>
            <span className="k">{bank ? `${wName}'s bank account` : `${wName}'s PayID`}</span>
            {bank
              ? <><span className="v">BSB {bank.bsb!.slice(0, 3)}-{bank.bsb!.slice(3)}</span><span className="v">Acc {bank.account_number}</span></>
              : <span className="v">{payid ? showPayid(payid) : `Ask ${wName} for it in Messages`}</span>}
            {bank && <span className="t14 light muted">{bank.account_name}</span>}
          </span>
          {payid || bank
            ? <button className="btn stone small" onClick={() => { const t = payid ?? `BSB ${bank!.bsb} Account ${bank!.account_number} ${bank!.account_name}`; navigator.clipboard?.writeText(t).then(() => toast("Copied"), () => toast(t)); }}>Copy</button>
            : <button className="btn stone small" onClick={() => setScreen("chat")}>Message{unreadMsgs > 0 && <b className="msg-n">{unreadMsgs}</b>}</button>}
          </div>
        </div>}
        {jobFee && !(gift > 0 && jobFee.from_balance_cents >= jobFee.amount_cents) && <JobFeeSection fee={jobFee} />}
        <AfterJobOffer jobId={id} />
        {giftAll ? <Note icon="lock">{`You have nothing to pay. We pay ${wName} on the Friday after you tell us the job is done. If you don't tell us, the job closes as done after 2 days. If you're not happy, report the problem first.`}</Note>
        : <Note icon="clock">{paid
          ? `Once ${wName} confirms they got it, you can both leave a review. If they don't answer within 24 hours, the job closes as paid.`
          : "Not happy? Tell us before you pay."}</Note>}
        <ActionBar>
          {giftAll ? (
            <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={async () => {
              setBusy(true);
              try { await api("confirm_job", { job_id: id }); toast(`Thanks. We pay ${wName} on the Friday after you tell us the job is done.`); await load(); }
              catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
            }}>{busy ? "Saving…" : "It's done"}</button>
          ) : !paid && (
            <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={async () => {
              setBusy(true);
              try { await rpc("customer_mark_paid", { p_job: id }); toast(`We've told ${wName} you paid.`); await load(); }
              catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
            }}>{busy ? "Saving…" : wName.length > 10 ? "I've paid" : `I've paid ${wName}`}</button>
          )}
          <button className="done-link" onClick={() => setScreen("report")}>Something's wrong</button>
        </ActionBar>
        {overlays}
      </div>
    );
  }

  if (job.status === "cancelled") {
    const reason = job.cancel_reason && !/^Not given/.test(job.cancel_reason) ? job.cancel_reason : null;
    const expired = job.cancelled_by === "expired";
    const by = job.cancelled_by === "worker" ? wName : job.cancelled_by === "admin" ? "Mahi Man" : "You";
    return (
      <div className="app ps cx" style={{ background: "var(--card)" }}>
        <section className="hero ps-hero ce-hero">
          <div className="hero-top"><button className="brand" onClick={() => go(HOME)}><Logo /> Mahi Man</button><HelpButton onClick={() => setScreen("help")} /></div>
          <h1 className="ps-h">{expired ? "Nobody took it." : "Job cancelled."}</h1>
          <JobLine photo={look.photo} title={jobName} parts={[priceWords(job), suburb, job.asap ? "as soon as possible" : longWhen(job.start_at)]} />
        </section>
        <CancelFigs charged={job.cancel_fee_cents ?? 0} at={job.cancelled_at ?? job.created_at} by={expired ? null : by !== "You" ? by : null} />
        {!expired && <CancelReason reason={reason} />}
        <p className="ce-next">{Icon.bell("var(--emerald)")}<span>{expired ? <><b>Closed after 48 hours</b>Post it again any time and we'll ask again.</> : job.cancelled_by === "worker" ? <><b>{wName} cancelled</b>You can post it again and someone else can take it.</> : job.worker_id ? <><b>We've told {wName}</b>They won't come to the job.</> : <><b>Nobody will turn up</b>Everyone who saw this job was told it's off.</>}</span></p>
        {owedHere && (
          <div className="seg seg-pad">
            <h2 className="sh">To pay</h2>
            <div className="row between" style={{ gap: 12, paddingBottom: 6 }}>
            <span className="stack" style={{ gap: 2 }}>
              <span className="t17 w5">Pay {owedHere.to} {money(owedHere.amount_cents)}</span>
              <span className="small light muted">Pay this cancellation fee before you post your next job.</span>
            </span>
            <button className="btn primary small" onClick={() => setPaying(true)}>Pay</button>
            </div>
          </div>
        )}
        <div style={{ flex: 1 }} />
        <div className="ps-foot">
          <div className="ps-btns">
            <button className="btn stone" onClick={() => { try { sessionStorage.setItem("mm-again", job.id); } catch { /* private mode */ } go(HOME, true); }}>{Icon.repeat("currentColor", 22)}Post again</button>
            <button className="btn primary" onClick={() => go(HOME, true)}>{Icon.home("currentColor")}Home</button>
          </div>
        </div>
        {overlays}
        {paying && owedHere && <FeePayScreen fee={owedHere} onBack={() => setPaying(false)} onPaid={() => { setPaying(false); reloadOwed(); }} />}
      </div>
    );
  }

  let label = "", big = "", bigUnit = "", sub = "";
  // Live trips: separate facts, each its own label and value, side by side (never one run-on line, never a giant number).
  let facts: [string, string][] = [];
  // The lime job card (29 Dec, approved): what's done on the left, what's next on the right.
  let leg: { from: [string, string]; to: [string, string] } | null = null;
  const clockAt = (iso: string) => new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();
  switch (job.status) {
    case "awaiting_payment": label = "Not booked yet"; big = money(total); sub = "Hold the payment to send your job to workers."; break;
    case "accepted": {
      const mins = eta ? Math.max(0, Math.round((new Date(eta).getTime() - now) / 60000)) : 0;
      if (trip) {
        // Live: worker tapped "I'm on my way". ETA from the driving route when the map is on, otherwise their estimate.
        const m = route?.minutes ?? mins;
        label = dl.on ? `${wName} is on the way to pick up` : `${wName} is on the way`;
        facts = [["Arrives in", m > 0 ? `${m} min` : "Any minute"], ...(route ? [["Distance", `${route.km} km`] as [string, string]] : [])];
        leg = job.arrived_at ? { from: [dl.on ? `${wName} is at the pickup` : `${wName} arrived`, clockAt(job.arrived_at)], to: ["Next", dl.on ? "Picks it up" : "Starts work"] }
          : { from: [`${wName} left`, clockAt(job.on_way_at ?? job.accepted_at!)], to: [dl.on ? "At pickup in" : "Arrives in", m > 0 ? `${m} min` : "Any minute"] };
      } else if (job.arrived_at) {
        label = `${wName} is here`;
        leg = { from: [dl.on ? `${wName} is at the pickup` : `${wName} arrived`, clockAt(job.arrived_at)], to: ["Next", dl.on ? "Picks it up" : "Starts work"] };
      } else if (job.asap) {
        label = `${wName} is booked`;
        big = new Date(eta ?? job.start_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();

      }
      else { label = `${wName} is booked for`; big = new Date(job.start_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }); sub = `${new Date(job.start_at).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}. You'll see ${wName} on a map once they leave.`; }
      if (!trip && !job.arrived_at) leg = job.on_way_at ? { from: [`${wName} left`, clockAt(job.on_way_at)], to: [dl.on ? "At pickup" : "Arrives", clockAt(eta ?? job.start_at)] } : { from: [`Booked ${wName}`, clockAt(job.accepted_at ?? job.created_at)], to: job.asap ? ["Arrives", clockAt(eta ?? job.start_at)] : ["Starts", `${new Date(job.start_at).toLocaleDateString("en-AU", { weekday: "short" })} ${clockAt(job.start_at)}`] };
      break;
    }
    case "in_progress": if (dl.on) {
      const m = route?.minutes;
      label = dl.dropEnd ? `${wName} is taking it to ${firstName(dl.dropEnd.name)}` : `${wName} is bringing it to you`;
      facts = [["Arrives in", trip && m != null && m > 0 ? `${m} min` : trip ? "Any minute" : "On the way"],
        ...(trip && route ? [["Distance", `${route.km} km`] as [string, string]] : []),
        ["Picked up", clockAt(job.picked_up_at ?? job.started_at!)]];
      leg = { from: ["Picked up", clockAt(job.picked_up_at ?? job.started_at!)], to: ["Arrives in", trip && m != null && m > 0 ? `${m} min` : trip ? "Any minute" : "Soon"] };
      break;
    }
      leg = { from: ["Started", clockAt(job.started_at!)], to: ["Next", `${wName} finishes`] };
      label = `${wName} is working`; big = elapsed(job.started_at!, now); sub = Number(jt.max_hours) > 0 ? `Up to ${Number(jt.max_hours)} hour${Number(jt.max_hours) === 1 ? "" : "s"}` : ""; break;
    case "finished": label = "Job done"; big = money(total); sub = direct ? `Check the photos and pay ${wName} directly. Then confirm the job is done.` : "Check the photos, then confirm the job to release the payment."; break;
    case "confirmed": label = direct ? "Done" : "Paid and done"; big = money(total); sub = "Thanks for using Mahi Man";
      leg = { from: [direct ? `${wName} got paid` : "Paid", clockAt(job.worker_received_at ?? job.confirmed_at ?? job.finished_at!)], to: ["Job", "All done"] }; break;
  }

  // The deadline to verify: the hours set in Admin from when they signed up.
  // A deadline that has already passed is never shown.
  const verifyAt = profile && verifyHours != null ? new Date(profile.created_at).getTime() + verifyHours * 3600000 : null;
  const verifyBy = verifyAt != null && verifyAt > Date.now() ? new Date(verifyAt)
    .toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  return (
    <div className="app">
      <section className="hero short">
        <div className="hero-top">
          <button className="brand" onClick={() => go(HOME)}><Logo /> Mahi Man</button>
          <HelpButton onClick={() => setScreen("help")} />
        </div>
        {leg ? <><h1 className="wj-title">{jobName}</h1><JobLeg from={leg.from} to={leg.to} /></> : <>
        <span className="label">{label}</span>
        {facts.length > 0
          ? <div className="wj-figs trk-figs" style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>{facts.map(([k, v]) => <span key={k}><small>{k}</small><b>{v}</b></span>)}</div>
          : big && <span className="trk-big">{big}{bigUnit ? ` ${bigUnit}` : ""}</span>}
        {sub && <span className="sub">{sub}</span>}
        </>}
      </section>
      {trip && (job.status === "accepted" || (dl.on && job.status === "in_progress")) && <LiveMap key={job.status} loc={trip} address={dl.on && job.status === "in_progress" ? `${job.drop_address}, ${dl.dropSuburb}, ${region}` : `${job.address}, ${suburb}, ${region}`} near={nearPt} initials={initials(worker?.full_name ?? wName)} onRoute={setRoute} onShown={setMapOn} />}

      {/* The job, one section per block: who's doing it, any change to the time, the fee, extras, photos, then what's next. */}
      <div className="ticket tk-segs" style={trip && mapOn && (job.status === "accepted" || (dl.on && job.status === "in_progress")) ? { marginTop: 12 } : undefined}>
        {dl.on && (
          <div className="seg seg-pad">
            <h2 className="sh">The trip</h2>
            <Stops pickup={`${job.address}, ${suburb}`} drop={`${job.drop_address}, ${dl.dropSuburb}`} pickedUpAt={job.picked_up_at} deliveredAt={job.delivered_at}
              stage={job.status === "in_progress" ? "drop" : ["finished", "confirmed"].includes(job.status) ? "done" : "pickup"} me="You" pickupEnd={dl.pickupEnd} dropEnd={dl.dropEnd} />
            {["searching", "accepted", "in_progress"].includes(job.status) && [dl.pickupEnd, dl.dropEnd].filter((e) => e && !(e.stop === "pickup" && job.picked_up_at)).map((e) => (
              <a key={e!.stop} className="btn stone block dl-share" href={textLink(e!, worker ? firstName(worker.full_name) : "", firstName(profile?.full_name ?? "") || "Someone")}>{Icon.share()} Text {firstName(e!.name)} the live map</a>
            ))}
            {["searching", "accepted", "in_progress"].includes(job.status) && [dl.pickupEnd, dl.dropEnd].some(Boolean) && <button className="dl-copy" onClick={async () => {
              const e = (job.picked_up_at ? dl.dropEnd : dl.pickupEnd) ?? dl.dropEnd ?? dl.pickupEnd;
              try { await navigator.clipboard.writeText(trackUrl(e!.link_key)); toast("Link copied"); } catch { toast(trackUrl(e!.link_key)); }
            }}>Copy the link instead</button>}
          </div>
        )}
        {worker ? (
          <div className="seg seg-pad">
            <h2 className="sh">{biz ? "Your business" : "Your worker"}</h2>
            <div className="row tk-who">
              <Tile name={biz || worker.full_name} photo={worker.photo_path} />
              <span className="stack" style={{ gap: 3, flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 19, fontWeight: 600 }}>{biz || cardName(worker.full_name)}</span>
                {biz && <span className="small light muted">{cardName(worker.full_name)}</span>}
                {worker.id_verified ? <span className="badge-ver">{Icon.shieldTick("var(--emerald)")}ID verified</span> : <span className="badge-unver">ID not verified</span>}
                <span className="small light muted">{[worker.turns_up != null ? `Turns up ${worker.turns_up}% of the time` : "", worker.reviewed ? `recommended by ${worker.recommended} of ${worker.reviewed}` : "", `${worker.jobs_done} job${worker.jobs_done === 1 ? "" : "s"} done`].filter(Boolean).join(", ").replace(/^r/, "R")}</span>
              </span>
            </div>
            {["accepted", "in_progress", "finished", "disputed"].includes(job.status) && (
              <button className="btn stone block tk-msg" onClick={() => setScreen("chat")}>{Icon.msg()} Message {wName}{unreadMsgs > 0 && <b className="msg-n">{unreadMsgs}</b>}</button>
            )}
          </div>
        ) : (
          <div className="seg seg-pad">
            <h2 className="sh">Your job</h2>
            <span className="t17 w5">{jobName}</span>
            <span className="t15 light muted" style={{ paddingBottom: 10 }}>{[job.address, suburb].filter(Boolean).join(", ")}</span>
          </div>
        )}
        {worker && mates.filter((m) => m.worker_id !== job.worker_id).length > 0 && (
          <div className="seg seg-pad tm-team">
            <h2 className="sh">The rest of your team</h2>
            <div className="tm-faces">
              {mates.filter((m) => m.worker_id !== job.worker_id).map((m) => (
                <button key={m.worker_id} className="tm-face" onClick={() => go(`/job/${m.job_id}`)}>
                  <i style={avatarUrl(m.photo_path) ? { backgroundImage: `url(${avatarUrl(m.photo_path)})` } : undefined}>{!m.photo_path && initials(m.full_name)}</i>
                  <b>{firstName(m.full_name)}</b>
                </button>
              ))}
            </div>
          </div>
        )}

        {worker && job.status === "accepted" && terms && ["new_time", "late", "no_show"].includes(terms.kind) && (
          <div className="seg seg-pad" style={{ gap: 10 }}>
            <h2 className="sh">{terms.kind === "new_time" ? `${wName} is running late` : terms.kind === "late" ? `${wName} is ${mins(terms.minutes_late)} late` : `${wName} hasn't set off`}</h2>
            <span className="t15 light muted" style={{ lineHeight: 1.45 }}>
              {terms.kind === "new_time" ? `New arrival time: ${hm(terms.eta_at)}${terms.eta_reason ? ` (${terms.eta_reason})` : ""}. Accept the new time, or cancel for free.`
                : terms.kind === "late" ? "You can keep waiting, or cancel for free."
                : `${wName} said they would arrive at ${hm(terms.eta_at)}. You can cancel for free and get ${money(rules.fee)} credit.`}
            </span>
            <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
              <button className="btn stone small" onClick={() => setScreen("cancel")}>Cancel for free</button>
              {terms.kind === "new_time" && <button className="btn primary small" disabled={busy} onClick={async () => {
                setBusy(true);
                try { await rpc("accept_new_time", { p_job: id }); toast(`We've told ${wName} the new time suits you.`); load(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
              }}>Accept {hm(terms.eta_at)}</button>}
            </div>
          </div>
        )}

        {jobFee && job.status !== "finished" && (
          <div className="seg seg-pad" style={{ gap: 4 }}>
            <div className="row between tk-fee"><h2 className="sh">Booking fee</h2><span className="t17 w5">{money2(jobFee.amount_cents)}</span></div>
            <span className="small light muted" style={{ lineHeight: 1.45 }}>
              {jobFee.amount_cents <= jobFee.from_balance_cents ? "Paid from your credit."
                : jobFee.customer_invoices ? `${jobFee.from_balance_cents > 0 ? `${money2(jobFee.from_balance_cents)} from your credit, ${money2(jobFee.amount_cents - jobFee.from_balance_cents)} ${jobFee.customer_invoices.status === "paid" ? "paid" : "to pay"}` : jobFee.customer_invoices.status === "paid" ? "Paid" : "To pay"} on invoice ${jobFee.customer_invoices.number}. You can find it in Profile, under Money, then History.`
                : "This fee goes on your next invoice. You can find it in Profile, under Money, then History."}
            </span>
          </div>
        )}
        {(job.fee_status === "paid" || job.fee_status === "refunded") && !jobFee && (
          <div className="seg seg-pad" style={{ gap: 4 }}>
            <div className="row between tk-fee"><h2 className="sh">Booking fee</h2><span className="t17 w5">{money2(job.fee_cents)}</span></div>
            <span className="small light muted" style={{ lineHeight: 1.45 }}>
              {job.fee_status === "refunded"
                ? "Refunded to your card. The refund can take 5 to 10 days to show."
                : ["accepted", "searching"].includes(job.status)
                  ? <>Paid. We've emailed you a receipt. <InfoButton title="If the job doesn't go ahead" text={`If ${wName} cancels or doesn't turn up, you can choose someone else without paying a new booking fee.\n\nIf the job never gets done, we refund the booking fee.`} /></>
                  : "Paid. We've emailed you a receipt."}
            </span>
          </div>
        )}
        {pendingExtra && (
          <div className="seg seg-pad" style={{ gap: 10 }}>
            <h2 className="sh">{wName} is asking for {money2(pendingExtra.amount_cents)} more</h2>
            <span className="t15 light muted" style={{ lineHeight: 1.45 }}>"{pendingExtra.reason}"</span>
            <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
              <button className="btn stone small" disabled={busy} onClick={async () => {
                if (!(await sure({ title: `Say no to ${money2(pendingExtra.amount_cents)} more?`, body: `${wName} keeps the job at the price you agreed. Talk to them first if you're not sure.`, yes: "Yes, say no", no: "Go back" }))) return;
                setBusy(true);
                try { await rpc("decline_extra", { p_request: pendingExtra.id }); load(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
              }}>Decline</button>
              <button className="btn primary small" disabled={busy} onClick={async () => {
                if (!direct) return setScreen({ extra: pendingExtra });
                setBusy(true);
                try { await rpc("approve_extra_pilot", { p_request: pendingExtra.id }); toast("Approved"); load(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
              }}>Approve</button>
            </div>
          </div>
        )}

        {(job.status === "finished" || job.status === "confirmed") && photos.length > 0 && (
          <div className="seg seg-pad" style={{ gap: 12 }}>
            <h2 className="sh">Before and after</h2>
            {["before", "after"].map((k) => photos.some((p) => p.kind === k) && (
              <div key={k} className="stack" style={{ gap: 6 }}>
                <span className="t15 w5">{k === "before" ? "Before" : "After"}</span>
                <div className="photos">{photos.filter((p) => p.kind === k).map((p) => <PhotoLink key={p.url} url={p.url}><img src={p.url} alt={`${k} photo`} /></PhotoLink>)}</div>
              </div>
            ))}
          </div>
        )}

        {job.status === "finished" && (
          <div className="seg seg-pad" style={{ gap: 12 }}>
            <h2 className="sh">Check the job</h2>
            <span className="small light muted" style={{ lineHeight: 1.45 }}>{direct ? `Pay ${wName} ${money(total)} ${payWay(job)}, then confirm the job is done. If you don't confirm or report a problem, the job closes after 48 hours.` : "If you don't confirm or report a problem, the payment is released automatically 48 hours after the job is finished."}</span>
            <div className="row between">
              <button className="btn stone" onClick={() => setScreen("report")}>Something's wrong</button>
              <button className="btn primary" disabled={busy} onClick={confirm}>{busy ? "Saving…" : direct ? "Confirm it's done" : "Confirm and pay"}</button>
            </div>
          </div>
        )}

        {job.status === "awaiting_payment" && (
          <div className="row" style={{ justifyContent: "flex-end", padding: "0 16px 14px" }}>
            <button className="btn primary" onClick={() => setScreen("pay")}>Hold payment {Icon.arrow("#fff")}</button>
          </div>
        )}
      </div>

      {/* What to do next, as one block: the same icon, size and weight on every row, space between them. */}
      <section className="tk-list seg seg-pad">
        <h2 className="sh">What's next</h2>
        {canAskTime(job) && !trip && (job.asked_at_time ? (
          <button className="tk-row" disabled={busy} onClick={async () => {
            if (!(await sure({ title: "Keep the original time?", body: `We'll tell ${wName} you no longer need to move it. Your job stays at ${job.asap ? hm(job.eta_at ?? job.start_at) : longWhen(job.start_at)}.`, yes: "Yes, keep it", no: "Go back" }))) return;
            setBusy(true);
            try { await rpc("job_ask_time", { p_job: id, p_at: null }); toast(`We've told ${wName}.`); load(); } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
          }}>
            <Sym name="schedule" />
            <span className="t">
              <b>Waiting for {wName} to OK {longWhen(job.asked_at_time)}</b>
              <span>Your job stays at {job.asap ? hm(job.eta_at ?? job.start_at) : longWhen(job.start_at)} until they do.</span>
            </span>
            <em className="tk-go">Take back</em>
          </button>
        ) : (
          <button className="tk-row" onClick={() => setScreen("time")}>
            <Sym name="event_available" />
            <span className="t">
              <b>Change time</b>
              <span>Booked for {job.asap ? hm(job.eta_at ?? job.start_at) : longWhen(job.start_at)}. {wName} has to OK a new time.</span>
            </span>
            <em className="tk-go">Change</em>
          </button>
        ))}
        {["searching", "accepted", "in_progress"].includes(job.status) && (
          <div className="tk-row">
            <Sym name="payments" />
            <span className="t">
              <b>{direct ? "Pay when the job is done" : "Held, not paid yet"}</b>
              <span>{direct ? `You pay ${wName} ${payWay(job)} after the job.` : "It's paid once you confirm the job is done."}</span>
            </span>
            <em className="tk-code">{money(total)}</em>
          </div>
        )}
        {profile && profile.id_status !== "verified" && !["cancelled", "refunded", "confirmed"].includes(job.status) && (
          <button className="tk-row" onClick={() => go("/verify")}>
            <Sym name="verified_user" />
            <span className="t">
              <b>{profile.id_status === "pending" ? "Your ID is being checked" : profile.id_status === "retake" ? "Retake your ID photo" : "Verify your ID"}</b>
              <span>{profile.id_status === "pending" ? "This usually takes a few hours." : verifyBy ? `Verify by ${verifyBy}.` : "Workers choose verified customers first."}</span>
            </span>
            <em className="tk-go">{profile.id_status === "pending" ? "" : "Verify"}</em>
          </button>
        )}
      </section>

      {screen === "chat" && <ChatScreen jobId={id} me={session.user.id} otherName={biz || (worker?.full_name ?? wName)} otherPhoto={worker?.photo_path} sub={jobName} onBack={() => setScreen(null)} />}
      {screen === "pay" && <PayScreen jobId={id} amountLabel={money(total)} onBack={() => setScreen(null)} onPaid={() => { setScreen(null); load(); }} />}
      {screen && typeof screen === "object" && (
        <PayScreen requestId={screen.extra.id} title="Approve the extra cost" amountLabel={money2(screen.extra.amount_cents)} onBack={() => setScreen(null)}
          onPaid={() => { setScreen(null); toast("Approved"); load(); }} />
      )}
      {screen === "report" && <ProblemScreen job={job} jobName={jobName} otherName={wName} isWorker={false} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); }} />}
      {screen === "help" && <JobHelp job={job} wName={job.worker_id ? wName : null} onBack={() => setScreen(null)}
        onPick={(k) => { if (k === "support") { setScreen(null); go("/support"); } else setScreen(k); }} />}
      {screen === "reportUser" && job.worker_id && <ReportUser name={wName} userId={job.worker_id} jobId={id} onBack={() => setScreen(null)} onDone={() => setScreen(null)} />}
      {screen === "cancel" && <CancelScreen job={job} title={jobName} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); reloadOwed(); }} />}
      {screen === "time" && canAskTime(job) && <ChangeTime jobId={id} startAt={job.start_at} asap={job.asap} ask={wName} onClose={() => setScreen(null)} onSaved={() => { setScreen(null); load(); }} />}
      {paying && owedHere && <FeePayScreen fee={owedHere} onBack={() => setPaying(false)} onPaid={() => { setPaying(false); reloadOwed(); }} />}
    </div>
  );
}

interface CancelTerms {
  kind: "free" | "fee" | "late" | "no_show" | "new_time" | "not_moving" | "started" | "unposted";
  fee_cents?: number; set_off_at?: string; minutes_late?: number; worker: string | null; eta_at: string | null; eta_reason: string | null;
  booking_fee_cents: number; card: string | null; payments_live: boolean;
  posted_at?: string; cancels_30?: number; cancel_limit?: number; pause_days?: number;
}
const mins = (n: number | null | undefined) => `${n ?? 0} minute${n === 1 ? "" : "s"}`;
const hm = (d: string | null | undefined) => d ? new Date(d).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase() : "";

// Cancelling: free until the worker is on the way; then a fee that goes to them. Free again if they're late.
// Like Airtasker and Uber: say what happens before they cancel, ask why, and show the receipt after.
// Cancels of posted jobs are counted: too many in 30 days pauses posting (Admin sets both numbers).
// A job that was never posted (still waiting to be paid for) never counts.
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const longWhen = (d: string) => `${hm(d)}, ${new Date(d).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}`;
interface CancelDone { cancelled_at: string; reason: string; charged: number; cancels_30: number; cancel_limit: number; paused_until: string | null; told: string | null }

function CancelScreen({ job, title, onBack, onDone }: { job: Job; title: string; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const [t, setT] = useState<CancelTerms | null>(null);
  const [busy, setBusy] = useState(false);
  const [fee, setFee] = useState<OwedFee | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState<CancelDone | null>(null);
  const rules = useRules();
  const { suburb, photo } = useJobLook(job.id);
  useEffect(() => { rpc<CancelTerms>("cancel_preview", { p_job: job.id }).then(setT).catch((e) => { toast(errText(e), "err"); onBack(); }); }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = t?.worker ?? "your worker";
  const W = t?.worker ?? "Your worker";
  const when = job.asap ? "as soon as possible" : job.start_at ? longWhen(job.start_at) : "";
  const line = <JobLine photo={photo} title={title} parts={[priceWords(job), suburb, when]} />;
  const OTHER = "Something else";
  const reasons = [
    ...(t?.kind === "new_time" ? [`The new time doesn't suit me`] : t?.kind === "not_moving" ? [`${W} hasn't moved`] : []),
    "I found someone else", "I don't need it anymore", "I posted it by mistake", "The details are wrong. I'll post it again",
    ...(job.worker_id ? [] : ["Nobody has taken it"]), ...(job.trade ? [] : ["I want to change the price"]), OTHER,
  ];
  const said = reason === OTHER ? other.trim() : reason;

  async function doCancel(why: string) {
    setBusy(true);
    try {
      const r = await api<{ kind: string; fee_cents: number; fee_id: number | null; paid: boolean; cancelled_at: string; cancels_30: number; cancel_limit: number; paused_until: string | null }>("cancel_job", { job_id: job.id, reason: why });
      const receipt: CancelDone = { cancelled_at: r.cancelled_at ?? new Date().toISOString(), reason: why, charged: r.fee_cents, cancels_30: r.cancels_30, cancel_limit: r.cancel_limit, paused_until: r.paused_until, told: job.worker_id ? (t?.worker ?? null) : null };
      if (r.fee_cents > 0 && !r.paid && r.fee_id) {
        const all = await rpc<{ owed: OwedFee[] }>("my_fees");
        const f = all.owed.find((x) => x.id === r.fee_id);
        if (f) { setDone(receipt); setFee(f); return; }
      }
      setDone(receipt);
    } catch (e) { toast(errText(e), "err"); setBusy(false); }
  }
  if (fee) return <FeePayScreen fee={fee} onBack={() => setFee(null)} onPaid={() => setFee(null)} />;
  if (done) return <CancelledView title={title} line={line} d={done} onDone={onDone} />;
  if (!t) return <Screen title="Cancel booking" onBack={onBack}><Loading /></Screen>;

  if (t.kind === "late" || t.kind === "no_show") {
    const why = t.kind === "late" ? `${W} was ${mins(t.minutes_late)} late` : `${W} didn't turn up`;
    return (
      <div className="screen" role="dialog" aria-label="Cancel booking">
        <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column" }}>
          <section className="step-hero late-hero" style={{ paddingBottom: 28 }}>
            <div className="top"><button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button></div>
            <span style={{ color: "rgba(255,255,255,.85)", fontSize: 15 }}>{W} said they would arrive at {hm(t.eta_at)}</span>
            <h1>{mins(t.minutes_late)} late</h1>
            <p>{t.kind === "late" ? `${W} is on the way but running late.` : `${W} hasn't set off.`}</p>
          </section>
          <div className="seg seg-pad" style={{ marginTop: 16 }}>
            <h2 className="sh">Your choice</h2>
            <div className="price-li">{Icon.tick("var(--emerald)", 20)}<span><b>Keep waiting.</b> {t.kind === "late" ? `${W} is still coming.` : `${W} may still turn up.`}</span></div>
            <div className="price-li">{Icon.tick("var(--emerald)", 20)}<span><b>Cancel for free.</b> {t.kind === "no_show" ? `You get ${money(rules.fee)} credit, and ${w} gets a strike.` : `${W} gets a strike.`} This cancellation doesn't count against you.</span></div>
          </div>
          <div style={{ flex: 1 }} />
          <ActionBar>
            <button className="btn stone" style={{ flex: 1 }} onClick={onBack}>Keep waiting</button>
            <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={() => doCancel(why)}>{busy ? "Cancelling…" : "Cancel for free"}</button>
          </ActionBar>
        </div>
      </div>
    );
  }

  if (t.kind === "started") {
    return (
      <Screen title="Cancel booking" onBack={onBack}>
        <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column" }}>
          <div className="seg seg-pad" style={{ marginTop: 16 }}><h2 className="sh">The job has started</h2><span className="t16 light" style={{ lineHeight: 1.5 }}>{W} is already working. Tap Get help and we'll sort it out.</span></div>
          <div style={{ flex: 1 }} />
          <ActionBar><button className="btn primary block" onClick={() => { onBack(); go("/support"); }}>Get help</button></ActionBar>
        </div>
      </Screen>
    );
  }

  // What happens if they cancel now, in plain words.
  const unposted = t.kind === "unposted" || job.status === "awaiting_payment";
  const counts = !unposted && (t.kind === "free" || t.kind === "fee");
  const nth = (t.cancels_30 ?? 0) + 1, limit = t.cancel_limit ?? 3, days = t.pause_days ?? 7;
  const items: { icon: ReactNode; head: string; body: string; warn?: boolean }[] = [];
  if (t.kind === "fee") {
    items.push({ icon: Icon.warn("#b8860b"), warn: true, head: `Cancelling costs ${money(t.fee_cents ?? 0)}`, body: `${W} set off at ${hm(t.set_off_at)}. The fee goes to ${w} for their time${t.booking_fee_cents ? ", and the booking fee isn't refunded" : ""}.${t.card && t.payments_live ? ` Charged to your ${t.card}.` : ""}` });
  } else {
    const free = t.kind === "new_time" ? `${W} changed the time to ${hm(t.eta_at)}, so it's free.` : t.kind === "not_moving" ? `${W} hasn't moved in 10 minutes, so it's free.`
      : unposted ? "The job isn't posted yet, so nothing is charged." : job.worker_id ? `${W} hasn't set off yet, so nothing is charged.` : "Nobody has taken the job yet, so nothing is charged.";
    items.push({ icon: Icon.tick("var(--emerald)", 22), head: "Free to cancel", body: free + (t.booking_fee_cents ? ` Your ${money2(t.booking_fee_cents)} booking fee is refunded.` : "") });
  }
  if (unposted) items.push({ icon: Icon.tick("var(--emerald)", 22), head: "This doesn't count as a cancellation", body: "Only jobs you've posted count towards your cancellations." });
  else items.push(job.worker_id
    ? { icon: Icon.bell("var(--emerald)"), head: `We tell ${W} straight away`, body: "They won't come to the job." }
    : { icon: Icon.bell("var(--emerald)"), head: "Your job comes down straight away", body: "It's removed from everyone's alerts the moment you cancel." });
  if (counts) items.push({ icon: Icon.warn("#b8860b"), warn: true, head: "Cancelling too often pauses your account",
    body: (nth >= limit ? `This is your ${ordinal(nth)} cancellation in 30 days, so you can't post for ${days} days after it.` : `If you cancel ${limit} jobs in 30 days, you can't post for ${days} days. This would be your ${ordinal(nth)} cancellation.`) + " Only posted jobs count." });

  return (
    <div className="screen cx" role="dialog" aria-label="Cancel this job">
      <div className="screen-body" style={{ display: "flex", flexDirection: "column", background: "var(--card)" }}>
        <section className="hero ps-hero">
          <div className="hero-top"><button className="cx-back" onClick={onBack} aria-label="Back">{Icon.back("var(--ink)")}</button></div>
          <h1 className="ps-h">Cancel this job?</h1>
          {line}
          {t.posted_at && <span className="cx-when">{postedAgo(t.posted_at)}</span>}
        </section>
        <div className="cx-sec seg seg-pad">
          <h2 className="sh">What happens</h2>
          {items.map((i) => <div key={i.head} className={i.warn ? "cx-li warn" : "cx-li"}>{i.icon}<span><b>{i.head}</b>{i.body}</span></div>)}
        </div>
        <div className="cx-sec seg seg-pad">
          <h2 className="sh">Why are you cancelling?</h2>
          <button className={reason ? "cx-sel" : "cx-sel ph"} onClick={() => setPicking(true)}><span>{reason ?? "Select a reason"}</span>{Icon.down("var(--muted)")}</button>
          {reason === OTHER && <textarea className="cx-other" value={other} maxLength={300} onChange={(e) => setOther(e.target.value)} placeholder="Tell us in a few words" autoFocus />}
        </div>
        <div style={{ flex: 1 }} />
        <div className="ps-foot">
          <div className="ps-btns">
            <button className="btn stone" onClick={onBack}>Keep job</button>
            {/* With no reason yet, the button opens the reasons (it used to do nothing). */}
            <button className="btn danger" disabled={busy} style={said ? undefined : { opacity: 0.55 }}
              onClick={() => (said ? doCancel(said) : reason === OTHER ? (document.querySelector(".cx-other") as HTMLTextAreaElement | null)?.focus() : setPicking(true))}>{Icon.cancel("currentColor")}{busy ? "Cancelling…" : t.kind === "fee" ? `Cancel and pay ${money(t.fee_cents ?? 0)}` : "Cancel job"}</button>
          </div>
        </div>
      </div>
      {picking && <SearchPicker title="Why are you cancelling?" options={reasons.map((r) => ({ id: r, label: r, hint: r === OTHER ? "Tell us in a few words" : undefined }))}
        value={reason ? [reason] : []} onClose={() => setPicking(false)} onChange={(v) => setReason(String(v[0]))} />}
    </div>
  );
}

// After cancelling: when, why, what it cost, and where they stand.
function CancelledView({ line, d, onDone }: { title: string; line: ReactNode; d: CancelDone; onDone: () => void }) {
  const again = () => { try { sessionStorage.setItem("mm-again", "1"); } catch { /* private mode */ } go(HOME, true); };
  return (
    <div className="screen cx" role="dialog" aria-label="Job cancelled">
      <div className="screen-body" style={{ display: "flex", flexDirection: "column", background: "var(--card)" }}>
        <section className="hero ps-hero ce-hero">
          <div className="hero-top"><button className="brand" onClick={onDone}><Logo /> Mahi Man</button></div>
          <h1 className="ps-h">Job cancelled.</h1>
          {line}
        </section>
        <CancelFigs charged={d.charged} at={d.cancelled_at} />
        <CancelReason reason={d.reason} count={d.cancels_30 != null && d.cancel_limit != null ? `${d.cancels_30} of ${d.cancel_limit}` : null} />
        <p className="ce-next">{Icon.bell("var(--emerald)")}<span>{d.told ? <><b>We've told {d.told}</b>They won't come to the job.</> : <><b>Nobody will turn up</b>Everyone who saw this job was told it's off.</>}</span></p>
        {d.paused_until && <p className="ce-next warn">{Icon.warn("#b8860b")}<span><b>Posting is paused until {longWhen(d.paused_until)}</b>You've cancelled {d.cancel_limit ?? "too many"} jobs in 30 days.</span></p>}
        <div style={{ flex: 1 }} />
        <div className="ps-foot">
          <div className={d.paused_until ? "ps-btns one" : "ps-btns"}>
            {!d.paused_until && <button className="btn stone" onClick={again}>{Icon.repeat("currentColor", 22)}Post again</button>}
            <button className="btn primary" onClick={() => go(HOME, true)}>{Icon.home("currentColor")}Home</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// After a cancel: the key figures on one light strip, the way the console Overview shows them.
function CancelFigs({ charged, at, by }: { charged: number; at: string; by?: string | null }) {
  const [time, ...day] = longWhen(at).split(", ");
  return (
    <section className="ce-figs">
      <div><small>Charged</small><b>{charged ? money(charged) : "$0"}</b>{charged ? <span>Cancellation fee</span> : null}</div>
      <div><small>Cancelled</small><b>{time}</b><span>{day.join(", ")}{by ? `, by ${by}` : ""}</span></div>
    </section>
  );
}
// The reason sits under the figures, full width, so a long one always fits.
function CancelReason({ reason, count }: { reason: string | null; count?: string | null }) {
  if (!reason) return null;
  return (
    <div className="ce-reason"><small>Reason</small><p>{reason}</p>{count && <span>{count} cancellations in 30 days</span>}</div>
  );
}

// A booked job can move to a new time until the worker sets off (job_ask_time checks the same).
const canAskTime = (job: Job) => job.status === "accepted" && !!job.worker_id && !job.on_way_at && !job.arrived_at;

// Help, top right of every job screen (the way Uber and DoorDash do it): the less common actions in one full-screen list.
export function HelpButton({ onClick }: { onClick: () => void }) {
  return <button className="wj-safety" onClick={onClick} aria-label="Help">{Icon.help("#fff")}<span>Help</span></button>;
}
function JobHelp({ job, wName, onBack, onPick }: { job: Job; wName: string | null; onBack: () => void; onPick: (k: "time" | "cancel" | "report" | "reportUser" | "support") => void }) {
  const items: { k: "time" | "cancel" | "report" | "reportUser" | "support"; icon: ReactNode; t: string; s: string }[] = [];
  if (canAskTime(job) && !job.asked_at_time)
    items.push({ k: "time", icon: Icon.cal("var(--emerald)", 24), t: "Change time", s: `Pick a new time. ${wName ?? "Your worker"} has to OK it.` });
  if (["awaiting_payment", "searching", "accepted"].includes(job.status))
    items.push({ k: "cancel", icon: Icon.cancel("var(--danger)", 24), t: "Cancel booking", s: job.worker_id ? `It's free until ${wName} is on the way.` : "It's free because nobody has taken it yet." });
  if (job.status === "finished") items.push({ k: "report", icon: Icon.flag("var(--emerald)"), t: "Report a problem with the job", s: "Something wasn't done or went wrong." });
  if (wName) items.push({ k: "reportUser", icon: Icon.person("var(--emerald)", 24), t: `Report ${wName}`, s: "Report their behaviour or a safety concern." });
  items.push({ k: "support", icon: Icon.msg("var(--emerald)"), t: "Talk to Mahi Man", s: "We reply within a few hours." });
  return (
    <Screen title="Help with this job" onBack={onBack}>
      <div className="screen-body" style={{ background: "var(--card)" }}>
        <div className="hl-list">
          {items.map((i) => <button key={i.k} onClick={() => onPick(i.k)}>{i.icon}<span><b>{i.t}</b><small>{i.s}</small></span>{Icon.chevron("var(--faint)")}</button>)}
        </div>
      </div>
    </Screen>
  );
}
