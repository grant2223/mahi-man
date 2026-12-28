import { useEffect, useState } from "react";
import { rpc, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { Screen, SearchPicker, useToast } from "../ui/kit";

/* Work hours (Plus): the days and hours a worker works. At the start we put them online, at the end we take them offline,
   and we tell them both times. One set of hours for the days they pick, the way the phone's own alarm repeats on days. */

export type Hours = { days: number[]; start_min: number; end_min: number; on: boolean };

const LETTER = ["", "M", "T", "W", "T", "F", "S", "S"];
const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const timeLabel = (m: number) => { if (m >= 1440) return "midnight"; const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
// Monday to Friday, Weekends, Every day, or the days themselves.
export function daysLabel(days: number[]) {
  const d = [...days].sort((a, b) => a - b), k = d.join();
  if (k === "1,2,3,4,5,6,7") return "Every day";
  if (k === "1,2,3,4,5") return "Monday to Friday";
  if (k === "6,7") return "Weekends";
  if (d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1)) return `${DAY[d[0]]} to ${DAY[d[d.length - 1]]}`;
  return d.length === 1 ? DAY[d[0]] : d.map((x) => SHORT[x]).join(", ");
}
export const hoursLine = (h: Hours | null) => (h?.on && h.days.length ? `${daysLabel(h.days)}, ${timeLabel(h.start_min)} to ${timeLabel(h.end_min)}` : "");

// Every half hour from 5 am to midnight.
const TIMES = Array.from({ length: 39 }, (_, i) => 300 + i * 30);

export function WorkHours({ onBack, onSaved }: { onBack: () => void; onSaved?: (h: Hours | null) => void }) {
  const { profile } = useSession();
  const toast = useToast();
  const plus = !!profile?.plus_until && new Date(profile.plus_until) > new Date();
  const [h, setH] = useState<Hours>({ days: [1, 2, 3, 4, 5], start_min: 480, end_min: 1020, on: false });
  const [had, setHad] = useState(false);
  const [pick, setPick] = useState<null | "start" | "end">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { rpc<Hours | null>("my_work_hours").then((r) => { if (r) { setH(r); setHad(r.on); } }).catch(() => {}); }, []);

  const flip = (d: number) => { setErr(""); setH({ ...h, days: h.days.includes(d) ? h.days.filter((x) => x !== d) : [...h.days, d].sort((a, b) => a - b) }); };
  async function save(on: boolean) {
    if (!plus) { go("/plus"); return; }
    if (on && !h.days.length) { setErr("Pick at least one day."); return; }
    if (on && h.end_min <= h.start_min) { setErr("Pick a finish time after the start time."); return; }
    setBusy(true);
    try {
      await rpc("set_work_hours", { p_days: h.days, p_start: h.start_min, p_end: h.end_min, p_on: on });
      toast(on ? "Work hours saved" : "Work hours off");
      onSaved?.(on ? { ...h, on } : null); onBack();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }

  return (
    <Screen title="Work hours" onBack={onBack}>
      <div className="screen-body whrs">
        <p className="wh-lead">We put you online when your hours start and offline when they end. No more switching.</p>
        <span className="px-lab">Days</span>
        <div className="wh-days" role="group" aria-label="Days">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button key={d} className={h.days.includes(d) ? "on" : ""} aria-pressed={h.days.includes(d)} aria-label={DAY[d]} onClick={() => flip(d)}>{LETTER[d]}</button>
          ))}
        </div>
        <span className="px-lab px-gap">Hours</span>
        <div className="wh-times">
          <button className="pf-pick" onClick={() => setPick("start")}><span className="k">Online from</span><span className="v">{timeLabel(h.start_min)}</span></button>
          <button className="pf-pick" onClick={() => setPick("end")}><span className="k">Offline at</span><span className="v">{timeLabel(h.end_min)}</span></button>
        </div>
        {err ? <p className="wh-err" role="alert">{err}</p>
          : h.days.length > 0 && h.end_min > h.start_min && <p className="wh-said">{daysLabel(h.days)}, {timeLabel(h.start_min)} to {timeLabel(h.end_min)}.</p>}
        {!plus && <p className="px-note wh-plus"><i>+</i>Work hours come with Plus.</p>}
        {plus && had && <button className="wh-off" disabled={busy} onClick={() => save(false)}>Turn off work hours</button>}
      </div>
      <div className="bottombar" style={{ justifyContent: "flex-end" }}>
        <button className="btn primary" disabled={busy} onClick={() => save(true)}>{!plus ? "Get Plus" : busy ? "Saving…" : "Save"}</button>
      </div>
      {pick && <SearchPicker title={pick === "start" ? "Online from" : "Offline at"} search={false}
        value={[pick === "start" ? h.start_min : h.end_min]} options={(pick === "end" ? [...TIMES, 1440] : TIMES).map((m) => ({ id: m, label: m === 1440 ? "Midnight" : timeLabel(m) }))}
        onClose={() => setPick(null)} onChange={(v) => { setErr(""); setH({ ...h, [pick === "start" ? "start_min" : "end_min"]: Number(v[0]) }); setPick(null); }} />}
    </Screen>
  );
}
