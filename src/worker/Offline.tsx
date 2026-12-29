import { useEffect, useMemo, useState } from "react";
import { isBizApp } from "../lib/app";
import { mediaUrls, rpc, errText } from "../lib/supabase";
import { money, jobPay } from "../lib/format";
import { SearchPicker, useToast } from "../ui/kit";
import { WorkHours, hoursLine, type Hours } from "./WorkHours";

// What a worker sees while they're offline. Uber and DoorDash both show what's happening without you,
// when it gets busy, and make coming back one tap. Every figure here comes from worker_offline_summary.
type Summary = {
  missed_count: number; missed_cents: number;
  missed: { id: string; name: string; suburb: string; pay_cents: number; cover_path: string | null }[];
  days: number[]; busy_day: number | null; busy_part: "morning" | "afternoon" | "evening" | null;
  last_paid_cents: number | null; alarm_at: string | null;
  week_cents?: number; week_jobs?: number; month_cents?: number; month_jobs?: number;
};

const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY3 = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PART_HOUR = { morning: 8, afternoon: 13, evening: 17 } as const;
const H = 3600e3;
// Cairns time (UTC+10, no daylight saving), the same zone the rest of the app uses.
const local = (d: Date) => new Date(d.getTime() + 10 * H);
const at = (dayOffset: number, hour: number) => {
  const n = local(new Date());
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + dayOffset, hour - 10));
};
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
const isoDow = (d: Date) => ((local(d).getUTCDay() + 6) % 7) + 1;
const dayStart = (d: Date) => Math.floor(local(d).getTime() / 864e5);
function label(d: Date) {
  const off = dayStart(d) - dayStart(new Date());
  const day = off === 0 ? "Today" : off === 1 ? "Tomorrow" : off === 7 ? `Next ${DAY[isoDow(d)]}` : DAY[isoDow(d)];
  return `${day}, ${hourLabel(local(d).getUTCHours())}`;
}

// onOpen: a missed job is tapped. Quote jobs (no set price) open the trade jobs; the rest ask to go online.
export function Offline({ onOpen }: { onOpen?: (quote: boolean) => void } = {}) {
  const toast = useToast();
  const [s, setS] = useState<Summary | null>(null);
  const [pics, setPics] = useState<Record<string, string>>({});
  const [pick, setPick] = useState(false);
  const [when, setWhen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [hrs, setHrs] = useState<Hours | null>(null);
  useEffect(() => { rpc<Hours | null>("my_work_hours").then(setHrs).catch(() => {}); }, []);

  // "Missed" means gone: a job still open is already listed above as one they can take, so it isn't counted twice.
  const load = () => Promise.all([rpc<Summary>("worker_offline_summary"), rpc<{ id: string }[]>("jobs_if_online").catch(() => [])]).then(([r0, open]) => {
    const openIds = new Set((open ?? []).map((j) => j.id));
    // Mahi Man is casual jobs only: quote (trade) jobs are in Mahi Man for Business.
    const missed = r0.missed.filter((m) => !openIds.has(m.id) && (isBizApp || !!m.pay_cents));
    const gone = r0.missed.length - missed.length;
    const goneCents = r0.missed.filter((m) => openIds.has(m.id)).reduce((a, m) => a + (m.pay_cents || 0), 0);
    const r: Summary = { ...r0, missed, missed_count: Math.max(0, r0.missed_count - gone), missed_cents: Math.max(0, r0.missed_cents - goneCents) };
    setS(r);
    const need = r.missed.map((m) => m.cover_path).filter((p): p is string => !!p);
    if (need.length) mediaUrls(need).then(setPics);
  }).catch(() => {});
  useEffect(() => { load(); }, []);

  // Every hour from 6am to 8pm over the next 7 days that hasn't passed yet.
  const times = useMemo(() => {
    const out: Date[] = [];
    for (let d = 0; d <= 7; d++) for (let h = 6; h <= 20; h++) { const t = at(d, h); if (t.getTime() > Date.now() + 5 * 60e3) out.push(t); }
    return out;
  }, []);
  // Suggest their area's busiest time; otherwise tomorrow at 8am.
  const suggested = useMemo(() => {
    if (s?.busy_day && s.busy_part) {
      const t = times.find((x) => isoDow(x) === s.busy_day && local(x).getUTCHours() === PART_HOUR[s.busy_part!]);
      if (t) return t.toISOString();
    }
    return at(1, 8).toISOString();
  }, [s, times]);
  const chosen = when ?? suggested;

  async function setAlarm() {
    setBusy(true);
    try { await rpc("set_work_alarm", { p_at: chosen }); toast(`Alarm set for ${label(new Date(chosen))}`); await load(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }
  async function clearAlarm() {
    setBusy(true);
    try { await rpc("clear_work_alarm"); setWhen(null); await load(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  }

  if (!s) return null;
  const total = s.days.reduce((a, b) => a + b, 0);
  const max = Math.max(...s.days, 1);
  return (
    <>
      {(s.missed_count > 0 || (s.month_jobs ?? 0) > 0) && (
        <section className="of-sec">
          <div className="of-stats">
            {/* Quote jobs have no set price, so with nothing priced say how many jobs, not "$0". */}
            {s.missed_count > 0 && (s.missed_cents > 0
              ? <div><span className="k">Missed today</span><b className="em">{money(s.missed_cents)}</b><span>from {s.missed_count} job{s.missed_count === 1 ? "" : "s"} near you</span></div>
              // Quote jobs stay open for days and can be quoted offline, so they aren't missed: say they're waiting.
              : <div><span className="k">Waiting for quotes</span><b className="em">{s.missed_count}</b><span>job{s.missed_count === 1 ? "" : "s"} near you</span></div>)}
            {/* What you've earned, not one job's price (Grant, 29 Dec). */}
            {(s.month_jobs ?? 0) > 0 && <div><span className="k">Earned this week</span><b>{money(s.week_cents ?? 0)}</b><span>{s.week_jobs ? `from ${s.week_jobs} job${s.week_jobs === 1 ? "" : "s"}` : "No jobs yet this week"}</span></div>}
            {(s.month_jobs ?? 0) > 0 && <div><span className="k">This month</span><b>{money(s.month_cents ?? 0)}</b><span>from {s.month_jobs} job{s.month_jobs === 1 ? "" : "s"}</span></div>}
          </div>
          {s.missed_count > 0 && (
            <div className="of-strip">
              {s.missed.map((j) => (
                <button key={j.id} className="of-job" onClick={() => onOpen?.(!j.pay_cents)}>
                  <span className={`pic ${j.cover_path && pics[j.cover_path] ? "" : "ph-0"}`} style={j.cover_path && pics[j.cover_path] ? { backgroundImage: `url("${pics[j.cover_path]}")` } : undefined}><i>{jobPay(j.pay_cents)}</i></span>
                  <b>{j.name}</b><span>{j.suburb}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {total > 0 && s.busy_day && s.busy_part && (
        <section className="of-sec">
          <h2 className="sh">Busiest times near you</h2>
          <p className="of-note">{DAY[s.busy_day]} {s.busy_part}s get the most jobs.</p>
          <div className="of-bars">
            {s.days.map((n, i) => (
              <div key={i} className={i + 1 === s.busy_day ? "on" : ""}><span style={{ height: `${(n / max) * 100}%` }} /><em>{DAY3[i + 1]}</em></div>
            ))}
          </div>
        </section>
      )}

      <section className="of-sec">
        <h2 className="sh">Remind me to go online</h2>
        {s.alarm_at ? (
          <div className="of-remind">
            <div className="of-when"><span className="k">Alarm</span><span className="v">{label(new Date(s.alarm_at))}</span></div>
            <button className="btn stone of-alarm" disabled={busy} onClick={clearAlarm}>Cancel alarm</button>
          </div>
        ) : (
          <div className="of-remind">
            <button className="pf-pick of-when2" onClick={() => setPick(true)}><span className="k">Remind me on</span><span className="v">{label(new Date(chosen))}</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
            <button className="btn stone of-alarm" disabled={busy} onClick={setAlarm}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="7" /><path d="M12 10v3l2 2M5 4L2 7M19 4l3 3" /></svg>Set alarm</button>
          </div>
        )}
        {/* Work hours (Plus): online and offline by themselves on the days and hours they set. */}
        <button className="wh-off of-hours" onClick={() => setHoursOpen(true)}>{hrs?.on ? `Your work hours: ${hoursLine(hrs)}` : "Or set your work hours, and go online by yourself"}</button>
      </section>
      <div style={{ height: 24 }} />
      {hoursOpen && <WorkHours onBack={() => setHoursOpen(false)} onSaved={setHrs} />}

      {pick && <SearchPicker title="When should we remind you?" value={[chosen]} options={times.map((t) => ({ id: t.toISOString(), label: label(t) }))}
        onChange={(v) => setWhen(String(v[0]))} onClose={() => setPick(false)} />}
    </>
  );
}
