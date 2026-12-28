import { useEffect, useState } from "react";
import { Logo, Tile } from "./kit";
import { LiveMap, type TripPoint } from "./LiveMap";
import { avatarUrl, rpc, sb } from "../lib/supabase";

/* Pickup and delivery jobs (Grant, 26 Dec), like Uber: a pickup address (the job's address) and a drop-off address, and
   the worker is on the map the whole way, to the pickup and then on to the drop-off. At each end the customer is there,
   or someone else is: that person gets their own live link, which the customer texts them from their phone.
   Job types (category icons): moving, pick-up and delivery, couriers, errands and vehicle transport. */

export const DELIVERY_CATS = ["moving", "delivery", "courier", "errands", "transport"];

export interface JobEnd { stop: "pickup" | "drop"; name: string; phone: string; link_key: string }
export const trackUrl = (key: string) => `https://mahiman.app/t/${key}`;

// The drop-off suburb's name and who's at each end. Workers see the ends once the job is theirs.
export function useDelivery(job: { id: string; drop_address?: string | null; drop_suburb_id?: number | null; status: string }) {
  const [dropSuburb, setDropSuburb] = useState("");
  const [ends, setEnds] = useState<JobEnd[]>([]);
  const on = !!job.drop_address;
  useEffect(() => {
    if (!on) return;
    if (job.drop_suburb_id) sb.from("suburbs").select("name").eq("id", job.drop_suburb_id).maybeSingle().then(({ data }) => setDropSuburb(data?.name ?? ""));
    sb.from("job_ends").select("stop,name,phone,link_key").eq("job_id", job.id).then(({ data }) => setEnds((data ?? []) as JobEnd[]));
  }, [on, job.id, job.drop_suburb_id, job.status]);
  return { on, dropSuburb, pickupEnd: ends.find((e) => e.stop === "pickup") ?? null, dropEnd: ends.find((e) => e.stop === "drop") ?? null };
}

// A text to the person at the other end, from the customer's own phone, with their live link in it.
export function textLink(e: JobEnd, workerFirst: string, customerFirst: string) {
  const body = `Hi ${e.name.split(" ")[0]}, ${customerFirst} booked ${workerFirst || "a Mahi Man worker"} to ${e.stop === "pickup" ? "pick something up from you" : "deliver something to you"}. Follow them on the live map: ${trackUrl(e.link_key)}`;
  return `sms:${e.phone}${/iPhone|iPad/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(body)}`;
}

const PhoneIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" /></svg>;
const hm = (d: string) => new Date(d).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();

// The two stops, one under the other with a line between them: who's there and what has happened at each.
export function Stops({ pickup, drop, pickedUpAt, deliveredAt, stage, me, pickupEnd, dropEnd, call }: {
  pickup: string; drop: string; pickedUpAt?: string | null; deliveredAt?: string | null; stage: "before" | "pickup" | "drop" | "done";
  me: string; pickupEnd: JobEnd | null; dropEnd: JobEnd | null; call?: boolean }) {
  const who = (e: JobEnd | null) => (e ? `${e.name} is there.` : me === "You" ? "You're there." : `${me} is there.`);
  const phone = (e: JobEnd | null) => (call && e ? <a className="dl-call" href={`tel:${e.phone}`}><PhoneIcon />Call {e.name.split(" ")[0]}</a> : null);
  return (
    <ol className="dl-stops">
      <li className={pickedUpAt ? "done" : stage === "pickup" ? "now" : ""}>
        <i className="dl-dot" />
        <span className="dl-k">Pick up</span>
        <b>{pickup}</b>
        <small>{pickedUpAt ? `Picked up at ${hm(pickedUpAt)}.` : who(pickupEnd)}</small>
        {!pickedUpAt && phone(pickupEnd)}
      </li>
      <li className={deliveredAt ? "done" : stage === "drop" ? "now" : ""}>
        <i className="dl-dot" />
        <span className="dl-k">Drop off</span>
        <b>{drop}</b>
        <small>{deliveredAt ? `Delivered at ${hm(deliveredAt)}.` : who(dropEnd)}</small>
        {!deliveredAt && phone(dropEnd)}
      </li>
    </ol>
  );
}

// The live link, opened from the text by someone without the app: mahiman.app/t/<key>. It reads every 5 seconds.
interface Link { gone?: boolean; stop: "pickup" | "drop"; name: string; title: string; customer: string; status: string; worker: string | null; worker_photo: string | null;
  address: string; pickup_suburb: string; drop_suburb: string; picked_up_at: string | null; delivered_at: string | null; trip: TripPoint | null }
export function TrackLinkPage({ code }: { code: string }) {
  const [l, setL] = useState<Link | null | undefined>(undefined);
  const [route, setRoute] = useState<{ minutes: number; km: number } | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => rpc<Link | null>("track_link", { p_key: code }).then((r) => { if (live) setL(r); }).catch(() => { if (live) setL((x) => x ?? null); });
    read(); const t = window.setInterval(read, 5000);
    return () => { live = false; window.clearInterval(t); };
  }, [code]);
  if (l === undefined) return null;
  const top = (label: string, big: string, unit: string, sub: string) => (
    <section className="hero short">
      <div className="hero-top"><span className="brand"><Logo /> Mahi Man</span></div>
      <span className="label">{label}</span>
      {big && <div className="row" style={{ alignItems: "baseline", gap: 10, marginTop: 4 }}><span className="big" style={big.length > 6 ? { fontSize: 44, letterSpacing: -1 } : undefined}>{big}</span>{unit && <span style={{ fontSize: 22, fontWeight: 500 }}>{unit}</span>}</div>}
      {sub && <span className="sub">{sub}</span>}
    </section>
  );
  if (!l || l.gone) return <div className="app dl-link">{top("This live map has ended", "", "", "The delivery is finished or was cancelled.")}</div>;
  const w = l.worker ?? "Your worker";
  const what = l.title ? l.title.charAt(0).toLowerCase() + l.title.slice(1) : "the job";
  const pickupDone = !!l.picked_up_at, done = !!l.delivered_at;
  const mine = l.stop === "pickup" ? !pickupDone : !done;
  const coming = !!l.trip && mine && (l.stop === "pickup" || pickupDone);
  const m = route?.minutes;
  let label: string, big = "", unit = "", sub: string;
  if (done) { label = l.stop === "drop" ? "Delivered" : "All done"; big = hm(l.delivered_at!); sub = `${w} delivered it to ${l.drop_suburb}.`; }
  else if (l.stop === "pickup" && pickupDone) { label = "Picked up"; big = hm(l.picked_up_at!); sub = `${w} is taking it to ${l.drop_suburb}. Thanks!`; }
  else if (coming) { label = l.stop === "pickup" ? `${w} is on the way to pick up from you` : `${w} is bringing it to you`; big = m ? String(m) : "Any minute"; unit = m ? "min" : ""; sub = `${l.customer} booked ${w} for ${what}.`; }
  else if (l.stop === "drop" && !pickupDone && l.trip) { label = `${w} is picking it up`; big = l.pickup_suburb; sub = `Then it's on the way to you. ${l.customer} booked ${w} for ${what}.`; }
  else { label = l.worker ? `${w} is booked` : "Finding a worker"; sub = `${l.customer} booked Mahi Man for ${what}. This page shows ${l.worker ? w : "your worker"} on a map once they set off.`; }
  return (
    <div className="app dl-link">
      {top(label, big, unit, sub)}
      {coming && l.trip && <LiveMap loc={l.trip} address={l.address} near={null} initials={(l.worker ?? "M").slice(0, 2).toUpperCase()} onRoute={setRoute} onShown={() => {}} />}
      {l.worker && <div className="ticket tk-segs" style={{ marginTop: 12 }}>
        <div className="seg seg-pad"><div className="row tk-who"><Tile name={l.worker} photo={l.worker_photo} /><span className="stack" style={{ gap: 3 }}><span style={{ fontSize: 19, fontWeight: 600 }}>{l.worker}</span><span className="small light muted">Your Mahi Man worker</span></span></div></div>
        <div className="seg seg-pad"><h2 className="sh">{l.stop === "pickup" ? "Picking up from" : "Delivering to"}</h2><p className="t15" style={{ margin: 0 }}>{l.address}</p></div>
      </div>}
      {l.worker_photo && <link rel="preload" as="image" href={avatarUrl(l.worker_photo) ?? ""} />}
    </div>
  );
}

// The customer's progress for a pickup and delivery job.
export const DL_STEPS = ["Booked", "Pick up", "On the way", "Delivered", "Done"];
