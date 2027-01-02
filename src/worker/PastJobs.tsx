import { useEffect, useState } from "react";
import { firstPhoto, mediaUrls, sb, type Job } from "../lib/supabase";
import { useSession } from "../lib/session";
import { money, pastDay } from "../lib/format";
import { PastJobView } from "./PastJob";

// A worker's past jobs. They sit in Profile > Work, never on the Jobs near you screen.
export function WorkPastJobs() {
  const { session } = useSession();
  const [jobs, setJobs] = useState<(Job & { job_types: { name: string }; job_media: { path: string; kind: string; sort: number }[] })[]>([]);
  const [pics, setPics] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (jobs.length) mediaUrls(jobs.map((j) => firstPhoto(j.job_media)).filter(Boolean) as string[]).then(setPics); }, [jobs]);
  useEffect(() => {
    if (!session) return;
    sb.from("jobs").select("*, job_types(name), job_media(path,kind,sort)").eq("worker_id", session.user.id).in("status", ["finished", "confirmed", "disputed", "refunded", "cancelled"])
      .order("accepted_at", { ascending: false }).limit(20).then(({ data }) => setJobs((data ?? []) as never));
  }, [session]);
  if (!jobs.length) return null;
  return (
    <>
      <h2 className="p5-h sh jl2-strap">Past jobs</h2>
      <section className="p5-panel p5-past">
        {jobs.map((j) => (
          <button key={j.id} className="li" style={{ paddingLeft: 0, paddingRight: 0, width: "100%", border: 0, background: "none", font: "inherit", textAlign: "left", cursor: "pointer" }} onClick={() => setOpen(j.id)}>
            {(() => { const p = firstPhoto(j.job_media); return p && pics[p] ? <span className="li-pic" style={{ backgroundImage: `url("${pics[p]}")` }} /> : null; })()}
            <span className="t"><b>{j.title || j.job_types?.name || "Job"}</b><span>{pastDay(j.start_at)}</span></span>
            <span className={j.status === "confirmed" ? "t15 w5 em" : "small muted"}>{j.status === "confirmed" ? money(j.price_cents + (j.extra_cents ?? 0)) : j.status === "finished" ? "Waiting for confirmation" : j.status === "disputed" ? "Under review" : j.status === "cancelled" ? "Cancelled" : "Refunded"}</span>
          </button>
        ))}
      </section>
      {open && <PastJobView id={open} onBack={() => setOpen(null)} />}
    </>
  );
}
