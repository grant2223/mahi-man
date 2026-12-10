import { useCallback, useEffect, useState, type ReactNode } from "react";
import { firstPhoto, mediaUrls, sb, type Job } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { money, whenLabel } from "../lib/format";
import { Icon, Loading } from "../ui/kit";
import { TabBar } from "../ui/TabBar";

const STATUS: Record<string, string> = {
  awaiting_payment: "Not booked yet", searching: "Finding someone", accepted: "Booked", in_progress: "In progress",
  finished: "Confirm it's done", confirmed: "Done", disputed: "Under review", cancelled: "Cancelled", refunded: "Refunded", expired: "Closed",
};

// Jobs still under way show first; everything else is a past job.
const LIVE = ["awaiting_payment", "searching", "accepted", "in_progress", "finished", "disputed"];

export function MyJobs() {
  const { session } = useSession();
  const [jobs, setJobs] = useState<(Job & { job_types: { name: string }; job_media: { path: string; kind: string; sort: number }[] })[] | null>(null);
  const [pics, setPics] = useState<Record<string, string>>({});
  // The list couldn't load: show Try again, never "No jobs yet".
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    if (!session) return;
    setFailed(false);
    sb.from("jobs").select("*, job_types(name), job_media(path,kind,sort)").eq("customer_id", session.user.id).order("created_at", { ascending: false }).limit(50)
      .then(({ data, error }) => { if (error) { setFailed(true); return; } setJobs((data ?? []) as never); }, () => setFailed(true));
  }, [session]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (jobs?.length) mediaUrls(jobs.map((j) => firstPhoto(j.job_media)).filter(Boolean) as string[]).then(setPics); }, [jobs]);

  return (
    <div className="app" style={{ background: "var(--card)" }}>
      <section className="hero short">
        <div className="hero-top">
          <button className="back" onClick={() => (history.length > 1 ? history.back() : go("/post"))} aria-label="Back">{Icon.back("#fff")}</button>
        </div>
        <h1 className="mid">Your jobs</h1>
        <p className="lede">Every job you've posted</p>
      </section>
      {!jobs && <Loading failed={failed} onRetry={load} />}
      {jobs?.length === 0 && (
        <div className="seg seg-pad myj-first">
          <h2 className="sh">No jobs yet</h2>
          <span className="t15 light muted" style={{ lineHeight: 1.45, paddingBottom: 10 }}>Jobs you post show here, so you can follow them and post them again.</span>
        </div>
      )}
      {jobs && jobs.length > 0 && (() => {
        const live = jobs.filter((j) => LIVE.includes(j.status)), past = jobs.filter((j) => !LIVE.includes(j.status));
        const row = (j: (typeof jobs)[number]): ReactNode => (
          <button key={j.id} className="li" onClick={() => go(`/job/${j.id}`)}>
            {(() => { const p = firstPhoto(j.job_media); return p && pics[p] ? <span className="li-pic" style={{ backgroundImage: `url("${pics[p]}")` }} /> : null; })()}
            <span className="t">
              <b>{j.title || j.job_types?.name || "Job"}</b>
              <span>{whenLabel(j.asap, j.start_at)}, {j.price_cents > 0 ? money(j.price_cents + j.extra_cents + (j.payment_intent_id ? j.fee_cents : 0)) : "Priced by quote"}</span>
              <span className={`myj-st${j.status === "finished" ? " em" : ""}`}>{j.status === "searching" && j.trade ? "Getting quotes" : STATUS[j.status]}</span>
            </span>
            {Icon.chevron("var(--faint)")}
          </button>
        );
        return (<>
          {live.length > 0 && <div className="seg seg-pad myj myj-first"><h2 className="sh">Happening now</h2>{live.map(row)}</div>}
          {past.length > 0 && <div className={live.length ? "seg seg-pad myj" : "seg seg-pad myj myj-first"}><h2 className="sh">Past jobs</h2>{past.map(row)}</div>}
        </>);
      })()}
      <div className="footer">
        <button className="btn primary" style={{ flex: 1 }} onClick={() => go("/post")}>Post a job</button>
      </div>
      <TabBar on="help" />
    </div>
  );
}
