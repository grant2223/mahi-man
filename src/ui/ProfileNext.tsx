import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { avatarUrl, firstPhoto, mediaUrls, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { money } from "../lib/format";
import { go } from "../lib/router";
import { type WorkerHomeData } from "./ProfileHome";
import { VerifiedTick } from "../customer/Offers";

/* The Profile tab, rebuilt (Grant, 30 Dec). Built from Airbnb's 2025 Profile (a title, one identity card with your figures
   beside a round photo, then picture cards), Uber's earnings card and Airtasker's "finish this to get paid".
   No icon rows, no text rows: every way in is a picture, a figure or a real button. Dev server only until Grant picks it. */

export type Must = { key: "id" | "tax" | "pay"; name: string; done: boolean; line: string; open: () => void };
export type FrontProps = {
  variant: string;
  photo: string | null; name: string; age: number | null; verified: boolean; place: string;
  worker: boolean; plus: boolean; plusPrice: number;
  wh: WorkerHomeData | null; recPct: number | null; credit: number; jobsPosted: number;
  must: Must[];
  open: (x: "money" | "work" | "skills" | "card" | "account" | "edit" | "history" | "people" | "setup") => void;
  end: ReactNode;
};

const SHARE_HOST = "mahiman.app";

// Past job photos, the last 8 weeks' earnings and the QR code, for the cards.
function useWorkPics(on: boolean) {
  const { session } = useSession();
  const [pics, setPics] = useState<string[]>([]);
  const [weeks, setWeeks] = useState<number[] | null>(null);
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (!on || !session) return;
    sb.from("jobs").select("job_media(path,kind,sort)").eq("worker_id", session.user.id).in("status", ["finished", "confirmed"]).order("accepted_at", { ascending: false }).limit(6)
      .then(async ({ data }) => {
        const paths = ((data ?? []) as { job_media: { path: string; kind: string; sort: number }[] }[]).map((j) => firstPhoto(j.job_media)).filter(Boolean) as string[];
        if (paths.length) { const u = await mediaUrls(paths); setPics(paths.map((x) => u[x]).filter(Boolean).slice(0, 3)); }
      });
    const from = new Date(Date.now() - 56 * 864e5);
    sb.from("jobs").select("price_cents,extra_cents,confirmed_at").eq("worker_id", session.user.id).eq("status", "confirmed").gte("confirmed_at", from.toISOString())
      .then(({ data }) => {
        const w = Array(8).fill(0);
        for (const j of (data ?? []) as { price_cents: number; extra_cents: number | null; confirmed_at: string }[]) {
          const i = 7 - Math.floor((Date.now() - new Date(j.confirmed_at).getTime()) / (7 * 864e5));
          if (i >= 0 && i < 8) w[i] += j.price_cents + (j.extra_cents ?? 0);
        }
        setWeeks(w);
      });
    rpc<string>("my_share_slug").then((s) => QRCode.toString(`https://${SHARE_HOST}/w/${s}`, { type: "svg", margin: 0, color: { dark: "#073f2f", light: "#ffffff00" } })).then(setQr).catch(() => {});
  }, [on, session]);
  return { pics, weeks, qr };
}

export function ProfileFront(p: FrontProps) {
  const { pics, weeks, qr } = useWorkPics(p.worker);
  const pic = avatarUrl(p.photo);
  const first = p.name.split(" ")[0] || "You";
  const left = p.must.filter((m) => !m.done);
  const next = p.worker ? left[0] : undefined;
  const top = Math.max(1, ...(weeks ?? [0]));
  const skillPics = ["/hero/cleaning.jpg", "/hero/moving.jpg", "/hero/assembly.jpg"];
  return (<>
    <header className="pz-top">
      <h1>Profile</h1>
      <button className="pz-gear" onClick={() => p.open("account")} aria-label="Account settings">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#101828" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
    </header>

    {/* You: round photo, name, suburb, and your three figures beside it. */}
    <button className="pz-id" onClick={() => p.open("edit")}>
      <span className="who">
        <span className="ava">{pic ? <img src={pic} alt="" /> : <i>{first[0]}</i>}{p.verified && <span className="tick"><VerifiedTick s={26} /></span>}</span>
        <b>{first}</b>
        {p.place && <small>{p.place.split(",")[0]}</small>}
      </span>
      {p.worker && (
        <span className="figs">
          <span><b>{p.wh?.done ?? 0}</b><small>Jobs done</small></span>
          <span><b>{p.recPct == null ? "New" : `${p.recPct}%`}</b><small>Recommended</small></span>
          <span><b>{p.wh?.turns_up == null ? "New" : `${p.wh.turns_up}%`}</b><small>Turns up</small></span>
        </span>
      )}
    </button>

    {/* The one thing still stopping them being paid, with a real button. Gone once it's all done. */}
    {next && (
      <section className="pz-must">
        <span className="t"><b>{next.key === "tax" ? "Add your tax details" : next.key === "id" ? "Check your ID" : "Add your payment details"}</b><small>{left.length > 1 ? `${left.length} things left before you're paid` : "Then you're paid for every job"}</small></span>
        <button className="btn primary small" onClick={next.open}>{next.key === "id" ? "Start" : "Add"}</button>
      </section>
    )}

    {/* Money: this month, and the last 8 weeks as bars. */}
    {p.worker && (
      <button className="pz-money" onClick={() => p.open("money")}>
        <span className="t"><small>Earned this month</small><b>{money(p.wh?.earned_month ?? 0)}</b><span className="c">{money(p.credit)} credit</span></span>
        <span className="bars" aria-hidden="true">{(weeks ?? Array(8).fill(0)).map((c, i) => <i key={i} className={i === 7 ? "on" : ""} style={{ height: `${Math.max(8, (c / top) * 100)}%` }} />)}</span>
      </button>
    )}

    {!p.plus && (
      <button className="plus-band p5-plus" onClick={() => go("/plus")}>
        <i className="pb-glow" aria-hidden="true" />
        <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
        <span className="pb-t"><b>Get the best.<br />Go Plus.</b><small className="pb-price">{money(p.plusPrice)} a year</small><span className="go">Join Plus</span></span>
      </button>
    )}

    {/* Picture cards, two across: each one is its own picture and a word or two. */}
    {p.worker ? (
      <div className="pz-grid">
        <button onClick={() => p.open("history")}>
          <span className="art stack">{(pics.length ? pics : ["/hero/home-help.jpg", "/hero/errands.jpg"]).slice(0, 3).map((u, i) => <img key={u} src={u} alt="" style={{ zIndex: 3 - i }} />)}</span>
          <b>Past jobs</b>
        </button>
        <button onClick={() => p.open("skills")}>
          <span className="art stack">{skillPics.map((u, i) => <img key={u} src={u} alt="" style={{ zIndex: 3 - i }} />)}</span>
          <b>{p.wh?.does.length ? `${p.wh.does.length} skills` : "Skills"}</b>
        </button>
        <button onClick={() => p.open("card")}>
          <span className="art qr">{qr ? <span dangerouslySetInnerHTML={{ __html: qr }} /> : null}</span>
          <b>Your QR card</b>
        </button>
        <button onClick={() => p.open("work")}>
          <span className="art lvl"><img src="/tradies/crew.webp" alt="" /></span>
          <b>My work</b>
        </button>
      </div>
    ) : (
      <button className="pz-start" onClick={() => go("/work")}><img src="/hero/home-help.jpg" alt="" /><span><b>Start doing work</b><small>Earn from jobs near you</small></span></button>
    )}

    <button className="pz-help" onClick={() => go("/support")}><img src="/mascot.png" alt="" /><span><b>Need a hand?</b><small>Message us</small></span></button>
    {p.end}
  </>);
}
