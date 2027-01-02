import { Capacitor } from "@capacitor/core";
import { useUnreadFor } from "../lib/unread";
import { PhotoLink } from "../ui/PhotoView";
import { useCallback, useEffect, useState } from "react";
import { isDirectPay, mediaUrls, payWay, rpc, sb, type Job, type JobType, type PersonCard, myId, errText, plain } from "../lib/supabase";
import { useSession } from "../lib/session";
import { GotJob } from "./GotJob";
import { avatarUrl } from "../lib/supabase";
import { elapsed, firstName, money, rateLine, shrinkImage } from "../lib/format";
import { Icon, Loading, Perf, Screen, SearchPicker, Tile, sure, useNow, useToast } from "../ui/kit";
import { ChatScreen } from "../ui/Chat";
import { currentPosition, resumeTrip, startTrip, stopTrip, tripJob } from "../lib/trip";
import { ReportScreen } from "../ui/Report";
import { useRules } from "../lib/rules";
import { go } from "../lib/router";
import { ActionBar, DisputeView, DoneHero, JobLeg, Note, PriceRows, ProblemScreen as JobProblem, ReviewView, showPayid } from "../ui/Completion";
import { AbnStep } from "./Signup";
import { useDelivery } from "../ui/Delivery";

interface Extra { id: string; amount_cents: number; reason: string; status: string }

const clockT = (d: string | null) => d ? new Date(d).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase() : "";

export function WorkerJob({ job, onChanged, onLeave }: { job: Job; onChanged: () => void; onLeave: () => void }) {
  const { session, profile } = useSession();
  const toast = useToast();
  // You got the job: shown once per job, the first time the worker opens it after the customer chose them.
  const [cheered, setCheered] = useState(() => { try { return !!localStorage.getItem(`mm-got-${job.id}`); } catch { return true; } });
  const cheer = () => { try { localStorage.setItem(`mm-got-${job.id}`, "1"); } catch { /* private mode */ } setCheered(true); };
  const [brief, setBrief] = useState<{ kind: string; url: string }[]>([]);
  const now = useNow(15000);
  const [j, setJ] = useState(job);
  const [jt, setJt] = useState<JobType | null>(null);
  const [suburb, setSuburb] = useState("");
  const [place, setPlace] = useState("Australia"); // state and country, for Directions: the job may not be in Queensland
  const [cust, setCust] = useState<PersonCard | null>(null);
  // A job for more than one person: the others booked on it, so the worker knows who they're working with.
  const [mates, setMates] = useState<{ worker_id: string; full_name: string; photo_path: string | null; phone?: string | null }[]>([]);
  useEffect(() => { if ((job.team_size ?? 1) > 1 || job.team_id) rpc<typeof mates>("job_team", { p_job: job.id }).then((r) => setMates(r ?? [])).catch(() => setMates([])); }, [job.id, job.team_size, job.team_id]);
  const [photos, setPhotos] = useState<{ before: number; after: number }>({ before: 0, after: 0 });
  const [done, setDone] = useState<string[]>(job.done_items ?? []);
  useEffect(() => { setDone(job.done_items ?? []); }, [job.id]);
  const allTicked = (job.included ?? []).every((x) => done.includes(x));
  const toggleItem = (x: string) => {
    const next = done.includes(x) ? done.filter((y) => y !== x) : [...done, x];
    setDone(next);
    rpc("tick_items", { p_job: job.id, p_items: next }).catch((e) => { setDone(done); toast(errText(e), "err"); });
  };
  const [extras, setExtras] = useState<Extra[]>([]);
  const [screen, setScreen] = useState<null | "reportUser" | "chat" | "extra" | "emergency" | "problem" | "before" | "after" | "cant" | "eta" | "help">(null);
  const unreadMsgs = useUnreadFor(job.id, screen);
  const [busy, setBusy] = useState(false);
  const [payid, setPayid] = useState<string | null>(null);
  const [bank, setBank] = useState<string | null>(null);
  const [report, setReport] = useState(false);
  // Getting paid: opened from "Add your PayID or bank account" on a bank-transfer job.
  const [payStep, setPayStep] = useState(false);
  const [payKnown, setPayKnown] = useState(false);
  const loadPay = useCallback(() => myId().then((uid) => sb.from("workers").select("payid,bsb,account_number").eq("id", uid).maybeSingle()).then(({ data }) => {
    setPayid(data?.payid || null);
    setBank(data?.bsb && data?.account_number ? `BSB ${data.bsb.slice(0, 3)}-${data.bsb.slice(3)}, Acc ${data.account_number}` : null);
    setPayKnown(true);
  }), []);
  // The trip: location shared with the customer from "I'm on my way" until Start job.
  const [onWay, setOnWay] = useState(tripJob() === job.id);
  const [askTrip, setAskTrip] = useState(false);
  const rules = useRules();
  // Pickup and delivery: the worker stays on the map from the pickup to the drop-off.
  const dl = useDelivery(j);
  const driving = j.status === "accepted" || (dl.on && j.status === "in_progress" && !j.delivered_at);
  useEffect(() => { resumeTrip(j.id, driving).then(setOnWay); }, [j.id, driving]);
  const [dlStep, setDlStep] = useState<null | "pickup" | "drop">(null);
  async function goNow() {
    try { await startTrip(j.id); setOnWay(true); try { localStorage.setItem("mm-trip-asked", "1"); } catch { /* */ } }
    catch (e) { toast(errText(e), "err"); }
  }
  // Start job: no code. They tap it once they're there; the customer is told and the trip stops.
  async function startNow() {
    if (busy) return;
    setBusy(true);
    try { await rpc("start_job_now", { p_job: j.id }); await stopTrip(j.id); setOnWay(false); await load(); toast(`Started. ${cName} has been told.`); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }
  const tripAsked = (() => { try { return localStorage.getItem("mm-trip-asked") === "1"; } catch { return false; } })();
  // "I'm on my way" shows from 3 hours before the start (straight away for as-soon-as-possible jobs).
  const canLeave = j.status === "accepted" && (j.asap || new Date(j.start_at).getTime() - now < 3 * 3600000);

  const load = useCallback(async () => {
    const { data } = await sb.from("jobs").select("*").eq("id", job.id).single();
    if (data) setJ(data as Job);
    const { data: ph } = await sb.from("job_photos").select("kind").eq("job_id", job.id);
    setPhotos({ before: (ph ?? []).filter((p) => p.kind === "before").length, after: (ph ?? []).filter((p) => p.kind === "after").length });
    const { data: ex } = await sb.from("extra_requests").select("id,amount_cents,reason,status").eq("job_id", job.id).order("created_at");
    setExtras((ex ?? []) as Extra[]);
    if (data && data.status === "cancelled") onChanged();
  }, [job.id, onChanged]);

  const [biz, setBiz] = useState<string | null>(null);
  useEffect(() => {
    sb.from("job_types").select("*").eq("id", job.job_type_id).single().then(({ data }) => setJt(data as JobType));
    sb.from("suburbs").select("name, areas(state, country)").eq("id", job.suburb_id).single().then(({ data }) => {
      setSuburb(data?.name ?? "");
      const a = data?.areas as unknown as { state: string; country: string } | null;
      if (a) setPlace(`${a.state} ${a.country === "NZ" ? "New Zealand" : "Australia"}`);
    });
    rpc<PersonCard[]>("person_card", { p_person: job.customer_id }).then((c) => setCust(c?.[0] ?? null)).catch(() => {});
    rpc<string | null>("job_business_name", { p_job: job.id }).then((n) => setBiz(n ?? null)).catch(() => setBiz(null));
    loadPay();
    sb.from("job_media").select("path,kind,sort").eq("job_id", job.id).order("sort").then(async ({ data }) => {
      const rows = (data ?? []) as { path: string; kind: string }[];
      const urls = await mediaUrls(rows.map((r) => r.path));
      setBrief(rows.filter((r) => urls[r.path]).map((r) => ({ kind: r.kind, url: urls[r.path] })));
    });
    load();
    const ch = sb.channel(`wjob-${job.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `id=eq.${job.id}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "extra_requests", filter: `job_id=eq.${job.id}` }, () => load())
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [job.id, job.job_type_id, job.suburb_id, job.customer_id, load, loadPay]);

  if (!jt || !session) return <Loading />;
  // A business's job is the business ("Test Cafe"), not the staff member who posted it.
  const cName = biz || (cust ? firstName(cust.full_name) : "The customer");
  const earn = j.price_cents + j.extra_cents;
  const pending = extras.find((e) => e.status === "pending");
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${j.address}, ${suburb} ${place}`)}`;

  async function finish() {
    setBusy(true);
    try { await rpc("finish_job", { p_job: j.id }); toast(`Done. ${cName} has been asked to confirm.`); await load(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }

  const approved = extras.filter((e) => e.status === "approved");
  const jobName = j.title || jt.name;
  const problem = <>
    {report && <JobProblem job={j} jobName={jobName} otherName={cName} isWorker onBack={() => setReport(false)} onDone={() => { setReport(false); load(); }} />}
    {payStep && <AbnStep onBack={() => setPayStep(false)} onSaved={() => { setPayStep(false); toast("Saved"); loadPay(); }} />}
  </>;
  const noPay = payKnown && !payid && !bank;
  const addPay = <button className="btn primary small wj-addpay" onClick={() => setPayStep(true)}>Add your PayID or bank account</button>;

  if (j.status === "disputed" || j.status === "refunded") {
    return <><DisputeView job={j} jobName={jobName} otherName={cName} isWorker onChanged={load} onBack={onLeave} />{problem}</>;
  }

  if (j.status === "confirmed") {
    return <ReviewView jobId={j.id} jobName={jobName} done={`${money(earn)} received`} person={cust} other={cName} isWorker
      about={`Tell other workers about ${cName}`} onDone={onChanged}
      leg={{ from: ["You got", money(earn)], to: ["Next", `Review ${cName}`] }} />;
  }

  if (j.status === "finished" && isDirectPay(j) && (j.gift_cents ?? 0) >= earn) {
    // The customer's Mahi Man gift card covers the whole job: Mahi Man pays the worker.
    return (
      <>
        <DoneHero onBack={onLeave} jobName={jobName} step={3} leg={{ from: ["Job done", clockT(j.finished_at ?? j.started_at)], to: ["We pay you", money(earn)] }} />
        <div className="cp-sec">
          <span className="cp-title" style={{ marginBottom: 2 }}>Nothing to collect</span>
          <span className="t16 light muted" style={{ lineHeight: 1.45 }}>{noPay
            ? `${cName} paid with a Mahi Man gift card. Add your PayID or bank account so we can pay you the ${money(earn)}. We pay on the Friday after the job is confirmed.`
            : `${cName} paid with a Mahi Man gift card. We pay ${money(earn)} to your ${payid ? "PayID" : "bank account"} on the Friday after the job is confirmed. If ${cName} doesn't respond within 48 hours, the job is confirmed automatically.`}</span>
          {noPay && addPay}
        </div>
        <ActionBar>
          <button className="btn stone" style={{ flex: 1 }} onClick={() => setReport(true)}>Something's wrong</button>
          <button className="btn primary" style={{ flex: 1 }} onClick={onLeave}>Back to jobs</button>
        </ActionBar>
        {problem}
      </>
    );
  }

  if (j.status === "finished" && isDirectPay(j)) {
    const told = !!j.customer_paid_at;
    const gift = j.gift_cents ?? 0;
    const at = told ? new Date(j.customer_paid_at!).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : "";
    return (
      <>
        <DoneHero onBack={onLeave} jobName={jobName} step={3} leg={told
          ? { from: [`${cName} paid`, at], to: ["Next", "Confirm it"] }
          : { from: ["Job done", clockT(j.finished_at ?? j.started_at)], to: [j.pay_method === "cash" ? "Collect cash" : j.pay_method === "bank" ? "Bank transfer" : "Get paid", money(earn - gift)] }} />
        {told ? (
          <div className="cp-sec">
            <span className="cp-title" style={{ marginBottom: 2 }}>{j.pay_method === "cash" ? "Got the cash? Confirm you've received it." : j.pay_method === "bank" ? "Check your bank, then confirm you've been paid." : "Check you've been paid, then confirm it."}</span>
            <span className="t16 light muted" style={{ lineHeight: 1.45 }}>Once you confirm, the job closes and you both leave a review.</span>
          </div>
        ) : (
          <>
            {(j.included?.length ?? 0) > 0 && (
              <div className="seg seg-pad" style={{ gap: 8 }}>
                <h2 className="sh">What you did</h2>
                <div className="ticks">{j.included!.map((x) => (
                  <span key={x} style={{ fontSize: 15 }}>{(j.done_items ?? []).includes(x) ? Icon.tick("var(--emerald)", 20) : Icon.cross("var(--faint)")}{x}</span>
                ))}</div>
              </div>
            )}
            {/* The amount is in the header; the breakdown only when there's more than the job price. */}
            {(approved.length > 0 || gift > 0) && <PriceRows title={`What ${cName} pays you`} jobName={jobName} priceCents={j.price_cents} extras={approved} totalLabel={gift > 0 ? "Job price" : "Total"} rate={rateLine(j)} />}
            {gift > 0 && (
              <div className="cp-sec" style={{ paddingTop: 0 }}>
                <div className="cp-row"><span>Paid by {cName}'s gift card</span><span>{money(gift)}</span></div>
                <div className="cp-total"><span>{cName} pays you</span><span>{money(earn - gift)}</span></div>
                <span className="t14 light muted">{noPay ? `Add your PayID or bank account so we can pay you the ${money(gift)}. We pay on the Friday after the job is confirmed.` : `Mahi Man pays you the ${money(gift)} on the Friday after the job is confirmed.`}</span>
                {noPay && j.pay_method === "cash" && addPay}
              </div>
            )}
            {/* A cash job needs no bank details: the customer pays them in person. */}
            {j.pay_method !== "cash" && payKnown && <div className="cp-payid">
              {Icon.card("var(--emerald)")}
              <span className="stack" style={{ flex: 1, gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 17, fontWeight: 500 }}>{payid ? `${cName} can see your PayID` : bank ? `${cName} can see your bank account` : `Add your PayID or bank account so ${cName} can pay you`}</span>
                <span className="t15 light muted">{payid ? showPayid(payid) : bank ?? `${cName} sees it once it's saved. You can also ask ${cName} to pay in cash.`}</span>
                {noPay && addPay}
              </span>
            </div>}
          </>
        )}
        <ActionBar>
          <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={async () => {
            setBusy(true);
            try { await rpc("worker_confirm_received", { p_job: j.id }); await load(); }
            catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
          }}>{busy ? "Saving…" : told ? "Payment received" : "I've been paid"}</button>
          <button className="done-link" onClick={() => setReport(true)}>{told ? "Not received" : "Not paid?"}</button>
        </ActionBar>
        {problem}
      </>
    );
  }

  const dlPickup = `${j.address}, ${suburb}`, dlDrop = `${j.drop_address ?? ""}, ${dl.dropSuburb}`;
  const heroLabel = dl.on && j.status === "accepted" ? "Pick up from" : dl.on && j.status === "in_progress" ? "Deliver to" : j.status === "accepted" ? (j.arrived_at ? `You're at ${cName}'s` : onWay ? `On the way to ${cName}. Be there by` : "Be there by") : j.status === "in_progress" ? "Working for" : isDirectPay(j) ? "Get paid" : "Waiting for the customer";
  // On the way: the time they're expected matters, not the money.
  const heroBig = dl.on && j.status === "accepted" ? (j.address.split(",")[0] || j.address) : dl.on && j.status === "in_progress" ? ((j.drop_address ?? "").split(",")[0]) : j.status === "in_progress" ? elapsed(j.started_at!, now) : j.status === "accepted" && j.eta_at ? hm(j.eta_at) : money(earn);
  // Just chosen, not left yet: celebrate the job, not the money.
  const gotIt = j.status === "accepted" && !onWay && !j.on_way_at && !j.arrived_at;

  if (gotIt && !cheered) {
    const plusOn = !!profile?.plus_until && new Date(profile.plus_until).getTime() > now;
    const when = j.asap && j.eta_at ? `Today, by ${hm(j.eta_at)}` : new Date(j.start_at).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    return <GotJob name={biz || cust?.full_name || cName} photo={avatarUrl(cust?.photo_path)} suburb={suburb} when={when} earn={earn}
      address={j.address ? `${j.address}, ${suburb} ${place}` : null} plus={plusOn}
      onMessage={() => { cheer(); setScreen("chat"); }} onSee={cheer} onJobs={() => { cheer(); onLeave(); }} />;
  }

  return (
    <>
      <section className="hero" style={{ paddingBottom: gotIt || (j.status === "accepted" && (onWay || j.on_way_at || j.arrived_at)) || j.status === "in_progress" ? 28 : 96 }}>
        <div className="hero-top">
          <button className="cx-back" onClick={onLeave} aria-label="Back to jobs">{Icon.back("#fff")}</button>
          {/* Safety, the way Uber does it: a quiet shield, not a red button. It opens Call 000. Same row as Back; the title sits below. */}
          <span className="row" style={{ gap: 18 }}>
            <button className="wj-safety" onClick={() => setScreen("help")} aria-label="Help">{Icon.help("#fff")}<span>Help</span></button>
            <button className="wj-safety" onClick={() => setScreen("emergency")} aria-label="Safety">{Icon.shield("#fff")}<span>Safety</span></button>
          </span>
        </div>
        <h1 className="wj-title">{jobName}</h1>
        {j.status === "accepted" && !dl.on ? (<>
          {/* The celebration already said "You got the job": here just when to be there and what it pays. */}
          {/* The lime job card (29 Dec, approved): what's done on the left, what's next on the right. */}
          <JobLeg from={j.arrived_at ? ["You arrived", hm(j.arrived_at)] : onWay || j.on_way_at ? ["You left", hm(j.on_way_at ?? j.accepted_at!)] : ["Booked", hm(j.accepted_at ?? j.created_at)]}
            to={j.arrived_at ? ["Next", "Start the job"] : onWay || j.on_way_at ? ["Arrive by", j.eta_at ? hm(j.eta_at) : hm(j.start_at)]
              : j.asap && j.eta_at ? ["Arrive by", hm(j.eta_at)] : ["Starts", `${new Date(j.start_at).toLocaleDateString("en-AU", { weekday: "short" })} ${hm(j.start_at)}`]} />
          {(onWay || j.on_way_at || j.arrived_at) && <div className="wj-go"><button className="btn" style={{ background: "var(--lime)", color: "var(--ink)" }} disabled={busy} onClick={startNow}>{busy ? "Starting…" : "Start job"} {Icon.arrow("var(--ink)")}</button></div>}
        </>) : j.status === "in_progress" && !dl.on ? (
          <JobLeg from={["Started", hm(j.started_at!)]} to={["Next", "After photos"]} />
        ) : (<>
        {dl.on && (j.status === "accepted" || j.status === "in_progress") ? (
          // Deliveries get the same lime job card: done on the left, where to go next on the right.
          <JobLeg from={j.status === "in_progress" ? ["Picked up", hm(j.picked_up_at ?? j.started_at!)] : onWay || j.on_way_at ? ["You left", hm(j.on_way_at ?? j.accepted_at!)] : ["Booked", hm(j.accepted_at ?? j.created_at)]}
            to={j.status === "in_progress" ? ["Deliver to", (j.drop_address ?? "").split(",")[0] || dl.dropSuburb] : ["Pick up from", j.address.split(",")[0] || j.address]} />
        ) : (<>
        <span className="label">{heroLabel}</span>
        <div className="row" style={{ alignItems: "baseline", gap: 10, marginTop: 4 }}>
          <span className={`wj-big${j.status === "in_progress" ? "" : " lime"}`}>{heroBig}</span>
          {j.status === "in_progress" && Number(jt.max_hours) > 0 && <span className="t15 light" style={{ color: "rgba(255,255,255,0.85)" }}>of up to {Number(jt.max_hours)} {Number(jt.max_hours) === 1 ? "hr" : "hrs"}</span>}
        </div>
        <span className="sub">
          {dl.on && j.status === "in_progress" ? `${dl.dropSuburb}. ${dl.dropEnd ? `${dl.dropEnd.name} is there` : `${cName} is there`} and can see you on the map. Take a photo of it at the door when you tap Delivered.`
            : j.status === "in_progress" ? (isDirectPay(j) ? <>{cName} pays you <span style={{ color: "var(--lime)", fontWeight: 500 }}>{money(earn)}</span> {payWay(j)} when the job is done.</> : <>You earn <span style={{ color: "var(--lime)", fontWeight: 500 }}>{money(earn)}</span> when {cName} confirms the job is done.</>)
            : j.status === "finished" ? (isDirectPay(j) ? `${cName} pays you ${money(earn)} ${payWay(j)}. Collect it now.` : `${cName} has 48 hours to confirm. After that, you're paid automatically.`)
              : null}
        </span>
        </>)}
        {j.status === "accepted" && (onWay || j.on_way_at || j.arrived_at) && (dl.on
          ? <div className="wj-go"><button className="btn" style={{ background: "var(--lime)", color: "var(--ink)" }} onClick={() => setDlStep("pickup")}>Picked up {Icon.arrow("var(--ink)")}</button><a className="btn wj-code" href={dlMaps(dlPickup)} target="_blank" rel="noreferrer">Directions</a></div>
          : <div className="wj-go"><button className="btn" style={{ background: "var(--lime)", color: "var(--ink)" }} disabled={busy} onClick={startNow}>{busy ? "Starting…" : "Start job"} {Icon.arrow("var(--ink)")}</button></div>)}
        {dl.on && j.status === "in_progress" && <div className="wj-go"><button className="btn" disabled={busy} style={{ background: "var(--lime)", color: "var(--ink)" }} onClick={() => setDlStep("drop")}>Delivered {Icon.arrow("var(--ink)")}</button><a className="btn wj-code" href={dlMaps(dlDrop)} target="_blank" rel="noreferrer">Directions</a></div>}
        </>)}
        {j.status === "accepted" && !onWay && !j.on_way_at && !j.arrived_at && canLeave && (
          <>
            <div className="wj-go">
              <button className="btn" style={{ background: "var(--lime)", color: "var(--ink)" }} onClick={() => (tripAsked ? goNow() : setAskTrip(true))}>{dl.on ? "Heading to pick up" : "I'm on my way"} {Icon.arrow("var(--ink)")}</button>
            </div>
          </>
        )}
      </section>
      {(j.status === "accepted" || (dl.on && j.status === "in_progress")) && onWay && (
        <div className="row" style={{ gap: 12, padding: "18px 20px", background: "var(--card)", alignItems: "center", position: "relative", zIndex: 1 }}>
          <span style={{ width: 10, height: 10, borderRadius: 5, background: "var(--emerald)", flexShrink: 0 }} />
          <span className="t15 light" style={{ flex: 1 }}>{dl.on ? `You're sharing your location with ${cName}${dl.pickupEnd || dl.dropEnd ? " and the people at each end" : ""}. Sharing stops when you tap Delivered.` : `You're sharing your location with ${cName}. Sharing stops when you tap Start job.`}</span>
          <button className="btn stone small" onClick={async () => { if (!(await sure({ title: "Stop sharing your location?", body: `${cName} won't see you coming on the map.`, yes: "Yes, stop", no: "Keep sharing" }))) return; try { await stopTrip(j.id); setOnWay(false); } catch (e) { toast(errText(e), "err"); } }}>Stop</button>
        </div>
      )}


      {/* The customer asked to move the job: yes moves it, no keeps the time it has. */}
      {j.status === "accepted" && j.asked_at_time && !j.on_way_at && !j.arrived_at && !onWay && (
        <div className="confirm-bar">
          <span className="stack" style={{ gap: 2, flex: 1 }}>
            <b>{cName} asked to move this to {whenAt(j.asked_at_time)}</b>
            <span>It's booked for {j.asap ? hm(j.eta_at ?? j.start_at) : whenAt(j.start_at)} now. Accept to move it, or say you can't make it.</span>
          </span>
          <span className="row" style={{ gap: 10, width: "100%", justifyContent: "flex-end" }}>
          <button className="btn stone small" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await rpc("job_answer_time", { p_job: j.id, p_ok: false }); toast(`${cName} has been told. The job stays at its time.`); await load(); }
            catch (e) { toast(errText(e), "err"); }
            finally { setBusy(false); }
          }}>Can't make it</button>
          <button className="btn primary small" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await rpc("job_answer_time", { p_job: j.id, p_ok: true }); toast(`Moved to ${whenAt(j.asked_at_time!)}. ${cName} has been told.`); await load(); }
            catch (e) { toast(errText(e), "err"); }
            finally { setBusy(false); }
          }}>Accept</button>
          </span>
        </div>
      )}

      {j.status === "accepted" && !j.asap && j.confirm_asked_at && !j.day_confirmed_at && (
        <div className="confirm-bar">
          <span className="stack" style={{ gap: 2, flex: 1 }}>
            <b>Still on for {new Date(j.start_at).toLocaleDateString("en-AU", { weekday: "short" })} at {new Date(j.start_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase()}?</b>
            <span>Confirm, or hand it back so someone else can take it.</span>
          </span>
          <span className="row" style={{ gap: 10, width: "100%", justifyContent: "flex-end" }}>
          <button className="btn stone small" disabled={busy} onClick={() => setScreen("cant")}>Can't make it</button>
          <button className="btn primary small" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await rpc("confirm_tomorrow", { p_job: j.id }); toast(`Confirmed. ${cName} has been told.`); await load(); }
            catch (e) { toast(errText(e), "err"); }
            finally { setBusy(false); }
          }}>Confirm</button>
          </span>
        </div>
      )}

      <div className="ticket">
        <div className="pad row">
          <Tile name={biz || cust?.full_name || cName} photo={biz ? null : cust?.photo_path} size={48} />
          <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{biz || cust?.full_name || cName}</span>
            {/* Pickup and delivery: both ends, in order. Otherwise the one address. */}
            {dl.on ? <>
              <span className="t15 light muted"><b className="wj-end">Pick up</b>{[j.address, suburb].filter(Boolean).join(", ")}</span>
              <span className="t15 light muted"><b className="wj-end">Drop off</b>{[j.drop_address, dl.dropSuburb].filter(Boolean).join(", ")}</span>
            </> : <span className="t15 light muted">{[j.address, suburb].filter(Boolean).join(", ")}</span>}
          </span>
        </div>
        <div className="grid2" style={{ padding: "0 20px 16px" }}>
          <button className="btn stone" style={{ background: "var(--ground)", fontSize: 15, height: 46 }} onClick={() => setScreen("chat")}>{Icon.msg()} Message{unreadMsgs > 0 && <b className="msg-n">{unreadMsgs}</b>}</button>
          <a className="btn stone" style={{ background: "var(--ground)", fontSize: 15, height: 46 }} href={maps} target="_blank" rel="noreferrer">{Icon.pin()} Directions</a>
        </div>
        {mates.length > 0 && ["accepted", "in_progress"].includes(j.status) && (
          <div className="tm-team" style={{ padding: "4px 20px 20px" }}>
            <h2 className="sh">Working with</h2>
            <div className="tm-faces">
              {mates.map((m) => (
                <span key={m.worker_id} className="tm-face">
                  <i style={avatarUrl(m.photo_path) ? { backgroundImage: `url(${avatarUrl(m.photo_path)})` } : undefined}>{!m.photo_path && m.full_name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</i>
                  <b>{m.full_name.split(" ")[0]}</b>
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="wj-line" />
        {j.details && <div className="stack wj-sec" style={{ padding: "0 20px 14px", gap: 4 }}><h3 className="sh" style={{ margin: 0 }}>What they want done</h3><span className="t15 light" style={{ lineHeight: 1.45 }}>{j.details}</span></div>}
        {(j.included?.length ?? 0) > 0 && (
          <div className="stack wj-sec" style={{ padding: "0 20px 14px", gap: 6 }}>
            <h3 className="sh" style={{ margin: 0 }}>What's included</h3>
            {j.status === "in_progress" ? (
              <div className="tick-list">
                <span className="small light muted">Tick each one off as you finish it. {cName} sees this list.</span>
                {j.included!.map((x) => {
                  const on = done.includes(x);
                  return (
                    <button key={x} className={on ? "tick-item on" : "tick-item"} onClick={() => toggleItem(x)} aria-pressed={on}>
                      <span className="box">{on && Icon.tick("#fff", 16)}</span><span>{x}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="ticks">{j.included!.map((x) => <span key={x} style={{ fontSize: 15 }}>{Icon.tick("var(--emerald)", 20)}{x}</span>)}</div>
            )}
            {(j.excluded?.length ?? 0) > 0 && <div className="ticks no"><h3 className="sh">Not included</h3>{j.excluded!.map((x) => <span key={x}>{Icon.cross("var(--faint)")}{x}</span>)}</div>}
          </div>
        )}
        {brief.length > 0 && <div className="photos" style={{ padding: "0 20px 14px" }}>{brief.map((b) => b.kind === "video"
          ? <video key={b.url} src={b.url} controls playsInline style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 4 }} />
          : <PhotoLink key={b.url} url={b.url}><img src={b.url} alt="Customer photo" /></PhotoLink>)}</div>}
        {j.notes && <div className="stack wj-sec" style={{ padding: "0 20px 16px", gap: 4 }}><h3 className="sh" style={{ margin: 0 }}>How to get in</h3><span className="t15 light" style={{ lineHeight: 1.45 }}>{j.notes}</span></div>}
        <Perf />
        {/* One line, never two: only when something sits between this and the line above. */}
        {(j.details || (j.included?.length ?? 0) > 0 || brief.length > 0 || j.notes) && <div className="wj-line" />}
        <h3 className="sh wj-steps-h">Your steps</h3>
        {(() => {
          const notYet = "Start the job first.";
          const leaveMsg = canLeave ? "" : "You can head off 3 hours before the start.";
          const left = onWay || !!j.on_way_at || !!j.arrived_at || j.status !== "accepted";
          const fromAt = new Date(new Date(j.start_at).getTime() - 3 * 3600000);
          const fromText = `From ${fromAt.toLocaleDateString("en-AU", { weekday: "short" })} ${hm(fromAt.toISOString())}`;
          const wayReady = !left && !leaveMsg;
          const wip = j.status === "in_progress";
          const steps: Step[] = dl.on ? [
            { title: "Heading to pick up", done: left, sub: left ? "Done" : leaveMsg ? fromText : undefined, ready: wayReady, go: () => (left ? undefined : leaveMsg ? toast(leaveMsg, "wait") : tripAsked ? void goNow() : setAskTrip(true)) },
            { title: "Picked up", ready: j.status === "accepted" && left, done: !!j.picked_up_at || j.status !== "accepted", sub: j.picked_up_at ? `Done, ${hm(j.picked_up_at)}` : undefined, go: () => (j.status === "accepted" ? (left ? setDlStep("pickup") : toast("Head to the pickup first.", "wait")) : undefined) },
            { title: "Heading to drop off", ready: wip, done: !!j.delivered_at || ["finished", "confirmed"].includes(j.status), go: () => (j.status === "in_progress" ? window.open(dlMaps(dlDrop), "_blank") : j.status === "accepted" ? toast("Pick it up first.", "wait") : undefined) },
            { title: "Delivered", ready: wip, done: !!j.delivered_at || ["finished", "confirmed"].includes(j.status), sub: j.delivered_at ? `Done, ${hm(j.delivered_at)}` : undefined, go: () => (j.status === "in_progress" ? setDlStep("drop") : j.status === "accepted" ? toast("Pick it up first.", "wait") : undefined) },
          ] : [
            { title: "I'm on my way", done: left, sub: left ? "Done" : leaveMsg ? fromText : undefined, ready: wayReady, go: () => (left ? undefined : leaveMsg ? toast(leaveMsg, "wait") : tripAsked ? void goNow() : setAskTrip(true)) },
            { title: "Start the job", ready: j.status === "accepted" && left, done: j.status !== "accepted", sub: j.status !== "accepted" ? "Done" : undefined, go: () => (j.status !== "accepted" ? undefined : left ? void startNow() : toast("Tap I'm on my way first.", "wait")) },
            { title: "Before photos", ready: wip, done: photos.before > 0, sub: photos.before ? `${photos.before} photo${photos.before === 1 ? "" : "s"}` : undefined, go: () => (j.status === "in_progress" ? setScreen("before") : toast(notYet, "wait")) },
            ...((j.included?.length ?? 0) > 0 ? [{ title: "Tick off the list", ready: wip, done: allTicked, sub: `${done.filter((x) => j.included!.includes(x)).length} of ${j.included!.length}`,
              go: () => (j.status === "in_progress" ? document.querySelector(".tick-list")?.scrollIntoView({ behavior: "smooth", block: "center" }) : toast(notYet, "wait")) }] : []),
            { title: "After photos", ready: wip && photos.before > 0, done: photos.after > 0, sub: photos.after ? `${photos.after} photo${photos.after === 1 ? "" : "s"}` : undefined, go: () => (j.status === "in_progress" && photos.before > 0 ? setScreen("after") : toast(j.status === "in_progress" ? "Add your before photos first." : notYet)) },
            { title: "Finish the job", ready: wip && photos.after > 0, done: ["finished", "confirmed"].includes(j.status), go: () => (j.status === "in_progress" && photos.after > 0 ? (pending ? toast(`${cName} needs to answer your request for extra pay first.`, "err") : !allTicked ? toast("Tick off everything on the list first.", "err") : void finish()) : toast(j.status === "in_progress" ? "Add your after photos first." : notYet)) },
          ];
          return <StepList steps={steps} />;
        })()}
      </div>

      {pending && <div className="section t15"><span className="w5">Waiting on {cName}:</span> <span className="light">{money(pending.amount_cents)} extra for "{pending.reason}"</span></div>}
      {extras.filter((e) => e.status !== "pending").slice(-1).map((e) => (
        <div key={e.id} className="section t15 light">{e.status === "approved" ? `${cName} approved ${money(e.amount_cents)} extra.` : `${cName} declined the extra ${money(e.amount_cents)}.`}</div>
      ))}


      <div className="footer">
        {j.status === "in_progress" && !dl.on && photos.before === 0 && <button className="btn primary" onClick={() => setScreen("before")}>{Icon.camera("var(--lime)")} Add before photos</button>}
        {j.status === "in_progress" && !dl.on && photos.before > 0 && photos.after === 0 && <button className="btn primary" onClick={() => setScreen("after")}>{Icon.camera("var(--lime)")} Add after photos</button>}
        {j.status === "in_progress" && !dl.on && photos.after > 0 && (
          <>
            <button className="btn stone" onClick={() => setScreen("after")}>More photos</button>
            <button className="btn primary" disabled={busy} style={pending || !allTicked ? { opacity: 0.55 } : undefined}
              onClick={() => (pending ? toast(`${cName} needs to answer your request for extra pay first.`, "err") : !allTicked ? toast("Tick off everything that's included first.", "err") : finish())}>Finish job {Icon.arrow("var(--lime)")}</button>
          </>
        )}
        {j.status === "finished" && <button className="btn stone" onClick={onLeave}>Back to jobs</button>}
      </div>

      {screen === "cant" && <WorkerCancelScreen job={j} name={cName} onBack={() => setScreen(null)} onEta={() => setScreen("eta")}
        onDone={async () => { await stopTrip(j.id); setOnWay(false); onChanged(); }} />}
      {screen === "help" && (
        <Screen title="Help with this job" onBack={() => setScreen(null)}>
          <div className="screen-body" style={{ background: "var(--card)" }}>
            <div className="hl-list">
              {j.status === "in_progress" && <button disabled={!!pending} onClick={() => setScreen("extra")}>{Icon.plus("var(--emerald)")}<span><b>Is the job bigger than booked?</b><small>{pending ? `Waiting on ${cName} to answer` : `Ask ${cName} to pay for the extra work`}</small></span>{Icon.chevron("var(--faint)")}</button>}
              {j.status === "in_progress" && <button onClick={() => setScreen("problem")}>{Icon.flag("var(--emerald)")}<span><b>Report a problem with the job</b><small>Something is unsafe or not as described</small></span>{Icon.chevron("var(--faint)")}</button>}
              {/* No-show rule, here instead of on the job page: tell them you're at the door, then after the wait you can cancel and get the call-out fee. */}
              {j.status === "accepted" && (onWay || j.on_way_at || j.arrived_at) && !dl.on && (() => {
                const left = j.arrived_at ? Math.ceil((new Date(j.arrived_at).getTime() + rules.wait * 60000 - now) / 60000) : rules.wait;
                return <button disabled={busy || (!!j.arrived_at && left > 0)} onClick={async () => {
                  setBusy(true);
                  try {
                    if (!j.arrived_at) {
                      const pos = await currentPosition(8000);
                      await rpc("worker_arrived", { p_job: j.id, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null });
                      toast(`${cName} has been told you're at the door`); await load();
                    } else {
                      setBusy(false);
                      if (!(await sure({ title: `Cancel, ${cName} isn't here?`, body: `${cName} pays you ${money(rules.fee)} for your time. Only do this if you've knocked and called.`, yes: "Yes, cancel", no: "Keep waiting" }))) return;
                      setBusy(true);
                      await rpc("customer_not_here", { p_job: j.id }); await stopTrip(j.id); toast(`Cancelled. ${cName} pays you ${money(rules.fee)}.`); onChanged(); return;
                    }
                  } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
                }}>{Icon.person("var(--emerald)", 24)}<span><b>{cName} isn't answering?</b><small>{!j.arrived_at ? `Let ${cName} know you're at the door` : left > 0 ? `You can cancel in ${left} min and get ${money(rules.fee)}` : `Cancel and get ${money(rules.fee)}`}</small></span>{Icon.chevron("var(--faint)")}</button>;
              })()}
              {j.status === "accepted" && <button onClick={() => setScreen("cant")}>{Icon.cancel("var(--danger)", 24)}<span><b>Cancel this job</b><small>You'll see any fee or strike before you confirm</small></span>{Icon.chevron("var(--faint)")}</button>}
              <button onClick={() => setScreen("reportUser")}>{Icon.person("var(--emerald)", 24)}<span><b>Report {cName}</b><small>Report their behaviour or a safety issue</small></span>{Icon.chevron("var(--faint)")}</button>
              <button onClick={() => { setScreen(null); go("/support"); }}>{Icon.msg("var(--emerald)")}<span><b>Talk to Mahi Man</b><small>We reply within a few hours</small></span>{Icon.chevron("var(--faint)")}</button>
            </div>
          </div>
        </Screen>
      )}
      {screen === "eta" && <EtaScreen job={j} name={cName} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); }} />}
      {screen === "chat" && <ChatScreen jobId={j.id} me={session.user.id} otherName={cName} otherPhoto={cust?.photo_path} sub={`${jobName}, ${money(earn)}`} onBack={() => setScreen(null)}
        quick={j.status === "accepted" ? (j.arrived_at ? ["I'm here", "Can you let me in?"] : ["I'm on my way", "Running 10 minutes late", "I'm here"]) : undefined} />}
      {screen === "reportUser" && <ReportScreen name={cName} userId={j.customer_id} jobId={j.id} onBack={() => setScreen(null)} onDone={() => setScreen(null)} />}
      {askTrip && <TripAsk name={cName} onBack={() => setAskTrip(false)} onGo={() => { setAskTrip(false); goNow(); }} />}
      {dlStep && <PhotoScreen jobId={j.id} kind={dlStep === "pickup" ? "before" : "after"} title={dlStep === "pickup" ? "Picked up" : "Delivered"}
        hint={dlStep === "pickup" ? "Take a photo of it in your vehicle, so everyone knows what you picked up." : "Take a photo of it at the door or with the person who took it."}
        onBack={() => setDlStep(null)} onDone={async () => {
          const step = dlStep; setDlStep(null); setBusy(true);
          try {
            if (step === "pickup") { await rpc("picked_up", { p_job: j.id }); toast(`Picked up. ${cName} can see you on the way to ${dl.dropSuburb || "the drop-off"}.`); }
            else {
              if ((j.included?.length ?? 0) > 0) await rpc("tick_items", { p_job: j.id, p_items: j.included });
              await rpc("finish_job", { p_job: j.id }); await stopTrip(j.id); setOnWay(false);
              toast(`Delivered. ${cName} has been asked to confirm.`);
            }
            await load();
          } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
        }} />}
      {(screen === "before" || screen === "after") && <PhotoScreen jobId={j.id} kind={screen} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); }} />}
      {screen === "extra" && <ExtraScreen jobId={j.id} onBack={() => setScreen(null)} onDone={() => { setScreen(null); load(); }} />}
      {screen === "emergency" && <EmergencyScreen jobId={j.id} onBack={() => setScreen(null)} />}
      {screen === "problem" && <ProblemScreen jobId={j.id} onBack={() => setScreen(null)} />}
    </>
  );
}

const dlMaps = (to: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}`;
const whenAt = (d: string) => `${new Date(d).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}, ${hm(d)}`;
const hm = (d: string | null | undefined) => d ? new Date(d).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase() : "";

interface WorkerTerms { kind: "early" | "soon" | "on_way"; fee_cents: number; strike: boolean; emergency_free: boolean; customer: string; eta_at: string | null; eta_changed: boolean; strikes_30: number; strikes_limit: number }

// Cancelling a job you took: free more than 2 hours out; a fee and a strike after that. Running late? Change the time instead.
function WorkerCancelScreen({ job, name, onBack, onEta, onDone }: { job: Job; name: string; onBack: () => void; onEta: () => void; onDone: () => void }) {
  const toast = useToast();
  const rules = useRules();
  const [t, setT] = useState<WorkerTerms | null>(null);
  const [emergency, setEmergency] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadTerms = useCallback(() => { setFailed(false); rpc<WorkerTerms>("worker_cancel_preview", { p_job: job.id }).then(setT).catch((e) => { setFailed(true); toast(errText(e), "err"); }); }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadTerms(); }, [loadTerms]);
  if (!t) return <Screen title="Cancel this job" onBack={onBack}><Loading failed={failed} onRetry={loadTerms} /></Screen>;
  const canEta = !t.eta_changed && t.eta_at && new Date(t.eta_at).getTime() > Date.now();
  return (
    <Screen title="Cancel this job" onBack={onBack}>
      <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column" }}>
        <div className="cp-sec">
          <span className="cp-title">{t.kind === "on_way" ? `You're on the way to ${name}` : t.kind === "soon" ? "The job starts soon" : "Hand the job back"}</span>
          <span className="t16 light" style={{ lineHeight: 1.5 }}>
            {!t.strike ? `Cancelling is free more than ${rules.window / 60} hour${rules.window === 60 ? "" : "s"} before the start. We'll tell ${name}, and the job is offered to other workers.`
              : emergency ? "Tell us what happened. Your first emergency in 90 days has no fee or strike."
              : `If you cancel now, you pay a fee and get a strike. The fee goes to ${name} as credit.`}
          </span>
          {t.strike && !emergency && <div className="row between" style={{ padding: "10px 0 0" }}><span className="t16 light">Your strikes in the last 30 days</span><span className="t17 w5">{t.strikes_30} of {t.strikes_limit}</span></div>}
          {emergency && <textarea className="cp-text" style={{ marginTop: 10, height: 90 }} placeholder="What happened?" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </div>
        {t.strike && !emergency && (canEta || t.emergency_free) && (
          <div className="cp-sec">
            <span className="cp-title">Running late instead?</span>
            {canEta && <button className="choice" style={{ padding: "12px 0" }} onClick={onEta}>
              <span className="t"><b style={{ fontWeight: 500 }}>Update your arrival time</b><span className="t15 light muted">It's free. You can do this once per job, before {hm(t.eta_at)}.</span></span>{Icon.chevron("var(--faint)")}
            </button>}
            {t.emergency_free && <button className="choice" style={{ padding: "12px 0", borderBottom: 0 }} onClick={() => setEmergency(true)}>
              <span className="t"><b style={{ fontWeight: 500 }}>Emergency?</b><span className="t15 light muted">Tell us why. There's no fee or strike the first time.</span></span>{Icon.chevron("var(--faint)")}
            </button>}
          </div>
        )}
        <div style={{ flex: 1 }} />
        <ActionBar>
          <button className="btn stone" style={{ flex: 1 }} onClick={() => (emergency ? setEmergency(false) : onBack())}>{emergency ? "Back" : "Keep the job"}</button>
          <button className="btn danger" style={{ flex: 1.4 }} disabled={busy || (emergency && reason.trim().length <= 3)} onClick={async () => {
            setBusy(true);
            try { await rpc("worker_cancel", { p_job: job.id, p_reason: emergency ? reason.trim() : null }); toast(`Cancelled. ${name} has been told.`); onDone(); }
            catch (e) { toast(errText(e), "err"); setBusy(false); }
          }}>{busy ? "Cancelling…" : emergency ? "Cancel with no fee" : !t.strike ? "Cancel the job" : `Cancel and pay ${money(t.fee_cents)}`}</button>
        </ActionBar>
      </div>
    </Screen>
  );
}

const REASONS = ["Traffic", "Previous job ran over", "Car trouble", "Weather", "Getting gear for the job", "Something else"];

// Running late: change the arrival time once, up to 2 hours later. The customer can accept it or cancel for free.
function EtaScreen({ job, name, onBack, onDone }: { job: Job; name: string; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const base = new Date(job.eta_at ?? job.start_at).getTime();
  const times = [10, 15, 20, 30, 45, 60, 90, 120].map((m) => ({ id: m, label: hm(new Date(base + m * 60000).toISOString()), hint: `${m} minutes later` }));
  const [mins, setMins] = useState<number | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [pick, setPick] = useState<null | "time" | "reason">(null);
  const [busy, setBusy] = useState(false);
  return (
    <Screen title="Update arrival time" onBack={onBack}>
      <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column" }}>
        <div className="cp-sec">
          <div className="row" style={{ gap: 10 }}>
            <div className="field" style={{ flex: 1 }}><span className="k">Current time</span><span className="v">{hm(job.eta_at)}</span></div>
            <button className="field" style={{ flex: 1 }} onClick={() => setPick("time")}><span className="k">New time</span><span className={mins ? "v" : "v ph"}>{mins ? hm(new Date(base + mins * 60000).toISOString()) : "Choose one"}</span></button>
          </div>
          <button className="field" style={{ marginTop: 10 }} onClick={() => setPick("reason")}><span className="k">Reason</span><span className={reason ? "v" : "v ph"} style={{ fontSize: 16, fontWeight: reason ? 500 : 400 }}>{reason ?? "Select a reason"}</span></button>
        </div>
        <Note icon="clock">You can do this once per job. {name} can accept the new time or cancel for free.</Note>
        <div style={{ flex: 1 }} />
        <ActionBar><button className="btn primary block" disabled={!mins || !reason || busy} onClick={async () => {
          setBusy(true);
          try { await rpc("update_eta", { p_job: job.id, p_new_at: new Date(base + mins! * 60000).toISOString(), p_reason: reason }); toast(`${name} has been told`); onDone(); }
          catch (e) { toast(errText(e), "err"); setBusy(false); }
        }}>Send to {name}</button></ActionBar>
        {pick === "time" && <SearchPicker title="New arrival time" placeholder="Search times" options={times} value={mins ? [mins] : []} onClose={() => setPick(null)} onChange={(v) => setMins(Number(v[0]))} />}
        {pick === "reason" && <SearchPicker title="Reason" placeholder="Search reasons" options={REASONS.map((r) => ({ id: r, label: r }))} value={reason ? [reason] : []} onClose={() => setPick(null)} onChange={(v) => setReason(String(v[0]))} />}
      </div>
    </Screen>
  );
}

interface Step { title: string; done: boolean; sub?: string; ready?: boolean; go: () => void }
// Your steps: a progress list (like a delivery tracker). A tick when done, a filled number for the one you're on,
// grey for what's ahead. The name on its own line, one short word under it, an arrow on the right.
function StepList({ steps }: { steps: Step[] }) {
  const now = steps.findIndex((x) => !x.done);
  return (
    <ol className="wj-steps">
      {steps.map((x, i) => {
        const st = x.done ? "done" : i === now ? "now" : "next";
        return (
          <li key={x.title} className={st}>
            <button onClick={x.go}>
              <span className="wj-dot">{x.done ? Icon.tick("#fff", 16) : i + 1}</span>
              <span className="wj-st"><b>{x.title}</b>{(x.sub || st === "now") && <small>{x.sub ?? "Next"}</small>}</span>
              {/* The arrow only when tapping does something now; a step that can't happen yet says when instead. */}
              {x.ready && !x.done && Icon.chevron("#98a2b3")}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function PhotoScreen({ jobId, kind, onBack, onDone, title, hint }: { jobId: string; kind: "before" | "after"; onBack: () => void; onDone: () => void; title?: string; hint?: string }) {
  // Each photo keeps its preview (made once) and whether it's already saved, so Try again only sends the rest.
  const [files, setFiles] = useState<{ file: File; url: string; saved: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = (i: number) => setFiles((fs) => { URL.revokeObjectURL(fs[i].url); return fs.filter((_, k) => k !== i); });
  return (
    <Screen title={title ?? (kind === "before" ? "Before photos" : "After photos")} onBack={onBack}>
      <div className="screen-body" style={{ padding: "24px 20px calc(var(--safe-bottom) + 20px)", display: "flex", flexDirection: "column" }}>
        <p className="t15 light" style={{ marginTop: 0, lineHeight: 1.45 }}>
          {hint ?? (kind === "before" ? "Show how everything looks before you start. These photos protect you." : "Show the finished job from the same spots as your before photos. The customer sees these before confirming.")}
        </p>
        {/* Take them now, or pick ones already on the phone (Grant, 2 Jan 2027: forgot the before photo, took it earlier). */}
        {(() => { const pickIn = (e: React.ChangeEvent<HTMLInputElement>) => {
            const add = Array.from(e.target.files ?? []).map((file) => ({ file, url: URL.createObjectURL(file), saved: false }));
            setFiles((fs) => [...fs, ...add]); setErr(""); e.target.value = "";
          };
          return <div className="ph-two">
            <label className="btn stone">{Icon.camera()} {files.length ? "Take more" : "Take photos"}<input type="file" accept="image/*" capture="environment" multiple hidden onChange={pickIn} /></label>
            <label className="btn stone"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></svg> From your phone<input type="file" accept="image/*" multiple hidden onChange={pickIn} /></label>
          </div>; })()}
        {files.length > 0 && <>
          <div className="photos wj-photos" style={{ marginTop: 14 }}>{files.map((f, i) => (
            <button key={f.url} className="wj-thumb" disabled={busy || f.saved} onClick={() => remove(i)} aria-label={f.saved ? "Saved" : "Remove photo"}>
              <img src={f.url} alt="" />
              <span className="x">{f.saved ? Icon.tick("#fff", 14) : Icon.x("#fff", 14)}</span>
            </button>
          ))}</div>
          <p className="small light muted" style={{ margin: "8px 0 0" }}>Tap a photo to remove it.</p>
        </>}
        {err && <p className="err">{err}</p>}
        <div style={{ marginTop: "auto", paddingTop: 16 }}>
          <button className="btn primary" disabled={busy} style={files.length ? { width: "100%", height: 56 } : { width: "100%", height: 56, opacity: 0.55 }} onClick={async () => {
            if (!files.length) return setErr("Add at least one photo first.");
            setBusy(true); setErr("");
            try {
              for (const f of files) {
                if (f.saved) continue;
                const blob = await shrinkImage(f.file);
                const path = `${jobId}/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
                const up = await sb.storage.from("job-photos").upload(path, blob, { contentType: "image/jpeg" });
                if (up.error) throw up.error;
                const ins = await sb.from("job_photos").insert({ job_id: jobId, kind, path });
                if (ins.error) throw ins.error;
                f.saved = true;
                setFiles((fs) => fs.map((x) => (x.url === f.url ? { ...x, saved: true } : x)));
              }
              onDone();
            } catch (e) { setErr(errText(e)); setBusy(false); }
          }}>{busy ? "Uploading…" : (() => { const n = files.filter((f) => !f.saved).length; return n ? `Save ${n} photo${n === 1 ? "" : "s"}` : files.length ? "Done" : "Save photos"; })()}</button>
        </div>
      </div>
    </Screen>
  );
}

function ExtraScreen({ jobId, onBack, onDone }: { jobId: string; onBack: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Screen title="Ask for more" onBack={onBack}>
      <div className="screen-body" style={{ padding: 16 }}>
        <p className="t15 light" style={{ marginTop: 0, lineHeight: 1.45 }}>Is the job bigger than booked? Ask for more here. The customer must approve it before you do the extra work.</p>
        <div className="stack">
          <label className="field"><span className="k">Extra amount ($)</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="Dollars" /></label>
          <label className="field"><span className="k">Reason</span><textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What extra work is needed?" /></label>
        </div>
        {err && <p className="err">{err}</p>}
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
          <button className="btn primary" disabled={!amount || reason.trim().length < 4 || busy} onClick={async () => {
            const cents = Math.round(Number(amount) * 100);
            if (!Number.isFinite(cents) || cents <= 0) return setErr("Add the extra amount.");
            setBusy(true); setErr("");
            try { await rpc("request_extra", { p_job: jobId, p_amount_cents: cents, p_reason: reason.trim() }); onDone(); }
            catch (e) { setErr(errText(e)); setBusy(false); }
          }}>{busy ? "Sending…" : "Send request"}</button>
        </div>
      </div>
    </Screen>
  );
}

function EmergencyScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const { session } = useSession();
  useEffect(() => {
    if (session) sb.from("incidents").insert({ job_id: jobId, reporter_id: session.user.id, kind: "emergency", details: "Emergency screen opened" }).then(() => {});
  }, [jobId, session]);
  return (
    <Screen tone="danger" title="Emergency" onBack={onBack}>
      <div className="screen-body" style={{ padding: 16 }}>
        <p className="t17" style={{ marginTop: 0, lineHeight: 1.45 }}>If you or anyone is in danger, get to safety and call 000 now. We've been alerted and will contact you.</p>
        <a className="btn danger block" href="tel:000" style={{ height: 64, fontSize: 22 }}>Call 000</a>
        <p className="t15 light muted" style={{ lineHeight: 1.45 }}>Not an emergency, but you feel unsafe? Stop the job, leave, and use Report a problem.</p>
      </div>
    </Screen>
  );
}

function ProblemScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const { session } = useSession();
  const toast = useToast();
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Screen tone="ink" title="Report a problem" onBack={onBack}>
      <div className="screen-body" style={{ padding: 16 }}>
        <label className="field"><span className="k">What's happening?</span><textarea value={details} onChange={(e) => setDetails(e.target.value)} style={{ minHeight: 120 }} /></label>
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
          <button className="btn primary" disabled={details.trim().length < 5 || busy} onClick={async () => {
            if (!session) return;
            setBusy(true);
            const { error } = await sb.from("incidents").insert({ job_id: jobId, reporter_id: session.user.id, kind: "problem", details: details.trim() });
            setBusy(false);
            if (error) { toast(plain(error.message), "err"); return; }
            toast("Sent. We'll be in touch shortly."); onBack();
          }}>Send</button>
        </div>
      </div>
    </Screen>
  );
}

// Before the first trip: what sharing your location means, then the phone's own permission prompt.
function TripAsk({ name, onBack, onGo }: { name: string; onBack: () => void; onGo: () => void }) {
  return (
    <div className="screen" role="dialog" aria-label="Share your location">
      <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column" }}>
        <section className="step-hero">
          <div className="top"><button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button></div>
          <h1>Let {name} see you coming</h1>
          <p>{name} can see when you're nearly there.</p>
        </section>
        <div className="stack" style={{ padding: 20, gap: 16 }}>
          {[["Only on the way", "Sharing starts when you tap I'm on my way. It stops when you tap Start job."],
            [`Only ${name} sees it`, "Nobody else can see it, including other customers and workers."],
            ["Gone after the job", "Your trip is deleted once you arrive."]].map(([b, t]) => (
            <div key={b} className="row" style={{ gap: 12, alignItems: "flex-start" }}><span style={{ flexShrink: 0, display: "flex" }}>{Icon.tick("var(--emerald)", 22)}</span><span className="stack" style={{ gap: 2 }}><span className="t17 w5">{b}</span><span className="t15 light muted">{t}</span></span></div>
          ))}
          <p className="small light muted" style={{ margin: 0, lineHeight: 1.5 }}>{Capacitor.getPlatform() === "android"
            ? <>Your phone will ask to allow location. Select "While using the app". Sharing keeps working while you drive with Maps, and a notification shows while it's on.</>
            : <>Your iPhone will ask to allow location. Select "Allow While Using App". Sharing keeps working while you drive with Maps.</>}</p>
        </div>
        <div style={{ flex: 1 }} />
        <div className="actionbar"><button className="btn stone" style={{ flex: 1 }} onClick={onBack}>Not now</button><button className="btn primary" style={{ flex: 2 }} onClick={onGo}>Allow and go</button></div>
      </div>
    </div>
  );
}
