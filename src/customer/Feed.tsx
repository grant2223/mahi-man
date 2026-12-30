import { CAT_PHOTO, UNS } from "../lib/catPhotos";
import { useEffect, useMemo, useState } from "react";
import { mediaUrls, rpc, sb, type Category } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { jobPay } from "../lib/format";
import { CatIcon, Empty, Icon, Loading, Logo, SearchPicker, useToast } from "../ui/kit";
import { SetSide, SideSwitch } from "../ui/SideSwitch";
import { TabBar } from "../ui/TabBar";
import { AreaPin, ComingSoon, isSoon, useArea, useHere } from "../lib/area";
import { AuthScreen } from "../ui/Auth";
import { OfferScreen, type Offer } from "../worker/Work";
import { WorkerSetup } from "../ui/Verify";

interface FeedJob {
  id: string; job_name: string; category_id: number | null; category: string | null; icon: string; suburb: string;
  asap: boolean; start_at: string; pay_cents: number; has_video: boolean; cover_path: string | null; customer_verified: boolean; distance_km?: number | null;
}

// The last list and categories, so coming back to Do work shows jobs straight away while it refreshes.
let lastJobs: FeedJob[] | null = null;
let lastCats: Category[] = [];

// "Do work": the home screen. Every job open right now, filtered by category.
// A worker still setting up sees the same jobs first, with their progress and one button to finish.
export function Feed({ setup }: { setup?: { done: number; total: number; onFinish: () => void; need?: { photo: boolean; id: boolean; pay: boolean; jobs?: boolean }; onChanged?: () => void } } = {}) {
  const { session, profile, reload } = useSession();
  const toast = useToast();
  // Signed out: Sign in and Join now sit at the top, and tapping a job asks them to sign in first.
  const [auth, setAuth] = useState<null | "join" | "signin" | { job: string }>(null);
  const [open, setOpen] = useState<Offer | null>(null);
  // I'm available before photo, ID and pay are done: the three steps in one run, then straight back to that job.
  const [setupFor, setSetupFor] = useState<Offer | null>(null);
  // The same distance as the list (from where you are), so the two never disagree; the base suburb's is the fallback.
  const openJob = (id: string, km?: number | null) => rpc<Offer | null>("job_preview", { p_job: id }).then((o) => { if (o) setOpen({ ...o, distance_km: km ?? o.distance_km ?? null }); else toast("That job is no longer open. Try another one."); })
    .catch(() => toast("That job didn't open. Check your signal and try again.", "err"));
  // Back from picking their skills (sent there by I'm available): that job opens again.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("job");
    if (id && session) { history.replaceState(history.state, "", "/work"); openJob(id); }
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [jobs, setJobsState] = useState<FeedJob[] | null>(lastJobs);
  const [cats, setCats] = useState<Category[]>(lastCats);
  const setJobs = (j: FeedJob[]) => { lastJobs = j; setJobsState(j); };
  const [cat, setCat] = useState<number | "all">("all");
  const setupNeed = setup?.need ?? (session && !profile?.is_worker ? { photo: !profile?.photo_path, id: profile?.id_status !== "verified" && profile?.id_status !== "pending", pay: false } : undefined);
  // Only open the setup run when something is still to do. With the ID sent and waiting, say so instead.
  const needsSetup = !!setupNeed && (setupNeed.photo || setupNeed.id || setupNeed.pay);
  const idPending = !!setupNeed && !needsSetup && profile?.id_status === "pending";
  const [pick, setPick] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});

  const { area } = useArea();
  const soon = isSoon(area);
  const here = useHere();
  // Jobs near where they are now, nearest first. Without their location, the jobs in their area.
  useEffect(() => {
    let live = true;
    if (!area && !here) return;
    const args = here ? { p_lat: here.lat, p_lng: here.lng } : { p_area: area!.id };
    const load = () => rpc<FeedJob[]>("jobs_feed", args).then((r) => { if (live) setJobs(r); }).catch(() => live && setJobs([]));
    load();
    const t = window.setInterval(load, 30000);
    return () => { live = false; window.clearInterval(t); };
  }, [session?.user.id, area?.id, here?.lat, here?.lng]);

  useEffect(() => {
    if (lastCats.length) return;
    sb.from("categories").select("*").eq("active", true).order("sort").then(({ data }) => { lastCats = (data ?? []) as Category[]; setCats(lastCats); });
  }, []);

  useEffect(() => {
    const paths = (jobs ?? []).map((j) => j.cover_path).filter(Boolean) as string[];
    if (paths.length) mediaUrls(paths).then(setUrls);
  }, [jobs]);

  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const j of jobs ?? []) if (j.category_id) m.set(j.category_id, (m.get(j.category_id) ?? 0) + 1);
    return m;
  }, [jobs]);
  const shown = (jobs ?? []).filter((j) => cat === "all" || j.category_id === cat);
  const catName = cat === "all" ? "All jobs" : cats.find((c) => c.id === cat)?.name ?? "All jobs";

  return (
    <div className="app wk-feed">
      {/* In the app (signed in) this is the Do work tab: its header is lime, like every Do work page (BRAND.md 7b). */}
      <section className={session ? "hero work-hero" : "hero"} style={{ paddingBottom: 24 }}>
        <div className="hero-top" style={{ position: "relative", zIndex: 1 }}>
          <button className="brand" onClick={() => go("/")}><Logo /> Mahi Man</button>
          {!session && <span className="hero-acts"><AreaPin /><button className="btn white small hero-signin" onClick={() => setAuth("signin")}>Sign in</button></span>}
        </div>
        {session ? <SetSide side="work" /> : <SideSwitch side="work" />}
        <img className="mascot" src="/mascot.png" alt="" style={{ top: "auto", bottom: 0, height: 150, right: -40 }} />
        {session ? (
          <h1 className="mid" style={{ position: "relative", margin: "22px 0 6px" }}>Jobs<br />near you</h1>
        ) : (
          <div className="fd-join">
            <h1 className="mid">Looking<br />for work?</h1>
            <button className="btn gold" onClick={() => setAuth("join")}>Join now {Icon.arrow("var(--ink)")}</button>
          </div>
        )}
      </section>

      {soon && <ComingSoon side="work" />}
      <div className="feed-filter" style={soon ? { display: "none" } : undefined}>
        <button className="feed-field" onClick={() => setPick(true)}>
          <span className="stack" style={{ gap: 1 }}>
            <span className="k">Category</span>
            <span className="v">{catName}</span>
          </span>
          {Icon.search("var(--ink)")}
        </button>
        <span className="feed-count">
          <b>{jobs ? shown.length : "–"}</b>
          <span>{here ? "near you" : "open now"}</span>
        </span>
      </div>

      <div className="feed-list" style={soon ? { display: "none" } : undefined}>
        {!jobs && <Loading label="Loading jobs" />}
        {shown.map((j) => (
          <button key={j.id} className="job-row" onClick={() => (session ? openJob(j.id, j.distance_km) : setAuth({ job: j.id }))}>
            {j.cover_path && urls[j.cover_path]
              ? <span className="pic" style={{ backgroundImage: `url("${urls[j.cover_path]}")` }}>{j.has_video && <span className="vid">{Icon.play("#fff")} Video</span>}</span>
              // No job photo to show yet (it opens once you're approved): the kind of work's own photo, never an icon on a green tile.
              : CAT_PHOTO[j.icon] ? <span className="pic" style={{ backgroundImage: `url("${UNS(CAT_PHOTO[j.icon], 240)}")` }}>{j.has_video && <span className="vid">{Icon.play("#fff")} Video</span>}</span>
              : <span className="pic cat-pic"><CatIcon name={j.icon} size={34} />{j.has_video && <span className="vid">{Icon.play("#fff")} Video</span>}</span>}
            <span className="t">
              <span className="cat-label">{j.category ?? "Job"}</span>
              <b>{j.job_name}</b>
              <span>{j.suburb}{j.distance_km != null ? `, ${j.distance_km} km` : ""}, {j.asap ? "Starts now" : dayTime(j.start_at)}</span>
            </span>
            <span className="p">{jobPay(j.pay_cents)}</span>
          </button>
        ))}
        {jobs && shown.length === 0 && (
          // Empty state (BRAND.md 4): the mascot, one bold line, one short line, the action.
          <Empty title={cat === "all" ? "No open jobs right now" : `No ${catName.toLowerCase()} jobs right now`} line="New jobs come in all day. Get set up so you can take the next one.">
            <div className="row" style={{ gap: 10, marginTop: 6 }}>
              {cat !== "all" && <button className="btn stone" onClick={() => setCat("all")}>See all jobs</button>}
              <button className="btn primary" onClick={() => (setup ? setup.onFinish() : go("/work"))}>{setup ? "Finish your profile" : "Get set up"} {Icon.arrow("#fff")}</button>
            </div>
          </Empty>
        )}
      </div>
      <TabBar on="work" />
      {auth && <AuthScreen start={auth === "join" ? "up" : "in"} title={auth === "join" ? "Join Mahi Man" : "Sign in"} quick="worker" nameTitle="Your details"
        reason={auth === "join" ? "Join to find work near you." : typeof auth === "object" ? "Sign in to see this job." : "Sign in with your email and password."}
        onBack={() => setAuth(null)}
        onDone={async () => { const a = auth; setAuth(null); await rpc("become_worker").catch(() => {}); await reload(); if (typeof a === "object" && a) openJob(a.job); else go("/work", true); }} />}
      {open && <OfferScreen o={open} pilot trade={null} onBack={() => setOpen(null)} onPass={() => setOpen(null)} onOffered={() => setOpen(null)} onGone={() => setOpen(null)} onOwing={() => setOpen(null)}
        beforeFirst={needsSetup ? () => { setSetupFor(open); setOpen(null); }
          : setup?.need?.jobs ? () => { const id = open.id; toast("Pick the jobs you do, then say you're available."); setOpen(null); go(`/settings?skills=1&job=${id}`); }
          : idPending ? async () => {
            // Look again first: the ID may have been approved since the app opened.
            const { data } = await sb.from("profiles").select("id_status").eq("id", session!.user.id).single();
            if ((data as { id_status?: string } | null)?.id_status === "verified") { await reload(); setup?.onChanged?.(); return false; }
            toast("We're checking your ID. You can say you're available once it's verified.");
          } : undefined} />}
      {setupFor && setupNeed && needsSetup && <WorkerSetup need={setupNeed} onClose={() => setSetupFor(null)} onDone={() => { const o = setupFor; setSetupFor(null); setup?.onChanged?.(); setOpen(o); }} />}

      {pick && (
        <SearchPicker title="Show jobs in" placeholder="Search categories" value={[cat]}
          options={[{ id: "all", label: "All jobs", right: String(jobs?.length ?? 0) },
            ...cats.map((c) => ({ id: c.id, label: c.name, right: String(counts.get(c.id) ?? 0) }))]}
          onClose={() => setPick(false)} onChange={(v) => setCat(v[0] === "all" ? "all" : Number(v[0]))} />
      )}
    </div>
  );
}

// "Today 2:00 pm", "Tomorrow 8:00 am", "Sun 9:00 am", in the viewer's own time.
function dayTime(iso: string) {
  const day = (d: Date) => d.toLocaleDateString("en-AU", {});
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();
  const now = new Date();
  if (day(d) === day(now)) return `Today ${time}`;
  if (day(d) === day(new Date(now.getTime() + 864e5))) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString("en-AU", { weekday: "short" })} ${time}`;
}
