import { useEffect, useState } from "react";
import { rpc, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { Screen, SearchPicker, useToast } from "../ui/kit";

/* Work hours (Plus): each day a worker works has its own online and offline times, up to 3 a day (5 am to 9 am, then
   6 pm to 10 pm). At each start we put them online, at each end we take them offline, and we tell them both times. */

// One slot: a day and a time. A day can have up to 3.
export type Day = { day: number; start_min: number; end_min: number };
export type Hours = { on: boolean; days: Day[] };

const LETTER = ["", "M", "T", "W", "T", "F", "S", "S"];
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

// Every half hour from 5 am to 11:30 pm. The finish list adds midnight.
const TIMES = Array.from({ length: 38 }, (_, i) => 300 + i * 30);
const START: Day[] = [1, 2, 3, 4, 5].map((day) => ({ day, start_min: 480, end_min: 1020 }));
const MAX = 3;
const sortSlots = (a: Day, b: Day) => a.day - b.day || a.start_min - b.start_min;

export function WorkHours({ onBack, onSaved }: { onBack: () => void; onSaved?: (h: Hours | null) => void }) {
  const { profile } = useSession();
  const toast = useToast();
  const plus = !!profile?.plus_until && new Date(profile.plus_until) > new Date();
  const [slots, setSlots] = useState<Day[]>(START);
  const [had, setHad] = useState(false);
  // Which time is being picked: the slot's place in the list, and its start or end.
  const [pick, setPick] = useState<null | { i: number; end: boolean }>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc<Hours | null>("my_work_hours").then((r) => { if (r?.days?.length) { setSlots([...r.days].sort(sortSlots)); setHad(r.on); } }).catch(() => {}); }, []);

  // A day turned on takes the times of the nearest day before it, so a working week is a few taps.
  const flip = (d: number) => setSlots((o) => {
    if (o.some((x) => x.day === d)) return o.filter((x) => x.day !== d);
    const prev = [...o].filter((x) => x.day < d).pop()?.day ?? o[0]?.day;
    const copy = prev ? o.filter((x) => x.day === prev).map((x) => ({ ...x, day: d })) : [{ day: d, start_min: 480, end_min: 1020 }];
    return [...o, ...copy].sort(sortSlots);
  });
  // Another time that day: from an hour after the last one ends, for 4 hours.
  const add = (d: number) => setSlots((o) => {
    const last = o.filter((x) => x.day === d).pop();
    const from = Math.min(1380, (last?.end_min ?? 480) + 60);
    return [...o, { day: d, start_min: from, end_min: Math.min(1440, from + 240) }].sort(sortSlots);
  });
  const remove = (i: number) => setSlots((o) => o.filter((_, k) => k !== i));
  const setTime = (i: number, end: boolean, m: number) => setSlots((o) => o.map((x, k) => (k === i ? { ...x, [end ? "end_min" : "start_min"]: m } : x)).sort(sortSlots));
  const overlaps = (x: Day, i: number) => slots.some((y, k) => k !== i && y.day === x.day && x.start_min < y.end_min && y.start_min < x.end_min);
  const bad = (x: Day, i: number) => x.end_min <= x.start_min || overlaps(x, i);
  const badAt = slots.findIndex(bad);
  const wrong = !slots.length ? "Pick at least one day."
    : badAt < 0 ? "" : slots[badAt].end_min <= slots[badAt].start_min ? `${DAY[slots[badAt].day]}: pick a finish time after the start time.` : `${DAY[slots[badAt].day]}: two times overlap.`;

  async function save(on: boolean) {
    if (!plus) { go("/plus"); return; }
    if (on && wrong) return;
    setBusy(true);
    try {
      await rpc("set_work_hours", { p_days: slots, p_on: on });
      toast(on ? "Work hours saved" : "Work hours off");
      onSaved?.(on ? { on, days: slots } : null); onBack();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }

  const cur = pick && slots[pick.i];
  return (
    <Screen title="Work hours" onBack={onBack}>
      <div className="screen-body whrs">
        <p className="wh-lead">We put you online when your hours start and offline when they end.</p>
        <div className="wh-week">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const mine = slots.map((x, i) => ({ x, i })).filter(({ x }) => x.day === d);
            return (
              <div key={d} className={mine.length ? "wh-day on" : "wh-day"}>
                <button className="wh-dot" aria-pressed={!!mine.length} aria-label={DAY[d]} onClick={() => flip(d)}>{LETTER[d]}</button>
                {mine.length ? (
                  <div className="wh-slots">
                    {mine.map(({ x, i }, n) => (
                      <span key={i} className="wh-span">
                        <button className={bad(x, i) ? "wh-t bad" : "wh-t"} aria-label={`${DAY[d]} online from`} onClick={() => setPick({ i, end: false })}>{fieldTime(x.start_min)}</button>
                        <span className="wh-to">to</span>
                        <button className={bad(x, i) ? "wh-t bad" : "wh-t"} aria-label={`${DAY[d]} offline at`} onClick={() => setPick({ i, end: true })}>{fieldTime(x.end_min)}</button>
                        {n > 0 ? <button className="wh-x" aria-label={`Remove ${DAY[d]}'s ${fieldTime(x.start_min)} time`} onClick={() => remove(i)}>{X}</button>
                          : mine.length < MAX && <button className="wh-x" aria-label={`Add another time on ${DAY[d]}`} onClick={() => add(d)}>{PLUS}</button>}
                      </span>
                    ))}
                  </div>
                ) : <button className="wh-offday" onClick={() => flip(d)}>Off</button>}
              </div>
            );
          })}
        </div>
        {wrong && <p className="wh-err" role="alert">{wrong}</p>}
        {!plus && <p className="px-note wh-plus"><i>+</i>Work hours come with Plus.</p>}
        {plus && had && <button className="wh-off" disabled={busy} onClick={() => save(false)}>Turn off work hours</button>}
      </div>
      <div className="bottombar" style={{ justifyContent: "flex-end" }}>
        <button className="btn primary" disabled={busy || (plus && !!wrong)} onClick={() => save(true)}>{!plus ? "Get Plus" : busy ? "Saving…" : "Save"}</button>
      </div>
      {pick && cur && <SearchPicker title={`${DAY[cur.day]}, ${pick.end ? "offline at" : "online from"}`} search={false}
        value={[pick.end ? cur.end_min : cur.start_min]} options={(pick.end ? [...TIMES, 1440].filter((m) => m > cur.start_min) : TIMES).map((m) => ({ id: m, label: fieldTime(m) }))}
        onClose={() => setPick(null)} onChange={(v) => { setTime(pick.i, pick.end, Number(v[0])); setPick(null); }} />}
    </Screen>
  );
}

// Bare line icons: add a time, take one away.
const PLUS = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--emerald)" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
const X = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#667085" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>;
