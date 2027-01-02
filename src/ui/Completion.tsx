import { CUSTOMER_KEYS, FaceRow, WORKER_KEYS } from "./Ratings";
import { useEffect, useState, type ReactNode } from "react";
import { rpc, sb, type Dispute, type Job, type PersonCard, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { money, shrinkImage } from "../lib/format";
import { Icon, Loading, Logo, SearchPicker, StepHero, useToast } from "./kit";
import { inviteText, shareLink, SITE } from "../lib/share";

/* The end of a job, for both sides: get paid, pay, confirm, review, and sort out problems. */


/** Where the job is (29 Dec, from a lime laundry-tracking card and Live Activity delivery cards): one lime card,
 *  what's done on the left, what's next on the right, a dotted arrow between. Replaces the figures row and bars. */
export function JobLeg({ from, to }: { from: [string, string]; to: [string, string] }) {
  return (
    <div className="jleg">
      <span className="jleg-end"><small>{Icon.tick("#0b3d2c", 16)}{from[0]}</small><b>{from[1]}</b></span>
      <span className="jleg-line" aria-hidden="true"><i />{Icon.arrow("#0b3d2c")}</span>
      <span className="jleg-end to"><small>{to[0]}</small><b>{to[1]}</b></span>
    </div>
  );
}

export function DoneHero({ jobName, onBack, figs, lime, leg }: { jobName: string; step?: number; onBack?: () => void; figs?: [string, string][]; lime?: boolean; leg?: { from: [string, string]; to: [string, string] };
  /** Old props, no longer shown: the figures say it (28 Dec, no explanation lines). */ label?: string; big?: string; sub?: string }) {
  // Laid out like the job page: the job name as the title, then each fact as a small label over its value, side by side.
  return (
    <section className="hero cp-hero dh2">
      <div className="hero-top cp-top">
        {onBack ? <button className="cx-back" onClick={onBack} aria-label="Back to jobs">{Icon.back("#fff")}</button>
          : <button className="brand" onClick={() => go("/")}><Logo /> Mahi Man</button>}
      </div>
      <h1 className="wj-title">{jobName}</h1>
      {leg ? <JobLeg from={leg.from} to={leg.to} />
        : figs && <div className="wj-figs dh2-figs">{figs.map(([k, v], i) => <span key={k}><small>{k}</small><b className={i === 0 && lime ? "lime" : ""}>{v}</b></span>)}</div>}
    </section>
  );
}

// rate: for an hourly, daily or per-visit job, "About 2 hours at $80 an hour", shown under the job.
export function PriceRows({ title, jobName, priceCents, extras, totalLabel, rate }: { title?: string; jobName: string; priceCents: number; extras: { reason: string; amount_cents: number }[]; totalLabel: string; rate?: string }) {
  const total = priceCents + extras.reduce((a, e) => a + e.amount_cents, 0);
  return (
    <div className="cp-sec">
      {title && <h2 className="sh cp-title">{title}</h2>}
      <div className="cp-row"><span>{jobName}{rate && <small className="cp-rate">{rate}</small>}</span><span>{money(priceCents)}</span></div>
      {extras.map((e, i) => <div key={i} className="cp-row"><span>Extra approved: {e.reason}</span><span>{money(e.amount_cents)}</span></div>)}
      <div className="cp-total"><span>{totalLabel}</span><span>{money(total)}</span></div>
    </div>
  );
}

export function Note({ icon, children }: { icon: "clock" | "lock"; children: ReactNode }) {
  return (
    <div className="cp-note">
      {icon === "clock" ? Icon.clockLine("var(--muted)") : Icon.lockLine("var(--emerald)")}
      <span>{children}</span>
    </div>
  );
}

export function ActionBar({ children }: { children: ReactNode }) {
  return <div className="actionbar">{children}</div>;
}

/* ---------- Reviews ---------- */
// "Would you recommend them?", then each thing that matters rated with faces. Customers rate workers on five, workers rate customers on four.
export function ReviewView({ jobId, jobName, done, other, isWorker, onDone, leg }: {
  leg?: { from: [string, string]; to: [string, string] };
  jobId: string; jobName: string; done: string; person?: PersonCard | null; about?: string; other: string; isWorker: boolean; onDone: () => void;
}) {
  const toast = useToast();
  const keys = isWorker ? CUSTOMER_KEYS : WORKER_KEYS;
  const [rec, setRec] = useState<boolean | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [showPhotos, setShowPhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [asked, setAsked] = useState(false);
  // Both sides already pass the right name: a business name in full, else a first name. Never cut "Test Cafe" to "Test".
  const first = other;
  const ready = rec !== null && keys.every((x) => scores[x.k]);
  if (saved) {
    return (
      <div className="app" style={{ background: "var(--card)" }}>
        <section className="hero cp-hero" style={{ paddingBottom: 30 }}>
          <span className="row t15 light" style={{ gap: 8, color: "rgba(255,255,255,0.85)" }}>{Icon.tick("var(--lime)", 16)}Review saved</span>
          <h1 className="mid" style={{ margin: "14px 0 8px" }}>Know someone who'd use this?</h1>
          <span className="sub">{isWorker ? "Invite mates who want to earn extra cash, or anyone who needs a hand with a job." : "Invite anyone who needs a hand with a job, or mates who want to earn extra cash."}</span>
        </section>
        <div className="cp-invite-pic"><img src="/tradies/crew.webp" alt="" /></div>
        <ActionBar>
          <button className="btn stone" style={{ flex: 1 }} onClick={onDone}>Done</button>
          <button className="btn primary" style={{ flex: 2 }} onClick={async () => {
            const r = await shareLink(inviteText, SITE);
            if (r === "copied") toast("Link copied. Paste it in a message.");
            if (r !== "none") onDone();
          }}>Invite a mate</button>
        </ActionBar>
      </div>
    );
  }
  return (
    <div className="app" style={{ background: "var(--card)" }}>
      <section className="hero cp-hero" style={{ paddingBottom: 26 }}>
        {leg ? <><h1 className="wj-title">{jobName}</h1><JobLeg from={leg.from} to={leg.to} /></>
          : <span className="row t15 light" style={{ gap: 8, color: "rgba(255,255,255,0.85)" }}>{Icon.tick("var(--lime)", 16)}{jobName}, {done.toLowerCase()}</span>}
        <h1 className="mid" style={{ margin: "22px 0 0", fontSize: 28, lineHeight: 1.1 }}>Would you recommend {first}?</h1>
      </section>
      <div className="rec-yn">
        <button className={`btn ${rec === true ? "primary" : "stone"}`} onClick={() => setRec(true)} aria-pressed={rec === true}>{rec === true && Icon.tick("#fff", 20)} Yes</button>
        <button className={`btn ${rec === false ? "primary" : "stone"}`} onClick={() => setRec(false)} aria-pressed={rec === false}>{rec === false && Icon.tick("#fff", 20)} No</button>
      </div>
      {keys.map((x) => <FaceRow key={x.k} label={x.label} q={x.q} value={scores[x.k] ?? 0} onChange={(n) => setScores({ ...scores, [x.k]: n })} />)}
      <div className="cp-sec" style={{ gap: 10 }}>
        {/* Words are what people read (Grant, 2 Jan 2027): ask for them plainly, with a prompt of what to say. */}
        <label className="cp-label" htmlFor="rv">Tell others what {first} was like</label>
        <textarea id="rv" className="cp-text" style={{ height: 110 }} value={comment} maxLength={600} onChange={(e) => setComment(e.target.value)}
          placeholder={isWorker ? "Was it easy to find and get in? Were they clear about the job? Would you work for them again?" : "What did they do? How was the finished job? Would you book them again?"} />
        <span className={`rv-nudge${comment.trim().length >= 20 ? " ok" : ""}`}>{comment.trim().length >= 20 ? "Thanks, that helps people choose." : "A few words help people choose. Reviews with words get read the most."}</span>
        {!isWorker && (
          <button className={showPhotos ? "tick-item pf-ok on" : "tick-item pf-ok"} aria-pressed={showPhotos} onClick={() => setShowPhotos(!showPhotos)}>
            <span className="box">{showPhotos && Icon.tick("#fff", 16)}</span>
            <span>Let {first} show the after photos on their profile<small className="small light muted" style={{ display: "block" }}>Only your suburb is shown, never your address.</small></span>
          </button>
        )}
      </div>
      <Note icon="lock">{first} sees your review once they've reviewed you, or after 7 days. Neither of you can change it after that.</Note>
      <div style={{ flex: 1 }} />
      <ActionBar>
        <button className="btn stone" style={{ flex: 1 }} onClick={() => { try { localStorage.setItem(`mm-review-later-${jobId}`, "1"); } catch { /* fine */ } onDone(); }}>Later</button>
        <button className="btn primary" style={{ flex: 2 }} disabled={!ready || busy} onClick={async () => {
          // No words yet: ask once, then a second tap saves it as it is.
          if (comment.trim().length < 5 && !asked) { setAsked(true); toast("Add a few words about the job, or tap Save again.", "wait"); document.getElementById("rv")?.focus(); return; }
          setBusy(true);
          try {
            await rpc("leave_review", { p_job: jobId, p_recommend: rec, p_scores: scores, p_comment: comment });
            if (!isWorker && !showPhotos) await rpc("set_portfolio_ok", { p_job: jobId, p_ok: false });
            setSaved(true); setBusy(false);
          }
          catch (e) { toast(errText(e), "err"); setBusy(false); }
        }}>{busy ? "Saving…" : ready ? "Save review" : "Answer every question"}</button>
      </ActionBar>
    </div>
  );
}

export function reviewSkipped(jobId: string) {
  try { return localStorage.getItem(`mm-review-later-${jobId}`) === "1"; } catch { return false; }
}

/* ---------- Report a problem (either side, once the job is finished) ---------- */
const REASONS_CUSTOMER = ["Job not finished", "Not done properly", "Something was damaged", "Asked for more money", "Didn't turn up", "Felt unsafe", "Something else"];
const REASONS_WORKER = ["Not paid", "Paid less than agreed", "The job was bigger than booked", "Couldn't get in", "Felt unsafe", "Something else"];
const FIX_CUSTOMER = (w: string) => [`${w} comes back to finish it`, "I pay part of the price", "I pay nothing", "Something else"];
const FIX_WORKER = (c: string) => [`${c} pays the full amount`, `${c} pays the rest`, "Something else"];

export function ProblemScreen({ job, jobName, otherName, isWorker, onBack, onDone }: {
  job: Job; jobName: string; otherName: string; isWorker: boolean; onBack: () => void; onDone: () => void;
}) {
  const { session } = useSession();
  const [reason, setReason] = useState(isWorker ? "Not paid" : "");
  const [fix, setFix] = useState("");
  const [details, setDetails] = useState("");
  const [files, setFiles] = useState<{ blob: Blob; url: string; video: boolean; name: string }[]>([]);
  const [pick, setPick] = useState<null | "reason" | "fix">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const reasons = isWorker ? REASONS_WORKER : REASONS_CUSTOMER;
  const fixes = isWorker ? FIX_WORKER(otherName) : FIX_CUSTOMER(otherName);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  async function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (next.length >= 6) break;
      const video = f.type.startsWith("video/");
      if (video && f.size > 50 * 1024 * 1024) { setErr("That video is too big. Record a shorter one."); continue; }
      let blob: Blob = f;
      if (!video) { try { blob = await shrinkImage(f); } catch { /* keep */ } }
      next.push({ blob, url: URL.createObjectURL(blob), video, name: f.name });
    }
    setFiles(next);
  }

  async function send() {
    setErr("");
    if (!reason) return setErr("Select what went wrong.");
    if (!fix) return setErr("Select what would put it right.");
    if (details.trim().length < 10) return setErr("Tell us a little more about what happened.");
    if (!session) return;
    setBusy(true);
    try {
      const paths: string[] = [];
      for (const f of files) {
        const ext = f.video ? (f.name.split(".").pop() || "mp4").toLowerCase() : "jpg";
        const p = `${session.user.id}/dispute-${job.id}-${crypto.randomUUID()}.${ext}`;
        const { error } = await sb.storage.from("job-media").upload(p, f.blob, { contentType: f.video ? (f.blob.type || "video/mp4") : "image/jpeg" });
        if (error) throw new Error("A photo didn't upload. Check your signal and try again.");
        paths.push(p);
      }
      await rpc("report_job_problem", { p_job: job.id, p_reason: reason, p_fix: fix, p_details: details.trim(), p_media: paths });
      onDone();
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <div className="screen" role="dialog" aria-label="Report a problem" style={{ background: "var(--card)" }}>
      <StepHero title="Report a problem" sub={`${jobName} with ${otherName}`} onBack={onBack} />
      <div className="screen-body" style={{ padding: "22px 16px 0", display: "flex", flexDirection: "column", gap: 22, background: "var(--card)" }}>
        <div className="stack" style={{ gap: 8 }}>
          <span className="cp-label">What went wrong?</span>
          <button className="cp-select" onClick={() => setPick("reason")}><span className={reason ? "" : "ph"}>{reason || "Select a reason"}</span>{Icon.down("var(--ink)")}</button>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <span className="cp-label">What would put it right?</span>
          <button className="cp-select" onClick={() => setPick("fix")}><span className={fix ? "" : "ph"}>{fix || "Select an option"}</span>{Icon.down("var(--ink)")}</button>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <label className="cp-label" htmlFor="pd">Tell us what happened</label>
          <textarea id="pd" className="cp-text" style={{ height: 120 }} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <span className="cp-label">Photos or video</span>
          <div className="cp-media">
            {files.map((f, i) => (
              <button key={f.url} className="cp-thumb" onClick={() => setFiles(files.filter((_, k) => k !== i))} aria-label="Remove">
                {f.video ? <video src={f.url} muted playsInline /> : <img src={f.url} alt="" />}
                <span className="x">{Icon.x("#fff", 14)}</span>
              </button>
            ))}
            {files.length < 6 && (
              <label className="cp-thumb add" aria-label="Add photo or video">
                {Icon.plus("var(--emerald)")}
                <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
        </div>
        <div className="stack" style={{ gap: 8, padding: "16px 0" }}>
          <h3 className="sh" style={{ margin: 0 }}>What happens next</h3>
          <span className="t15 light muted" style={{ lineHeight: 1.5 }}>
            {otherName} is told straight away and has 24 hours to give their side. {isWorker ? "" : "Don't pay until it's sorted. "}We look at the photos, the messages and both sides, and decide within 2 business days.
          </span>
        </div>
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      </div>
      <ActionBar>
        <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={send}>{busy ? "Sending…" : "Send to Mahi Man"}</button>
      </ActionBar>
      {pick === "reason" && <SearchPicker title="What went wrong?" value={[reason]} options={reasons.map((r) => ({ id: r, label: r }))} onClose={() => setPick(null)} onChange={(v) => setReason(String(v[0]))} />}
      {pick === "fix" && <SearchPicker title="What would put it right?" value={[fix]} options={fixes.map((r) => ({ id: r, label: r }))} onClose={() => setPick(null)} onChange={(v) => setFix(String(v[0]))} />}
    </div>
  );
}

/* ---------- A dispute that's open, or just decided ---------- */
const OUTCOME: Record<string, string> = {
  pay_full: "Paid in full", return_finish: "Job finished, then paid in full", part: "Part payment", nothing: "Nothing owed", agreed: "Sorted between you",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "long", hour: "numeric", minute: "2-digit" }).replace(",", "");

export function DisputeView({ job, jobName, otherName, isWorker, onChanged, onBack }: { job: Job; jobName: string; otherName: string; isWorker: boolean; onChanged: () => void; onBack?: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Dispute | null | undefined>(undefined);
  const [reply, setReply] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { rpc<Dispute[]>("my_dispute", { p_job: job.id }).then((r) => setD(r[0] ?? null)).catch(() => setD(null)); }, [job.id, job.status]);
  const top = (
    <div className="hero-top cp-top">
      {onBack ? <span className="row" style={{ gap: 10, minWidth: 0 }}><button className="cx-back" onClick={onBack} aria-label="Back to jobs">{Icon.back("#fff")}</button><span className="t17 w5">{jobName}</span></span>
        : <><button className="brand" onClick={() => go("/")}><Logo /> Mahi Man</button><span className="jn">{jobName}</span></>}
    </div>
  );
  if (d === undefined) return <div className="app"><section className="hero cp-hero">{top}</section><Loading /></div>;
  // No dispute on record (refunded or closed by Mahi Man): say where it ended, with a way to ask.
  if (!d) {
    return (
      <div className="app">
        <section className="hero cp-hero">
          {top}
          <span className="label" style={{ marginTop: 18 }}>This job</span>
          <span className="big" style={{ fontSize: 48, letterSpacing: -1, lineHeight: 1 }}>{job.status === "refunded" ? "Refunded" : "Closed"}</span>
          <span className="sub" style={{ marginTop: 6 }}>{job.status === "refunded" ? `The payment for this job was refunded${isWorker ? ` to ${otherName}` : ""}.` : "This job is closed."} Questions? We can help.</span>
        </section>
        <div style={{ flex: 1 }} />
        <ActionBar>
          <button className="btn primary" style={{ flex: 1 }} onClick={() => go("/support")}>Get help</button>
        </ActionBar>
      </div>
    );
  }

  const decideBy = d.decide_by ? new Date(d.decide_by) : null;
  const big = decideBy ? decideBy.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) : "Soon";
  const mine = d.reporter_is_me;
  const steps = [
    { done: true, title: mine ? "You reported it" : `${d.reporter_name} reported a problem`, note: `${d.reason}, ${when(d.created_at)}` },
    d.response
      ? { done: true, title: mine ? `${otherName} gave their side` : "You gave your side", note: when(d.responded_at!) }
      : { done: false, title: mine ? `${otherName} gives their side` : "Give your side", note: d.respond_by ? `By ${when(d.respond_by)}` : "Within 24 hours" },
    { done: d.resolved, title: "Mahi Man decides", note: d.resolved && d.outcome ? OUTCOME[d.outcome] ?? "Decided" : "We look at the photos, the messages and both sides." },
    { done: d.resolved, title: "You both hear from us", note: "You get an alert in the app." },
  ];

  return (
    <div className="app">
      <section className="hero cp-hero">
        {top}
        <span className="label" style={{ marginTop: 18 }}>{d.resolved ? "Decided" : "We're looking into it"}</span>
        {/* An outcome is words ("Job finished, then paid in full"), so it wraps at a smaller size; a date fits on one line. */}
        <span className="big" style={d.resolved ? { fontSize: 34, letterSpacing: -0.5, lineHeight: 1.1, whiteSpace: "normal" } : { fontSize: 48, letterSpacing: -1, lineHeight: 1, whiteSpace: "normal" }}>{d.resolved ? OUTCOME[d.outcome ?? ""] ?? "Done" : big}</span>
        <span className="sub" style={{ marginTop: 6 }}>{d.resolved ? (d.amount_cents != null ? `Amount owed: ${money(d.amount_cents)}` : "") : "We will decide by 5 pm on this day at the latest."}</span>
      </section>

      {d.resolved && d.decision_note && (
        <div className="cp-sec">
          <h2 className="sh cp-title">From Mahi Man</h2>
          <span className="t16 light" style={{ lineHeight: 1.5 }}>{d.decision_note}</span>
        </div>
      )}

      <div className="cp-steps">
        {steps.map((s) => (
          <div key={s.title} className="cp-step">
            <span className="ic">{s.done ? Icon.tick("var(--emerald)") : Icon.clockLine("var(--muted)")}</span>
            <span className="t"><b>{s.title}</b><span>{s.note}</span></span>
          </div>
        ))}
      </div>

      <div className="cp-plain">
        <h3 className="sh" style={{ margin: 0 }}>{mine ? "What you said" : `What ${d.reporter_name} said`}</h3>
        <span className="t15 light muted" style={{ lineHeight: 1.45 }}>{d.fix ? `${d.fix}. ` : ""}"{d.details}"</span>
      </div>
      {d.response && (
        <div className="cp-plain">
          <h3 className="sh" style={{ margin: 0 }}>{mine ? `${otherName}'s side` : "Your side"}</h3>
          <span className="t15 light muted" style={{ lineHeight: 1.45 }}>"{d.response}"</span>
        </div>
      )}
      {!d.resolved && <Note icon="lock">{isWorker ? "" : "Don't pay until we decide. "}Reviews stay closed until then.</Note>}
      <div style={{ flex: 1 }} />
      {!d.resolved && (
        <ActionBar>
          <button className="btn stone" style={{ flex: 1 }} onClick={() => go("/support")}>Get help</button>
          {mine && d.response && (
            <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={async () => {
              setBusy(true);
              try { await rpc("dispute_accept_offer", { p_job: job.id }); toast("The problem is sorted and the dispute is closed."); onChanged(); } catch (e) { toast(errText(e), "err"); setBusy(false); }
            }}>Accept {otherName}'s offer</button>
          )}
          {!mine && !d.response && <button className="btn primary" style={{ flex: 1 }} onClick={() => setReply(true)}>Give your side</button>}
        </ActionBar>
      )}

      {reply && (
        <div className="screen" role="dialog" aria-label="Give your side" style={{ background: "var(--card)" }}>
          <StepHero title="Give your side" sub={`${d.reporter_name} says: ${d.reason}`} onBack={() => setReply(false)} />
          <div className="screen-body" style={{ padding: "22px 16px 0", display: "flex", flexDirection: "column", gap: 10, background: "var(--card)" }}>
            <label className="cp-label" htmlFor="rs">What happened, and what would you offer?</label>
            <textarea id="rs" className="cp-text" style={{ height: 160 }} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
            <span className="t15 light muted" style={{ lineHeight: 1.45 }}>{d.reporter_name} sees this. If they agree to it, the dispute closes straight away.</span>
          </div>
          <ActionBar>
            <button className="btn primary" style={{ flex: 1 }} disabled={busy || text.trim().length < 5} onClick={async () => {
              setBusy(true);
              try { await rpc("dispute_respond", { p_job: job.id, p_text: text.trim() }); setReply(false); toast("Your side was sent."); const r = await rpc<Dispute[]>("my_dispute", { p_job: job.id }); setD(r[0] ?? null); }
              catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
            }}>Send</button>
          </ActionBar>
        </div>
      )}
    </div>
  );
}

// 0412345678 -> 0412 345 678; emails and ABNs as they are.
export function showPayid(p: string) {
  return /^04\d{8}$/.test(p) ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p;
}
