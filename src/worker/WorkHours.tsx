import { useEffect, useState } from "react";
import { rpc, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { money } from "../lib/format";
import { Screen, useToast } from "../ui/kit";
import { useBookingPrices } from "../ui/Payments";
import { Wheel } from "../customer/Book";

/* Work hours (Plus): each day a worker works has its own times, up to 3 a day (5 am to 9 am, then 6 pm to 10 pm).
   At each start we put them online, at each end we take them offline, and we tell them both times.
   The screen: a dark summary card with the week in hours and one Add a time button, then a row a day (icon, the day and
   its times, an on/off switch). A time opens one screen: two wheels, the days it's for, Remove. Without Plus, the week is
   greyed out and can't be used, and the gold Plus card sits under it (Grant, 28 Dec). */

// One slot: a day and a time. A day can have up to 3.
export type Day = { day: number; start_min: number; end_min: number };
export type Hours = { on: boolean; days: Day[] };

const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const timeLabel = (m: number) => { if (m >= 1440) return "midnight"; const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
const fieldTime = (m: number) => (m >= 1440 ? "Midnight" : timeLabel(m));
// Monday to Friday, Weekends, Every day, or the days themselves.
export function daysLabel(days: number[]) {
  const d = [...days].sort((a, b) => a - b), k = d.join();
  if (k === "1,2,3,4,5,6,7") return "Every day";
  if (k === "1,2,3,4,5") return "Monday to Friday";
  if (k === "6,7") return "Weekends";
  if (d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1)) return `${DAY[d[0]]} to ${DAY[d[d.length - 1]]}`;
  return d.length === 1 ? DAY[d[0]] : d.map((x) => SHORT[x]).join(", ");
}
// The one line on Profile: the days, and the hours when every day is the same.
export const hoursLine = (h: Hours | null) => {
  if (!h?.on || !h.days?.length) return "";
  const dayList = [...new Set(h.days.map((d) => d.day))];
  const same = dayList.length === h.days.length && h.days.every((d) => d.start_min === h.days[0].start_min && d.end_min === h.days[0].end_min);
  return `${daysLabel(dayList)}, ${same ? `${timeLabel(h.days[0].start_min)} to ${timeLabel(h.days[0].end_min)}` : "your own hours each day"}`;
};

// Every half hour from 5 am to 11:30 pm. The finish wheel adds midnight.
const TIMES = Array.from({ length: 38 }, (_, i) => 300 + i * 30);
const START: Day[] = [1, 2, 3, 4, 5].map((day) => ({ day, start_min: 480, end_min: 1020 }));
const MAX = 3;
const sortSlots = (a: Day, b: Day) => a.day - b.day || a.start_min - b.start_min;
const clash = (list: Day[], x: Day) => list.some((y) => y.day === x.day && x.start_min < y.end_min && y.start_min < x.end_min);

// When the hours next put them online, from now: "today at 6 pm", "tomorrow at 8 am", "Thursday at 8 am".
function nextOnline(slots: Day[]) {
  const now = new Date(), dow = ((now.getDay() + 6) % 7) + 1, m = now.getHours() * 60 + now.getMinutes();
  for (let k = 0; k < 8; k++) {
    const d = ((dow - 1 + k) % 7) + 1;
    const s = slots.filter((x) => x.day === d && (k > 0 || x.start_min > m)).sort(sortSlots)[0];
    if (s) return k === 0 ? `today at ${timeLabel(s.start_min)}` : k === 1 ? `tomorrow at ${timeLabel(s.start_min)}` : `${DAY[d]} at ${timeLabel(s.start_min)}`;
  }
  return "";
}

export function WorkHours({ onBack, onSaved }: { onBack: () => void; onSaved?: (h: Hours | null) => void }) {
  const { profile } = useSession();
  const toast = useToast();
  const prices = useBookingPrices();
  const plus = !!profile?.plus_until && new Date(profile.plus_until) > new Date();
  const [slots, setSlots] = useState<Day[]>(START);
  const [had, setHad] = useState(false);
  // The time screen: a slot being changed (its place in the list), or a new one (-1).
  const [edit, setEdit] = useState<null | number>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc<Hours | null>("my_work_hours").then((r) => { if (r?.days?.length) { setSlots([...r.days].sort(sortSlots)); setHad(r.on); } }).catch(() => {}); }, []);

  // A day switched on takes the times of the nearest day before it.
  const flip = (d: number) => setSlots((o) => {
    if (o.some((x) => x.day === d)) return o.filter((x) => x.day !== d);
    const prev = [...o].filter((x) => x.day < d).pop()?.day ?? o[0]?.day;
    const copy = prev ? o.filter((x) => x.day === prev).map((x) => ({ ...x, day: d })) : [{ day: d, start_min: 480, end_min: 1020 }];
    return [...o, ...copy].sort(sortSlots);
  });
  const mins = slots.reduce((n, x) => n + x.end_min - x.start_min, 0);
  const dayCount = new Set(slots.map((x) => x.day)).size;
  const next = nextOnline(slots);

  async function save(on: boolean) {
    if (!plus) { go("/plus"); return; }
    if (on && !slots.length) { toast("Add a time first.", "err"); return; }
    setBusy(true);
    try {
      await rpc("set_work_hours", { p_days: slots, p_on: on });
      toast(on ? "Work hours saved" : "Work hours off");
      onSaved?.(on ? { on, days: slots } : null); onBack();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }

  return (
    <Screen title="Work hours" onBack={onBack}>
      <div className="screen-body whrs">
        {plus && (
          <section className="wh-sum">
            <img className="wh-sum-mascot" src="/mascot.png" alt="" />
            <span className="wh-sum-k">Your week</span>
            <div className="wh-sum-figs">
              <span><b>{dayCount}</b><small>day{dayCount === 1 ? "" : "s"}</small></span>
              <span><b>{Math.round(mins / 6) / 10}</b><small>hour{mins === 60 ? "" : "s"}</small></span>
            </div>
            <button className="wh-sum-add" onClick={() => setEdit(-1)}>Add a time</button>
          </section>
        )}
        {plus && next && <p className="wh-next"><i aria-hidden="true" />You'll be online {next}</p>}
        <h2 className="px-lab wh-h">Days</h2>
        <ul className={plus ? "wh-week" : "wh-week locked"} aria-disabled={!plus}>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const mine = slots.map((x, i) => ({ x, i })).filter(({ x }) => x.day === d);
            const on = mine.length > 0;
            return (
              <li key={d} className={on ? "wh-day on" : "wh-day"}>
                <svg className="wh-ico" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                </svg>
                <span className="wh-txt">
                  <b>{DAY[d]}</b>
                  {on ? mine.map(({ x, i }) => (
                    <button key={i} className="wh-time" disabled={!plus} onClick={() => setEdit(i)}>{fieldTime(x.start_min)} to {fieldTime(x.end_min)}</button>
                  )) : <small>Off</small>}
                </span>
                <button className={`ax-sw wh-sw${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={`Work on ${DAY[d]}`} disabled={!plus} onClick={() => flip(d)}><i /></button>
              </li>
            );
          })}
        </ul>
        {!plus && (
          <button className="plus-band wh-plusband" onClick={() => go("/plus")}>
            <i className="pb-glow" aria-hidden="true" />
            <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
            <span className="pb-t"><b>Work hours<br />come with Plus.</b><small className="pb-price">{money(prices.year)} a year</small><span className="go">Join Plus</span></span>
          </button>
        )}
        {plus && had && <button className="wh-off" disabled={busy} onClick={() => save(false)}>Turn off work hours</button>}
      </div>
      {plus && (
        <div className="bottombar" style={{ justifyContent: "flex-end" }}>
          <button className="btn primary" disabled={busy} onClick={() => save(true)}>{busy ? "Saving…" : "Save"}</button>
        </div>
      )}
      {edit !== null && <TimeScreen key={edit} slots={slots} at={edit} onClose={() => setEdit(null)}
        onDone={(list) => { setSlots([...list].sort(sortSlots)); setEdit(null); }} />}
    </Screen>
  );
}

// One time: the time big at the top, two wheels side by side, then the days it's for. A time being changed can be
// removed here; a new one is added to every day picked.
function TimeScreen({ slots, at, onClose, onDone }: { slots: Day[]; at: number; onClose: () => void; onDone: (s: Day[]) => void }) {
  const cur = at >= 0 ? slots[at] : null;
  const [a, setA] = useState(cur?.start_min ?? 1080);
  const [b, setB] = useState(cur?.end_min ?? 1320);
  const [days, setDays] = useState<number[]>(cur ? [cur.day] : []);
  const [err, setErr] = useState("");
  const ends = [...TIMES, 1440].filter((m) => m > a);
  useEffect(() => { if (b <= a) setB(Math.min(1440, a + 60)); }, [a]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (d: number) => { setErr(""); setDays((o) => (o.includes(d) ? o.filter((x) => x !== d) : [...o, d].sort())); };
  const hrs = Math.max(0, (b - a) / 60);

  const done = () => {
    if (!days.length) { setErr("Pick at least one day."); return; }
    const rest = slots.filter((_, k) => k !== at);
    const add = days.map((day) => ({ day, start_min: a, end_min: b }));
    const bad = add.find((x) => clash(rest, x));
    if (bad) { setErr(`${DAY[bad.day]} already has a time then.`); return; }
    const full = add.find((x) => rest.filter((y) => y.day === x.day).length >= MAX);
    if (full) { setErr(`${DAY[full.day]} has ${MAX} times already.`); return; }
    onDone([...rest, ...add]);
  };

  return (
    <Screen title={cur ? "Change a time" : "Add a time"} onBack={onClose}>
      <div className="screen-body wr">
        <div className="wr-big"><b>{fieldTime(a)} to {fieldTime(b)}</b><small>{hrs < 1 ? `${Math.round(hrs * 60)} minutes` : `${hrs} hour${hrs === 1 ? "" : "s"}`}</small></div>
        <div className="wr-two">
          <div className="wr-one">
            <span className="px-lab">Online from</span>
            <div className="wr-w"><div className="wh-band" aria-hidden="true" />
              <Wheel key="a" items={TIMES.map((m) => ({ id: String(m), label: fieldTime(m) }))} value={String(a)} onChange={(v) => setA(Number(v))} /></div>
          </div>
          <span className="wr-to" aria-hidden="true">to</span>
          <div className="wr-one">
            <span className="px-lab">Offline at</span>
            <div className="wr-w"><div className="wh-band" aria-hidden="true" />
              <Wheel key={`b-${a}`} items={ends.map((m) => ({ id: String(m), label: fieldTime(m) }))} value={String(b)} onChange={(v) => setB(Number(v))} /></div>
          </div>
        </div>
        <h2 className="px-lab wr-h">{cur ? "Day" : "Which days?"}</h2>
        <div className="wr-days" role="group" aria-label="Days">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button key={d} className={days.includes(d) ? "on" : ""} aria-pressed={days.includes(d)} aria-label={DAY[d]} onClick={() => toggle(d)}><span className="wr-long">{SHORT[d]}</span><span className="wr-short">{SHORT[d].slice(0, 2)}</span></button>
          ))}
        </div>
        {err && <p className="wh-err" role="alert">{err}</p>}
      </div>
      <div className="bottombar wr-bar">
        {cur && <button className="btn stone" onClick={() => onDone(slots.filter((_, k) => k !== at))}>Remove</button>}
        <button className="btn primary" style={{ flex: 1 }} onClick={done}>{cur ? "Done" : days.length > 1 ? `Add to ${days.length} days` : "Add"}</button>
      </div>
    </Screen>
  );
}
