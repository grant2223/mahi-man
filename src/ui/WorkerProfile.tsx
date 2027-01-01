import { TopChecked, type TopCheck } from "../worker/TopTradie";
import { useEffect, useRef, useState } from "react";
import { avatarUrl, mediaUrls, rpc, type Work, type WorkPhoto, workPhotoUrls, plain } from "../lib/supabase";
import { CatIcon, Icon, Loading, Screen } from "./kit";
import { VerifiedTick } from "../customer/Offers";
import type { Scores } from "./Ratings";
import { useSession } from "../lib/session";
import { heart } from "../customer/People";
import { cardName } from "../lib/format";

interface Portfolio {
  top_checks?: TopCheck[] | null;
  name: string; age: number | null; photo: string | null; verified: boolean; since: string; suburb: string | null;
  jobs: number; scores: Scores | null; turns_up: number | null;
  sections: Work[];
  creds: { name: string; expiry: string | null }[];
  driver?: boolean; licence_class?: string | null; vehicles?: string[]; online?: boolean;
  // A business: its name, logo, one line about it and a 30-second video. Only what Mahi Man has checked shows here.
  business?: { name: string; logo: string | null; about: string | null; video: string | null; poster: string | null; seconds: number | null } | null;
}

const monthYear = (d: string) => new Date(d).toLocaleDateString("en-AU", { month: "short", year: "numeric" });
const lcFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const yearsLine = (y: number | null) => y == null || y === 0 ? "" : y >= 10 ? "10+ yrs" : `${y} yr${y === 1 ? "" : "s"}`;

// A worker's work, built from their finished jobs: the kind of work in the customer's job first.
// The same profile wherever a customer meets a worker: their offer, their card's link, Your people.
// From the card or Your people it also has Save and Book (a job sent to them first).
export function WorkerProfile({ workerId, category = null, onBack, onBook }: { workerId: string; category?: number | null; onBack: () => void; onBook?: () => void }) {
  const { session } = useSession();
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (onBook && session) rpc<boolean>("is_saved_worker", { p_key: workerId }).then((v) => setSaved(!!v)).catch(() => {}); }, [workerId, session, onBook]);
  // Every customer can save the people they like.
  const toggle = () => {
    setSaved(!saved); rpc(saved ? "unsave_worker" : "save_worker", saved ? { p_worker: workerId } : { p_worker: workerId, p_heart: true }).catch(() => setSaved(saved));
  };
  const [p, setP] = useState<Portfolio | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  useEffect(() => {
    rpc<Portfolio | null>("worker_portfolio_v2", { p_worker: workerId, p_category: category }).then(async (r) => {
      if (!r) { setErr("This profile isn't available."); return; }
      setP(r);
      const b = r.business;
      const [w, m] = await Promise.all([workPhotoUrls(r.sections.flatMap((s) => s.photos)), mediaUrls(b ? [b.logo, b.video, b.poster].filter((x): x is string => !!x) : [])]);
      setUrls({ ...w, ...m });
    }).catch((e) => setErr(plain(e.message)));
  }, [workerId, category]);
  const first = p?.name.split(" ")[0] ?? "";
  const face = avatarUrl(p?.photo);
  const rec = p?.scores?.reviewed ? `${p.scores.recommended}` : "New";
  const biz = p?.business ?? null;
  const [playing, setPlaying] = useState(false);
  const [showAll, setShowAll] = useState(false);

  return (
    <Screen title={biz ? "Business" : p ? `${first}'s work` : "Their work"} onBack={onBack}
      right={onBook && session ? <button className={saved ? "pf-save on" : "pf-save"} onClick={toggle}>{heart(saved, "var(--gold)")}{saved ? "Saved" : "Save"}</button> : undefined}>
      <div className="screen-body pf">
        {err && <p className="t15 muted" style={{ padding: 16 }}>{err}</p>}
        {!p && !err && <Loading />}
        {p && <>
          {biz ? (<>
            {biz.video && urls[biz.video] ? (
              <button className="bz-vid" onClick={() => setPlaying(true)} aria-label={`Play ${biz.name}'s video`}
                style={biz.poster && urls[biz.poster] ? { backgroundImage: `url("${urls[biz.poster]}")` } : undefined}>
                <span className="bz-play">{Icon.play("#fff")}</span>
                {biz.seconds ? <span className="bz-len">0:{String(Math.min(30, Math.round(biz.seconds))).padStart(2, "0")}</span> : null}
              </button>
            ) : <div className="bz-novid" />}
            <div className="bz-id">
              {biz.logo && urls[biz.logo] ? <img className="bz-logo" src={urls[biz.logo]} alt="" /> : null}
              <div className="bz-n">
                <h1>{biz.name}</h1>
                <span>{face && <img src={face} alt="" />}{cardName(p.name)}{p.verified && <VerifiedTick s={18} />}{p.suburb && <i>{p.suburb}</i>}</span>
              </div>
            </div>
            {biz.about && <p className="bz-about">{biz.about}</p>}
          </>) : (
          <div className={face ? "pf-top" : "pf-top noface"} style={face ? { backgroundImage: `url(${face})` } : { background: "var(--hero)" }}>
            <div className="w">
              <div className="n"><span>{cardName(p.name)}{p.age != null && <i> {p.age}</i>}</span>{p.verified && <VerifiedTick s={26} on="dark" />}</div>
              <div className="s">{[p.suburb, p.since ? `Since ${monthYear(p.since)}` : ""].filter(Boolean).join(", ")}</div>
            </div>
          </div>)}
          {onBook && <div className={p.online ? "wp-now on" : "wp-now"}>{p.online ? <><i />Available now</> : "Offline now. You can book for later."}</div>}
          <div className="pf-all">
            <div><b>{p.jobs}</b><small>Jobs</small></div>
            <div><b>{rec}</b><small>{p.scores?.reviewed ? "Thumbs up" : "No reviews"}</small></div>
            <div><b>{p.turns_up != null ? `${p.turns_up}%` : "New"}</b><small>Turns up</small></div>
          </div>
          {p.top_checks?.length ? <div style={{ padding: "0 20px" }}><TopChecked checks={p.top_checks} /></div> : null}
          {/* Their work, all together (Grant, 2 Jan 2027): photos first, then what customers said, then what they do.
              Airbnb host and Thumbtack pro pages: one strip of photos, one strip of reviews, the services as icons.
              Never a heading and a line for every kind of work. */}
          {(() => {
            const ordered = [...p.sections].sort((a, b) => Number(b.category_id === category) - Number(a.category_id === category) || b.jobs - a.jobs || b.reviewed - a.reviewed || Number(!!b.years) - Number(!!a.years));
            const pics = ordered.flatMap((s) => s.photos).filter((x) => urls[x.path]);
            const own = pics.length > 0 && pics.every((x) => x.src === "work");
            const reviews = ordered.flatMap((s) => s.reviews.map((r) => ({ ...r, cat: s.category }))).sort((a, b) => b.at.localeCompare(a.at));
            const mine = category != null ? p.sections.find((s) => s.category_id === category) : undefined;
            const shown = showAll ? ordered : ordered.slice(0, 9);
            return (<>
              {pics.length > 0 && <section className="pf2">
                <h2 className="pf2-h">Photos of {first}'s work</h2>
                {own && <span className="pf-added">{Icon.camera("var(--ink)")}Added by {first}. These photos aren't from Mahi Man jobs.</span>}
                <Swipe pics={pics} urls={urls} />
              </section>}
              {reviews.length > 0 && <section className="pf2">
                <h2 className="pf2-h">What customers say<em>{reviews.length}</em></h2>
                <div className={reviews.length === 1 ? "pf2-rvs one" : "pf2-rvs"}>{reviews.map((r) => (
                  <figure key={r.at + r.who} className="pf2-rv"><q>{r.comment}</q>
                    <figcaption><i aria-hidden="true">{r.who.charAt(0)}</i><span><b>{r.who}</b><small>{[r.job, r.suburb].filter(Boolean).join(", ")}</small></span></figcaption></figure>
                ))}</div>
              </section>}
              {mine && (mine.skills.length > 0 || mine.gear.length > 0) && <section className="pf2">
                <h2 className="pf2-h">For your job</h2>
                <div className="pf-kv">
                  {mine.skills.length > 0 && <><b>Does:</b> {mine.skills.map(lcFirst).join(", ")}<br /></>}
                  {mine.gear.length > 0 && <><b>Brings:</b> {mine.gear.map(lcFirst).join(", ")}</>}
                </div>
              </section>}
              <section className="pf2">
                <h2 className="pf2-h">What {first} does<em>{p.sections.length}</em></h2>
                <div className="pf2-does">{shown.map((s) => {
                  const line = [s.jobs ? `${s.jobs} job${s.jobs === 1 ? "" : "s"}` : "", yearsLine(s.years)].filter(Boolean).join(", ");
                  return <span key={s.category_id} className={s.category_id === category ? "on" : ""}><CatIcon name={s.icon} size={30} color="var(--emerald)" /><b>{s.category}</b>{s.category_id === category ? <small className="y">Your job</small> : line ? <small>{line}</small> : null}</span>;
                })}</div>
                {ordered.length > 9 && <button className="pf2-more" onClick={() => setShowAll(!showAll)}>{showAll ? "Show less" : `See all ${ordered.length}`}</button>}
              </section>
            </>);
          })()}
          <section className="pf2">
            <h2 className="pf2-h">Checked by Mahi Man</h2>
            {/* One line per check, each with its tick: easier to read than one long sentence. */}
            <div className="pf-checks">
              {[p.verified ? "ID verified" : "ID not checked yet",
                ...p.creds.map((c) => c.expiry ? `${c.name}, valid to ${monthYear(c.expiry)}` : c.name)].map((t) => (
                <span key={t}>{Icon.shieldTick(t === "ID not checked yet" ? "var(--muted)" : "var(--emerald)")}{t}</span>))}
            </div>
          </section>
          <div style={{ height: "calc(var(--safe-bottom) + 24px)" }} />
        </>}
      </div>
      {onBook && p && <div className="bottombar pf-book"><button className="btn primary" onClick={onBook}>Book {biz ? biz.name : first}</button></div>}
      {playing && biz?.video && urls[biz.video] && (
        <div className="of3-view" role="dialog" aria-label={`${biz.name}'s video`}>
          <div className="of3-vbar"><button className="of3-close" onClick={() => setPlaying(false)} aria-label="Close">{Icon.x("#fff", 22)}<span>Close</span></button></div>
          <div className="of3-stage"><video src={urls[biz.video]} poster={biz.poster && urls[biz.poster] ? urls[biz.poster] : undefined} autoPlay playsInline controls onEnded={() => setPlaying(false)} /></div>
        </div>
      )}
    </Screen>
  );
}

// Photos of their work, one at a time across the screen: swipe, or the arrows. Tall or wide, each fills the frame.
function Swipe({ pics, urls, small }: { pics: WorkPhoto[]; urls: Record<string, string>; small?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const to = (n: number) => { const el = ref.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" }); };
  return (
    <div className={small ? "bz-sw small" : "bz-sw"}>
      <div className="bz-track" ref={ref} onScroll={(e) => { const el = e.currentTarget; setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}>
        {pics.map((x) => <div key={x.path} className="bz-slide" style={{ backgroundImage: `url("${urls[x.path]}")` }}>{x.suburb && <span className="c">{x.suburb}</span>}</div>)}
      </div>
      {pics.length > 1 && <>
        {i > 0 && <button className="bz-arr l" onClick={() => to(i - 1)} aria-label="Previous photo">{Icon.back("#fff")}</button>}
        {i < pics.length - 1 && <button className="bz-arr r" onClick={() => to(i + 1)} aria-label="Next photo">{Icon.chevron("#fff")}</button>}
        <span className="bz-count">{i + 1} of {pics.length}</span>
      </>}
    </div>
  );
}
