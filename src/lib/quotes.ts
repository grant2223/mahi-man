// Quotes on a job: a cap (5 to 8, set per kind of work in Admin) and a window. Trade windows count business hours only
// (7am to 7pm local), so the clock stops overnight; the server works out closes_at, the app only counts down to it.


// "24 min", "3 h 10 min", or the day and time once it's past tonight.
// True when the countdown ends on another day, so timeLeft gives a day and time ("Tue 11 am"), not an amount of time.
export function endsAnotherDay(at: string | null | undefined, now = Date.now()): boolean {
  return !!at && new Date(at).toDateString() !== new Date(now).toDateString() && new Date(at).getTime() - now >= 60 * 60000;
}
export function timeLeft(at: string | null | undefined, now = Date.now()): string | null {
  if (!at) return null;
  const m = Math.ceil((new Date(at).getTime() - now) / 60000);
  if (m <= 0) return null;
  if (m < 60) return `${m} min`;
  const end = new Date(at), today = new Date(now);
  if (end.toDateString() !== today.toDateString()) return end.toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "");
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h} hr`;
}

// "3 of 5 quotes in", or "Full" once the cap is reached.
export const quotesLine = (n: number, cap: number, word = "quotes") => (n >= cap ? "Full" : `${n} of ${cap} ${word} in`);
// What customers see: how many are in, never the limit (the limit can change).
export const inLine = (n: number, word: "quotes" | "replies" = "quotes") => `${n} ${n === 1 ? word.slice(0, -1).replace(/ie$/, "y") : word} in`;

// The paused-overnight note: true when the window ends on a later day than now (a trade quote posted in the evening).
export const pausedOvernight = (at: string | null | undefined, now = Date.now()) => !!at && new Date(at).toDateString() !== new Date(now).toDateString();
