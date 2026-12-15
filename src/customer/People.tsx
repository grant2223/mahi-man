import { useCallback, useEffect, useState } from "react";
import { avatarUrl, rpc } from "../lib/supabase";
import { go } from "../lib/router";
import { Loading, Screen, useToast } from "../ui/kit";
import { VerifiedTick } from "./Offers";
import { cardName } from "../lib/format";

/* Your people: workers a customer saved, then everyone who's done a job for them. Book sends a job to that person first.
   Like TaskRabbit's My Taskers: saved favourites up top, past helpers below. */
export interface Person { worker_id: string; name: string; first: string; photo_path: string | null; verified: boolean; saved: boolean; jobs_for_me: number; does: string[]; online?: boolean }

export const heart = (on: boolean, c = "var(--gold)") => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill={on ? c : "none"} stroke={on ? c : "currentColor"} strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20.5s-7.5-4.6-9.2-9.3C1.6 7.8 3.9 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.7 1.1-1.6 2.7-2.7 4.7-2.7 3.4 0 5.7 3.3 4.5 6.7-1.7 4.7-9.2 9.3-9.2 9.3z" />
  </svg>
);

function Row({ p, onToggle }: { p: Person; onToggle: (p: Person) => void }) {
  const pic = avatarUrl(p.photo_path);
  const sub = [p.jobs_for_me ? `${p.jobs_for_me} job${p.jobs_for_me === 1 ? "" : "s"} for you` : null, p.does.slice(0, 2).join(", ")].filter(Boolean).join(", ");
  return (
    <div className="yp-row">
      <button className="yp-pic" style={pic ? { backgroundImage: `url("${pic}")` } : undefined} onClick={() => go(`/w/${p.worker_id}`)} aria-label={`Open ${p.name}'s profile`}>{!pic && p.first.charAt(0)}</button>
      <button className="yp-who" onClick={() => go(`/w/${p.worker_id}`)}><b>{cardName(p.name)}{p.verified && <VerifiedTick s={18} />}</b><span>{p.online && <em>Available now</em>}{p.online && sub ? ", " : ""}{sub}</span></button>
      <button className={p.saved ? "yp-save on" : "yp-save"} onClick={() => onToggle(p)} aria-label={p.saved ? `Remove ${p.first} from your saved people` : `Save ${p.first}`}>{heart(p.saved)}</button>
      <button className="btn primary small" onClick={() => go(`/w/${p.worker_id}/book`)}>Book</button>
    </div>
  );
}

export function usePeople() {
  const toast = useToast();
  const [list, setList] = useState<Person[] | null>(null);
  // Couldn't load: Try again, never "Nobody here yet".
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); rpc<Person[]>("my_people").then((l) => setList(l ?? [])).catch(() => setFailed(true)); }, []);
  useEffect(() => { load(); }, [load]);
  // Every customer can save the people they like.
  const toggle = (p: Person) => {
    setList((l) => (l ?? []).map((x) => (x.worker_id === p.worker_id ? { ...x, saved: !x.saved } : x)));
    // If it doesn't save, the heart goes back the way it was.
    rpc(p.saved ? "unsave_worker" : "save_worker", p.saved ? { p_worker: p.worker_id } : { p_worker: p.worker_id, p_heart: true })
      .catch(() => { setList((l) => (l ?? []).map((x) => (x.worker_id === p.worker_id ? { ...x, saved: p.saved } : x))); toast("That didn't save. Please try again.", "err"); });
  };
  return { list, toggle, failed, reload: load };
}

// On the customer's profile: the first few, saved first.
export function YourPeople({ onAll }: { onAll: () => void }) {
  const { list, toggle } = usePeople();
  if (!list?.length) return null;
  const sorted = [...list].sort((a, b) => Number(b.saved) - Number(a.saved) || b.jobs_for_me - a.jobs_for_me);
  return (
    <section className="pr-sec">
      <h2 className="sh">Your people{list.length > 3 && <button onClick={onAll}>See all {list.length}</button>}</h2>
      {sorted.slice(0, 3).map((p) => <Row key={p.worker_id} p={p} onToggle={toggle} />)}
    </section>
  );
}

// Everyone, full screen: Saved, then Used before.
export function PeopleScreen({ onBack }: { onBack: () => void }) {
  const { list, toggle, failed, reload } = usePeople();
  const saved = (list ?? []).filter((p) => p.saved), past = (list ?? []).filter((p) => !p.saved);
  return (
    <Screen title="Your people" onBack={onBack}>
      <div className="screen-body yp yp-segs">
        {!list && <Loading failed={failed} onRetry={reload} />}
        {list && !list.length && <div className="seg seg-pad"><h2 className="sh">Nobody here yet</h2><span className="t15 light muted" style={{ lineHeight: 1.45, paddingBottom: 10 }}>People who do a job for you show here, so you can book them again.</span></div>}
        {saved.length > 0 && <div className="seg seg-pad"><h2 className="sh">Saved</h2>{saved.map((p) => <Row key={p.worker_id} p={p} onToggle={toggle} />)}</div>}
        {past.length > 0 && <div className="seg seg-pad"><h2 className="sh">Worked for you before</h2>{past.map((p) => <Row key={p.worker_id} p={p} onToggle={toggle} />)}</div>}
      </div>
    </Screen>
  );
}
