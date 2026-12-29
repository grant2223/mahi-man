import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { api, avatarUrl, brandUrl, mediaUrls, rpc, sb, type Area, type Category, type JobType, errText, plain } from "../lib/supabase";
import { loadMapKit } from "../ui/LiveMap";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { money2, shrinkImage, validAbn } from "../lib/format";
import { showPhone } from "../lib/people";
import { AuthScreen } from "../ui/Auth";
import { CatIcon, Icon, Loading, Logo, Screen, SearchPicker, sure, useToast } from "../ui/kit";
// Admin checks use the same "Are you sure?" screen as the app: the question first, the rest as the line under it.
const ask = (text: string, yes?: string) => {
  const i = text.indexOf("?");
  const title = i > 0 ? text.slice(0, i + 1) : text;
  const body = i > 0 ? text.slice(i + 1).trim() || undefined : undefined;
  const pay = /^Mark |paid\?/.test(title);
  return sure({ title, body, yes: yes ?? (pay ? "Yes, mark paid" : "Yes"), no: "Go back", danger: !pay });
};
import { APP_NAME, type AppUse, UsersPage } from "./Users";

// Admin only says Saved once the database confirms the change. Without permission (signed out, or another account)
// the database changes nothing and reports no error, so a save that changed no rows is a failed save.
async function confirmSave(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, rows = 1): Promise<string | null> {
  const { data, error } = await q;
  if (error) return error.message;
  if ((data?.length ?? 0) < rows) return "Not saved. Sign in to Admin again, then save once more.";
  return null;
}
import { BroadcastPage } from "./Broadcast";

const CAT_ICONS: [string, string][] = [["cleaning", "Spray bottle"], ["garden", "Seedling"], ["moving", "Truck"], ["delivery", "Parcel"], ["rubbish", "Bin"], ["maintenance", "Aircon"], ["events", "Glass"], ["kids", "Blocks"], ["tech", "Laptop"], ["assembly", "Wrench"], ["handyman", "Hammer"], ["pets", "Paw"], ["errands", "Bag"], ["car", "Car"], ["pool", "Pool"], ["design", "Pen nib"], ["web", "Browser"], ["writing", "Pencil"], ["camera", "Camera"], ["admin", "Document"], ["accounting", "Calculator"], ["social", "Megaphone"], ["fitness", "Dumbbell"], ["barber", "Scissors"], ["beauty", "Lipstick"], ["cooking", "Pot"], ["bike", "Bike"], ["sewing", "Needle"], ["labour", "Shovel"], ["promo", "Name badge"], ["other", "Sparkle"]];

type Tab = "overview" | "jobs" | "ids" | "licences" | "top" | "media" | "reports" | "problems" | "people" | "launch" | "areas" | "types" | "skills" | "settings" | "cancels" | "strikes" | "reviews" | "tradies" | "partners" | "money" | "gifts" | "staff" | "broadcast" | "ato" | "prices";

// Job statuses in plain words, for every admin table and page.
const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Waiting for payment", searching: "Finding a worker", accepted: "Accepted", in_progress: "Underway", finished: "Finished",
  confirmed: "Done", disputed: "Being looked at", cancelled: "Cancelled", refunded: "Refunded",
};
const statusText = (s: string | null | undefined) => (s ? STATUS_LABEL[s] ?? s.replace(/_/g, " ") : "—");
// A count and its word: "1 job", "3 jobs".
const nw = (k: number, w: string, many = `${w}s`) => `${k} ${k === 1 ? w : many}`;
const STATUS_BADGE: Record<string, string> = {
  awaiting_payment: "", searching: "y", accepted: "y", in_progress: "y", finished: "y", confirmed: "g", disputed: "r", cancelled: "", refunded: "r",
};

export function Admin() {
  const { session, profile, ready } = useSession();
  // On a phone the admin opens on Users, the people themselves (Grant, 24 Dec). On a computer it opens on Overview.
  const [tab, setTab] = useState<Tab>(() => (window.matchMedia("(max-width: 860px)").matches ? "people" : "overview"));
  const [jobsDay, setJobsDay] = useState<string | null>(null);
  const [role, setRole] = useState<StaffRole | null>(null);
  useEffect(() => { if (profile?.is_admin) rpc<{ role: StaffRole } | null>("staff_me").then((r) => setRole(r?.role ?? null)).catch(() => {}); }, [profile?.is_admin]);
  const allowed = (t: Tab) => !!role && roleCan(role, TAB_AREA[t]);
  const [counts, setCounts] = useState({ top: 0, media: 0, ids: 0, reports: 0, problems: 0, licences: 0, fees: 0, strikes: 0, invoices: 0, partners: 0, money: 0, gifts: 0 });
  const recount = useCallback(async () => {
    const [a, b, c, d, e, f, g, h, m1, m2, m3, m4, mq, tq] = await Promise.all([
      sb.from("id_checks").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
      sb.from("incidents").select("id", { count: "exact", head: true }).eq("resolved", false),
      sb.from("worker_credentials").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("fees_owed").select("id", { count: "exact", head: true }).eq("status", "open"),
      sb.from("workers").select("id", { count: "exact", head: true }).eq("needs_review", true),
      sb.from("trade_orders").select("id", { count: "exact", head: true }).eq("status", "requested"),
      sb.from("partners").select("id", { count: "exact", head: true }).eq("status", "applied"),
      sb.from("customer_invoices").select("id", { count: "exact", head: true }).eq("status", "claimed"),
      sb.from("topups").select("id", { count: "exact", head: true }).eq("status", "claimed"),
      sb.from("gift_cards").select("id", { count: "exact", head: true }).eq("status", "claimed"),
      sb.from("worker_payouts").select("id", { count: "exact", head: true }).eq("status", "due"),
      rpc<unknown[]>("admin_media_queue").catch(() => []),
      rpc<unknown[]>("admin_top_apps").catch(() => []),
    ]);
    setCounts({ top: (tq as unknown[]).length, media: (mq as unknown[]).length, ids: a.count ?? 0, reports: b.count ?? 0, problems: c.count ?? 0, licences: d.count ?? 0, fees: e.count ?? 0, strikes: f.count ?? 0, invoices: g.count ?? 0, partners: h.count ?? 0, money: (m1.count ?? 0) + (m2.count ?? 0) + (m3.count ?? 0), gifts: m4.count ?? 0 });
  }, []);
  useEffect(() => { if (profile?.is_admin) recount(); }, [profile?.is_admin, recount, tab]);
  // On a phone each table row becomes its own block, so every cell carries its column name.
  const adminRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = adminRef.current;
    if (!root) return;
    const label = () => root.querySelectorAll<HTMLTableElement>(".adm-main table").forEach((t) => {
      const heads = Array.from(t.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
      t.querySelectorAll("tbody tr").forEach((tr) => Array.from(tr.children).forEach((td, i) => {
        const l = (td as HTMLElement).hasAttribute("colspan") ? "" : heads[i] ?? "";
        if (td.getAttribute("data-label") !== l) td.setAttribute("data-label", l);
      }));
    });
    label();
    const mo = new MutationObserver(label);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [role, ready, session?.user.id]);
  // The open page's tab scrolls into view in the phone's tab row.
  useEffect(() => { adminRef.current?.querySelector(".adm-link.on")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [tab]);
  // Full-width admin: a fixed side menu grouped by what needs doing, and the page on the right.
  type Group = { label: string; items: [Tab, string, number?][] };
  const GROUPS: Group[] = ([
    { label: "", items: [["overview", "Overview"]] },
    { label: "To check", items: [["ids", "ID checks", counts.ids], ["licences", "Licence checks", counts.licences], ["top", "Best quality", counts.top], ["media", "Business pages", counts.media], ["reports", "Reports", counts.reports], ["problems", "Disputes", counts.problems]] },
    { label: "Marketplace", items: [["jobs", "Jobs"], ["people", "Users"], ["broadcast", "Broadcast"], ["launch", "Launch list"]] },
    { label: "Trust", items: [["cancels", "Cancellations", counts.fees], ["strikes", "Strikes", counts.strikes], ["reviews", "Reviews"]] },
    { label: "Money", items: [["money", "Invoices", counts.money], ["gifts", "Gift cards", counts.gifts], ["ato", "ATO report", 0]] },
    { label: "Partners", items: [["partners", "Partners", counts.partners], ["tradies", "Worker fees", counts.invoices]] },
    { label: "Setup", items: [["areas", "Areas"], ["types", "Job types"], ["skills", "Skills"], ["prices", "Price guide"], ["settings", "Settings"], ["staff", "Staff"]] },
  ] as Group[]).map((g) => ({ ...g, items: g.items.filter(([k]) => allowed(k)) })).filter((g) => g.items.length);
  // Every menu item has its own plain icon, so the menu can be scanned by shape as well as by word.
  const TAB_ICON: Partial<Record<Tab, (c: string) => React.ReactElement>> = {
    overview: Icon.home, ids: Icon.idcard, licences: Icon.shieldTick, top: Icon.star, media: Icon.frame, reports: Icon.flag, problems: Icon.warn,
    jobs: Icon.doc, people: Icon.person, broadcast: Icon.bell, launch: Icon.spark, cancels: Icon.cancel, strikes: Icon.x, reviews: Icon.msg,
    money: Icon.card, gifts: Icon.spark, ato: Icon.doc, partners: Icon.share, tradies: Icon.card, areas: Icon.pin, types: Icon.layers,
    skills: Icon.tick, prices: Icon.filter, settings: Icon.filter, staff: Icon.lock,
  };
  const TITLE = Object.fromEntries(GROUPS.flatMap((g) => g.items.map(([k, l]) => [k, l]))) as Record<Tab, string>;
  if (!ready) return null;
  if (!session) return <div className="admin"><AuthScreen title="Admin sign in" reason="Sign in with your admin account." askProfile={false} password={false} onBack={() => go("/")} onDone={() => {}} /></div>;
  if (!profile?.is_admin) return (
    <div className="admin solo"><div className="admin-head"><span className="brand"><Logo /> Mahi Man Admin</span><h1 style={{ margin: "16px 0 0", fontWeight: 600 }}>Admins only</h1>
      <p className="light">This account isn't an admin. <button className="hero-link" onClick={() => sb.auth.signOut()}>Sign out</button></p></div></div>
  );
  if (!role) return <div className="admin solo"><Loading /></div>;
  const show = allowed(tab) ? tab : "overview";
  return (
    <div className="admin" ref={adminRef}>
      <aside className="adm-side">
        <span className="brand"><Logo /> Mahi Man</span>
        <nav>
          {GROUPS.map((g) => (
            <div key={g.label || "top"} className="adm-group">
              {g.label && <span className="adm-label">{g.label}</span>}
              {g.items.map(([k, l, n]) => (
                <button key={k} data-k={k} className={show === k ? "adm-link on" : "adm-link"} onClick={() => { setJobsDay(null); setTab(k); }}>
                  <i className="adm-ic" aria-hidden="true">{(TAB_ICON[k] ?? Icon.doc)("currentColor")}</i><span>{l}</span>{!!n && <span className="adm-count">{n}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="adm-me">
          <span className="small light">{session.user.email}</span>
          <button className="adm-signout" onClick={async () => { if (await sure({ title: "Sign out?", body: "You'll need to sign in again to use the admin.", yes: "Yes, sign out", no: "Stay signed in", danger: false })) sb.auth.signOut(); }}>Sign out</button>
        </div>
      </aside>
      <main className="adm-main">
        <h1 className="adm-title">{TITLE[show]}</h1>
        {show === "overview" && <Overview allowed={allowed} open={(t, day) => { setJobsDay(day ?? null); setTab(t); window.scrollTo(0, 0); }} />}
        {show === "jobs" && <Jobs day={jobsDay} onAll={() => setJobsDay(null)} />}
        {show === "ids" && <IdChecks onChanged={recount} />}
        {show === "licences" && <LicenceChecks onChanged={recount} />}
        {show === "top" && <TopChecks onChanged={recount} />}
        {show === "media" && <MediaChecks onChanged={recount} />}
        {show === "skills" && <Skills />}
        {show === "prices" && <PriceGuide />}
        {show === "reports" && <Reports onChanged={recount} />}
        {show === "problems" && <Problems />}
        {show === "people" && <UsersPage detail={(row, back, reload) => <UserDetailFor p={row} isOwner={role === "owner"} openStaff={() => setTab("staff")} onBack={back} onChanged={reload} />} />}
        {show === "broadcast" && <BroadcastPage />}
        {show === "launch" && <LaunchList />}
        {show === "areas" && <Areas />}
        {show === "types" && <Types />}
        {show === "settings" && <Settings payDetails={role === "owner"} />}
        {show === "cancels" && <Cancellations onChanged={recount} />}
        {show === "strikes" && <Strikes onChanged={recount} />}
        {show === "reviews" && <Reviews />}
        {show === "tradies" && <Tradies onChanged={recount} />}
        {show === "partners" && <Partners onChanged={recount} />}
        {show === "money" && <MoneyInvoices onChanged={recount} />}
        {show === "gifts" && <GiftCardsAdmin onChanged={recount} />}
        {show === "ato" && <AtoReport />}
        {show === "staff" && <Staff />}
      </main>
    </div>
  );
}

// Overview: what's happening right now, what needs you, how healthy the marketplace is against its targets,
// and jobs and money each day. Every number comes from admin_overview; tap a day on the chart for that day's details.
type Period = { done: number; cancelled: number; gmv: number; revenue: number; fill: number | null; wait: number | null; repeat: number | null; cancel: number | null; signups?: number; signup_customers?: number; signup_workers?: number };
type Ov = {
  now: { waiting: number; longest_min: number | null; underway: number; on_way: number; online: number; approved: number; today_gmv: number; today_jobs: number; users?: number; workers?: number };
  todo: { ids: number; ids_oldest_h: number | null; licences: number; reports: number; disputes: number; fees: number; strikes: number; tradies: number; partners: number; claimed: number; payouts: number; payouts_cents: number; late: number; late_cents: number };
  cur: Period; prev: Period; days: (Period & { day: string })[];
  targets: { fill: number; wait: number; repeat: number; cancel: number };
};
const dollars = (c: number) => "$" + Math.round(c / 100).toLocaleString("en-AU");
const dayName = (d: string, long = false) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
const change = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : Math.round(((a - b) / b) * 100));

function Delta({ n, good = "up" }: { n: number | null; good?: "up" | "down" }) {
  if (n == null) return <span className="ov-delta none">No earlier figure</span>;
  const ok = n === 0 || (n > 0) === (good === "up");
  return <span className={`ov-delta ${ok ? "ok" : "bad"}`}>{n >= 0 ? "▲" : "▼"} {Math.abs(n)}%</span>;
}
function Spark({ a, good }: { a: (number | null)[]; good: "up" | "down" }) {
  const pts = a.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return <span className="ov-spark-none">Trend shows after a few days of jobs</span>;
  const vs = pts.map((p) => p[1]), min = Math.min(...vs), max = Math.max(...vs), h = 36;
  const line = pts.map(([i, v]) => `${(i / (a.length - 1)) * 100},${h - ((v - min) / (max - min || 1)) * (h - 4) - 2}`).join(" ");
  const up = vs[vs.length - 1] >= vs[0];
  return <svg className="ov-spark" viewBox={`0 0 100 ${h}`} preserveAspectRatio="none"><polyline points={line} fill="none" stroke={(up === (good === "up")) ? "#0b6b4f" : "#c0392b"} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>;
}

function Overview({ open, allowed }: { open: (t: Tab, day?: string) => void; allowed: (t: Tab) => boolean }) {
  const [days, setDays] = useState(7);
  const [d, setD] = useState<Ov | null>(null);
  const [tr, setTr] = useState<TradeSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => { rpc<TradeSummary>("admin_trade_summary").then(setTr).catch(() => {}); }, []);
  // The job that has waited longest, by name, so "Longest 11 hours" says which job it is.
  const [oldest, setOldest] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => rpc<Ov>("admin_overview", { p_days: days }).then((r) => { if (live) { setD(r); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    sb.from("jobs").select("title,profiles!jobs_customer_id_fkey(is_test)").eq("status", "searching").order("searching_at").limit(20)
      .then(({ data }) => { if (live) setOldest(((data ?? []) as unknown as { title: string | null; profiles: { is_test: boolean } | null }[]).find((j) => !j.profiles?.is_test)?.title ?? null); });
    load();
    const t = setInterval(load, 60_000);
    return () => { live = false; clearInterval(t); };
  }, [days, retry]);
  if (!d) return <Loading failed={failed} onRetry={() => { setFailed(false); setRetry((x) => x + 1); }} />;
  const span = days === 1 ? "Today vs yesterday" : `${days} days vs the ${days} before`;
  const t = d.todo, n = d.now, c = d.cur, p = d.prev;
  const todo: [Tab, number, string, string][] = ([
    ["ids", t.ids, "ID checks", t.ids_oldest_h != null ? `Oldest waiting ${t.ids_oldest_h < 1 ? "under an hour" : `${t.ids_oldest_h} h`}` : ""],
    ["licences", t.licences, "Licence checks", "Licences and certificates to approve"],
    ["reports", t.reports, "Reports", "People reported by others"],
    ["problems", t.disputes, "Disputes", "Problems on jobs to decide"],
    ["gifts", t.payouts, "Workers to pay", `${money2(t.payouts_cents)} from gift cards, due Friday`],
    ["money", t.late, "Invoices overdue", money2(t.late_cents)],
    ["money", t.claimed, "Payments to confirm", "Customers say they've paid"],
    ["cancels", t.fees, "Cancellation fees", "Owed and not yet paid"],
    ["strikes", t.strikes, "Workers to review", "Too many strikes"],
    ["tradies", t.tradies, "Premium and lead credit", "Waiting for payment"],
    ["partners", t.partners, "Partner applications", "Waiting for approval"],
    ["jobs", tr?.no_quote_jobs ?? 0, "Trade jobs with no quote", "After 2 hours"],
  ] as [Tab, number, string, string][]).filter((r) => r[1] > 0 && allowed(r[0]));
  const series = (k: keyof Period) => d.days.map((x) => x[k] as number | null);
  const K: [string, string, number | null, number | null, string, keyof Period, "up" | "down", number, boolean][] = [
    ["Fill rate", "Jobs that found a worker", c.fill, p.fill, "%", "fill", "up", d.targets.fill, (c.fill ?? 0) >= d.targets.fill],
    ["Time to a worker", "Posted to accepted, average", c.wait, p.wait, " min", "wait", "down", d.targets.wait, c.wait != null && c.wait <= d.targets.wait],
    ["Booked again", "Customers who'd booked before", c.repeat, p.repeat, "%", "repeat", "up", d.targets.repeat, (c.repeat ?? 0) >= d.targets.repeat],
    ["Cancelled", "After a worker said yes", c.cancel, p.cancel, "%", "cancel", "down", d.targets.cancel, c.cancel != null && c.cancel <= d.targets.cancel],
  ];
  const pct = (unit: string, v: number) => (unit === " min" ? minsText(v) : `${v}${unit}`);
  const users = n.users ?? 0, workers = n.workers ?? 0;
  // People: one small table so totals and new sign-ups never read as the same kind of number.
  const pplRows: [string, number, number, number][] = [
    ["In total", users, workers, Math.max(0, users - workers)],
    [days === 1 ? "New today" : `New, last ${days} days`, c.signups ?? 0, c.signup_workers ?? 0, c.signup_customers ?? 0],
    [days === 1 ? "New yesterday" : `New, ${days} days before`, p.signups ?? 0, p.signup_workers ?? 0, p.signup_customers ?? 0],
  ];
  return (
    <div className="ov ov2">
      <div className="ov-top"><h1>Overview</h1>
        <div className="ov-period">{([[1, "Today"], [7, "7 days"], [30, "30 days"]] as [number, string][]).map(([k, l]) => <button key={k} className={days === k ? "on" : ""} onClick={() => setDays(k)}>{l}</button>)}</div>
      </div>
      <section className="ov2-hero">
        <div className="ov2-hh"><span><i className="ov-live" />Right now</span><small>Updates every minute</small></div>
        <div className="ov2-live">
          <div><small>Need a worker</small><b className={n.waiting ? "hot" : ""}>{n.waiting}</b><span>{n.longest_min != null ? `Longest ${minsText(n.longest_min)}${oldest ? `: ${oldest}` : ""}` : "No job waiting"}</span></div>
          <div><small>Underway</small><b>{n.underway}</b><span>{n.on_way} on the way</span></div>
          <div><small>Online</small><b>{n.online}</b><span>of {n.approved} approved</span></div>
          <div><small>Done today</small><b>{dollars(n.today_gmv)}</b><span>{nw(n.today_jobs, "job")}</span></div>
        </div>
      </section>
      <div className="ov2-two">
        <section className="ov2-card">
          <div className="ov2-h"><h2>Needs you</h2>{todo.length > 0 && <span>{nw(todo.reduce((a, r) => a + r[1], 0), "thing")}</span>}</div>
          {todo.length ? <div className="ov2-todo">
            {todo.map(([k, num, l, s]) => <button key={l} onClick={() => open(k)}><b>{num}</b><span><span className="t">{l}</span>{s && <small>{s}</small>}</span><i>›</i></button>)}
          </div> : <AdmEmpty text="Nothing is waiting on you." />}
        </section>
        <section className="ov2-card">
          <div className="ov2-h"><h2>People</h2>{allowed("people") && <button className="ov2-link" onClick={() => open("people")}>See everyone ›</button>}</div>
          <table className="ov2-ppl">
            <thead><tr><th /><th>All</th><th>Workers</th><th>Customers</th></tr></thead>
            <tbody>{pplRows.map(([l, a, w, cu], i) => <tr key={l} className={i === 0 ? "tot" : ""}><th>{l}</th><td>{a}</td><td>{w}</td><td>{cu}</td></tr>)}</tbody>
          </table>
        </section>
      </div>
      <section className="ov2-card">
        <div className="ov2-h"><h2>Health</h2><span>{span}</span></div>
        <div className="ov2-kpis">
          {K.map(([title, sub, v, pv, unit, key, good, target, met]) => {
            const ch = v == null ? null : change(v, pv);
            return (
              <div key={title} className="ov2-kpi">
                <small>{title}</small>
                <b className={v == null ? "none" : ""}>{v == null ? "No figure yet" : pct(unit, v)}</b>
                <span className="sub">{sub}</span>
                {series(key).filter((x) => x != null).length >= 2 && <Spark a={series(key)} good={good} />}
                <span className={`ov2-tg ${v == null ? "" : met ? "met" : "miss"}`}><i />{v == null ? (good === "up" ? `Target ${pct(unit, target)}` : `Target under ${pct(unit, target)}`) : met ? "On target" : good === "up" ? `Below target of ${pct(unit, target)}` : `Over target of ${pct(unit, target)}`}</span>
                {ch != null && <Delta n={ch} good={good} />}
              </div>);
          })}
        </div>
      </section>
      <section className="ov2-card">
        <div className="ov2-h"><h2>Jobs and money</h2><span>{span}</span></div>
        <div className="ov2-figs">
          <div><small>Jobs done</small><b>{c.done}</b>{change(c.done, p.done) != null && <Delta n={change(c.done, p.done)} />}</div>
          <div><small>Through Mahi Man</small><b>{dollars(c.gmv)}</b>{change(c.gmv, p.gmv) != null && <Delta n={change(c.gmv, p.gmv)} />}</div>
          <div><small>Your revenue</small><b>{dollars(c.revenue)}</b>{change(c.revenue, p.revenue) != null && <Delta n={change(c.revenue, p.revenue)} />}</div>
        </div>
        <DailyChart days={d.days} open={allowed("jobs") ? (day) => open("jobs", day) : undefined} />
      </section>
    </div>
  );
}

// Jobs or money each day for 30 days. Green is done, lime is cancelled. Tap a day for its numbers and its jobs.
function DailyChart({ days, open }: { days: (Period & { day: string })[]; open?: (day: string) => void }) {
  const [mode, setMode] = useState<"jobs" | "money">("jobs");
  const [pick, setPick] = useState(days.length - 1);
  const h = 200, w = 100 / days.length;
  const val = (x: Period) => (mode === "jobs" ? x.done : x.gmv / 100);
  const extra = (x: Period) => (mode === "jobs" ? x.cancelled : 0);
  const peak = Math.max(...days.map((x) => val(x) + extra(x)), 0);
  const step = peak <= 10 ? 5 : peak <= 40 ? 10 : Math.pow(10, Math.floor(Math.log10(peak))) * (peak / Math.pow(10, Math.floor(Math.log10(peak))) > 5 ? 2 : 1);
  const top = Math.max(10, Math.ceil(peak / step) * step);
  const fmt = (v: number) => (mode === "jobs" ? String(Math.round(v)) : "$" + Math.round(v).toLocaleString("en-AU"));
  const sel = days[pick];
  return (
    <div className="dc">
      <div className="dc-head"><div><b>{mode === "jobs" ? "Jobs each day" : "Money through Mahi Man each day"}</b><small>Last 30 days. Tap a day for details.</small></div>
        <div className="ov-period"><button className={mode === "jobs" ? "on" : ""} onClick={() => setMode("jobs")}>Jobs</button><button className={mode === "money" ? "on" : ""} onClick={() => setMode("money")}>Money</button></div></div>
      <div className="dc-day">
        <span className="t">{dayName(sel.day, true)}{pick === days.length - 1 ? ", today" : ""}</span>
        <span className="dc-f"><small>Done</small><b>{sel.done}</b></span>
        <span className="dc-f"><small>Cancelled</small><b>{sel.cancelled}</b></span>
        <span className="dc-f"><small>Through Mahi Man</small><b>{money2(sel.gmv)}</b></span>
        <span className="dc-f"><small>Your revenue</small><b>{money2(sel.revenue)}</b></span>
        {open && (sel.done > 0 || sel.cancelled > 0) && <button className="btn stone small" onClick={() => open(sel.day)}>See these jobs</button>}
      </div>
      <div className="dc-plot" style={{ height: h }}>
        <div className="dc-y">{[top, top / 2, 0].map((v) => <span key={v}>{fmt(v)}</span>)}</div>
        <div className="dc-area">
          <svg viewBox={`0 0 100 ${h}`} preserveAspectRatio="none">
            {[0, 0.5, 1].map((g) => <line key={g} x1="0" x2="100" y1={g * (h - 1) + 0.5} y2={g * (h - 1) + 0.5} stroke="#e1e7e4" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
            {days.map((x, i) => {
              const hv = (val(x) / top) * h, he = (extra(x) / top) * h, on = i === pick;
              return <g key={x.day} onClick={() => setPick(i)} style={{ cursor: "pointer" }}>
                <rect x={i * w} width={w} y="0" height={h} fill={on ? "rgba(11,107,79,0.07)" : "transparent"} />
                <rect x={i * w + w * 0.15} width={w * 0.7} y={h - hv} height={hv} fill={on ? "#0b6b4f" : "#5fa98a"} />
                {he > 0 && <rect x={i * w + w * 0.15} width={w * 0.7} y={h - hv - he} height={he} fill="#d9e04f" />}
              </g>;
            })}
          </svg>
        </div>
      </div>
      <div className="dc-x"><span>{dayName(days[0].day)}</span><span>{dayName(days[15].day)}</span><span>Today</span></div>
      <div className="ov-key"><span><i style={{ background: "#5fa98a" }} />{mode === "jobs" ? "Jobs done" : "Money through Mahi Man"}</span>{mode === "jobs" && <span><i style={{ background: "#d9e04f" }} />Jobs cancelled</span>}</div>
    </div>
  );
}
// Nothing to do: said once, on the page itself, no card.
const AdmEmpty = ({ text }: { text: string }) => <div className="adm-empty"><img src="/mahi-head.png" alt="" /><span className="stack" style={{ gap: 4 }}><b>All clear</b><span>{text}</span></span></div>;
// A figure on the console's light strip (cx-kfig): the label above, the number under it. No card.
const Stat = ({ n, l }: { n: number | string; l: string }) => <div><small>{l}</small><b>{n}</b></div>;

// Every job, newest first. From the Overview chart it opens on one day: jobs finished or cancelled that day.
function Jobs({ day, onAll }: { day: string | null; onAll: () => void }) {
  const [all, setRows] = useState<Record<string, unknown>[]>([]);
  const onDay = (v: unknown) => typeof v === "string" && new Date(v).toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" }) === day;
  const rows = day ? all.filter((r) => onDay(r.finished_at) || onDay(r.cancelled_at)) : all;
  const load = useCallback(() => {
    sb.from("jobs").select("*, job_types(name, categories(icon)), suburbs!jobs_suburb_id_fkey(name), customer:profiles!jobs_customer_id_fkey(full_name), worker:workers!jobs_worker_id_fkey(profiles(full_name))")
      .order("created_at", { ascending: false }).limit(200).then(({ data, error }) => { if (error) console.error("Admin jobs:", error.message); setRows((data ?? []) as Record<string, unknown>[]); });
  }, []);
  useEffect(() => {
    load();
    const ch = sb.channel("admin-jobs").on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, load).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [load]);
  return (
    <>
    {day && <div className="adm-dayfilter"><span>{nw(rows.length, "job")} done or cancelled on <b>{dayName(day, true)}</b></span><button className="btn stone small" onClick={onAll}>Show all jobs</button></div>}
    <div className="table-wrap">
      <table className="rows">
        <thead><tr><th>Booked</th><th>Job</th><th>Where</th><th>Customer</th><th>Worker</th><th>Total</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const j = r as { id: string; title: string | null; created_at: string; status: string; price_cents: number; fee_cents: number; extra_cents: number; address: string; fee_status: string; payment_intent_id: string | null;
              job_types: { name: string; categories: { icon: string | null } | null }; suburbs: { name: string }; customer: { full_name: string } | null; worker: { profiles: { full_name: string } } | null };
            return (
              <tr key={j.id}>
                <td>{new Date(j.created_at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                <td><span className="adm-job"><CatIcon name={j.job_types.categories?.icon} size={22} color="var(--emerald)" /><span>{j.title || j.job_types.name}</span></span></td>
                <td>{j.address}, {j.suburbs.name}</td>
                <td>{j.customer?.full_name}</td>
                <td>{j.worker?.profiles.full_name ?? "—"}</td>
                <td>{money2(j.price_cents + j.extra_cents + (j.payment_intent_id ? j.fee_cents : 0))}
                  {!j.payment_intent_id && !["none", "void"].includes(j.fee_status) && <span className={`badge ${j.fee_status === "paid" ? "g" : ""}`} style={{ marginLeft: 6 }}>
                    Fee {money2(j.fee_cents)} {FEE_LABEL[j.fee_status] ?? j.fee_status}</span>}</td>
                <td><span className={`badge ${STATUS_BADGE[j.status]}`}>{statusText(j.status)}</span></td>
                <td><span className="row" style={{ gap: 6 }}>
                  {["searching", "accepted", "awaiting_payment"].includes(j.status) && (
                  <button className="btn stone small" onClick={async () => {
                    if (!(await ask(j.fee_status === "paid" ? "Remove this job? It will be cancelled for both sides and the booking fee refunded." : "Remove this job? It will be cancelled for both sides."))) return;
                    try {
                      await rpc("admin_cancel_job", { p_job: j.id });
                      if (j.fee_status === "paid") await api("admin_fee_refund", { job_id: j.id });
                    } catch (e) { alert((e as Error).message); } finally { load(); }
                  }}>Remove</button>)}
                  {j.fee_status === "paid" && !["searching", "accepted", "awaiting_payment"].includes(j.status) && (
                  <button className="btn stone small" onClick={async () => {
                    if (!(await ask(`Refund the ${money2(j.fee_cents)} booking fee to the customer?`))) return;
                    try { await api("admin_fee_refund", { job_id: j.id }); load(); } catch (e) { alert((e as Error).message); }
                  }}>Refund fee</button>)}
                </span></td>
              </tr>
            );
          })}
          {rows.length === 0 && <tr><td colSpan={8} className="muted">{day ? "No jobs that day." : "No jobs yet."}</td></tr>}
        </tbody>
      </table>
    </div>
    </>
  );
}

interface Incident {
  id: string; created_at: string; kind: string; details: string; resolved: boolean; reason: string | null; fix: string | null; media: string[];
  response: string | null; responded_at: string | null; decide_by: string | null; outcome: string | null; reporter_id: string;
  reporter: { full_name: string } | null;
  jobs: { id: string; status: string; price_cents: number; fee_cents: number; extra_cents: number; customer_id: string; worker_id: string | null;
    address: string; start_at: string; payment_intent_id: string | null; job_types: { name: string; included: string[] }; suburbs: { name: string } } | null;
}

function Problems() {
  const toast = useToast();
  const [rows, setRows] = useState<Incident[]>([]);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Incident | null>(null);
  const load = useCallback(() => {
    sb.from("incidents").select("*, reporter:profiles(full_name), jobs(id,status,price_cents,fee_cents,extra_cents,customer_id,worker_id,address,start_at,payment_intent_id,job_types(name,included),suburbs!jobs_suburb_id_fkey(name))")
      .order("resolved").order("created_at", { ascending: false }).limit(100).then(({ data, error }) => {
        if (error) { toast(error.message, "err"); setFailed(true); return; }
        setFailed(false); setRows((data ?? []) as unknown as Incident[]);
      });
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  if (open) return <DisputeDecide inc={open} onBack={() => { setOpen(null); load(); }} />;
  return (
    <div className="table-wrap">
      <table className="rows">
        <thead><tr><th>When</th><th>Type</th><th>From</th><th>Job</th><th>What went wrong</th><th>Action</th></tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td>{new Date(i.created_at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
              <td><span className={`badge ${i.kind === "emergency" ? "r" : "y"}`}>{i.kind}</span></td>
              <td>{i.reporter?.full_name}</td>
              <td>{i.jobs ? `${i.jobs.job_types.name}, ${statusText(i.jobs.status).toLowerCase()}` : "—"}</td>
              <td style={{ maxWidth: 320 }}>{i.reason ? <b className="w5">{i.reason}. </b> : null}{i.details}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                {i.resolved ? <span className="badge g">{i.outcome ? DECIDE_LABEL[i.outcome] ?? "Resolved" : "Resolved"}</span>
                  : i.jobs?.status === "disputed" ? <button className="btn primary small" onClick={() => setOpen(i)}>Decide</button>
                  : <button className="btn stone small" onClick={async () => { const e = await confirmSave(sb.from("incidents").update({ resolved: true }).eq("id", i.id).select("id")); if (e) toast(e, "err"); else toast("Saved"); load(); }}>Mark resolved</button>}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">{failed ? <>Problems didn't load. <button className="btn stone small" onClick={load}>Try again</button></> : "No problems reported."}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const DECIDE_LABEL: Record<string, string> = {
  pay_full: "Paid in full", return_finish: "Worker finishes it, paid in full", part: "Part payment", nothing: "Nothing owed", agreed: "Agreed between them",
};

interface Side { full_name: string; id_status: string; rating: number | null; jobs: number }

function DisputeDecide({ inc, onBack }: { inc: Incident; onBack: () => void }) {
  const toast = useToast();
  const job = inc.jobs!;
  const [cust, setCust] = useState<Side | null>(null);
  const [work, setWork] = useState<Side | null>(null);
  const [photos, setPhotos] = useState<{ url: string; label: string; video: boolean }[]>([]);
  const [msgs, setMsgs] = useState<{ sender_id: string; body: string; created_at: string }[]>([]);
  const [extras, setExtras] = useState<{ reason: string; amount_cents: number }[]>([]);
  const [outcome, setOutcome] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pause, setPause] = useState("none");
  const [pick, setPick] = useState<null | "outcome" | "pause">(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const full = job.price_cents + job.extra_cents;
  const custIsReporter = inc.reporter_id === job.customer_id;

  useEffect(() => {
    const side = async (id: string | null, set: (s: Side) => void) => {
      if (!id) return;
      const { data: p } = await sb.from("profiles").select("full_name,id_status").eq("id", id).single();
      const card = await rpc<{ rating: number | null; jobs_done: number }[]>("person_card", { p_person: id }).catch(() => []);
      set({ full_name: p?.full_name ?? "", id_status: p?.id_status ?? "none", rating: card[0]?.rating ?? null, jobs: Number(card[0]?.jobs_done ?? 0) });
    };
    side(job.customer_id, setCust); side(job.worker_id, setWork);
    (async () => {
      const { data: ph } = await sb.from("job_photos").select("kind,path").eq("job_id", job.id).order("created_at");
      const out: { url: string; label: string; video: boolean }[] = [];
      for (const p of ph ?? []) {
        const { data } = await sb.storage.from("job-photos").createSignedUrl(p.path, 3600);
        if (data?.signedUrl) out.push({ url: data.signedUrl, label: p.kind === "before" ? "Before" : "After", video: false });
      }
      if (inc.media?.length) {
        const { data } = await sb.storage.from("job-media").createSignedUrls(inc.media, 3600);
        for (const d of data ?? []) if (d.signedUrl) out.push({ url: d.signedUrl, label: "Report", video: /\.(mp4|mov|m4v|webm)$/i.test(d.path ?? "") });
      }
      setPhotos(out);
    })();
    sb.from("messages").select("sender_id,body,created_at").eq("job_id", job.id).order("created_at").then(({ data }) => setMsgs(data ?? []));
    sb.from("extra_requests").select("reason,amount_cents").eq("job_id", job.id).eq("status", "approved").then(({ data }) => setExtras(data ?? []));
  }, [job.id, job.customer_id, job.worker_id, inc.media]);

  const cName = cust?.full_name.split(" ")[0] ?? "Customer";
  const wName = work?.full_name.split(" ")[0] ?? "Worker";
  const OUTCOMES = [
    { id: "pay_full", label: `${wName} paid in full`, hint: money2(full) },
    { id: "return_finish", label: `${wName} finishes it, paid in full`, hint: "The job goes back to waiting for payment" },
    { id: "part", label: "Part payment", hint: job.payment_intent_id ? "Not available on card jobs yet" : "You set the amount", disabled: !!job.payment_intent_id },
    { id: "nothing", label: "Nothing owed", hint: job.payment_intent_id ? "The customer is refunded" : "The job closes with nothing to pay" },
  ];
  const sideBlock = (who: "customer" | "worker") => {
    const isCust = who === "customer";
    const p = isCust ? cust : work;
    const reported = isCust === custIsReporter;
    return (
      <div className="dd-side">
        <span className="dd-k">{isCust ? "Customer" : "Worker"}: {p?.full_name ?? ""}</span>
        {reported
          ? <><b>{inc.reason}{inc.fix ? `. Wants: ${inc.fix}` : ""}</b><span className="dd-q">"{inc.details}"</span></>
          : inc.response ? <><b>Their side</b><span className="dd-q">"{inc.response}"</span></> : <><b>No reply yet</b><span className="dd-q">They have 24 hours from the report to reply.</span></>}
        <span className="dd-m">{p?.rating ? `${p.rating} rating, ` : ""}{nw(p?.jobs ?? 0, "job")}, {p?.id_status === "verified" ? "ID verified" : "not ID verified"}</span>
      </div>
    );
  };

  async function save() {
    setErr("");
    if (!outcome) return setErr("Pick an outcome.");
    if (outcome === "part" && !(Number(amount) > 0)) return setErr("Enter the part amount.");
    if (outcome === "part" && Math.round(Number(amount) * 100) >= full) return setErr(`Enter less than ${money2(full)}.`);
    if (note.trim().length < 10) return setErr("Write a note to both of them.");
    setBusy(true);
    try {
      await api("admin_resolve", { job_id: job.id, outcome, note: note.trim(), amount_cents: Math.round(Number(amount) * 100), pause_user: pause === "none" ? null : pause });
      toast("Saved"); onBack();
    } catch (e) { setErr(errText(e)); setBusy(false); }
  }

  return (
    <div className="dd">
      <div className="row between" style={{ alignItems: "flex-end", marginBottom: 16 }}>
        <span className="stack" style={{ gap: 4 }}>
          <button className="btn stone small" style={{ alignSelf: "flex-start" }} onClick={onBack}>{Icon.back("currentColor")} All disputes</button>
          <span className="dd-title">{job.job_types.name}, {money2(full)}</span>
          <span className="t15 light muted">{job.suburbs?.name}, {new Date(job.start_at).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}. Reported by {inc.reporter?.full_name} at {new Date(inc.created_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>
        </span>
        {inc.decide_by && <span className="w5" style={{ color: "#8a5a10" }}>Decide by {new Date(inc.decide_by).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>}
      </div>
      <div className="dd-grid">
        <div className="dd-main">
          <div className="dd-two">{sideBlock("customer")}{sideBlock("worker")}</div>
          <div className="dd-sec">
            <b>Photos</b>
            {photos.length ? (
              <div className="dd-photos">{photos.map((p) => <a key={p.url} href={p.url} target="_blank" rel="noreferrer" title={p.label}>{p.video ? <video src={p.url} muted playsInline /> : <img src={p.url} alt={p.label} />}</a>)}</div>
            ) : <span className="dd-q">No photos.</span>}
            {photos.length > 0 && <span className="dd-m">{["Before", "After", "Report"].map((l) => `${l} (${photos.filter((p) => p.label === l).length})`).join(", ")}</span>}
          </div>
          <div className="dd-sec">
            <b>What was booked</b>
            <span className="dd-q">Included: {job.job_types.included?.join(", ")}{extras.length ? `. Extra approved: ${extras.map((e) => `${e.reason} ${money2(e.amount_cents)}`).join(", ")}` : ""}</span>
          </div>
          <div className="dd-sec">
            <b>Messages</b>
            {msgs.length ? msgs.map((m, i) => (
              <span key={i} className="dd-q"><span className="w5">{m.sender_id === job.customer_id ? cName : wName}, {new Date(m.created_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>: {m.body}</span>
            )) : <span className="dd-q">No messages.</span>}
          </div>
        </div>
        <div className="dd-panel">
          <span className="dd-title" style={{ fontSize: 20 }}>Your decision</span>
          <label className="stack" style={{ gap: 8 }}>
            <span className="w5 t15">Outcome</span>
            <button className="cp-select" onClick={() => setPick("outcome")}><span className={outcome ? "" : "ph"}>{OUTCOMES.find((o) => o.id === outcome)?.label ?? "Choose an outcome"}</span>{Icon.down("var(--ink)")}</button>
          </label>
          {outcome === "part" && (
            <label className="stack" style={{ gap: 8 }}>
              <span className="w5 t15">{cName} pays {wName}</span>
              <input className="cp-select" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={`Less than ${money2(full)}`} />
            </label>
          )}
          <label className="stack" style={{ gap: 8 }}>
            <span className="w5 t15">Note to both</span>
            <textarea className="cp-text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </label>
          <label className="stack" style={{ gap: 8 }}>
            <span className="w5 t15">Pause an account</span>
            <button className="cp-select" onClick={() => setPick("pause")}><span>{pause === "none" ? "No one" : pause === job.customer_id ? `${cust?.full_name || "Customer"} (customer)` : `${work?.full_name || "Worker"} (worker)`}</span>{Icon.down("var(--ink)")}</button>
          </label>
          {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
          <button className="btn primary block" style={{ marginTop: "auto" }} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save decision"}</button>
        </div>
      </div>
      {pick === "outcome" && <SearchPicker title="Outcome" value={[outcome]} options={OUTCOMES} onClose={() => setPick(null)} onChange={(v) => setOutcome(String(v[0]))} />}
      {pick === "pause" && <SearchPicker title="Pause an account" value={[pause]}
        options={[{ id: "none", label: "No one" }, { id: job.customer_id, label: `${cust?.full_name ?? "Customer"}`, hint: "Customer" }, ...(job.worker_id ? [{ id: job.worker_id, label: `${work?.full_name ?? "Worker"}`, hint: "Worker" }] : [])]}
        onClose={() => setPick(null)} onChange={(v) => setPause(String(v[0]))} />}
    </div>
  );
}

// How long ago, as people say it: "just now", "5 min ago", "1 hour ago", "3 days ago".
function agoText(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (m < 2880) return h === 1 ? "1 hour ago" : `${h} hours ago`;
  return `${Math.round(m / 1440)} days ago`;
}

// Minutes as people say them: "8 min", "2.5 hours", "12 hours", not "722.3 min".
function minsText(m: number) {
  if (m < 60) return `${Math.round(m)} min`;
  const h = m / 60;
  return h < 10 ? `${Math.round(h * 10) / 10} hours` : `${Math.round(h)} hours`;
}

// ---------- ID checks: compare the ID, the selfie and the profile photo, then decide ----------
const RETAKE_REASONS = ["The ID photo is blurry", "Glare covers the ID", "Part of the ID is cut off", "The selfie is blurry", "The ID isn't visible in the selfie", "The face doesn't match the profile photo"];
const REJECT_REASONS = ["The ID has expired", "The name doesn't match the account", "The date of birth doesn't match the account", "The face doesn't match the ID", "This document isn't accepted", "Looks altered or fake"];

interface IdCheck { id: string; user_id: string; doc_type: string; country: string; doc_path: string | null; selfie_path: string | null; created_at: string;
  profiles: { full_name: string; photo_path: string | null; is_worker: boolean; birth_date: string | null } }

function IdChecks({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [doc, setDoc] = useState<{ url: string; title: string; page?: boolean } | null>(null);
  const [rows, setRows] = useState<IdCheck[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [urls, setUrls] = useState<{ doc?: string; selfie?: string }>({});
  const [pick, setPick] = useState<null | "retake" | "reject">(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    sb.from("id_checks").select("id,user_id,doc_type,country,doc_path,selfie_path,created_at,profiles(full_name,photo_path,is_worker,birth_date)")
      .eq("status", "pending").order("created_at").then(({ data }) => {
        const list = (data ?? []) as unknown as IdCheck[];
        setRows(list);
        setSel((cur) => (cur && list.some((r) => r.id === cur) ? cur : list[0]?.id ?? null));
      });
  }, []);
  useEffect(() => { load(); }, [load]);
  const cur = rows.find((r) => r.id === sel) ?? null;
  useEffect(() => {
    setUrls({});
    if (!cur) return;
    const paths = [cur.doc_path, cur.selfie_path].filter(Boolean) as string[];
    sb.storage.from("ids").createSignedUrls(paths, 900).then(({ data }) => {
      const m: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) m[d.path] = d.signedUrl;
      setUrls({ doc: cur.doc_path ? m[cur.doc_path] : undefined, selfie: cur.selfie_path ? m[cur.selfie_path] : undefined });
    });
  }, [cur]);

  async function decide(decision: "approve" | "retake" | "reject", reason = "") {
    if (!cur) return;
    setBusy(true);
    try {
      await api("admin_id_decide", { check_id: cur.id, decision, reason });
      toast(decision === "approve" ? `${cur.profiles.full_name} is verified` : "Sent. They'll see what to fix.");
      load(); onChanged();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  }
  const ago = agoText;

  if (!rows.length) return <AdmEmpty text="New ID checks show up here, oldest first." />;
  return (
    <div className="row" style={{ alignItems: "stretch", gap: 20, flexWrap: "wrap" }}>
      <div className="seg adm-q-list" style={{ width: 330, flexShrink: 0, overflow: "hidden", alignSelf: "flex-start" }}>
        <div className="row between" style={{ padding: "16px 18px" }}>
          <span style={{ fontSize: 20, fontWeight: 600 }}>Waiting</span><span className="t15 muted">Oldest first</span>
        </div>
        {rows.map((r) => (
          <button key={r.id} className="li" style={r.id === sel ? { background: "var(--emerald-tint)" } : undefined} onClick={() => setSel(r.id)}>
            {r.profiles.photo_path ? <img src={avatarUrl(r.profiles.photo_path)!} alt="" style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} /> : <span className="tile" style={{ width: 44, height: 44 }} />}
            <span className="t"><b style={{ fontSize: 16 }}>{r.profiles.full_name}</b><span>{r.profiles.is_worker ? "Worker" : "Customer"}, {r.doc_type}, {ago(r.created_at)}</span></span>
          </button>
        ))}
      </div>
      {cur && (
        <div className="stack" style={{ flex: "999 1 560px", minWidth: 0, padding: "4px 0", gap: 16 }}>
          <div className="row between" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <span className="stack" style={{ gap: 2 }}>
              <span style={{ fontSize: 24, fontWeight: 600, letterSpacing: -0.6 }}>{cur.profiles.full_name}</span>
              <span className="t15 light muted">{cur.profiles.is_worker ? "Worker" : "Customer"}, {cur.doc_type}{cur.doc_type.startsWith("Australian") ? "" : ` from ${cur.country}`}, sent {ago(cur.created_at)}</span>
              <span className="t17">Born {cur.profiles.birth_date ? new Date(cur.profiles.birth_date + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : "not given yet"}</span>
            </span>
            <span className="stack" style={{ gap: 4, alignItems: "flex-end" }}>
              <span className="small muted">Profile photo</span>
              {cur.profiles.photo_path ? <img src={avatarUrl(cur.profiles.photo_path)!} alt="" style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover" }} /> : <span className="small muted">None yet</span>}
            </span>
          </div>
          <div className="grid2" style={{ gap: 12 }}>
            {(["doc", "selfie"] as const).map((k) => (
              <div key={k} className="stack" style={{ gap: 8 }}>
                <span className="t15 w5">{k === "doc" ? cur.doc_type : "Selfie holding the ID"}</span>
                {urls[k] ? <button className="adm-doc-thumb" onClick={() => setDoc({ url: urls[k]!, title: k === "doc" ? cur.doc_type : "Selfie holding the ID" })}><img src={urls[k]} alt="" style={{ width: "100%", height: 360, objectFit: "contain", background: "#1d211f", borderRadius: 4, display: "block" }} /></button>
                  : <span style={{ height: 360, background: "var(--stone)", borderRadius: 4, display: "block" }} />}
              </div>
            ))}
          </div>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <span className="t15 light muted" style={{ flex: 1, minWidth: 240 }}>Check: same face in all three photos, the name and date of birth match the account, the ID isn't expired. Photos are deleted when you decide.</span>
            <button className="btn stone" disabled={busy} onClick={() => setPick("retake")}>Ask to retake</button>
            <button className="btn danger" disabled={busy} onClick={() => setPick("reject")}>Reject</button>
            <button className="btn primary" disabled={busy} onClick={() => decide("approve")}>Approve</button>
          </div>
        </div>
      )}
      {pick && <SearchPicker title={pick === "retake" ? "What should they retake?" : "Why is it rejected?"} value={[]}
        options={(pick === "retake" ? RETAKE_REASONS : REJECT_REASONS).map((r) => ({ id: r, label: r }))}
        onChange={(v) => decide(pick, String(v[0]))} onClose={() => setPick(null)} />}
      {doc && <DocViewer url={doc.url} title={doc.title} page={doc.page} onClose={() => setDoc(null)} />}
    </div>
  );
}


// ---------- Best quality: applications to quote on Best quality jobs (same name as the console) ----------
// Earned, never bought. At launch they show the record they already have (Google rating, their own job photos, years in business).
type TopApp = { worker_id: string; full_name: string; photo_path: string | null; business: string | null; trade: string | null; created_at: string;
  abn: string; abn_since: string; licence: string | null; licence_no: string | null; insurance_to: string | null; insurance_path: string | null;
  google_link: string; google_rating: number; google_reviews: number; refs: { name: string; phone: string; job: string }[]; photos: string[]; mm_jobs: number };
const TOP_DECLINE = ["ABN not active long enough", "Licence not current", "Insurance expired or missing", "Past customers didn't check out", "Google rating too low", "Not enough Google reviews", "Photos aren't their own work", "Photos don't show finished jobs", "Google profile doesn't match the business", "Not long enough in business"];
function TopChecks({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [doc, setDoc] = useState<{ url: string; title: string; page?: boolean } | null>(null);
  const [rows, setRows] = useState<TopApp[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  // Who is on Premium, from admin's own business list (Best quality jobs need Premium).
  const [premium, setPremium] = useState<Set<string> | null>(null);
  useEffect(() => { rpc<{ worker_id: string; premium: boolean }[]>("admin_tradies").then((t) => setPremium(new Set((t ?? []).filter((x) => x.premium).map((x) => x.worker_id)))).catch(() => setPremium(null)); }, [rows]);
  const [pics, setPics] = useState<string[]>([]);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    rpc<TopApp[]>("admin_top_apps").then((list) => { setRows(list ?? []); setSel((cur) => (cur && list.some((r) => r.worker_id === cur) ? cur : list[0]?.worker_id ?? null)); }).catch((e) => toast((e as Error).message, "err"));
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const cur = rows.find((r) => r.worker_id === sel) ?? null;
  useEffect(() => { setPics([]); if (cur?.photos.length) mediaUrls(cur.photos).then((m) => setPics(cur.photos.map((p) => m[p]).filter(Boolean))); }, [cur]);
  async function decide(ok: boolean, reason = "") {
    if (!cur) return;
    setBusy(true);
    try {
      await rpc("admin_top_decide", { p_worker: cur.worker_id, p_approve: ok, p_reason: reason || null });
      toast(ok ? `${cur.business ?? cur.full_name} is approved for Best quality` : "Sent. They'll see why.");
      load(); onChanged();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  }
  if (!rows.length) return <AdmEmpty text="Best quality applications show up here, oldest first." />;
  return (
    <div className="row" style={{ alignItems: "stretch", gap: 20, flexWrap: "wrap" }}>
      <div className="seg adm-q-list" style={{ width: 330, flexShrink: 0, overflow: "hidden", alignSelf: "flex-start" }}>
        <div className="row between" style={{ padding: "16px 18px" }}><span style={{ fontSize: 20, fontWeight: 600 }}>Waiting</span><span className="t15 muted">Oldest first</span></div>
        {rows.map((r) => (
          <button key={r.worker_id} className="li" style={r.worker_id === sel ? { background: "var(--emerald-tint)" } : undefined} onClick={() => setSel(r.worker_id)}>
            {r.photo_path ? <img src={avatarUrl(r.photo_path)!} alt="" style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} /> : <span className="tile" style={{ width: 44, height: 44 }} />}
            <span className="t"><b style={{ fontSize: 16 }}>{r.business ?? r.full_name}</b><span>{r.trade}, sent {new Date(r.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span></span>
          </button>
        ))}
      </div>
      {cur && (
        <div className="stack" style={{ flex: "999 1 560px", minWidth: 0, padding: "4px 0", gap: 18 }}>
          <span className="stack" style={{ gap: 2 }}>
            <span style={{ fontSize: 24, fontWeight: 600, letterSpacing: -0.6 }}>{cur.business ?? cur.full_name}</span>
            <span className="t15 light muted">{cur.full_name}, {cur.trade}, {nw(cur.photos.length, "job photo")}, {nw(cur.mm_jobs, "Mahi Man job")}</span>
          </span>
          <div className="adm-top-rows">
            <div><b>Premium</b><span>{!premium ? "Checking" : premium.has(cur.worker_id) ? "On Premium" : "Not on Premium. Best quality jobs need Premium, so they won't see them yet."}</span></div>
            <div><b>ABN</b><span>{cur.abn}</span><a className="btn stone small" href={`https://abr.business.gov.au/ABN/View?abn=${cur.abn.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">ABN Lookup</a></div>
            <div><b>Licence</b><span>{cur.licence ? `${cur.licence} ${cur.licence_no}` : "Not needed for this trade"}</span>{cur.licence && <button className="btn stone small" onClick={() => setDoc({ url: QBCC_SEARCH, title: `QBCC register: look up ${cur.licence_no}`, page: true })}>QBCC register</button>}</div>
            <div><b>Insurance</b><span>Public liability, to {cur.insurance_to}</span>{cur.insurance_path && <button className="btn stone small" onClick={async () => {
              const { data, error } = await sb.storage.from("insurance").createSignedUrl(cur.insurance_path!, 600);
              if (error || !data?.signedUrl) { toast(error?.message ?? "The certificate didn't open.", "err"); return; }
              setDoc({ url: data.signedUrl, title: "Public liability certificate" });
            }}>Certificate</button>}</div>
            <div><b>Google</b><span>{cur.google_rating} from {nw(cur.google_reviews, "review")}</span><a className="btn stone small" href={cur.google_link} target="_blank" rel="noreferrer">Open reviews</a></div>
            {cur.refs.map((r, i) => <div key={i}><b>Customer {i + 1}</b><span>{r.name}, {r.job}</span><a className="btn primary small" href={`tel:${r.phone.replace(/\s/g, "")}`}>Call {r.phone}</a></div>)}
          </div>
          <div className="adm-top-pics">{pics.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" style={{ backgroundImage: `url("${u}")` }} />)}</div>
          <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <span className="t15 light muted" style={{ flex: 1, minWidth: 240 }}>Check each one, call both customers, and make sure the photos are their own finished jobs.</span>
            <button className="btn danger" disabled={busy} onClick={() => setPick(true)}>Decline</button>
            <button className="btn primary" disabled={busy} onClick={() => decide(true)}>Approve</button>
          </div>
        </div>
      )}
      {pick && <SearchPicker title="Why is it declined?" value={[]} options={TOP_DECLINE.map((r) => ({ id: r, label: r }))} onChange={(v) => { setPick(false); decide(false, String(v[0])); }} onClose={() => setPick(false)} />}
      {doc && <DocViewer url={doc.url} title={doc.title} page={doc.page} onClose={() => setDoc(null)} />}
    </div>
  );
}

// ---------- Licences and certificates sent by workers ----------
interface CredCheck { id: string; worker_id: string; number: string; expiry: string | null; photo_path: string; photo_back_path: string | null; class: string | null; created_at: string;
  credential_types: { name: string; short: string }; profiles: { full_name: string; photo_path: string | null; id_status: string } }
const LICENCE_CLASSES: [string, string][] = [["C", "C, car"], ["LR", "LR, light rigid"], ["MR", "MR, medium rigid"], ["HR", "HR, heavy rigid"]];
const CRED_RETAKE = ["Back of the licence missing", "Photo is blurry", "Card is cut off", "Number doesn't match the card", "Expiry date doesn't match"];
const CRED_REJECT = ["Name doesn't match their ID", "Expired", "Not on the register", "Wrong document"];

// ---------- Business pages: every video, logo, about line and work photo is checked before customers see it ----------
// Nothing that lets a customer contact them directly: phone numbers, emails, websites, social handles, on signs, utes, shirts or said in a video.
type MediaItem = { src: "biz" | "photo"; id: number; kind: "video" | "logo" | "about" | "photo"; path: string | null; poster: string | null; seconds: number | null; text: string | null; created_at: string; worker_id: string; who: string; business: string | null };
const MEDIA_REASONS = ["shows a phone number", "shows an email or website", "shows a social media handle", "not your own work", "not clear enough to see", "not suitable"];
const KIND_NAME = { video: "Video", logo: "Logo", about: "About line", photo: "Work photo" } as const;
function MediaChecks({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<MediaItem[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [i, setI] = useState(0);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = (await rpc<MediaItem[]>("admin_media_queue")) ?? [];
    setRows(r); setI(0);
    setUrls(await mediaUrls(r.flatMap((x) => [x.path, x.poster]).filter((x): x is string => !!x)));
  }, []);
  useEffect(() => { load().catch((e) => { toast((e as Error).message, "err"); setRows([]); }); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = rows?.[i] ?? null;
  async function decide(ok: boolean, reason?: string) {
    if (!cur) return;
    setBusy(true);
    try {
      await rpc("admin_media_decide", { p_src: cur.src, p_id: cur.id, p_ok: ok, p_reason: reason ?? null });
      toast(ok ? `${KIND_NAME[cur.kind]} is live` : "Sent back. They'll see why.");
      setPick(false); await load(); onChanged();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  }
  if (!rows) return <Loading />;
  if (!cur) return <AdmEmpty text="Videos, logos, about lines and work photos from businesses show up here, oldest first." />;
  const src = cur.path ? urls[cur.path] : null;
  return (
    <div className="mq">
      <div className="mq-head">
        <span className="mq-n">{i + 1} of {rows.length}</span>
        <span className="mq-who"><b>{cur.business || cur.who}</b>{cur.business ? `, ${cur.who}` : ""}</span>
        <span className="mq-k">{KIND_NAME[cur.kind]}{cur.kind === "photo" && cur.text ? `, ${cur.text}` : ""}{cur.seconds ? `, ${cur.seconds} seconds` : ""}</span>
      </div>
      <div className="mq-view">
        {cur.kind === "about" ? <p className="mq-text">{cur.text}</p>
          : cur.kind === "video" ? (src ? <video src={src} poster={cur.poster ? urls[cur.poster] : undefined} controls playsInline /> : <Loading />)
          : src ? <img src={src} alt="" className={cur.kind === "logo" ? "logo" : ""} /> : <Loading />}
      </div>
      <p className="mq-rule">Approve only if there's no phone number, email, website or social handle anywhere, including signs, utes, shirts and anything said in the video.</p>
      <div className="mq-btns">
        <button className="btn danger" disabled={busy} onClick={() => setPick(true)}>{Icon.x("#fff")}Reject</button>
        <button className="btn primary" disabled={busy} onClick={() => decide(true)}>{Icon.tick("#fff", 20)}Approve</button>
      </div>
      {pick && <SearchPicker title="Why isn't it approved?" placeholder="Search" value={[]} options={MEDIA_REASONS.map((r) => ({ id: r, label: r[0].toUpperCase() + r.slice(1) }))}
        onClose={() => setPick(false)} onChange={(v) => v[0] && decide(false, String(v[0]))} />}
    </div>
  );
}

// A licence, certificate or ID document opened inside the console, full screen, never in another browser tab.
const QBCC_SEARCH = "https://www.onlineservices.qbcc.qld.gov.au/OnlineLicenceSearch/VisualElements/SearchBSALicenseeContent.aspx";
function DocViewer({ url, title, onClose, page }: { url: string; title: string; onClose: () => void; page?: boolean }) {
  const pdf = page || /\.pdf(\?|$)/i.test(url);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="adm-doc" role="dialog" aria-label={title}>
      <div className="adm-doc-bar"><b>{title}</b><button className="btn stone small" onClick={onClose}>{Icon.x("currentColor", 18)}Close</button></div>
      <div className="adm-doc-body">{pdf ? <iframe src={url} title={title} /> : <img src={url} alt={title} />}</div>
    </div>
  );
}

function LicenceChecks({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<CredCheck[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [pick, setPick] = useState<null | "retake" | "rejected">(null);
  const [busy, setBusy] = useState(false);
  const [bizNames, setBizNames] = useState<Record<string, string>>({});
  const [doc, setDoc] = useState<{ url: string; title: string; page?: boolean } | null>(null);
  const who = (r: CredCheck) => r.profiles.full_name?.trim() || bizNames[r.worker_id] || "No name yet";
  const load = useCallback(() => {
    sb.from("worker_credentials").select("id,worker_id,number,expiry,photo_path,photo_back_path,class,created_at,credential_types(name,short),profiles!worker_credentials_profile_fkey(full_name,photo_path,id_status)")
      .eq("status", "pending").order("created_at").then(({ data }) => {
        const list = (data ?? []) as unknown as CredCheck[];
        setRows(list);
        // A business that signed up in the console may have a business name but no personal name yet: show that instead of a blank.
        const ids = [...new Set(list.map((r) => r.worker_id))];
        if (ids.length) sb.from("workers").select("id,business_name").in("id", ids).then(({ data: w }) => setBizNames(Object.fromEntries(((w ?? []) as { id: string; business_name: string | null }[]).map((x) => [x.id, x.business_name ?? ""]))));
        setSel((cur) => (cur && list.some((r) => r.id === cur) ? cur : list[0]?.id ?? null));
      });
  }, []);
  useEffect(() => { load(); }, [load]);
  const cur = rows.find((r) => r.id === sel) ?? null;
  useEffect(() => {
    setUrl(null); setBackUrl(null);
    if (cur) sb.storage.from("insurance").createSignedUrl(cur.photo_path, 900).then(({ data }) => setUrl(data?.signedUrl ?? null));
    if (cur?.photo_back_path) sb.storage.from("insurance").createSignedUrl(cur.photo_back_path, 900).then(({ data }) => setBackUrl(data?.signedUrl ?? null));
  }, [cur]);
  async function decide(decision: "verified" | "retake" | "rejected", reason = "") {
    if (!cur) return;
    setBusy(true);
    try {
      await rpc("admin_credential_decide", { p_id: cur.id, p_decision: decision, p_reason: reason });
      toast(decision === "verified" ? `${cur.credential_types.name} verified for ${who(cur)}` : "Sent. They'll see what to fix.");
      load(); onChanged();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  }
  const ago = agoText;
  const isPdf = cur?.photo_path.toLowerCase().endsWith(".pdf");

  if (!rows.length) return <AdmEmpty text="Licences and certificates from workers show up here, oldest first." />;
  return (
    <div className="row" style={{ alignItems: "stretch", gap: 20, flexWrap: "wrap" }}>
      <div className="seg adm-q-list" style={{ width: 330, flexShrink: 0, overflow: "hidden", alignSelf: "flex-start" }}>
        <div className="row between" style={{ padding: "16px 18px" }}>
          <span style={{ fontSize: 20, fontWeight: 600 }}>Waiting</span><span className="t15 muted">Oldest first</span>
        </div>
        {rows.map((r) => (
          <button key={r.id} className="li" style={r.id === sel ? { background: "var(--emerald-tint)" } : undefined} onClick={() => setSel(r.id)}>
            {r.profiles.photo_path ? <img src={avatarUrl(r.profiles.photo_path)!} alt="" style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} /> : <span className="tile" style={{ width: 44, height: 44 }} />}
            <span className="t"><b style={{ fontSize: 16 }}>{who(r)}</b><span>{r.credential_types.name}, {ago(r.created_at)}</span></span>
          </button>
        ))}
      </div>
      {cur && (
        <div className="stack" style={{ flex: "999 1 560px", minWidth: 0, padding: "4px 0", gap: 16 }}>
          <span className="stack" style={{ gap: 2 }}>
            <span style={{ fontSize: 24, fontWeight: 600, letterSpacing: -0.6 }}>{who(cur)}</span>
            <span className="t15 light muted">{cur.credential_types.name}, sent {ago(cur.created_at)}</span>
          </span>
          <div className="row" style={{ gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
            {url ? (isPdf ? <button className="btn stone" onClick={() => setDoc({ url, title: cur.credential_types.name })}>Open the PDF</button>
              : <button className="adm-doc-thumb" onClick={() => setDoc({ url, title: cur.credential_types.name })}><img src={url} alt="" style={{ width: 460, maxWidth: "100%", height: 300, objectFit: "contain", background: "#1d211f", borderRadius: 4, display: "block" }} /></button>)
              : <span style={{ width: 460, maxWidth: "100%", height: 300, background: "var(--stone)", borderRadius: 4, display: "block" }} />}
            {cur.photo_back_path && (backUrl ? <button className="adm-doc-thumb" onClick={() => setDoc({ url: backUrl, title: `${cur.credential_types.name}, back` })}><img src={backUrl} alt="Back" style={{ width: 460, maxWidth: "100%", height: 300, objectFit: "contain", background: "#1d211f", borderRadius: 4, display: "block" }} /></button>
              : <span style={{ width: 460, maxWidth: "100%", height: 300, background: "var(--stone)", borderRadius: 4, display: "block" }} />)}
            <div className="stack" style={{ gap: 14 }}>
              {cur.class && <span className="stack" style={{ gap: 2 }}><span className="small muted">Class</span><span className="t17">{LICENCE_CLASSES.find(([c]) => c === cur.class)?.[1] ?? cur.class}</span></span>}
              <span className="stack" style={{ gap: 2 }}><span className="small muted">Number</span><span className="t17">{cur.number || "Not given"}</span></span>
              <span className="stack" style={{ gap: 2 }}><span className="small muted">Expires</span><span className="t17">{cur.expiry ? new Date(cur.expiry + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "No expiry given"}</span></span>
              <span className="stack" style={{ gap: 2 }}><span className="small muted">Name on account</span><span className="t17">{cur.profiles.full_name?.trim() || "No name on the account yet"}{cur.profiles.id_status === "verified" ? ", ID verified" : ", ID not verified yet"}</span></span>
              {/QBCC|builder|plumb|electric|licen/i.test(cur.credential_types.name)
                ? <button className="btn stone small" style={{ alignSelf: "flex-start" }} onClick={() => setDoc({ url: QBCC_SEARCH, title: `QBCC register: look up ${cur.number || "the number"}`, page: true })}>Check the QBCC register</button>
                : <a className="btn stone small" style={{ alignSelf: "flex-start" }} target="_blank" rel="noreferrer"
                    href={`https://www.google.com/search?q=${encodeURIComponent(`${cur.credential_types.name} register check Australia`)}`}>Find the register to check it</a>}
            </div>
          </div>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <span className="t15 light muted" style={{ flex: 1, minWidth: 240 }}>Check: the name matches their ID, the number is on the register, it isn't expired. The photo is kept while it's valid.</span>
            <button className="btn stone" disabled={busy} onClick={() => setPick("retake")}>Ask to retake</button>
            <button className="btn danger" disabled={busy} onClick={() => setPick("rejected")}>Reject</button>
            {/* A licence or policy with no number can't be checked against a register, so it can't be approved: ask them to retake it. */}
            {!cur.number?.trim() && <span className="small" style={{ color: "var(--danger)" }}>No number given. Ask them to retake it with the number showing.</span>}
            <button className="btn primary" disabled={busy || !cur.number?.trim()} onClick={() => decide("verified")}>Approve</button>
          </div>
        </div>
      )}
      {pick && <SearchPicker title={pick === "retake" ? "What should they retake?" : "Why is it rejected?"} value={[]}
        options={(pick === "retake" ? CRED_RETAKE : CRED_REJECT).map((r) => ({ id: r, label: r }))}
        onChange={(v) => decide(pick, String(v[0]))} onClose={() => setPick(null)} />}
      {doc && <DocViewer url={doc.url} title={doc.title} page={doc.page} onClose={() => setDoc(null)} />}
    </div>
  );
}

// ---------- Skills and gear for each category, and which licence a skill needs ----------
interface SkillRow { id: number; category_id: number; kind: "skill" | "gear"; name: string; credential_type_id: number | null; sort: number; active: boolean; trade: boolean; qbcc_over: boolean }
function Skills() {
  const toast = useToast();
  const [cats, setCats] = useState<Category[]>([]);
  const [cat, setCat] = useState<number | null>(null);
  const [rows, setRows] = useState<SkillRow[]>([]);
  const [creds, setCreds] = useState<{ id: number; name: string }[]>([]);
  const [dirty, setDirty] = useState<Record<number, Partial<SkillRow>>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    sb.from("categories").select("*").order("sort").then(({ data }) => { const c = (data ?? []) as Category[]; setCats(c); setCat((x) => x ?? c[0]?.id ?? null); });
    sb.from("credential_types").select("id,name").order("sort").then(({ data }) => setCreds((data ?? []) as { id: number; name: string }[]));
  }, []);
  const load = useCallback(() => {
    if (cat == null) return;
    sb.from("skills").select("*").eq("category_id", cat).order("kind").order("sort").then(({ data }) => { setRows((data ?? []) as SkillRow[]); setDirty({}); });
  }, [cat]);
  useEffect(() => { load(); }, [load]);
  const set = (id: number, p: Partial<SkillRow>) => setDirty((d) => ({ ...d, [id]: { ...d[id], ...p } }));
  const val = <K extends keyof SkillRow>(r: SkillRow, k: K): SkillRow[K] => (dirty[r.id]?.[k] ?? r[k]) as SkillRow[K];
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      for (const [id, p] of Object.entries(dirty)) {
        const error = await confirmSave(sb.from("skills").update(p).eq("id", Number(id)).select("id"));
        if (error) return toast(error, "err");
      }
      toast("Saved"); load();
    } finally { setSaving(false); }
  }
  async function add(kind: "skill" | "gear") {
    if (cat == null) return;
    const n = rows.filter((r) => r.kind === kind).length + 1;
    const { error } = await sb.from("skills").insert({ category_id: cat, kind, name: kind === "skill" ? `New skill ${n}` : `New gear ${n}`, sort: n });
    if (error) toast(plain(error.message), "err"); else load();
  }
  return (
    <>
      <div className="row" style={{ gap: 12, marginBottom: 14, alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Skills for</h2>
        <select value={cat ?? ""} onChange={(e) => setCat(Number(e.target.value))} style={{ fontSize: 17, height: 44, padding: "0 12px", border: 0, borderRadius: 12, background: "var(--ground)", minWidth: 220 }}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Name</th><th>Type</th><th>Job</th><th>Needs</th><th>Over $3,300</th><th>Order</th><th>Live</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><input value={val(r, "name")} onChange={(e) => set(r.id, { name: e.target.value })} style={{ minWidth: 200 }} /></td>
                <td><select style={{ minWidth: 96 }} value={val(r, "kind")} onChange={(e) => set(r.id, { kind: e.target.value as "skill" | "gear" })}><option value="skill">Skill</option><option value="gear">Gear</option></select></td>
                <td>{val(r, "kind") === "skill" ? (
                  <select style={{ minWidth: 176 }} value={val(r, "trade") ? "trade" : "normal"} onChange={(e) => set(r.id, { trade: e.target.value === "trade" })}>
                    <option value="normal">Normal (workers)</option><option value="trade">Trade (quoted)</option>
                  </select>) : <span className="small muted">Gear</span>}</td>
                <td>{val(r, "kind") === "skill" ? (
                  <select style={{ minWidth: 150 }} value={String(val(r, "credential_type_id") ?? "")} onChange={(e) => set(r.id, { credential_type_id: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Nothing</option>{creds.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>) : <span className="small muted">Nothing</span>}</td>
                <td>{val(r, "kind") === "skill" && val(r, "trade") ? (
                  <select style={{ minWidth: 104 }} value={val(r, "qbcc_over") ? "1" : "0"} onChange={(e) => set(r.id, { qbcc_over: e.target.value === "1" })}>
                    <option value="0">Nothing</option><option value="1">QBCC</option>
                  </select>) : <span className="small muted">Nothing</span>}</td>
                <td><input inputMode="numeric" value={String(val(r, "sort"))} onChange={(e) => set(r.id, { sort: Number(e.target.value || 0) })} style={{ width: 70 }} /></td>
                <td><select value={val(r, "active") ? "1" : "0"} onChange={(e) => set(r.id, { active: e.target.value === "1" })}><option value="1">Live</option><option value="0">Hidden</option></select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row between" style={{ marginTop: 16 }}>
        <span className="row" style={{ gap: 10 }}>
          <button className="btn stone small" onClick={() => add("skill")}>Add a skill</button>
          <button className="btn stone small" onClick={() => add("gear")}>Add gear</button>
        </span>
        <button className="btn primary" disabled={!Object.keys(dirty).length || saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
      </div>
      <p className="small muted">Job: Normal (workers) jobs have the customer's price and workers say they're available. Trade (quoted) jobs go to businesses with a business profile, who quote a fixed price at the customer's place. Nothing switches by itself.</p>
      <p className="small muted">Needs: a licence the worker must always have. Over $3,300: quotes above $3,300 (labour, materials and GST) need a verified QBCC licence.</p>
    </>
  );
}

// ---------- Reports from users (Apple guideline 1.2: act within 24 hours) ----------
interface Report { id: string; created_at: string; reason: string; details: string; status: string; target_user: string | null; job_id: string | null;
  reporter: { full_name: string } | null; target: { full_name: string; suspended: boolean } | null; jobs: { status: string; job_types: { name: string } } | null }

function Reports({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Report[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    sb.from("reports").select("*, reporter:profiles!reports_reporter_id_fkey(full_name), target:profiles!reports_target_user_fkey(full_name,suspended), jobs(status, job_types(name))")
      .order("created_at", { ascending: false }).limit(200).then(({ data, error }) => {
        if (error) { toast(error.message, "err"); setFailed(true); return; }
        setFailed(false); setRows((data ?? []) as unknown as Report[]);
      });
  }, [toast]);
  // One action at a time on a report, so a double click can't pause or cancel twice.
  const act = async (id: string, f: () => Promise<void>) => {
    if (busy) return;
    setBusy(id);
    try { await f(); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(null); }
  };
  useEffect(() => { load(); }, [load]);
  async function close(r: Report, status: "actioned" | "dismissed") {
    const error = await confirmSave(sb.from("reports").update({ status, handled_at: new Date().toISOString() }).eq("id", r.id).select("id"));
    if (error) return toast(error, "err");
    toast("Saved"); load(); onChanged();
  }
  return (
    <div className="table-wrap">
      <table className="rows">
        <thead><tr><th>When</th><th>Reason</th><th>About</th><th>From</th><th>Job</th><th>Details</th><th>Action</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{new Date(r.created_at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
              <td><span className={`badge ${r.status === "open" ? "r" : ""}`}>{r.reason}</span></td>
              <td>{r.target?.full_name ?? "—"}{r.target?.suspended && <span className="badge r" style={{ marginLeft: 6 }}>Paused</span>}</td>
              <td>{r.reporter?.full_name ?? "Deleted account"}</td>
              <td>{r.jobs ? `${r.jobs.job_types.name}, ${statusText(r.jobs.status).toLowerCase()}` : "—"}</td>
              <td style={{ maxWidth: 300 }}>{r.details || "—"}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                {r.status !== "open" ? <span className="badge g">{r.status === "actioned" ? "Actioned" : "Dismissed"}</span> : (
                  <span className="row" style={{ gap: 6 }}>
                    {r.target_user && !r.target?.suspended && <button className="btn danger small" disabled={!!busy} onClick={async () => { if (await ask("Pause this account? They can't book or work until you unpause them.")) act(r.id, async () => {
                      await rpc("admin_set_suspended", { p_user: r.target_user, p_suspended: true }); await close(r, "actioned");
                    }); }}>Pause account</button>}
                    {r.job_id && r.jobs && ["searching", "accepted"].includes(r.jobs.status) && <button className="btn stone small" disabled={!!busy} onClick={async () => { if (await ask("Remove this job? It will be cancelled for both sides.")) act(r.id, async () => {
                      await rpc("admin_cancel_job", { p_job: r.job_id }); await close(r, "actioned");
                    }); }}>Remove job</button>}
                    <button className="btn stone small" disabled={!!busy} onClick={async () => { if (await ask("Dismiss this report? It closes with no action taken.")) act(r.id, () => close(r, "dismissed")); }}>Dismiss</button>
                  </span>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} className="muted">{failed ? <>Reports didn't load. <button className="btn stone small" onClick={load}>Try again</button></> : "No reports."}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ---------- People: every account, customers and workers ----------
interface Person { id: string; email: string; full_name: string; photo_path: string | null; is_worker: boolean; id_status: string; suspended: boolean;
  created_at: string; abn: string | null; approved: boolean; jobs_posted: number; jobs_worked: number; apps?: AppUse[] }
const PHONE_NAME: Record<string, string> = { ios: "iPhone", android: "Android" };
// "Mahi Man on iPhone, last open 12 Dec 2026" for each app the person has, newest first.
function appUseText(a?: AppUse[]) {
  if (!a?.length) return "No app with alerts on";
  return a.map((x) => {
    const on = (x.platforms ?? "").split(",").map((p) => PHONE_NAME[p]).filter(Boolean).join(" and ");
    const seen = x.last_seen ? new Date(x.last_seen).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "";
    return `${APP_NAME[x.app]}${on ? ` on ${on}` : ""}${seen ? `, last open ${seen}` : ""}`;
  }).join("; ");
}
const ID_BADGE: Record<string, [string, string]> = { none: ["", "Not verified"], pending: ["y", "Checking"], verified: ["g", "Verified"], retake: ["y", "Retake asked"], rejected: ["r", "Rejected"] };

// One user's page, opened from the Users list: knows whether they're staff or flagged for review.
function UserDetailFor({ p, isOwner, openStaff, onBack, onChanged }: { p: Person; isOwner: boolean; openStaff: () => void; onBack: () => void; onChanged: () => void }) {
  const [admin, setAdmin] = useState(false);
  const [review, setReview] = useState(false);
  const [test, setTest] = useState(false);
  useEffect(() => {
    sb.from("profiles").select("is_test").eq("id", p.id).maybeSingle().then(({ data }) => setTest(!!data?.is_test));
    sb.from("admin_roles").select("email").ilike("email", p.email).then(({ data }) => setAdmin(!!data?.length));
    sb.from("workers").select("needs_review").eq("id", p.id).maybeSingle().then(({ data }) => setReview(!!data?.needs_review));
  }, [p.id, p.email]);
  return <UserDetail p={p} isOwner={isOwner} openStaff={openStaff} isAdmin={admin} review={review} test={test} onBack={onBack}
    onChanged={() => { sb.from("profiles").select("is_test").eq("id", p.id).maybeSingle().then(({ data }) => setTest(!!data?.is_test)); onChanged(); }} />;
}

function roleBadges(p: Person, admin: boolean, review: boolean, test = false) {
  return <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
    {admin && <span className="badge g">Admin</span>}
    {p.is_worker ? (p.approved ? <span className="badge g">Worker</span> : <span className="badge">Worker, setting up</span>) : <span className="badge">Customer</span>}
    {p.suspended && <span className="badge r">Paused</span>}
    {review && <span className="badge r">Needs review</span>}
    {test && <span className="badge y">Test account</span>}
  </span>;
}

interface UJob { id: string; title: string | null; status: string; price_cents: number; created_at: string; customer_id: string; worker_id: string | null; job_types: { name: string } | null }
// One user: everything about them on one page, with the actions at the top.
function UserDetail({ p, isAdmin, isOwner, openStaff, review, test, onBack, onChanged }: { p: Person; isAdmin: boolean; isOwner: boolean; openStaff: () => void; review: boolean; test: boolean; onBack: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { session } = useSession();
  const [w, setW] = useState<Record<string, unknown> | null>(null);
  const [cats, setCats] = useState<string[]>([]);
  const [creds, setCreds] = useState<{ name: string; status: string; expiry: string | null }[]>([]);
  const [jobs, setJobs] = useState<UJob[]>([]);
  const [prof, setProf] = useState<Record<string, unknown> | null>(null);
  const [contact, setContact] = useState<{ phone: string; dial: string; whatsapp: boolean } | null>(null);
  useEffect(() => {
    sb.from("profiles").select("first_name,middle_names,last_name,id_note,card_brand,card_last4").eq("id", p.id).single().then(({ data }) => setProf(data));
    // Mobiles live in profile_contact; profiles.phone is an old column nothing fills.
    sb.from("profile_contact").select("phone,dial,whatsapp").eq("id", p.id).maybeSingle().then(({ data }) => setContact(data));
    sb.from("jobs").select("id,title,status,price_cents,created_at,customer_id,worker_id,job_types(name)").or(`customer_id.eq.${p.id},worker_id.eq.${p.id}`).order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => setJobs((data ?? []) as unknown as UJob[]));
    if (!p.is_worker) return;
    sb.from("workers").select("payid,bsb,account_number,abn,radius_km,online,suburbs:base_suburb_id(name)").eq("id", p.id).single().then(({ data }) => setW(data));
    sb.from("worker_job_types").select("job_types(name)").eq("worker_id", p.id).then(({ data }) => setCats((data ?? []).map((r) => (r.job_types as unknown as { name: string } | null)?.name ?? "").filter(Boolean)));
    sb.from("worker_credentials").select("status,expiry,credential_types(name)").eq("worker_id", p.id).order("created_at", { ascending: false })
      .then(({ data }) => setCreds((data ?? []).map((r) => ({ name: (r.credential_types as unknown as { name: string } | null)?.name ?? "Licence", status: r.status as string, expiry: r.expiry as string | null }))));
  }, [p.id, p.is_worker]);
  const [acting, setActing] = useState(false);
  const act = async (f: () => Promise<unknown>, msg: string) => {
    if (acting) return;
    setActing(true);
    try { await f(); toast(msg); onChanged(); } catch (e) { toast((e as Error).message, "err"); } finally { setActing(false); }
  };
  const dmy = (d: string) => new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  const bsb = w?.bsb as string | null, acct = w?.account_number as string | null;
  const Row = ({ k, v }: { k: string; v: ReactNode }) => <div className="u-row"><span className="k">{k}</span><span className="v">{v}</span></div>;
  return (
    <div className="u-page">
      <button className="u-back" onClick={onBack}>{Icon.back("var(--emerald)")} All users</button>
      <div className="u-head">
        {p.photo_path ? <img className="u-big" src={avatarUrl(p.photo_path)!} alt="" /> : <span className="u-big none">{(p.full_name || p.email).slice(0, 1).toUpperCase()}</span>}
        <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
          <h2>{p.full_name || "No name yet"}</h2>
          <span className="light muted">{p.email}, joined {dmy(p.created_at)}</span>
          {roleBadges(p, isAdmin, review, test)}
        </div>
        <div className="row" style={{ gap: 8, alignSelf: "flex-start", flexWrap: "wrap" }}>
          {review && <button className="btn stone" disabled={acting} onClick={async () => { if (await ask("Clear this review? They can go online again straight away.")) act(() => rpc("admin_clear_review", { p_worker: p.id }), "Cleared. They can go online again."); }}>Clear review</button>}
          {isOwner && p.id !== session?.user.id && <button className="btn stone" onClick={openStaff}>{isAdmin ? "Change staff role" : "Add as staff"}</button>}
          <button className="btn stone" disabled={acting} onClick={() => act(() => rpc("admin_set_test", { p_user: p.id, p_test: !test }), test ? "Now a real account" : "Marked as a test account. Its jobs only reach test accounts.")}>{test ? "Unmark test account" : "Mark as test account"}</button>
          <button className={p.suspended ? "btn primary" : "btn stone"} disabled={acting} onClick={async () => { if (await ask(p.suspended ? "Unpause this account? They can book and work again." : "Pause this account? They can't book or work until you unpause them.")) act(() => rpc("admin_set_suspended", { p_user: p.id, p_suspended: !p.suspended }), p.suspended ? "Unpaused" : "Paused"); }}>{p.suspended ? "Unpause" : "Pause account"}</button>
        </div>
      </div>
      <div className="u-grid">
        <section className="u-card">
          <h3 className="sh">Account</h3>
          <Row k="Name" v={[prof?.first_name, prof?.middle_names, prof?.last_name].filter(Boolean).join(" ") || "—"} />
          <Row k="Email" v={p.email} />
          <Row k="Mobile" v={contact?.phone ? <a href={`tel:${contact.phone}`}>{showPhone(contact.phone, contact.dial)}{contact.whatsapp ? ", WhatsApp" : ""}</a> : "—"} />
          <Row k="Apps" v={appUseText(p.apps)} />
          <Row k="ID check" v={<span className={`badge ${ID_BADGE[p.id_status]?.[0] ?? ""}`}>{ID_BADGE[p.id_status]?.[1] ?? p.id_status}</span>} />
          {!!prof?.id_note && <Row k="ID note" v={prof.id_note as string} />}
          <Row k="Saved card" v={prof?.card_last4 ? `${String(prof.card_brand).toUpperCase()} ending ${prof.card_last4}` : "None"} />
        </section>
        {p.is_worker && (
          <section className="u-card">
            <h3 className="sh">Work</h3>
            <Row k="Status" v={p.approved ? (w?.online ? "Ready, online now" : "Ready, offline") : "Setting up"} />
            <Row k="Area" v={w ? `${(w.suburbs as { name: string } | null)?.name ?? "Not set"}${w.radius_km ? `, up to ${w.radius_km} km` : ""}` : "—"} />
            <Row k="My skills" v={cats.length ? cats.join(", ") : "None yet"} />
            <Row k="Getting paid" v={w?.payid ? `PayID ${w.payid}` : bsb && acct ? `BSB ${bsb.slice(0, 3)}-${bsb.slice(3)}, Acc ${acct}` : "Not added"} />
            <Row k="ABN" v={(w?.abn as string) || "None"} />
            <Row k="Licences" v={creds.length ? creds.map((c) => `${c.name} (${c.status}${c.expiry ? `, to ${dmy(c.expiry)}` : ""})`).join(", ") : "None"} />
          </section>
        )}
        <section className="u-card wide">
          <h3 className="sh">Jobs</h3>
          {jobs.length ? jobs.map((j) => (
            <div key={j.id} className="u-row">
              <span className="k">{dmy(j.created_at)}</span>
              <span className="v row between" style={{ gap: 12 }}>
                <span>{j.title || j.job_types?.name || "Job"} <span className="muted light">{j.customer_id === p.id ? "posted" : "worked"}</span></span>
                <span className="row" style={{ gap: 12 }}><span className="badge">{statusText(j.status)}</span><span className="w5">{money2(j.price_cents)}</span></span>
              </span>
            </div>
          )) : <p className="light muted" style={{ margin: 0 }}>No jobs yet.</p>}
        </section>
      </div>
    </div>
  );
}

// ---------- Areas: open Mahi Man city by city ----------
const STATES = ["QLD", "NSW", "VIC", "SA", "WA", "TAS", "NT", "ACT"];
type AreaRow = Area & { suburbs: { count: number }[] };

// Find a place on Apple Maps. Used to set an area's centre and each suburb's position, which job distances are worked out from.
async function locate(q: string): Promise<{ lat: number; lng: number } | null> {
  const mk = await loadMapKit();
  if (!mk) return null;
  return new Promise((res) => new mk.Geocoder({ language: "en-AU" }).lookup(q, (err: unknown, data: { results?: { coordinate: { latitude: number; longitude: number } }[] }) => {
    const c = !err && data?.results?.[0]?.coordinate;
    res(c ? { lat: c.latitude, lng: c.longitude } : null);
  }, { limitToCountries: "AU,NZ" }));
}

function Areas() {
  const toast = useToast();
  const [rows, setRows] = useState<AreaRow[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [state, setState] = useState("QLD");
  const [pickState, setPickState] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    sb.from("areas").select("*, suburbs(count)").order("sort").order("name").then(({ data }) => setRows((data ?? []) as AreaRow[]));
  }, []);
  useEffect(() => { load(); }, [load]);
  const area = rows.find((r) => r.id === open);
  if (area) return <AreaDetail area={area} onBack={() => setOpen(null)} onChanged={load} />;

  async function add() {
    if (!name.trim()) return toast("Type the area's name", "err");
    setBusy(true);
    const at = await locate(`${name.trim()}, ${state}, Australia`);
    if (!at) { setBusy(false); return toast("Couldn't find that place on the map. Check the spelling.", "err"); }
    const { error } = await sb.from("areas").insert({ name: name.trim(), state, lat: at.lat, lng: at.lng, active: false, sort: 100 });
    setBusy(false);
    if (error) return toast(plain(error.message), "err");
    setName(""); setAdding(false); toast("Area added. Add its suburbs, then open it."); load();
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <p className="light muted" style={{ margin: 0, maxWidth: 640 }}>Each area has its own suburbs. Customers and workers only see the areas that are open.</p>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Area</th><th>State</th><th>Suburbs</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="click" onClick={() => setOpen(r.id)}>
                <td className="w5">{r.name}</td>
                <td className="light">{r.state}</td>
                <td className="light">{r.suburbs?.[0]?.count ?? 0}</td>
                <td>{r.active ? <span className="badge g">Open</span> : <span className="badge">Not open yet</span>}</td>
                <td style={{ width: 32 }}>{Icon.chevron("var(--faint)")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adding ? (
        <div className="u-card stack" style={{ gap: 12, maxWidth: 560 }}>
          <h3 style={{ margin: 0 }}>New area</h3>
          <div className="row" style={{ gap: 10 }}>
            <label className="field" style={{ flex: 1 }}><span className="k">Area name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Townsville" /></label>
            <button className="field sel" style={{ width: 140 }} onClick={() => setPickState(true)}><span className="k">State</span><span className="v w4">{state}</span></button>
          </div>
          <div className="row" style={{ gap: 10, justifyContent: "flex-end" }}>
            <button className="btn stone" onClick={() => setAdding(false)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={add}>{busy ? "Finding it…" : "Add area"}</button>
          </div>
        </div>
      ) : <button className="btn primary" style={{ alignSelf: "flex-start" }} onClick={() => setAdding(true)}>{Icon.plus("#fff")} Add an area</button>}
      {pickState && <SearchPicker title="State" placeholder="Search" value={[state]} options={STATES.map((s) => ({ id: s, label: s }))}
        onClose={() => setPickState(false)} onChange={(v) => setState(String(v[0]))} />}
    </div>
  );
}

function AreaDetail({ area, onBack, onChanged }: { area: AreaRow; onBack: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [subs, setSubs] = useState<{ id: number; name: string }[]>([]);
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => { sb.from("suburbs").select("id,name").eq("area_id", area.id).order("name").then(({ data }) => setSubs(data ?? [])); }, [area.id]);
  useEffect(() => { load(); }, [load]);

  async function addSuburbs() {
    const names = [...new Set(paste.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean))].filter((n) => !subs.some((s) => s.name.toLowerCase() === n.toLowerCase()));
    if (!names.length) return toast("Paste suburb names, one per line", "err");
    const missed: string[] = [];
    let added = 0;
    for (const [i, n] of names.entries()) {
      setBusy(`Finding ${i + 1} of ${names.length}…`);
      const at = await locate(`${n}, ${area.state}, Australia`);
      if (!at) { missed.push(n); continue; }
      const { error } = await sb.from("suburbs").insert({ name: n, area_id: area.id, lat: at.lat, lng: at.lng });
      if (error) missed.push(n); else added++;
    }
    setBusy(""); setPaste(missed.join("\n")); load(); onChanged();
    toast(missed.length ? `Added ${nw(added, "suburb")}. Couldn't find ${missed.length}, left in the box to check.` : `Added ${nw(added, "suburb")}`);
  }
  async function setOpenState(active: boolean) {
    if (active && !subs.length) return toast("Add suburbs before opening this area", "err");
    const error = await confirmSave(sb.from("areas").update({ active }).eq("id", area.id).select("id"));
    if (error) return toast(error, "err");
    toast(active ? `${area.name} is open` : `${area.name} is closed to new jobs`); onChanged();
  }
  async function remove(id: number, n: string) {
    if (!(await ask(`Remove ${n}? Jobs can't be posted there any more.`))) return;
    const { error } = await sb.from("suburbs").delete().eq("id", id);
    if (error) return toast(`${n} has jobs or workers, so it stays`);
    load(); onChanged();
  }

  return (
    <div className="u-page">
      <button className="u-back" onClick={onBack}>{Icon.back("var(--emerald)")} All areas</button>
      <div className="u-head">
        <div className="stack" style={{ gap: 8, flex: 1 }}>
          <h2>{area.name}, {area.state}</h2>
          <span>{area.active ? <span className="badge g">Open</span> : <span className="badge">Not open yet</span>}</span>
        </div>
        <button className={area.active ? "btn stone" : "btn primary"} onClick={async () => { if (area.active && !(await ask(`Close ${area.name}? No new jobs can be posted there.`))) return; setOpenState(!area.active); }}>{area.active ? "Close this area" : "Open this area"}</button>
      </div>
      <div className="u-grid">
        <section className="u-card">
          <h3 className="sh">Suburbs ({subs.length})</h3>
          <div className="area-subs">
            {subs.map((s) => <span key={s.id} className="area-sub">{s.name}<button aria-label={`Remove ${s.name}`} onClick={() => remove(s.id, s.name)}>{Icon.x("var(--muted)")}</button></span>)}
            {!subs.length && <p className="light muted" style={{ margin: 0 }}>None yet.</p>}
          </div>
        </section>
        <section className="u-card stack" style={{ gap: 12 }}>
          <h3 style={{ margin: 0 }}>Add suburbs</h3>
          <p className="light muted" style={{ margin: 0, fontSize: 14 }}>Paste names, one per line. Each one is found on the map so job distances work.</p>
          <textarea className="area-paste" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Aitkenvale\nAnnandale\nBelgian Gardens"} />
          <button className="btn primary" style={{ alignSelf: "flex-end" }} disabled={!!busy} onClick={addSuburbs}>{busy || "Add suburbs"}</button>
        </section>
      </div>
    </div>
  );
}

// ---------- Categories and job types: prices, what's included, hero photos ----------
async function uploadBrand(file: File, prefix: string): Promise<string> {
  const blob = await shrinkImage(file, 1600);
  const path = `${prefix}-${Date.now()}.jpg`;
  const { error } = await sb.storage.from("brand").upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

function PhotoCell({ path, onPick }: { path: string | null; onPick: (f: File) => void }) {
  const u = brandUrl(path);
  return (
    <label style={{ cursor: "pointer", display: "block", width: 72 }}>
      {u ? <img src={u} alt="" style={{ width: 72, height: 54, objectFit: "cover", borderRadius: 4, display: "block" }} />
        : <span className="small em w5" style={{ display: "flex", width: 72, height: 54, borderRadius: 4, background: "var(--ground)", alignItems: "center", justifyContent: "center" }}>Add</span>}
      <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
    </label>
  );
}

function Types() {
  const toast = useToast();
  const [cats, setCats] = useState<Category[]>([]);
  const [rows, setRows] = useState<JobType[]>([]);
  const [dirty, setDirty] = useState<Record<number, Partial<JobType>>>({});
  const [catDirty, setCatDirty] = useState<Record<number, Partial<Category>>>({});
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => {
    sb.from("job_types").select("*").order("sort").then(({ data }) => { setRows((data ?? []) as JobType[]); setDirty({}); });
    sb.from("categories").select("*").order("sort").then(({ data }) => { setCats((data ?? []) as Category[]); setCatDirty({}); });
  }, []);
  useEffect(() => { load(); }, [load]);
  const set = (id: number, p: Partial<JobType>) => setDirty((d) => ({ ...d, [id]: { ...d[id], ...p } }));
  const setC = (id: number, p: Partial<Category>) => setCatDirty((d) => ({ ...d, [id]: { ...d[id], ...p } }));
  const val = <K extends keyof JobType>(t: JobType, k: K): JobType[K] => (dirty[t.id]?.[k] ?? t[k]) as JobType[K];
  const cval = <K extends keyof Category>(c: Category, k: K): Category[K] => (catDirty[c.id]?.[k] ?? c[k]) as Category[K];
  const lines = (a: string[]) => a.join("\n");
  const toList = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      for (const [id, p] of Object.entries(catDirty)) {
        const error = await confirmSave(sb.from("categories").update(p).eq("id", Number(id)).select("id"));
        if (error) return toast(error, "err");
      }
      for (const [id, p] of Object.entries(dirty)) {
        const error = await confirmSave(sb.from("job_types").update(p).eq("id", Number(id)).select("id"));
        if (error) return toast(error, "err");
      }
      toast("Saved"); load();
    } finally { setSaving(false); }
  }
  const anyDirty = Object.keys(dirty).length + Object.keys(catDirty).length > 0;
  return (
    <>
      <h2 style={{ margin: "0 0 10px", fontSize: 22, fontWeight: 600 }}>Categories</h2>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Photo</th><th>Icon</th><th>Name</th><th>Order</th><th>Live</th></tr></thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c.id}>
                <td><PhotoCell path={cval(c, "photo_path")} onPick={async (f) => { try { setC(c.id, { photo_path: await uploadBrand(f, `cat-${c.id}`) }); } catch (e) { toast((e as Error).message, "err"); } }} /></td>
                <td>
                  <span className="row" style={{ gap: 8 }}>
                    <CatIcon name={String(cval(c, "icon"))} size={26} color="var(--emerald)" />
                    <select value={String(cval(c, "icon"))} onChange={(e) => setC(c.id, { icon: e.target.value })}>
                      {CAT_ICONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </span>
                </td>
                <td><input value={cval(c, "name")} onChange={(e) => setC(c.id, { name: e.target.value })} style={{ minWidth: 200 }} /></td>
                <td><input inputMode="numeric" value={String(cval(c, "sort"))} onChange={(e) => setC(c.id, { sort: Number(e.target.value || 0) })} style={{ width: 70 }} /></td>
                <td><select value={cval(c, "active") ? "1" : "0"} onChange={(e) => setC(c.id, { active: e.target.value === "1" })}><option value="1">Live</option><option value="0">Hidden</option></select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ margin: "10px 0 28px" }}>
        <button className="btn stone small" onClick={async () => { const { error } = await sb.from("categories").insert({ name: "New category", sort: cats.length + 1, active: false }); if (error) toast(plain(error.message), "err"); else load(); }}>Add a category</button>
      </div>

      {/* Replies per job and how long they stay open, per kind of work. A job closes at the cap or the window, whichever comes
          first. Fewer than 2 by then: the search widens once and the window gets half again. Trade windows count 7am to 7pm only. */}
      <h2 style={{ margin: "0 0 10px", fontSize: 22, fontWeight: 600 }}>Replies and quotes</h2>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Category</th><th>Replies per job</th><th>Helping-hand jobs open</th><th>ASAP jobs open</th><th>Trade quotes open</th></tr></thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c.id}>
                <td><span className="row" style={{ gap: 10 }}><CatIcon name={String(cval(c, "icon"))} size={22} color="var(--emerald)" />{cval(c, "name")}</span></td>
                <td><select value={String(cval(c, "quote_cap") ?? 5)} onChange={(e) => setC(c.id, { quote_cap: Number(e.target.value) })}>{[5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}</select></td>
                <td><select value={String(cval(c, "avail_minutes") ?? 30)} onChange={(e) => setC(c.id, { avail_minutes: Number(e.target.value) })}>{[15, 30, 45, 60].map((n) => <option key={n} value={n}>{n} min</option>)}</select></td>
                <td><select value={String(cval(c, "asap_minutes") ?? 60)} onChange={(e) => setC(c.id, { asap_minutes: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n < 60 ? `${n} min` : `${n / 60} hr`}</option>)}</select></td>
                <td><select value={String(cval(c, "trade_hours") ?? 4)} onChange={(e) => setC(c.id, { trade_hours: Number(e.target.value) })}>{[2, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n} business hrs</option>)}</select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="t14 light muted" style={{ margin: "8px 0 28px" }}>Trade quotes count business hours only, 7am to 7pm local time, so the clock stops overnight.</p>

      <h2 style={{ margin: "0 0 10px", fontSize: 22, fontWeight: 600 }}>Job types</h2>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Photo</th><th>Job</th><th>Category</th><th>Price ($)</th><th>Up to (hrs)</th><th>Included (one per line)</th><th>Not included (one per line)</th><th>Needs</th><th>Live</th></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} style={{ verticalAlign: "top" }}>
                <td><PhotoCell path={val(t, "photo_path")} onPick={async (f) => { try { set(t.id, { photo_path: await uploadBrand(f, `type-${t.id}`) }); } catch (e) { toast((e as Error).message, "err"); } }} /></td>
                <td><input value={val(t, "name")} onChange={(e) => set(t.id, { name: e.target.value })} style={{ minWidth: 180 }} /></td>
                <td><select value={String(val(t, "category_id") ?? "")} onChange={(e) => set(t.id, { category_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">None</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>
                <td className="stack" style={{ gap: 6 }}>
                  <select value={val(t, "custom_price") ? "1" : "0"} onChange={(e) => set(t.id, { custom_price: e.target.value === "1" })}><option value="0">Fixed price</option><option value="1">Customer sets it</option></select>
                  <label className="small muted">{val(t, "custom_price") ? "Suggested" : "Price"} <input inputMode="decimal" value={(val(t, "price_cents") / 100).toString()} onChange={(e) => set(t.id, { price_cents: Math.round(Number(e.target.value || 0) * 100) })} style={{ width: 80 }} /></label>
                  {val(t, "custom_price") && <>
                    <label className="small muted">Lowest <input inputMode="decimal" value={(val(t, "min_price_cents") / 100).toString()} onChange={(e) => set(t.id, { min_price_cents: Math.round(Number(e.target.value || 0) * 100) })} style={{ width: 80 }} /></label>
                    <label className="small muted">Highest <input inputMode="decimal" value={(val(t, "max_price_cents") / 100).toString()} onChange={(e) => set(t.id, { max_price_cents: Math.round(Number(e.target.value || 0) * 100) })} style={{ width: 80 }} /></label>
                  </>}
                </td>
                <td><input inputMode="decimal" value={String(val(t, "max_hours"))} onChange={(e) => set(t.id, { max_hours: Number(e.target.value || 0) })} style={{ width: 70 }} /></td>
                <td><textarea value={lines(val(t, "included") ?? [])} onChange={(e) => set(t.id, { included: toList(e.target.value) })} rows={4}
                  style={{ minWidth: 240, border: 0, borderRadius: 4, background: "var(--ground)", padding: 8, font: "inherit", fontSize: 14 }} /></td>
                <td><textarea value={lines(val(t, "excluded") ?? [])} onChange={(e) => set(t.id, { excluded: toList(e.target.value) })} rows={4}
                  style={{ minWidth: 220, border: 0, borderRadius: 4, background: "var(--ground)", padding: 8, font: "inherit", fontSize: 14 }} /></td>
                <td className="stack" style={{ gap: 6 }}>
                  <select value={val(t, "needs_insurance") ? "1" : "0"} onChange={(e) => set(t.id, { needs_insurance: e.target.value === "1" })}><option value="0">No insurance</option><option value="1">Insurance</option></select>
                  <select value={val(t, "needs_vehicle") ? "1" : "0"} onChange={(e) => set(t.id, { needs_vehicle: e.target.value === "1" })}><option value="0">No vehicle</option><option value="1">Vehicle</option></select>
                  <select value={val(t, "needs_driver") ? "1" : "0"} onChange={(e) => set(t.id, { needs_driver: e.target.value === "1" })}><option value="0">No licence</option><option value="1">Driver licence</option></select>
                </td>
                <td><select value={val(t, "active") ? "1" : "0"} onChange={(e) => set(t.id, { active: e.target.value === "1" })}><option value="1">Live</option><option value="0">Hidden</option></select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row between" style={{ marginTop: 16 }}>
        <button className="btn stone small" onClick={async () => { const { error } = await sb.from("job_types").insert({ name: "New job", price_cents: 5000, max_hours: 2, sort: rows.length + 1, active: false }); if (error) toast(plain(error.message), "err"); else load(); }}>Add a job type</button>
        <button className="btn primary" disabled={!anyDirty || saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
      </div>
      <p className="small muted">Photos show on the customer's home screen. Changes only apply to new bookings.</p>
    </>
  );
}

// What each fee state means on the jobs list. Invoice mode: "when a worker's selected" until then, then invoiced or paid; void if it didn't go ahead.
const FEE_LABEL: Record<string, string> = { paid: "paid", refunded: "refunded", due: "due", invoice: "when a worker's selected", invoiced: "invoiced", void: "given back" };

// Settings in groups, each with a plain explanation. Money is shown in dollars; nothing saves until Save.
type SetField = { k: string; label: string; hint?: string } & ({ t: "toggle"; on: string; off: string } | { t: "num"; unit: "%" | "$" | "hours" | "minutes" | "days" | "strikes" | "cancels" | "jobs" | "tradies" | "km" | "seats" | "years" | "stars" | "reviews" | "photos" | "customers" | "leads" } | { t: "text"; ph: string } | { t: "area"; ph: string } | { t: "steps" });
const SETTING_GROUPS: { title: string; text: string; fields: SetField[] }[] = [
  { title: "Payments", text: "Customers pay workers directly. The booking fee is billed when the customer selects a worker, with the rate the job was posted with, and paid by bank transfer on an invoice or from their balance. It's given back if the job doesn't go ahead.", fields: [
    { k: "pilot_mode", label: "Pilot mode", hint: "Customers pay workers directly by bank transfer or cash, and Mahi Man fees are invoiced. Turn off to hold the full price on a card.", t: "toggle", on: "true", off: "false" },
    { k: "fee_mode", label: "Charge the booking fee", hint: "After the pilot. While pilot mode is on, fees are always invoiced and paid by bank transfer.", t: "toggle", on: "invoice", off: "off" },
    { k: "stripe_publishable_key", label: "Stripe publishable key", hint: "Starts with pk_. Needed before card payments.", t: "text", ph: "pk_live_…" },
  ] },
  { title: "Customers: booking fee and Plus", text: "Customers pay a booking fee when they select someone. Plus and customers 60 and over pay none. Invoices show GST only once you turn on Registered for GST under Payment details.", fields: [
    { k: "booking_fee_percent", label: "Booking fee", hint: "A share of the job price. New jobs use it; jobs already posted keep theirs.", t: "num", unit: "%" },
    { k: "booking_fee_min_cents", label: "Booking fee, minimum", t: "num", unit: "$" },
    { k: "booking_fee_max_cents", label: "Booking fee, most", t: "num", unit: "$" },
    { k: "plus_year_cents", label: "Plus, per year", hint: "What Plus costs a year. Plus is yearly only, paid by bank transfer during beta.", t: "num", unit: "$" },
    { k: "plus_rule_on", label: "Bigger jobs need Plus", hint: "Customers and workers: jobs under the amount below are free; from it, posting or taking one needs Plus. Trade jobs aren't affected.", t: "toggle", on: "on", off: "off" },
    { k: "plus_from_cents", label: "Plus needed from", hint: "Jobs at or over this price.", t: "num", unit: "$" },
    { k: "plus_upsell_jobs", label: "Offer Plus once a customer reaches this many jobs", hint: "Counted within a month, once they've paid booking fees. The offer shows once a month.", t: "num", unit: "jobs" },
    { k: "invoice_due_days", label: "Invoice after each job is due in", t: "num", unit: "days" },
    { k: "invoice_pause_days", label: "Posting pauses once overdue by", t: "num", unit: "days" },
    { k: "fee_percent", label: "Fee when the card is held", hint: "Only used with pilot mode off.", t: "num", unit: "%" },
  ] },
  { title: "Workers and businesses: fees and Premium", text: "One rule for everyone who works: a share of the agreed price, capped, invoiced when the customer selects them, with 7 days to pay. Premium pays none.", fields: [
    { k: "provider_fee_percent", label: "Mahi Man takes", hint: "A share of the agreed job price.", t: "num", unit: "%" },
    { k: "provider_fee_max_cents", label: "Most per job", t: "num", unit: "$" },
    { k: "provider_block_owing_cents", label: "No new jobs or quotes once owing", t: "num", unit: "$" },
    { k: "premium_month_cents", label: "Premium, per month", hint: "0% on every job. By bank transfer.", t: "num", unit: "$" },
    { k: "premium_year_cents", label: "Premium, per year", t: "num", unit: "$" },
    { k: "premium_upsell_cents", label: "Offer Premium once a month's jobs pass", hint: "Shown once a month, with what they've paid in fees.", t: "num", unit: "$" },
  ] },
  { title: "Leads", text: "Tradies pay for a lead when they get a customer's details or send their first quote on a trade job. One bill a month, no refunds. The lead price goes by the job's value from the price guide.", fields: [
    { k: "leads_on", label: "Pay per lead", hint: "Turn on when the new app ships. Off keeps the fee on jobs won.", t: "toggle", on: "on", off: "off" },
    { k: "lead_prices", label: "Lead prices", hint: "What a lead costs, by the job's value. Add or remove steps; the last step covers every bigger job.", t: "steps" },
    { k: "price_inflation_pct", unit: "%", label: "Price guide increase each 1 July", hint: "Prices not checked in the last 6 months go up by this.", t: "num" },
  ] },
  { title: "Quality levels", text: "What the customer picks at step 4: Save money, Good value or Top quality. Worked out live from each tradie's numbers, nobody approves it. Top quality also needs Premium, and only Plus customers can pick it.", fields: [
    { k: "levels_auto", label: "Levels run on the numbers", hint: "Turn on when the new app ships. Off keeps the old Best quality approvals.", t: "toggle", on: "on", off: "off" },
    { k: "top_rating", unit: "stars", label: "Top quality: rating, at least", hint: "Mahi Man and Google reviews together.", t: "num" },
    { k: "top_reviews", unit: "reviews", label: "Top quality: reviews, at least", t: "num" },
    { k: "top_jobs_12m", unit: "jobs", label: "Top quality: Mahi Man jobs in the last 12 months", t: "num" },
    { k: "top_answer_pct", unit: "%", label: "Top quality: leads answered within 24 hours", hint: "A quote or a pass. Counts once they've had the leads below.", t: "num" },
    { k: "top_answer_min_leads", unit: "leads", label: "Leads before answer rate counts", t: "num" },
    { k: "save_price_pct", unit: "%", label: "Save money: their quotes against the middle quote", hint: "100 means at or under the middle quote on the same jobs.", t: "num" },
    { k: "save_min_quotes", unit: "jobs", label: "Quotes against others before it counts", hint: "Until then they get Save money jobs.", t: "num" },
  ] },
  { title: "Payment details", text: "Shown on every invoice and bank transfer. Customers pay to this account with the invoice number as the reference.", fields: [
    { k: "pay_trading_name", label: "Trading name", t: "text", ph: "Mahi Man" },
    { k: "pay_legal_name", label: "Legal name", t: "text", ph: "Company Pty Ltd" },
    { k: "pay_abn", label: "ABN", t: "text", ph: "11 digits" },
    { k: "pay_gst", label: "Registered for GST", hint: "Turn on once registered. Invoices then say Tax invoice and show the GST.", t: "toggle", on: "yes", off: "no" },
    { k: "pay_payid", label: "PayID", hint: "Email, mobile or ABN.", t: "text", ph: "pay@…" },
    { k: "pay_bsb", label: "BSB", t: "text", ph: "000-000" },
    { k: "pay_account", label: "Account number", t: "text", ph: "" },
    { k: "pay_account_name", label: "Account name", t: "text", ph: "Company Pty Ltd" },
  ] },
  { title: "Jobs", text: "Timing rules for every job.", fields: [
    { k: "widen_after_minutes", label: "Widen the search after", hint: "Every job alerts everyone available nearby the moment it's posted. If nobody has offered by this time, workers further out are alerted too.", t: "num", unit: "minutes" },
    { k: "widen_max_km", label: "Furthest a widened job goes", t: "num", unit: "km" },
    { k: "auto_release_hours", label: "Close as done if the customer does nothing for", t: "num", unit: "hours" },
  ] },
  { title: "Cancellations", text: "What cancelling costs, and when. Fees paid by a customer go to the worker; fees paid by a worker become the customer's credit.", fields: [
    { k: "cancel_fee_cents", label: "Cancellation fee", hint: "Customer cancels once the worker is on the way, or isn't there. Worker cancels on the way or doesn't turn up.", t: "num", unit: "$" },
    { k: "worker_late_cancel_cents", label: "Worker cancels close to the start", t: "num", unit: "$" },
    { k: "worker_cancel_window_minutes", label: "Workers can cancel free until", hint: "Before the start time.", t: "num", unit: "minutes" },
    { k: "late_minutes", label: "Late after", hint: "Past the arrival time. Customers can then cancel free, and the worker gets a strike.", t: "num", unit: "minutes" },
    { k: "noshow_wait_minutes", label: "Worker waits at the door for", hint: "Before they can cancel because the customer isn't there.", t: "num", unit: "minutes" },
    { k: "on_way_window_minutes", label: "On the way counts from", hint: "Before the start time, for jobs booked for later.", t: "num", unit: "minutes" },
    { k: "customer_late_cancels_30", label: "Customers pay upfront after", hint: "Late cancels in 30 days. Applies once card payments are on.", t: "num", unit: "cancels" },
    { k: "customer_free_cancels_30", label: "Customers can't post after", hint: "Cancels of posted jobs in 30 days, free or paid. Cancelling before posting never counts. They're shown the count before they cancel.", t: "num", unit: "cancels" },
    { k: "customer_cancel_pause_days", label: "Posting paused for", hint: "From their last cancel.", t: "num", unit: "days" },
  ] },
  { title: "Strikes", text: "Workers get a strike for cancelling late, not turning up, or arriving more than the late time after their arrival time.", fields: [
    { k: "strikes_offline_30", label: "Offline after", hint: "Strikes in 30 days.", t: "num", unit: "strikes" },
    { k: "offline_days", label: "Offline for", t: "num", unit: "days" },
    { k: "strikes_review_90", label: "Account reviewed after", hint: "Strikes in 90 days.", t: "num", unit: "strikes" },
  ] },
  { title: "Wording", text: "The two pricing lines on the website. {min}, {max}, {plus}, {pct}, {wmax} and {premium} fill in from the prices above, so they stay right when a price changes.", fields: [
    { k: "copy_customer_line", label: "For customers", t: "text", ph: "Post it, and everyone available nearby gets alerted now…" },
    { k: "copy_worker_line", label: "For workers and businesses", t: "text", ph: "Jobs near you, straight to your phone…" },
  ] },
  { title: "Licensed jobs", text: "Jobs with a licensed skill (set per skill in Skills). Businesses send a fixed price; the booking fee and the Mahi Man share work like every other job.", fields: [
    { k: "qbcc_over_cents", label: "QBCC licence needed over", hint: "Quotes above this need a verified QBCC licence.", t: "num", unit: "$" },
    { k: "trade_quiet_hours", label: "A quote stays open for", t: "num", unit: "hours" },
  ] },
  { title: "Partners and offers", text: "Businesses not on Mahi Man pay monthly to show one offer. Members on Get work Premium or Mahi Man for Business list one free and pay only to feature it.", fields: [
    { k: "partner_cents", label: "Partner, per month", t: "num", unit: "$" },
    { k: "partner_featured_cents", label: "Featured, per month", t: "num", unit: "$" },
    { k: "partner_feature_cents", label: "Featuring a member's offer, per month", hint: "Members' offers are free. This is the add-on.", t: "num", unit: "$" },
    { k: "partner_grace_days", label: "Offer stays up unpaid for", hint: "After the paid month ends.", t: "num", unit: "days" },
  ] },
  { title: "App links", text: "Where people get the app. Everyone who joins the launch gets the TestFlight link straight away.", fields: [
    { k: "testflight_url", label: "TestFlight public link", hint: "App Store Connect, TestFlight, your external group, Public Link.", t: "text", ph: "https://testflight.apple.com/join/…" },
    { k: "app_store_url", label: "App Store link", hint: "Once Mahi Man is in the App Store. The website then shows Get the app instead of Join the launch.", t: "text", ph: "https://apps.apple.com/…" },
    { k: "play_store_url", label: "Google Play link", t: "text", ph: "https://play.google.com/…" },
    { k: "biz_app_store_url", label: "Mahi Man for Business, App Store link", hint: "Mahi Man sends tradies and businesses here. Empty until it's in the App Store; until then they go to the business website.", t: "text", ph: "https://apps.apple.com/…" },
    { k: "biz_play_store_url", label: "Mahi Man for Business, Google Play link", t: "text", ph: "https://play.google.com/…" },
  ] },
  { title: "Weekly update email", text: "Goes to everyone on Monday at 9am, unless they turned it off. Workers get the lime email, tradies the dark Mahi Man for Business one, each with what to finish on their profile; everyone else gets the green one with new people and offers near them. All three show how Mahi Man is growing and ask people to share it. Nothing sends until it's on, and the same news never sends twice.", fields: [
    { k: "weekly_update_on", label: "Send every Monday", t: "toggle", on: "true", off: "false" },
    { k: "weekly_update_title", label: "Headline for people getting help", hint: "They get the green email. Leave it empty for Get Help On Demand, with Make your life easier under it.", t: "text", ph: "Get Help On Demand" },
    { k: "weekly_update_title_work", label: "Headline for workers", hint: "They get the lime email. Leave it empty for Pick up work near you.", t: "text", ph: "Pick up work near you" },
    { k: "weekly_update_title_biz", label: "Headline for tradies", hint: "Sole traders and businesses get the dark Mahi Man for Business email. Leave it empty for Get trade leads near you.", t: "text", ph: "Get trade leads near you" },
    { k: "weekly_update_text", label: "News for people getting help", hint: "Up to 3 updates, one per line: a short title, a colon, then one short line.", t: "area", ph: "Mobile barbers: A fresh cut at home, booked in the app" },
    { k: "weekly_update_text_work", label: "News for workers", hint: "Same again, for workers.", t: "area", ph: "What you bring: Add your trailer, ute or tools" },
    { k: "weekly_update_text_biz", label: "News for tradies", hint: "Same again, for tradies.", t: "area", ph: "Quotes: Send a quote straight from a lead" },
    { k: "social_facebook", label: "Facebook page", hint: "Shows as Follow us in the email once it's added.", t: "text", ph: "https://facebook.com/…" },
    { k: "social_instagram", label: "Instagram", t: "text", ph: "https://instagram.com/…" },
    { k: "social_tiktok", label: "TikTok", t: "text", ph: "https://tiktok.com/@…" },
  ] },
  { title: "Customers", text: "Checks a customer needs before they can book.", fields: [
    { k: "verify_within_hours", label: "Time to verify ID after signing up", hint: "Customers can post jobs until then without a verified ID. After it, they verify first. Workers always verify before taking work.", t: "num", unit: "hours" },
  ] },
  { title: "Overview targets", text: "What good looks like on the Overview. Each health score turns green when it meets its target, red when it doesn't.", fields: [
    { k: "target_fill_pct", label: "Fill rate", hint: "Share of posted jobs that find a worker.", t: "num", unit: "%" },
    { k: "target_wait_minutes", label: "Time to a worker, under", hint: "From posting to a worker accepted.", t: "num", unit: "minutes" },
    { k: "target_repeat_pct", label: "Booked again", hint: "Share of customers who'd booked before.", t: "num", unit: "%" },
    { k: "target_cancel_pct", label: "Cancelled, under", hint: "Jobs cancelled after a worker said yes.", t: "num", unit: "%" },
  ] },
];
const isCents = (k: string) => k.endsWith("_cents");

// Lead prices are steps by job value, kept as JSON in settings.lead_prices: [{ upto: cents | null, cents }], last upto null.
type Step = { upto: number | null; cents: number };
function readSteps(v: string | undefined): Step[] {
  try { const a = JSON.parse(v || "[]"); if (Array.isArray(a)) return a.map((x) => ({ upto: x.upto == null ? null : Number(x.upto), cents: Number(x.cents) || 0 })); } catch { /* shown empty */ }
  return [];
}
function stepsProblem(v: string | undefined): string | null {
  const a = readSteps(v);
  if (!a.length) return "Add at least one lead price";
  if (a[a.length - 1].upto !== null) return "The last lead price step covers every bigger job";
  for (let i = 0; i < a.length - 1; i++) {
    const u = a[i].upto ?? 0;
    if (!(u > 0)) return "Each lead price step needs a job value";
    if (i > 0 && u <= (a[i - 1].upto ?? 0)) return "Lead price steps go from small jobs to big ones";
  }
  return null;
}
const stepDollars = (c: number | null) => (c == null ? "" : String(c / 100));
const stepCents = (d: string) => (d === "" ? 0 : Math.round(Number(d) * 100));
function LeadSteps({ value, onChange }: { value: string | undefined; onChange: (v: string) => void }) {
  const a = readSteps(value);
  const put = (b: Step[]) => onChange(JSON.stringify(b));
  const edit = (i: number, s: Partial<Step>) => put(a.map((x, j) => (j === i ? { ...x, ...s } : x)));
  const add = () => {
    const last = a.slice(0, -1).at(-1)?.upto ?? 0;
    const next: Step = { upto: last ? last * 2 : 100000, cents: a.at(-1)?.cents ?? 1000 };
    put(a.length ? [...a.slice(0, -1), next, a[a.length - 1]] : [next, { upto: null, cents: 2000 }]);
  };
  return (
    <div className="lead-steps">
      {a.map((x, i) => (
        <div key={i} className="lead-step">
          {x.upto === null ? <span className="lead-step-k">{a.length > 1 ? "Bigger jobs" : "Every job"}</span> : (
            <label className="set-num"><span>Jobs up to $</span>
              <input inputMode="decimal" aria-label="Jobs up to" value={stepDollars(x.upto)} onChange={(e) => edit(i, { upto: stepCents(e.target.value.replace(/[^\d.]/g, "")) })} />
            </label>
          )}
          <label className="set-num"><span>Lead $</span>
            <input inputMode="decimal" aria-label="Lead price" value={stepDollars(x.cents)} onChange={(e) => edit(i, { cents: stepCents(e.target.value.replace(/[^\d.]/g, "")) })} />
          </label>
          {x.upto !== null && <button className="lead-step-x" aria-label="Remove this step" onClick={() => put(a.filter((_, j) => j !== i))}>{Icon.x("var(--muted)")}</button>}
        </div>
      ))}
      <button className="btn stone small" onClick={add}>Add a step</button>
    </div>
  );
}

// Payment details (bank, PayID, ABN) are the owner's only; the database refuses anyone else.
function Settings({ payDetails }: { payDetails: boolean }) {
  const toast = useToast();
  const GROUPS = SETTING_GROUPS.filter((g) => payDetails || !g.fields.some((f) => f.k.startsWith("pay_")));
  const [vals, setVals] = useState<Record<string, string>>({});
  const [orig, setOrig] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    sb.from("settings").select("*").then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
      setVals(m); setOrig(m);
    });
  }, []);
  const keys = GROUPS.flatMap((g) => g.fields.map((f) => f.k));
  const changed = keys.filter((k) => vals[k] !== orig[k]);
  const shown = (k: string) => { const v = vals[k] ?? ""; return isCents(k) && v !== "" ? String(Number(v) / 100) : v; };
  const set = (k: string, v: string) => setVals({ ...vals, [k]: isCents(k) ? (v === "" ? "" : String(Math.round(Number(v) * 100))) : v });
  async function save() {
    if (vals.stripe_publishable_key && !vals.stripe_publishable_key.startsWith("pk_")) return toast("The publishable key starts with pk_", "err");
    if (vals.pilot_mode === "false" && !vals.stripe_publishable_key) return toast("Add the Stripe publishable key before turning pilot mode off", "err");
    if (vals.testflight_url && !/^https:\/\/testflight\.apple\.com\/join\/\w+$/.test(vals.testflight_url)) return toast("The TestFlight link looks like https://testflight.apple.com/join/…", "err");
    if ((vals.fee_mode === "invoice" || vals.pilot_mode === "true") && !vals.pay_payid?.trim() && !(vals.pay_bsb?.trim() && vals.pay_account?.trim())) return toast("Add a PayID or a BSB and account under Payment details before charging the fee", "err");
    if (vals.pay_abn?.trim() && !validAbn(vals.pay_abn)) return toast("That ABN doesn't look right. Check the 11 digits.", "err");
    if (vals.pay_bsb?.trim() && !/^\d{3}-?\d{3}$/.test(vals.pay_bsb.trim())) return toast("A BSB is 6 digits", "err");
    if (changed.includes("lead_prices")) { const bad = stepsProblem(vals.lead_prices); if (bad) return toast(bad, "err"); }
    if (vals.biz_app_store_url?.trim() && !/^https:\/\/apps\.apple\.com\//.test(vals.biz_app_store_url.trim())) return toast("The App Store link starts with https://apps.apple.com/", "err");
    for (const k of ["social_facebook", "social_instagram", "social_tiktok"]) if (vals[k]?.trim() && !/^https:\/\//.test(vals[k].trim())) return toast("Social links start with https://", "err");
    if (vals.biz_play_store_url?.trim() && !/^https:\/\/play\.google\.com\//.test(vals.biz_play_store_url.trim())) return toast("The Google Play link starts with https://play.google.com/", "err");
    if (saving) return;
    setSaving(true);
    try {
      for (const k of changed) {
        const error = await confirmSave(sb.from("settings").update({ value: (vals[k] ?? "").trim() }).eq("key", k).select("key"));
        if (error) return toast(error, "err");
      }
      setOrig(vals); toast("Saved");
    } finally { setSaving(false); }
  }
  return (
    <div className="set-page">
      {GROUPS.map((g) => (
        <section key={g.title} className="set-group">
          <div className="set-about"><h3>{g.title}</h3><p>{g.text}</p></div>
          <div className="set-card">
            {g.fields.map((f) => (
              <div key={f.k} className={f.t === "steps" ? "set-row set-row-steps" : "set-row"}>
                <span className="stack" style={{ gap: 3, flex: 1, minWidth: 0 }}>
                  <span className="set-label">{f.label}</span>
                  {f.hint && <span className="set-hint">{f.hint}</span>}
                </span>
                {f.t === "steps" ? (
                  <LeadSteps value={vals[f.k]} onChange={(v) => setVals({ ...vals, [f.k]: v })} />
                ) : f.t === "toggle" ? (
                  <button className={`toggle${vals[f.k] === f.on ? " on" : ""}`} role="switch" aria-checked={vals[f.k] === f.on} aria-label={f.label}
                    onClick={() => setVals({ ...vals, [f.k]: vals[f.k] === f.on ? f.off : f.on })} />
                ) : f.t === "num" ? (
                  <label className="set-num">
                    {f.unit === "$" && <span>$</span>}
                    <input inputMode="decimal" value={shown(f.k)} onChange={(e) => set(f.k, e.target.value.replace(/[^\d.]/g, ""))} />
                    {f.unit !== "$" && <span>{f.unit}</span>}
                  </label>
                ) : f.t === "area" ? (
                  <textarea className="set-text set-area" rows={4} value={vals[f.k] ?? ""} placeholder={f.ph} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })} />
                ) : (
                  <input className="set-text" value={vals[f.k] ?? ""} placeholder={f.ph} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })} />
                )}
              </div>
            ))}
            {g.title === "Weekly update email" && (
              <div className="set-row">
                <span className="stack" style={{ gap: 3, flex: 1, minWidth: 0 }}>
                  <span className="set-label">See it first</span>
                  <span className="set-hint">Sends this week's email to you only. Save your changes first.</span>
                </span>
                <button className="btn stone small" disabled={changed.length > 0} onClick={async () => {
                  try { const em = await rpc<string>("admin_weekly_preview"); toast(`Sent to ${em}`); } catch (e) { toast(errText(e, "We couldn't send the preview."), "err"); }
                }}>Send me a preview</button>
              </div>
            )}
          </div>
        </section>
      ))}
      {changed.length > 0 && (
        <div className="set-bar">
          <span>{changed.length === 1 ? "1 unsaved change" : `${changed.length} unsaved changes`}</span>
          <span className="row" style={{ gap: 10 }}>
            <button className="btn stone" disabled={saving} onClick={() => setVals(orig)}>Discard</button>
            <button className="btn primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
          </span>
        </div>
      )}
    </div>
  );
}

// People who joined the launch from the website. Download the list as a CSV that TestFlight imports as testers,
// then mark them invited once the TestFlight email has gone.
interface Signup { id: number; first_name: string; last_name: string; email: string; created_at: string; invited_at: string | null }
function LaunchList() {
  const toast = useToast();
  const [rows, setRows] = useState<Signup[] | null>(null);
  const load = useCallback(() => {
    sb.from("launch_signups").select("*").order("created_at", { ascending: false }).then(({ data, error }) => { if (error) toast(plain(error.message), "err"); setRows((data ?? []) as Signup[]); });
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const waiting = (rows ?? []).filter((r) => !r.invited_at);
  function download() {
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = waiting.map((r) => [r.first_name, r.last_name, r.email].map(q).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `mahi-man-testers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }
  async function markAll() {
    const error = await confirmSave(sb.from("launch_signups").update({ invited_at: new Date().toISOString() }).in("id", waiting.map((r) => r.id)).select("id"), waiting.length);
    if (error) toast(error, "err"); else { toast("Saved"); load(); }
  }
  async function toggle(r: Signup) {
    const error = await confirmSave(sb.from("launch_signups").update({ invited_at: r.invited_at ? null : new Date().toISOString() }).eq("id", r.id).select("id"));
    if (error) toast(error, "err"); else load();
  }
  if (!rows) return <Loading />;
  return (
    <>
      <div className="row" style={{ gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <button className="btn primary" disabled={!waiting.length} onClick={download}>Download {waiting.length} for TestFlight</button>
        <button className="btn stone" disabled={!waiting.length} onClick={markAll}>Mark {waiting.length} invited</button>
      </div>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Invited</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="w5">{r.first_name} {r.last_name}</td>
                <td className="light">{r.email}</td>
                <td className="light">{new Date(r.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</td>
                <td><button className={`badge ${r.invited_at ? "g" : ""}`} style={{ border: 0, cursor: "pointer" }} onClick={() => toggle(r)}>{r.invited_at ? "Invited" : "Not yet"}</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="muted">No one yet. Sign-ups from the website show here.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------- Trust: cancellations and fees, strikes, reviews ---------- */
// The year shows when it isn't this year, so "Paid to 11 Dec" never reads as today when it means next December.
const day = (d: string) => new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(new Date(d).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
const dayTime = (d: string) => new Date(d).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, (_m, a: string) => ` ${a.toLowerCase()}m`);
const CANCEL_KIND: Record<string, string> = {
  free: "Before the worker set off", fee: "After the worker set off", late: "Worker more than 15 min late", no_show: "Worker didn't turn up",
  new_time: "Didn't accept the new time", not_moving: "Worker wasn't moving", customer_no_show: "Customer not home",
  cant_make_it: "More than 2 hours before", no_answer: "Didn't confirm the day before", cancelled_soon: "Within 2 hours of the start",
  cancelled_on_way: "On the way", emergency: "Emergency", late_arrival: "Arrived more than 15 min late",
};
const FEE_KIND: Record<string, string> = { customer_cancel: "Late cancel", customer_no_show: "Not home", worker_cancel: "Worker cancelled", worker_no_show: "Worker didn't turn up" };
const FEE_FILTERS: [string, string][] = [["open", "Owed"], ["payout", "Paid by card, to pay the worker"], ["paid", "Paid"], ["waived", "Waived"], ["all", "All"]];

interface FeeRow { id: number; created_at: string; kind: string; amount_cents: number; status: string; payer_name: string; payee_id: string | null; payee_name: string; job_title: string | null; paid_at: string | null; payment_ref: string | null; paid_out_at: string | null }
interface CancelRow { at: string; who: string; person: string; other: string | null; job_title: string | null; kind: string; fee_cents: number; strike: boolean; reason: string | null }

// Fees people owe for cancelling, and every cancellation in the last 90 days.
function Cancellations({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [filter, setFilter] = useState("open");
  const [pick, setPick] = useState(false);
  const [fees, setFees] = useState<FeeRow[] | null>(null);
  const [cancels, setCancels] = useState<CancelRow[]>([]);
  const load = useCallback(() => {
    rpc<FeeRow[]>("admin_fees", { p_status: filter }).then(setFees).catch((e) => toast((e as Error).message, "err"));
    rpc<CancelRow[]>("admin_cancellations").then(setCancels).catch(() => {});
  }, [filter, toast]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast(msg); load(); onChanged(); } catch (e) { toast((e as Error).message, "err"); } };
  if (!fees) return <Loading />;
  return (
    <>
      <div className="row between" style={{ marginBottom: 12, alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
        <h2 className="adm-sub sh" style={{ margin: 0 }}>Fees</h2>
        <button className="cp-select" style={{ height: 44, minWidth: 280 }} onClick={() => setPick(true)}>
          <span>{FEE_FILTERS.find(([k]) => k === filter)?.[1]}</span>{Icon.down("var(--muted)")}
        </button>
      </div>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Date</th><th>Who pays</th><th>To</th><th>Job</th><th>Why</th><th>Amount</th><th>Status</th><th /></tr></thead>
          <tbody>
            {fees.map((f) => (
              <tr key={f.id}>
                <td className="light" style={{ whiteSpace: "nowrap" }}>{dayTime(f.created_at)}</td>
                <td className="w5">{f.payer_name}</td>
                <td>{f.payee_name}</td>
                <td className="light">{f.job_title ?? "—"}</td>
                <td className="light">{FEE_KIND[f.kind] ?? f.kind}</td>
                <td className="w5">{money2(f.amount_cents)}</td>
                <td>{f.status === "open" ? <span className="badge y">Owed</span> : f.status === "waived" ? <span className="badge">Waived</span>
                  : <span className="badge g">{f.payment_ref === "direct" ? "Paid direct" : f.payment_ref === "admin" ? "Marked paid" : f.paid_out_at || !f.payee_id ? "Paid by card" : "Card, not paid out"}</span>}</td>
                <td><span className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                  {f.status === "open" && <>
                    <button className="btn stone small" onClick={async () => { if (await ask(`Mark this ${money2(f.amount_cents)} fee as paid?`)) act(() => rpc("admin_fee_status", { p_id: f.id, p_status: "paid" }), "Marked paid"); }}>Mark paid</button>
                    <button className="btn stone small" onClick={async () => { if (await ask(`Waive this ${money2(f.amount_cents)} fee? It won't be charged.`)) act(() => rpc("admin_fee_status", { p_id: f.id, p_status: "waived" }), "Waived"); }}>Waive</button>
                  </>}
                  {f.status === "paid" && f.payee_id && !f.paid_out_at && f.payment_ref !== "direct" && f.payment_ref !== "admin" &&
                    <button className="btn primary small" onClick={() => act(() => rpc("admin_fee_paid_out", { p_id: f.id }), "Marked paid out")}>Paid {f.payee_name.split(" ")[0]}</button>}
                  {f.status !== "open" && <button className="btn stone small" onClick={async () => { if (await ask("Reopen this fee? It becomes owing again.")) act(() => rpc("admin_fee_status", { p_id: f.id, p_status: "open" }), "Reopened"); }}>Reopen</button>}
                </span></td>
              </tr>
            ))}
            {fees.length === 0 && <tr><td colSpan={8} className="muted">Nothing here.</td></tr>}
          </tbody>
        </table>
      </div>

      <h2 className="adm-sub sh" style={{ margin: "32px 0 12px" }}>Cancellations, last 90 days</h2>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Date</th><th>Cancelled by</th><th>Other side</th><th>Job</th><th>What happened</th><th>Reason</th><th>Fee</th><th>Worker strike</th></tr></thead>
          <tbody>
            {cancels.map((c, i) => (
              <tr key={i}>
                <td className="light">{dayTime(c.at)}</td>
                <td><span className="row" style={{ gap: 8 }}><span className={`badge ${c.who === "Worker" ? "y" : ""}`}>{c.who}</span><span className="w5">{c.person}</span></span></td>
                <td className="light">{c.other ?? "—"}</td>
                <td className="light">{c.job_title ?? "—"}</td>
                <td>{CANCEL_KIND[c.kind] ?? c.kind}</td>
                <td className="light">{c.reason ?? "—"}</td>
                <td>{c.fee_cents ? money2(c.fee_cents) : <span className="muted">Free</span>}</td>
                <td>{c.strike ? <span className="badge r">Strike</span> : ""}</td>
              </tr>
            ))}
            {cancels.length === 0 && <tr><td colSpan={8} className="muted">No cancellations yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {pick && <SearchPicker title="Show fees" placeholder="Search" options={FEE_FILTERS.map(([id, label]) => ({ id, label }))} value={[filter]}
        onClose={() => setPick(false)} onChange={(v) => setFilter(String(v[0]))} />}
    </>
  );
}

interface StrikeRow { worker_id: string; name: string; photo_path: string | null; strikes_30: number; strikes_90: number; offline_until: string | null; needs_review: boolean; turns_up: number | null; last_at: string | null }
interface DropRow { id: number; created_at: string; kind: string; strike: boolean; fee_cents: number; reason: string | null; job_title: string | null }

// Workers with strikes or cancellations in the last 90 days. Open one to remove a strike or change whether they're offline.
function Strikes({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<StrikeRow[] | null>(null);
  const [open, setOpen] = useState<StrikeRow | null>(null);
  // The limits come from Settings, so the table says "2 of 3" with whatever Settings has now.
  const [lim, setLim] = useState({ off: 3, review: 5 });
  useEffect(() => {
    sb.from("settings").select("key,value").in("key", ["strikes_offline_30", "strikes_review_90"]).then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((x) => [x.key, Number(x.value)]));
      setLim((l) => ({ off: m.strikes_offline_30 || l.off, review: m.strikes_review_90 || l.review }));
    });
  }, []);
  const load = useCallback(() => { rpc<StrikeRow[]>("admin_strikes").then((r) => { setRows(r); setOpen((o) => (o ? r.find((x) => x.worker_id === o.worker_id) ?? null : null)); }).catch((e) => { toast((e as Error).message, "err"); setRows((x) => x ?? []); }); }, [toast]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <Loading />;
  if (open) return <StrikeDetail w={open} onBack={() => setOpen(null)} onChanged={() => { load(); onChanged(); }} />;
  if (!rows.length) return <AdmEmpty text="No worker has a strike or a cancellation in the last 90 days." />;
  return (
    <div className="table-wrap">
      <table className="rows">
        <thead><tr><th>Worker</th><th>Turns up</th><th>Strikes, 30 days</th><th>Strikes, 90 days</th><th>Status</th><th>Last</th><th /></tr></thead>
        <tbody>
          {rows.map((w) => (
            <tr key={w.worker_id} className="click" onClick={() => setOpen(w)}>
              <td><span className="row" style={{ gap: 12 }}>
                {w.photo_path ? <img className="u-pic" src={avatarUrl(w.photo_path)!} alt="" /> : <span className="u-pic none">{w.name.slice(0, 1).toUpperCase()}</span>}
                <span className="w5">{w.name}</span>
              </span></td>
              <td>{w.turns_up != null ? `${w.turns_up}%` : <span className="muted">New</span>}</td>
              <td className={w.strikes_30 >= lim.off ? "w5" : ""}>{w.strikes_30} of {lim.off}</td>
              <td>{w.strikes_90} of {lim.review}</td>
              <td>{w.needs_review ? <span className="badge r">Needs review</span> : w.offline_until ? <span className="badge y">Offline until {day(w.offline_until)}</span> : <span className="badge g">Active</span>}</td>
              <td className="light">{w.last_at ? day(w.last_at) : "—"}</td>
              <td style={{ width: 32 }}>{Icon.chevron("var(--faint)")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StrikeDetail({ w, onBack, onChanged }: { w: StrikeRow; onBack: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [drops, setDrops] = useState<DropRow[]>([]);
  const load = useCallback(() => { rpc<DropRow[]>("admin_worker_drops", { p_worker: w.worker_id }).then(setDrops).catch(() => {}); }, [w.worker_id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast(msg); load(); onChanged(); } catch (e) { toast((e as Error).message, "err"); } };
  return (
    <div className="u-page">
      <button className="u-back" onClick={onBack}>{Icon.back("var(--emerald)")} All strikes</button>
      <div className="u-head">
        {w.photo_path ? <img className="u-big" src={avatarUrl(w.photo_path)!} alt="" /> : <span className="u-big none">{w.name.slice(0, 1).toUpperCase()}</span>}
        <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
          <h2>{w.name}</h2>
          <span className="light muted">Turns up {w.turns_up != null ? `${w.turns_up}%` : "new"}, {nw(w.strikes_30, "strike")} in 30 days, {w.strikes_90} in 90 days</span>
          <span>{w.needs_review ? <span className="badge r">Needs review</span> : w.offline_until ? <span className="badge y">Offline until {day(w.offline_until)}</span> : <span className="badge g">Active</span>}</span>
        </div>
        <div className="row" style={{ gap: 8, alignSelf: "flex-start", flexWrap: "wrap" }}>
          {w.needs_review && <button className="btn primary" onClick={async () => { if (await ask("Clear this review? They can go online again straight away.")) act(() => rpc("admin_clear_review", { p_worker: w.worker_id }), "Cleared. They can go online again."); }}>Clear review</button>}
          {w.offline_until
            ? <button className="btn stone" onClick={() => act(() => rpc("admin_set_offline", { p_worker: w.worker_id, p_days: null }), "They can go online again")}>Let them back online</button>
            : <button className="btn stone" onClick={async () => { if (await ask("Take them offline for 7 days? They won't get any jobs until then.")) act(() => rpc("admin_set_offline", { p_worker: w.worker_id, p_days: 7 }), "Offline for 7 days"); }}>Take offline for 7 days</button>}
        </div>
      </div>
      <div className="table-wrap" style={{ marginTop: 20 }}>
        <table className="rows">
          <thead><tr><th>Date</th><th>Job</th><th>What happened</th><th>Fee</th><th>Strike</th><th /></tr></thead>
          <tbody>
            {drops.map((d) => (
              <tr key={d.id}>
                <td className="light">{dayTime(d.created_at)}</td>
                <td className="light">{d.job_title ?? "—"}</td>
                <td>{CANCEL_KIND[d.kind] ?? d.kind}{d.reason ? <span className="small muted light" style={{ display: "block" }}>{d.reason}</span> : null}</td>
                <td>{d.fee_cents ? money2(d.fee_cents) : <span className="muted">None</span>}</td>
                <td>{d.strike ? <span className="badge r">Strike</span> : <span className="muted">No</span>}</td>
                <td style={{ textAlign: "right" }}>
                  <button className="btn stone small" onClick={() => act(() => rpc("admin_strike_set", { p_id: d.id, p_strike: !d.strike }), d.strike ? "Strike removed" : "Strike added back")}>{d.strike ? "Remove strike" : "Add strike back"}</button>
                </td>
              </tr>
            ))}
            {drops.length === 0 && <tr><td colSpan={6} className="muted">Nothing yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ReviewRow { job_id: string; from_id: string; created_at: string; from_name: string; to_name: string; of_worker: boolean; recommend: boolean | null; scores: Record<string, number> | null; comment: string | null; job_title: string | null; revealed: boolean }
const SCORE_LABEL: Record<string, string> = { on_time: "On time", prepared: "Prepared", quality: "Quality", communication: "Comms", friendliness: "Friendly", description: "As described", paid: "Paid", respect: "Respect" };

// Every review, newest first. Remove one that breaks the rules.
function Reviews() {
  const toast = useToast();
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [side, setSide] = useState<"all" | "worker" | "customer">("all");
  const [pick, setPick] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const load = useCallback(() => { rpc<ReviewRow[]>("admin_reviews").then(setRows).catch((e) => { toast((e as Error).message, "err"); setRows((x) => x ?? []); }); }, [toast]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <Loading />;
  const SIDES: [typeof side, string][] = [["all", "All reviews"], ["worker", "Customers reviewing workers"], ["customer", "Workers reviewing customers"]];
  const shown = rows.filter((r) => side === "all" || (side === "worker") === r.of_worker);
  return (
    <>
      <div className="row" style={{ marginBottom: 12, justifyContent: "flex-end" }}>
        <button className="cp-select" style={{ height: 44, minWidth: 280 }} onClick={() => setPick(true)}>
          <span>{SIDES.find(([k]) => k === side)?.[1]}</span>{Icon.down("var(--muted)")}
        </button>
      </div>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Date</th><th>From</th><th>About</th><th>Recommend</th><th>Ratings</th><th>Comment</th><th>Shown</th><th /></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.job_id + r.from_id}>
                <td className="light" style={{ whiteSpace: "nowrap" }}>{day(r.created_at)}</td>
                <td><span className="stack" style={{ gap: 1 }}><span className="w5">{r.from_name}</span><span className="small muted light">{r.of_worker ? "Customer" : "Worker"}, {r.job_title ?? ""}</span></span></td>
                <td>{r.to_name}</td>
                <td>{r.recommend == null ? <span className="muted">—</span> : r.recommend ? <span className="badge g">Yes</span> : <span className="badge r">No</span>}</td>
                <td className="small">{r.scores ? Object.entries(r.scores).map(([k, v]) => (
                  <span key={k} style={{ display: "inline-block", marginRight: 10, whiteSpace: "nowrap" }}><span className="muted light">{SCORE_LABEL[k] ?? k}</span> <b style={{ color: v <= 2 ? "var(--danger)" : undefined }}>{v}</b></span>
                )) : <span className="muted">—</span>}</td>
                <td className="light" style={{ maxWidth: 260 }}>{r.comment || <span className="muted">—</span>}</td>
                <td>{r.revealed ? <span className="badge g">Shown</span> : <span className="badge">Waiting</span>}</td>
                <td style={{ textAlign: "right" }}><button className="btn stone small" disabled={removing === r.job_id + r.from_id} onClick={async () => {
                  if (removing || !(await ask(`Remove ${r.from_name}'s review of ${r.to_name}? It can't be brought back.`))) return;
                  setRemoving(r.job_id + r.from_id);
                  try { await rpc("admin_review_delete", { p_job: r.job_id, p_from: r.from_id }); toast("Review removed"); load(); } catch (e) { toast((e as Error).message, "err"); } finally { setRemoving(null); }
                }}>{removing === r.job_id + r.from_id ? "Removing…" : "Remove"}</button></td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={8} className="muted">No reviews yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {pick && <SearchPicker title="Show reviews" placeholder="Search" options={SIDES.map(([id, label]) => ({ id, label }))} value={[side]}
        onClose={() => setPick(false)} onChange={(v) => setSide(String(v[0]) as typeof side)} />}
    </>
  );
}

// ---------- Worker fees: what workers and businesses owe (Mahi Man's share of jobs, and Premium) to mark paid, and every business ----------
interface TradeSummary { orders_waiting: number; waiting_cents: number; premium: number; standard: number; paid_30_cents: number; trade_jobs_30: number; no_quote_jobs: number }
interface TradeOrder { id: number; created_at: string; worker_id: string; worker_name: string; business_name: string | null; email: string | null; kind: "plan" | "win" | "offer" | "lead"; launch?: boolean; billing: "month" | "year" | null; job: string | null; amount_cents: number; status: string; renewal: boolean; paid_at: string | null; note: string | null }
interface Tradie { worker_id: string; full_name: string; business_name: string | null; licences: string[]; plan: "standard" | "premium" | null; premium: boolean; billing: "month" | "year" | null; launch?: boolean; renews_at: string | null; quotes_30: number; won_30: number; owed_cents: number; paid_cents: number }
const TRADE_VIEWS: [string, string][] = [["requested", "To be paid"], ["tradies", "Businesses"], ["paid", "Paid"], ["all", "Everything"]];

function Tradies({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [view, setView] = useState("requested");
  const [pick, setPick] = useState(false);
  const [sum, setSum] = useState<TradeSummary | null>(null);
  const [orders, setOrders] = useState<TradeOrder[] | null>(null);
  const [tradies, setTradies] = useState<Tradie[] | null>(null);
  const load = useCallback(() => {
    rpc<TradeSummary>("admin_trade_summary").then(setSum).catch(() => {});
    if (view === "tradies") rpc<Tradie[]>("admin_tradies").then(setTradies).catch((e) => toast((e as Error).message, "err"));
    else rpc<TradeOrder[]>("admin_trade_orders", { p_status: view }).then(setOrders).catch((e) => toast((e as Error).message, "err"));
  }, [view, toast]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast(msg); load(); onChanged(); } catch (e) { toast((e as Error).message, "err"); } };
  const what = (o: TradeOrder) => o.kind === "lead" ? (o.note ?? "Leads") : o.kind === "offer" ? "Offer" : o.kind === "plan" ? `${o.billing === "year" ? "Premium, yearly" : "Premium, monthly"}${o.renewal ? ", renewal" : ""}` : `Mahi Man fee${o.job ? `: ${o.job}` : ""}`;
  const plan = (t: Tradie) => t.premium ? (t.billing === "year" ? "Premium, yearly" : "Premium, monthly") : "Pay per job";
  return (
    <>
      {sum && (
        <section className="cx-kfig auto">
          <Stat n={money2(sum.waiting_cents)} l={`${sum.orders_waiting} to be paid`} />
          <Stat n={sum.premium} l="On Premium" />
          <Stat n={money2(sum.paid_30_cents)} l="Paid, 30 days" />
          <Stat n={sum.trade_jobs_30} l="Licensed jobs posted, 30 days" />
        </section>
      )}
      <div className="row between" style={{ marginBottom: 12, alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
        <button className="cp-select" style={{ height: 44, minWidth: 280 }} onClick={() => setPick(true)}>
          <span>{TRADE_VIEWS.find(([k]) => k === view)?.[1]}</span>{Icon.down("var(--muted)")}
        </button>
      </div>
      {view === "tradies" ? (
        !tradies ? <Loading /> : !tradies.length ? <AdmEmpty text="No businesses yet. They show here once they finish a business profile or send in a licence." /> : (
          <div className="table-wrap"><table className="rows">
            <thead><tr><th>Business</th><th>Licences</th><th>Plan</th><th>Quotes, 30 days</th><th>Won</th><th>To pay</th><th>Paid in total</th></tr></thead>
            <tbody>{tradies.map((t) => (
              <tr key={t.worker_id}>
                <td><span className="w5">{t.business_name ?? t.full_name}</span>{t.business_name && <span className="small muted light" style={{ display: "block" }}>{t.full_name}</span>}</td>
                <td className="light">{t.licences.length ? t.licences.join(", ") : "Being checked"}</td>
                <td><span className={`badge ${t.premium ? "y" : t.plan ? "g" : ""}`}>{plan(t)}</span>{t.premium && t.renews_at && <span className="small muted light" style={{ display: "block" }}>Renews {day(t.renews_at)}</span>}
</td>
                <td>{t.quotes_30}</td>
                <td>{t.won_30}</td>
                <td className="w5">{t.owed_cents ? money2(t.owed_cents) : "—"}</td>
                <td>{money2(t.paid_cents)}</td>
              </tr>))}</tbody>
          </table></div>
        )
      ) : !orders ? <Loading /> : !orders.length ? <AdmEmpty text={view === "requested" ? "Nothing waiting to be paid." : "Nothing yet."} /> : (
        <div className="table-wrap"><table className="rows">
          <thead><tr><th>Date</th><th>Reference</th><th>Worker</th><th>For</th><th>Amount</th><th>Status</th><th /></tr></thead>
          <tbody>{orders.map((o) => (
            <tr key={o.id}>
              <td className="light" style={{ whiteSpace: "nowrap" }}>{day(o.created_at)}<span className="small muted" style={{ display: "block" }}>{new Date(o.created_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span></td>
              <td className="w5">TR-{o.id}</td>
              <td className="who"><span className="w5">{o.business_name ?? o.worker_name}</span><span className="small muted light" style={{ display: "block" }}>{o.email ?? ""}</span></td>
              <td className="for">{what(o)}</td>
              <td className="w5">{money2(o.amount_cents)}</td>
              <td>{o.status === "paid" ? <span className="badge g">Paid {o.paid_at ? day(o.paid_at) : ""}</span> : o.status === "cancelled" ? <span className="badge">Cancelled</span> : o.status === "claimed" ? <span className="badge y">They say paid</span> : <span className="badge y">To be paid</span>}</td>
              <td className="acts">
                {(o.status === "requested" || o.status === "claimed") && <>
                  <button className="btn stone small" onClick={async () => { if (await ask(`Cancel order TR-${o.id} for ${money2(o.amount_cents)}?`)) act(() => rpc("admin_trade_order_cancel", { p_id: o.id }), "Cancelled"); }}>Cancel</button>{" "}
                  <button className="btn primary small" onClick={async () => { if (await ask(`Mark ${money2(o.amount_cents)} as paid?${o.kind === "plan" ? " This switches Premium on." : ""}`)) act(() => rpc("admin_trade_order_paid", { p_id: o.id }), o.kind === "plan" ? "Paid. Premium is on." : "Paid"); }}>Mark paid</button>
                </>}
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
      {view === "requested" && orders && orders.length > 0 && <p className="light muted" style={{ marginTop: 14 }}>Workers and businesses see what they owe, your bank details and the reference in How you pay. Mark it paid when the money arrives. Premium starts as soon as it's marked paid.</p>}
      {pick && <SearchPicker title="Show" placeholder="Search" options={TRADE_VIEWS.map(([id, label]) => ({ id, label }))} value={[view]}
        onClose={() => setPick(false)} onChange={(v) => setView(String(v[0]))} />}
    </>
  );
}

// ---------- Partners: applications to approve, live offers, payments, and the monthly numbers ----------
interface PartnerRow {
  id: number; business_name: string; abn: string; abn_valid: boolean; contact_name: string; email: string; phone: string; business_type: string; website: string | null;
  plan: "partner" | "featured"; status: string; offer_title: string; offer_terms: string[]; offer_code: string | null; offer_until: string | null; audience: "customers" | "workers" | "both";
  category_ids: number[]; after_job_line: string | null; address: string | null; suburb_id: number | null; photo_path: string | null; paid_until: string | null; note: string | null;
  created_at: string; views_30: number; taps_30: number; uses_30: number; invoice_due_id: number | null; invoice_due_cents: number | null; showing: boolean;
}
interface PartnerInvoice { id: number; period_start: string; amount_cents: number; status: string; created_at: string; paid_at: string | null }
const PARTNER_VIEWS: [string, string][] = [["applied", "Applications"], ["live", "Live"], ["due", "Payment due"], ["stopped", "Stopped"], ["all", "All"]];
const fmtAbn = (a: string) => a.replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");

function Partners({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [view, setView] = useState("applied");
  const [pick, setPick] = useState(false);
  const [rows, setRows] = useState<PartnerRow[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(() => { rpc<PartnerRow[]>("admin_partners", { p_view: open ? "all" : view }).then(setRows).catch((e) => toast((e as Error).message, "err")); }, [view, open, toast]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast(msg); load(); onChanged(); } catch (e) { toast((e as Error).message, "err"); } };
  const row = open ? rows?.find((r) => r.id === open) : null;
  if (open && row) return <PartnerDetail p={row} onBack={() => setOpen(null)} onChanged={() => { load(); onChanged(); }} />;
  if (!rows) return <Loading />;
  const label = PARTNER_VIEWS.find(([k]) => k === view)?.[1] ?? "";
  return (
    <>
      <button className="cp-select" style={{ height: 44, minWidth: 280 }} onClick={() => setPick(true)}>
        <span>{label}{view === "applied" ? `, ${rows.length} waiting` : ""}</span>{Icon.down("var(--muted)")}
      </button>
      <div style={{ height: 18 }} />
      {!rows.length ? <AdmEmpty text={view === "applied" ? "No applications waiting." : "Nothing here yet."} /> : view === "applied" ? (
        <div className="table-wrap"><table className="rows"><thead><tr><th>Business</th><th>Contact</th><th>Offer</th><th>Plan</th><th>ABN</th><th>Sent</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="click" onClick={() => setOpen(r.id)}>
              <td><span className="w5">{r.business_name}</span><br /><span className="light muted">{r.business_type}</span></td>
              <td className="light">{r.contact_name}</td><td>{r.offer_title}</td>
              <td><span className={`badge ${r.plan === "featured" ? "g" : ""}`}>{r.plan === "featured" ? "Featured" : "Partner"}</span></td>
              <td>{r.abn_valid ? <span className="badge g">Valid</span> : <span className="badge r">Not valid</span>}</td>
              <td className="light">{dayTime(r.created_at)}</td>
              <td style={{ whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                <button className="btn stone small" onClick={async () => { if (await ask(`Decline ${r.business_name}?`)) act(() => rpc("admin_partner_decide", { p_id: r.id, p_approve: false }), "Declined"); }}>Decline</button>{" "}
                <button className="btn primary small" onClick={() => (r.suburb_id && r.offer_code && r.photo_path ? act(() => rpc("admin_partner_decide", { p_id: r.id, p_approve: true }), "Approved. Their first invoice is ready.") : (toast("Add their suburb, code and photo, then approve", "err"), setOpen(r.id)))}>Approve</button>
              </td>
            </tr>))}</tbody></table></div>
      ) : (
        <div className="table-wrap"><table className="rows"><thead><tr><th>Business</th><th>Plan</th><th>Offer</th><th>Views, 30 days</th><th>Taps</th><th>Used</th><th>Payment</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="click" onClick={() => setOpen(r.id)}>
              <td className="w5">{r.business_name}</td>
              <td><span className={`badge ${r.plan === "featured" ? "g" : ""}`}>{r.plan === "featured" ? "Featured" : "Partner"}</span></td>
              <td>{r.offer_title}</td>
              <td>{r.views_30}</td><td>{r.taps_30}</td><td className="w5">{r.uses_30}</td>
              <td>{r.status === "stopped" || r.status === "declined" ? <span className="badge">{r.status === "declined" ? "Declined" : "Stopped"}</span>
                : r.invoice_due_id ? <span className="badge y">{money2(r.invoice_due_cents ?? 0)} to pay{r.paid_until ? `, due ${day(r.paid_until)}` : ""}</span>
                : r.status === "applied" ? <span className="badge y">Application</span>
                : <span className="badge g">Paid to {r.paid_until ? day(r.paid_until) : "—"}</span>}</td>
              <td style={{ width: 32 }}>{Icon.chevron("var(--faint)")}</td>
            </tr>))}</tbody></table></div>
      )}
      <p className="light muted" style={{ marginTop: 14 }}>{view === "applied" ? "Approving adds their first month's invoice to send them. Their offer goes live when it's marked paid." : "Used means they called, got directions or copied the code. Open a partner to copy their monthly numbers."}</p>
      {pick && <SearchPicker title="Show" placeholder="Search" options={PARTNER_VIEWS.map(([id, l]) => ({ id, label: l }))} value={[view]}
        onClose={() => setPick(false)} onChange={(v) => setView(String(v[0]))} />}
    </>
  );
}

function PartnerDetail({ p, onBack, onChanged }: { p: PartnerRow; onBack: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ ...p, terms: p.offer_terms.join("\n") });
  useEffect(() => { setF({ ...p, terms: p.offer_terms.join("\n") }); }, [p]);
  const [cats, setCats] = useState<Category[]>([]);
  const [subs, setSubs] = useState<{ id: number; name: string; area: string }[]>([]);
  const [inv, setInv] = useState<PartnerInvoice[]>([]);
  const [pick, setPick] = useState<null | "plan" | "cats" | "suburb">(null);
  const [busy, setBusy] = useState(false);
  const loadInv = useCallback(() => { rpc<PartnerInvoice[]>("admin_partner_invoices", { p_id: p.id }).then(setInv).catch(() => {}); }, [p.id]);
  useEffect(() => {
    sb.from("categories").select("*").order("sort").then(({ data }) => setCats((data ?? []) as Category[]));
    // All 17,000+ suburbs: the server sends at most 1,000 rows at a time, so it's read in pages (Cairns City was past the first 1,000).
    Promise.all(Array.from({ length: 20 }, (_, i) => sb.from("suburbs").select("id,name,areas(name)").order("id").range(i * 1000, i * 1000 + 999)))
      .then((rs) => setSubs(rs.flatMap((r) => (r.data ?? []) as unknown as { id: number; name: string; areas: { name: string } | null }[])
        .map((x) => ({ id: x.id, name: x.name, area: x.areas?.name ?? "" })).sort((x, y) => x.name.localeCompare(y.name))));
    loadInv();
  }, [loadInv]);
  const dirty = JSON.stringify({ ...p, terms: p.offer_terms.join("\n") }) !== JSON.stringify(f);
  const act = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); try { await fn(); toast(msg); loadInv(); onChanged(); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); } };
  const save = () => act(() => rpc("admin_partner_save", { p_id: p.id, p: {
    business_name: f.business_name, offer_title: f.offer_title, offer_terms: f.terms.split("\n").map((x) => x.trim()).filter(Boolean), offer_code: f.offer_code ?? "",
    offer_until: f.offer_until ?? "", audience: f.audience, plan: f.plan, category_ids: f.category_ids, after_job_line: f.after_job_line ?? "", address: f.address ?? "",
    suburb_id: f.suburb_id ?? "", photo_path: f.photo_path ?? "", phone: f.phone, website: f.website ?? "" } }), "Saved");
  const report = () => {
    const t = `${p.business_name}, last 30 days on Mahi Man\nOffer: ${p.offer_title}\nSeen by ${p.views_30} people\nOpened by ${p.taps_30}\nUsed by ${p.uses_30} (called you, got directions or copied your code)`;
    navigator.clipboard?.writeText(t).then(() => toast("Copied. Paste it in an email."), () => toast(t));
  };
  const In = ({ k, label, ph, wide }: { k: "business_name" | "offer_title" | "offer_code" | "after_job_line" | "address" | "phone" | "website"; label: string; ph?: string; wide?: boolean }) => (
    <label className="field" style={wide ? { gridColumn: "1 / -1" } : undefined}><span className="k">{label}</span>
      <input value={(f[k] as string | null) ?? ""} placeholder={ph} onChange={(e) => setF({ ...f, [k]: k === "offer_code" ? e.target.value.toUpperCase() : e.target.value })} /></label>
  );
  const Sel = ({ label, value, on }: { label: string; value: string; on: () => void }) => (
    <button className="field sel" onClick={on}><span className="k">{label}</span><span className={value ? "v w4" : "v ph"}>{value || "Pick"}</span></button>
  );
  const sub = subs.find((x) => x.id === f.suburb_id);
  return (
    <div className="u-page">
      <button className="u-back" onClick={onBack}>{Icon.back("var(--emerald)")} All partners</button>
      <div className="u-head">
        <label style={{ cursor: "pointer" }}>
          {brandUrl(f.photo_path) ? <img src={brandUrl(f.photo_path)!} alt="" style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 4, display: "block" }} />
            : <span className="small em w5" style={{ display: "flex", width: 120, height: 90, borderRadius: 12, background: "var(--ground)", alignItems: "center", justifyContent: "center" }}>Add photo</span>}
          <input type="file" accept="image/*" hidden onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; try { const path = await uploadBrand(file, `partner-${p.id}`); setF((x) => ({ ...x, photo_path: path })); } catch (er) { toast((er as Error).message, "err"); } }} />
        </label>
        <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
          <h2>{p.business_name}</h2>
          <span className="light muted">{p.contact_name}, {p.email}, {p.phone}</span>
          <span className="light muted">ABN {fmtAbn(p.abn)} {p.abn_valid ? "" : "(not valid)"}, {p.business_type}{p.website ? `, ${p.website}` : ""}</span>
        </div>
        <div className="row" style={{ gap: 8, alignSelf: "flex-start", flexWrap: "wrap" }}>
          {p.status === "applied" && <>
            <button className="btn stone" disabled={busy || dirty} onClick={async () => { if (await ask(`Decline ${p.business_name}?`)) act(() => rpc("admin_partner_decide", { p_id: p.id, p_approve: false }), "Declined"); }}>Decline</button>
            <button className="btn primary" disabled={busy || dirty} onClick={() => act(() => rpc("admin_partner_decide", { p_id: p.id, p_approve: true }), "Approved. Their first invoice is ready.")}>Approve</button>
          </>}
          {(p.status === "live" || p.status === "approved") && <button className="btn stone" disabled={busy} onClick={async () => { if (await ask(`Stop ${p.business_name}'s offer? It comes down straight away.`)) act(() => rpc("admin_partner_stop", { p_id: p.id }), "Stopped. The offer is down."); }}>Stop</button>}
          {p.status === "stopped" && <button className="btn stone" disabled={busy} onClick={() => act(() => rpc("admin_partner_restart", { p_id: p.id }), "Restarted. A new invoice is ready.")}>Restart</button>}
          {p.status === "live" && <button className="btn stone" onClick={report}>Copy monthly numbers</button>}
        </div>
      </div>
      {p.status !== "applied" && (
        <section className="cx-kfig auto" style={{ marginBottom: 0 }}>
          <Stat n={p.showing ? "Showing" : "Not showing"} l={p.paid_until ? `Paid to ${day(p.paid_until)}` : "Not paid yet"} />
          <Stat n={p.views_30} l="Seen, 30 days" /><Stat n={p.taps_30} l="Opened, 30 days" /><Stat n={p.uses_30} l="Used, 30 days" />
        </section>
      )}
      <section className="set-group" style={{ borderBottom: 0 }}>
        <div className="set-about"><h3 className="sh">The offer</h3><p>What people see in the app. The code is only shown once someone opens the offer.</p></div>
        <div className="set-card" style={{ padding: 18, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
          {In({ k: "offer_title", label: "Offer", wide: true })}
          {In({ k: "offer_code", label: "Code", ph: "MAHI10" })}
          <label className="field"><span className="k">Until</span><input type="date" value={f.offer_until ?? ""} onChange={(e) => setF({ ...f, offer_until: e.target.value || null })} /></label>
          <label className="field" style={{ gridColumn: "1 / -1", minHeight: 96, justifyContent: "flex-start" }}><span className="k">Terms, one per line</span>
            <textarea value={f.terms} rows={3} placeholder={"Any skip bin, any size, delivered in Cairns.\nOne use per customer."} onChange={(e) => setF({ ...f, terms: e.target.value })} /></label>
          <Sel label="Plan" value={f.plan === "featured" ? "Featured" : "Partner"} on={() => setPick("plan")} />
          <Sel label="Show after these jobs" value={cats.filter((c) => f.category_ids.includes(c.id)).map((c) => c.name).join(", ")} on={() => setPick("cats")} />
          {In({ k: "after_job_line", label: "Line before the offer, after a job", ph: "More to clear?" })}
          {In({ k: "address", label: "Street address", ph: "14 Grafton St" })}
          <Sel label="Suburb" value={sub ? `${sub.name}${sub.area ? `, ${sub.area}` : ""}` : ""} on={() => setPick("suburb")} />
          {In({ k: "phone", label: "Phone, for Call them" })}
          {In({ k: "website", label: "Website", ph: "Optional" })}
        </div>
      </section>
      {dirty && (
        <div className="set-bar">
          <span>Unsaved changes</span>
          <span className="row" style={{ gap: 10 }}><button className="btn stone" onClick={() => setF({ ...p, terms: p.offer_terms.join("\n") })}>Discard</button><button className="btn primary" disabled={busy} onClick={save}>Save</button></span>
        </div>
      )}
      <h2 className="adm-sub sh" style={{ margin: "8px 0 0" }}>Invoices</h2>
      <div className="table-wrap">
        <table className="rows">
          <thead><tr><th>Raised</th><th>For the month from</th><th>Amount</th><th>Status</th><th /></tr></thead>
          <tbody>
            {inv.map((i) => (
              <tr key={i.id}>
                <td className="light">{dayTime(i.created_at)}</td><td>{day(i.period_start)}</td><td className="w5">{money2(i.amount_cents)}</td>
                <td>{i.status === "paid" ? <span className="badge g">Paid {i.paid_at ? day(i.paid_at) : ""}</span> : i.status === "cancelled" ? <span className="badge">Cancelled</span> : <span className="badge y">To be paid</span>}</td>
                <td style={{ textAlign: "right" }}>{i.status === "requested" && <button className="btn primary small" disabled={busy} onClick={async () => { if (await ask(`Mark ${money2(i.amount_cents)} as paid? This puts their offer live.`)) act(() => rpc("admin_partner_paid", { p_invoice: i.id }), "Paid. The offer is live."); }}>Mark paid</button>}</td>
              </tr>
            ))}
            {inv.length === 0 && <tr><td colSpan={5} className="muted">{p.status === "applied" ? "No invoices yet. Approving raises the first one." : "No invoices. Nothing has been charged."}</td></tr>}
          </tbody>
        </table>
      </div>
      {pick === "plan" && <SearchPicker title="Plan" value={[f.plan]} options={[{ id: "partner", label: "Partner" }, { id: "featured", label: "Featured" }]} onClose={() => setPick(null)} onChange={(v) => setF({ ...f, plan: String(v[0]) as PartnerRow["plan"] })} />}
      {pick === "cats" && <SearchPicker title="Show after these jobs" multi placeholder="Search" value={f.category_ids} options={cats.map((c) => ({ id: c.id, label: c.name }))} onClose={() => setPick(null)} onChange={(v) => setF({ ...f, category_ids: v.map(Number) })} />}
      {pick === "suburb" && <SearchPicker title="Suburb" placeholder="Search suburbs" value={f.suburb_id ? [f.suburb_id] : []} options={subs.map((x) => ({ id: x.id, label: x.name, hint: x.area }))} onClose={() => setPick(null)} onChange={(v) => setF({ ...f, suburb_id: Number(v[0]) })} />}
    </div>
  );
}

// Every invoice in one place: customer booking fees, customer bank top-ups, worker fees, Premium and partner months.
// Match the reference on the bank statement, then mark it paid. "They say paid" means the customer confirmed they've paid.
interface MoneyRow { kind: "invoice" | "topup" | "gift" | "plus" | "business" | "tradie" | "tradetopup" | "partner"; id: number; ref: string; who: string; what: string; item: string; amount: number; due: string; state: "due" | "late" | "claimed" | "paid"; paused: boolean; created: string; paid_at: string | null;
  proof?: string | null; paid_on?: string | null; paid_part?: string | null; paid_from?: string | null; claimed_at?: string | null;
  receipt_sent_at?: string | null; receipt_sent_to?: string | null }
interface MoneyData { rows: MoneyRow[]; due_week: number; due_week_n: number; late: number; late_n: number; paid_month: number; paid_month_n: number }
const MONEY_VIEWS: [string, string][] = [["open", "To check and due"], ["late", "Overdue"], ["topups", "Gift cards, Plus and Business"], ["paid", "Paid"], ["all", "Everything"]];
function MoneyInvoices({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [view, setView] = useState("open");
  const [d, setD] = useState<MoneyData | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => rpc<MoneyData>("admin_money", { p_view: view }).then(setD).catch((e) => toast(plain(e.message), "err")), [view, toast]);
  useEffect(() => { load(); }, [load]);
  const paid = async (r: MoneyRow) => {
    // Marking money paid switches things on and sends a receipt, so it is confirmed first, with the amount and who it's from.
    if (!(await ask(`Mark ${r.ref} paid? ${money2(r.amount)} from ${r.who}. This switches on what they paid for and emails their receipt.`))) return;
    setBusy(`${r.kind}${r.id}`);
    try {
      if (r.kind === "invoice") await rpc("admin_invoice_set", { p_id: r.id, p_status: "paid" });
      else if (r.kind === "topup") await rpc("admin_topup_paid", { p_id: r.id });
      else if (r.kind === "tradetopup") await rpc("admin_trade_topup_paid", { p_id: r.id });
      else if (r.kind === "gift") await rpc("admin_gift_paid", { p_id: r.id });
      else if (r.kind === "plus") await rpc("admin_plus_paid", { p_id: r.id });
      else if (r.kind === "business") await rpc("admin_business_paid", { p_id: r.id });
      else if (r.kind === "tradie") await rpc("admin_trade_order_paid", { p_id: r.id, p_note: `Bank transfer ${r.ref}` });
      else await rpc("admin_partner_paid", { p_invoice: r.id });
      toast(`${r.ref} marked paid`); load(); onChanged();
      rpc<MoneyData>("admin_money", { p_view: "all" }).then((a) => { const now = a.rows.find((x) => x.kind === r.kind && x.id === r.id); if (now) setOpen(now); }).catch(() => {});
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(null); }
  };
  // The customer's transfer receipt shows right on the row, so it can be checked against the bank without opening anything.
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [big, setBig] = useState<MoneyRow | null>(null);
  const [open, setOpen] = useState<MoneyRow | null>(null);
  const KIND: Record<MoneyRow["kind"], string> = { invoice: "Invoice", topup: "Top-up", gift: "Gift card", plus: "Plus", business: "Business", tradie: "Worker fee", tradetopup: "Tradie credit", partner: "Partner" };
  const dayTime = (iso: string) => `${day(iso)}, ${new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" }).toLowerCase()}`;
  useEffect(() => {
    const paths = (d?.rows ?? []).map((r) => r.proof).filter((x): x is string => !!x);
    if (!paths.length) return;
    sb.storage.from("receipts").createSignedUrls(paths, 3600).then(({ data }) => {
      setUrls(Object.fromEntries((data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path as string, x.signedUrl as string])));
    });
  }, [d]);
  const isPdf = (p?: string | null) => !!p && /\.pdf$/i.test(p);
  const PART: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };
  const sent = (r: MoneyRow) => r.paid_on ? `${day(r.paid_on + "T12:00:00+10:00")}${r.paid_part ? `, ${PART[r.paid_part] ?? r.paid_part}` : ""}` : "";
  const notReceived = async (r: MoneyRow) => {
    setBusy(`${r.kind}${r.id}`);
    try { await rpc(r.kind === "business" ? "admin_business_not_received" : "admin_plus_not_received", { p_id: r.id }); toast(`${r.ref}: ${r.kind === "business" ? "Business" : "Plus"} switched off`); setOpen(null); load(); onChanged(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(null); }
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "Australia/Brisbane" }).replace(",", "");
  const month = new Date().toLocaleDateString("en-AU", { month: "long", timeZone: "Australia/Brisbane" });
  const badge = (r: MoneyRow) => r.state === "paid" ? <span className="badge g">Paid</span> : r.state === "late" ? <span className="badge r">{r.paused ? "Overdue, booking paused" : "Overdue"}</span>
    : r.state === "claimed" ? <span className="badge y">They say paid</span> : <span className="badge">Due</span>;
  if (!d) return <Loading />;
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  return (
    <>
      <div className="iv-stats">
        <div><span className="t14 light muted">Due this week</span><b>{money2(d.due_week)}</b><span className="t14 light muted">{n(d.due_week_n, "invoice")}</span></div>
        <div><span className="t14 light muted">Overdue</span><b style={d.late ? { color: "var(--danger)" } : undefined}>{money2(d.late)}</b><span className="t14 light muted">{n(d.late_n, "invoice")}</span></div>
        <div><span className="t14 light muted">Paid in {month}</span><b>{money2(d.paid_month)}</b><span className="t14 light muted">{n(d.paid_month_n, "payment")}</span></div>
      </div>
      <button className="cp-select" style={{ height: 44, minWidth: 280, marginBottom: 14 }} onClick={() => setPick(true)}>
        <span>{MONEY_VIEWS.find(([k]) => k === view)?.[1]}</span>{Icon.chevron("var(--muted)")}</button>
      {d.rows.length === 0 ? <p className="light muted">Nothing here.</p> : (
        <div className="mn-list">{d.rows.map((r) => (
          <button key={`${r.kind}${r.id}`} className="mn-row" onClick={() => setOpen(r)}>
            <span className="mn-thumb">{r.proof && !isPdf(r.proof) && urls[r.proof] ? <img src={urls[r.proof]} alt="" /> : Icon.doc("var(--emerald)", 24)}</span>
            <span className="mn-mid"><b>{r.ref}</b><small>{r.who}, {KIND[r.kind]}</small>
              <small>{r.state === "claimed" && r.paid_on ? `Sent ${day(r.paid_on + "T12:00:00+10:00")}` : r.state === "paid" && r.paid_at ? `Paid ${day(r.paid_at)}` : `Due ${day(r.due)}`}</small></span>
            <span className="mn-end"><b>{money2(r.amount)}</b>{badge(r)}</span>
          </button>
        ))}</div>
      )}
      {open && (
        <div className="mn-detail">
          <div className="mn-top">
            <button className="cx-back" onClick={() => setOpen(null)} aria-label="Back">{Icon.back("var(--ink)")}</button>
            <span><b>{open.who}</b><small>{KIND[open.kind]}</small></span>
          </div>
          <div className="mn-body">
            <div className="mn-amt"><b>{money2(open.amount)}</b>{badge(open)}</div>
            {open.state === "paid" && (
              <div className="mn-sent">{Icon.tick("var(--emerald)", 22)}
                <span><b>{open.receipt_sent_at ? "Receipt sent" : "Paid"}</b>
                  <small>{open.receipt_sent_at ? `To ${open.receipt_sent_to}, ${dayTime(open.receipt_sent_at)}` : "Done"}{["topup", "plus", "gift", "invoice"].includes(open.kind) ? ". They got a Payment received alert." : ""}</small></span></div>
            )}
            <dl className="mn-dl">
              <dt>Reference</dt><dd>{open.ref}</dd>
              {open.paid_on && <><dt>Sent</dt><dd>{sent(open)}</dd></>}
              {open.paid_from && <><dt>Paid from</dt><dd>{open.paid_from}</dd></>}
              {open.item && <><dt>For</dt><dd>{open.item}</dd></>}
              {open.claimed_at && <><dt>They confirmed</dt><dd>{dayTime(open.claimed_at)}</dd></>}
              {open.state === "paid" && open.paid_at ? <><dt>Marked paid</dt><dd>{dayTime(open.paid_at)}</dd></> : <><dt>Due</dt><dd>{day(open.due)}</dd></>}
            </dl>
            {open.proof && (isPdf(open.proof)
              ? <button className="btn stone" onClick={() => urls[open.proof!] && window.open(urls[open.proof!], "_blank")}>{Icon.doc("currentColor", 20)}Open their PDF receipt</button>
              : <button className="mn-shot" onClick={() => setBig(open)} aria-label="Their transfer receipt, full screen">{urls[open.proof] ? <img src={urls[open.proof]} alt={`Their transfer receipt for ${open.ref}`} /> : <span />}</button>)}
          </div>
          {open.state !== "paid" && (
            <div className={`mn-foot ps-btns${(open.kind === "plus" || open.kind === "business") && open.state === "claimed" ? "" : " one"}`}>
              {(open.kind === "plus" || open.kind === "business") && open.state === "claimed" && <button className="btn stone" disabled={!!busy} onClick={() => notReceived(open)}>{Icon.x("currentColor")}Not received</button>}
              <button className="btn primary" disabled={!!busy} onClick={() => paid(open)}>{Icon.tick("currentColor", 20)}Mark paid</button>
            </div>
          )}
        </div>
      )}
      {big?.proof && urls[big.proof] && (
        <div className="mn-big">
          <div className="mn-big-top"><span><b>{big.ref}</b><small>{money2(big.amount)}{big.paid_on ? `, ${sent(big)}` : ""}{big.paid_from ? `, ${big.paid_from}` : ""}</small></span>
            <button className="btn stone small" onClick={() => setBig(null)}>{Icon.x("currentColor")}Close</button></div>
          <img src={urls[big.proof]} alt={`Receipt for ${big.ref}`} />
        </div>
      )}
      {pick && <SearchPicker title="Show" placeholder="Search" options={MONEY_VIEWS.map(([id, label]) => ({ id, label }))} value={[view]} onClose={() => setPick(false)} onChange={(v) => setView(String(v[0]))} />}
    </>
  );
}

// Gift cards: what's sold, what's waiting to be used, and the workers Mahi Man pays for gift-card jobs every Friday.
interface PayoutRow { id: number; worker: string; pay_to: string; job: string; amount: number; status: "held" | "due" | "paid"; due_on: string | null; paid_at: string | null }
interface GiftsData { sold_month: number; sold_month_n: number; unused: number; unused_n: number; due: number; due_n: number; payouts: PayoutRow[] }
function GiftCardsAdmin({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<GiftsData | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = useCallback(() => rpc<GiftsData>("admin_gifts").then(setD).catch((e) => toast(plain(e.message), "err")), [toast]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Loading />;
  const month = new Date().toLocaleDateString("en-AU", { month: "long", timeZone: "Australia/Brisbane" });
  const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T02:00:00Z` : iso).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "short", timeZone: "Australia/Brisbane" }).replace(",", "");
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const paid = async (r: PayoutRow) => {
    if (!(await ask(`Mark ${r.worker}'s payout as paid? Only do this once the money has left your account.`))) return;
    setBusy(r.id);
    try { await rpc("admin_payout_paid", { p_id: r.id }); toast(`${r.worker} marked paid`); load(); onChanged(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(null); }
  };
  return (
    <>
      <div className="iv-stats">
        <div><span className="t14 light muted">Sold in {month}</span><b>{money2(d.sold_month)}</b><span className="t14 light muted">{n(d.sold_month_n, "gift card")}</span></div>
        <div><span className="t14 light muted">Waiting to be used</span><b>{money2(d.unused)}</b><span className="t14 light muted">{n(d.unused_n, "gift card")}</span></div>
        <div><span className="t14 light muted">Pay workers this week</span><b>{money2(d.due)}</b><span className="t14 light muted">{n(d.due_n, "worker")}</span></div>
      </div>
      <h2 className="adm-sub" style={{ margin: "8px 0 12px" }}>Pay workers</h2>
      {d.payouts.length === 0 ? <AdmEmpty text="No gift-card jobs to pay." /> : (
        <div className="table-wrap"><table className="rows"><thead><tr><th>Worker</th><th>Pay to</th><th>Job</th><th>Amount</th><th>Status</th><th /></tr></thead>
          <tbody>{d.payouts.map((r) => (
            <tr key={r.id}><td className="w5">{r.worker}</td><td className="light">{r.pay_to}</td><td className="light">{r.job}</td><td className="w5">{money2(r.amount)}</td>
              <td>{r.status === "paid" ? <span className="badge g">Paid</span> : r.status === "due" ? <span className="badge y">Due {r.due_on ? day(r.due_on).split(" ")[0] : ""}</span> : <span className="badge">Waiting for the customer</span>}</td>
              <td style={{ textAlign: "right" }}>{r.status === "due" && <button className="btn primary small" disabled={busy === r.id} onClick={() => paid(r)}>Mark paid</button>}</td></tr>
          ))}</tbody></table></div>
      )}
      <p className="light muted" style={{ marginTop: 14 }}>Gift-card jobs are paid to the worker every Friday, once the customer says it's done (or 2 days after). Pay each one by bank transfer, then mark it paid and the worker is told.</p>
    </>
  );
}

// ---------- Staff ----------
// Who can sign in to this admin and what each one can do. Owner only.
type StaffRole = "owner" | "admin" | "support" | "finance";
type StaffArea = "all" | "people" | "checks" | "money" | "setup" | "settings" | "staff" | "broadcast";
const TAB_AREA: Record<Tab, StaffArea> = {
  overview: "all", ids: "checks", licences: "checks", top: "checks", media: "checks", reports: "people", problems: "people", jobs: "people", people: "people", launch: "people",
  cancels: "people", strikes: "people", reviews: "people", money: "money", gifts: "money", ato: "money", partners: "money", tradies: "money",
  areas: "setup", types: "setup", skills: "setup", prices: "setup", settings: "settings", staff: "staff", broadcast: "broadcast",
};
function roleCan(r: StaffRole, a: StaffArea | "paydetails") {
  if (a === "all" || r === "owner") return true;
  if (r === "admin") return a !== "staff" && a !== "paydetails";
  if (r === "support") return a === "people" || a === "checks";
  return a === "money";
}
const ROLE_INFO: Record<StaffRole, { name: string; text: string }> = {
  owner: { name: "Owner", text: "Everything, including staff, settings and payment details" },
  admin: { name: "Admin", text: "Runs the platform day to day. Everything except staff and payment details" },
  support: { name: "Support", text: "Checks people and sorts out problems. No money or settings" },
  finance: { name: "Finance", text: "Invoices, payouts and plans. No ID photos" },
};
const ROLES = Object.keys(ROLE_INFO) as StaffRole[];
const ROLE_PAGES: [string, StaffArea | "paydetails"][] = [
  ["Overview", "all"], ["ID and licence checks", "checks"], ["Reports and disputes", "people"], ["Users and jobs", "people"], ["Broadcast", "broadcast"],
  ["Cancellations, strikes, reviews", "people"], ["Invoices and gift cards", "money"], ["Workers to pay", "money"], ["Worker fees and partners", "money"],
  ["Areas, job types, skills", "setup"], ["Settings", "settings"], ["Payment details", "paydetails"], ["Staff", "staff"],
];
type StaffRow = { email: string; role: StaffRole; added_at: string; last_seen_at: string | null; name: string | null; photo_path: string | null; me: boolean };
const RoleTick = ({ on }: { on: boolean }) => (on ? Icon.tick("var(--emerald)", 20) : <span className="sf-no">—</span>);
function seenText(r: StaffRow) {
  if (!r.last_seen_at) return "Invited, not signed in yet";
  const m = (Date.now() - new Date(r.last_seen_at).getTime()) / 60000;
  if (r.me || m < 10) return "Active now";
  if (m < 60) return `Active ${Math.round(m)} min ago`;
  if (m < 24 * 60) return `Active ${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? "Active yesterday" : `Active ${d} days ago`;
}
function roleOptions(onRemove?: () => void) {
  const o: { id: string; label: string; hint?: string; action?: () => void }[] = ROLES.map((r) => ({ id: r, label: ROLE_INFO[r].name, hint: ROLE_INFO[r].text }));
  if (onRemove) o.push({ id: "remove", label: "Remove from staff", hint: "They can't sign in to the admin any more", action: onRemove });
  return o;
}

function Staff() {
  const toast = useToast();
  const [rows, setRows] = useState<StaffRow[] | null>(null);
  const [pick, setPick] = useState<StaffRow | null>(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => { rpc<StaffRow[]>("admin_staff").then(setRows).catch((e) => toast((e as Error).message, "err")); }, [toast]);
  useEffect(() => { load(); }, [load]);
  const setRole = async (email: string, role: string, msg: string) => {
    try { await rpc("admin_staff_set", { p_email: email, p_role: role }); toast(msg); load(); } catch (e) { toast((e as Error).message, "err"); }
  };
  if (!rows) return <Loading />;
  if (adding) return <AddStaff onBack={() => setAdding(false)} onDone={(e) => { setAdding(false); load(); toast(`Invite sent to ${e}`); }} />;
  return (
    <div className="sf">
      <div className="sf-top"><div><h1>Staff</h1><p>People who can sign in to this admin, and what each one can do.</p></div>
        <button className="btn primary" onClick={() => setAdding(true)}>Add staff</button></div>
      <section className="sf-sec">
        {rows.map((r) => (
          <div key={r.email} className="sf-row">
            {r.photo_path ? <img className="sf-ph" src={avatarUrl(r.photo_path)!} alt="" /> : <span className="sf-ph none">{(r.name || r.email).slice(0, 1).toUpperCase()}</span>}
            <span className="sf-who"><b>{r.name || r.email.split("@")[0]}</b><small>{r.email}</small></span>
            <span className={`sf-seen${r.last_seen_at ? "" : " inv"}`}>{seenText(r)}</span>
            {r.me ? <span className="sf-owner">{ROLE_INFO[r.role].name}</span>
              : <button className="sf-role" onClick={() => setPick(r)}>{ROLE_INFO[r.role].name}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M6 9l6 6 6-6" /></svg></button>}
          </div>
        ))}
      </section>
      <section className="sf-sec">
        <h2 className="sh">What each role can do</h2>
        <div className="sf-matrix">
          <div className="sf-mh"><span />{ROLES.map((r) => <b key={r}>{ROLE_INFO[r].name}</b>)}</div>
          {ROLE_PAGES.map(([p, a]) => <div key={p} className="sf-mr"><span>{p}</span>{ROLES.map((r) => <i key={r}><RoleTick on={roleCan(r, a)} /></i>)}</div>)}
        </div>
      </section>
      {pick && <SearchPicker title={`${pick.name || pick.email}'s role`} options={roleOptions(async () => {
          const who = pick; setPick(null);
          if (!(await ask(`Remove ${who.name || who.email} from staff? They won't be able to sign in to the admin.`))) return;
          try { await rpc("admin_staff_remove", { p_email: who.email }); toast("Removed from staff"); load(); } catch (e) { toast((e as Error).message, "err"); }
        })} value={[pick.role]} onClose={() => setPick(null)}
        onChange={(v) => { const r = String(v[0]); if (r !== pick.role) setRole(pick.email, r, `${pick.name || pick.email} is now ${ROLE_INFO[r as StaffRole].name}`); }} />}
    </div>
  );
}

function AddStaff({ onBack, onDone }: { onBack: () => void; onDone: (email: string) => void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("support");
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return toast("Check the email address", "err");
    setBusy(true);
    try { await rpc("admin_staff_set", { p_email: e, p_role: role }); onDone(e); } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="sf">
      <div className="sf-add-top"><button className="sf-x" aria-label="Back" onClick={onBack}>{Icon.back("var(--ink)")}</button><h1>Add staff</h1></div>
      <div className="sf-grid">
        <div className="sf-form">
          <label className="field"><span>Their email</span><input type="email" inputMode="email" autoCapitalize="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
          <p className="sf-hint">They sign in to admin.mahiman.app with this email. They don't need the app or an account yet.</p>
          <div className="field"><span>Role</span>
            <button className="sf-pick" onClick={() => setPicking(true)}><span><b>{ROLE_INFO[role].name}</b><small>{ROLE_INFO[role].text}</small></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6" /></svg></button>
          </div>
          <button className="btn primary sf-send" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send invite"}</button>
        </div>
        <div className="sf-can">
          <h2>{ROLE_INFO[role].name} can</h2>
          {ROLE_PAGES.map(([p, a]) => <div key={p} className={roleCan(role, a) ? "on" : "off"}><RoleTick on={roleCan(role, a)} /><span>{p}</span></div>)}
        </div>
      </div>
      {picking && <SearchPicker title="Role" options={roleOptions()} value={[role]} onClose={() => setPicking(false)} onChange={(v) => setRole(String(v[0]) as StaffRole)} />}
    </div>
  );
}

// ATO report (Sharing Economy Reporting Regime): every worker and tradie paid for jobs in a half-year, with the details the ATO asks for.
type AtoRow = { id: string; name: string; full_name: string; business_name: string | null; birth_date: string | null; street: string | null; suburb: string | null; state: string | null; postcode: string | null;
  email: string | null; phone: string | null; abn: string | null; abn_name: string | null; bsb: string | null; account: string | null; payid: string | null; tradie: boolean;
  jobs: number; earned: number; fees: number; first_job: string; last_job: string; missing: string[]; reminded_at: string | null };
type AtoData = { from: string; to: string; due: string; rows: AtoRow[] };
const atoHalves = () => {
  const out: { id: string; label: string; y: number; h: number }[] = [];
  const now = new Date(); let y = 2026, h = 2;
  const nowKey = now.getFullYear() * 2 + (now.getMonth() < 6 ? 1 : 2);
  while (y * 2 + h <= nowKey) {
    out.unshift({ id: `${y}-${h}`, y, h, label: h === 2 ? `1 Jul to 31 Dec ${y}, due 31 Jan ${y + 1}` : `1 Jan to 30 Jun ${y}, due 31 Jul ${y}` });
    if (h === 2) { y++; h = 1; } else h = 2;
  }
  return out;
};
const atoDay = (d: string) => new Date(d + "T12:00:00+10:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" });
const atoAddr = (r: AtoRow) => r.street && r.suburb ? `${r.street}, ${r.suburb}${r.state ? ` ${r.state}` : ""}${r.postcode ? ` ${r.postcode}` : ""}` : null;
const atoBank = (r: AtoRow) => r.bsb ? `BSB ${r.bsb.replace(/^(\d{3})(\d{3})$/, "$1-$2")}, ${r.account ?? ""}` : r.payid ? `PayID ${r.payid}` : null;
function AtoReport() {
  const toast = useToast();
  const halves = atoHalves();
  const [half, setHalf] = useState(halves[0]?.id ?? "2026-2");
  const [pick, setPick] = useState(false);
  const [open, setOpen] = useState<AtoRow | null>(null);
  const [d, setD] = useState<AtoData | null>(null);
  useEffect(() => {
    const [y, h] = half.split("-").map(Number);
    setD(null);
    rpc<AtoData>("admin_ato_report", { p_year: y, p_half: h }).then(setD).catch((e) => toast((e as Error).message, "err"));
  }, [half, toast]);
  const csv = () => {
    if (!d) return;
    const q = (v: unknown) => { const t = v == null ? "" : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const head = ["First and last name", "Business name", "Date of birth", "Street", "Suburb", "State", "Postcode", "Email", "Phone", "ABN", "ABN registered name",
      "BSB", "Account number", "PayID", "Worker or tradie", "First job", "Last job", "Jobs", "Total paid to them ($)", "Mahi Man fees ($)", "Missing details"];
    const lines = d.rows.map((r) => [r.name, r.business_name, r.birth_date, r.street, r.suburb, r.state, r.postcode, r.email, r.phone, r.abn, r.abn_name,
      r.bsb, r.account, r.payid, r.tradie ? "Tradie" : "Worker", r.first_job, r.last_job, r.jobs, (r.earned / 100).toFixed(2), (r.fees / 100).toFixed(2), r.missing.join("; ")].map(q).join(","));
    const blob = new Blob([[head.join(","), ...lines].join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `mahi-man-ato-report-${d.from}-to-${d.to}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const rows = d?.rows ?? [];
  const miss = rows.filter((r) => r.missing.length);
  const dollars = (c: number) => "$" + Math.round(c / 100).toLocaleString("en-AU");
  return <>
    <div className="row between" style={{ marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
      <button className="cp-select" style={{ height: 44, minWidth: 280 }} onClick={() => setPick(true)}><span>{halves.find((x) => x.id === half)?.label}</span>{Icon.down("var(--muted)")}</button>
      <button className="btn primary" disabled={!rows.length} onClick={csv}>{Icon.doc("currentColor", 20)}Download CSV</button>
    </div>
    {!d ? <Loading /> : <>
      <section className="cx-kfig auto">
        <Stat n={rows.length} l="Workers and tradies" />
        <Stat n={rows.reduce((a, r) => a + r.jobs, 0)} l="Jobs" />
        <Stat n={dollars(rows.reduce((a, r) => a + r.earned, 0))} l="Earned" />
        <Stat n={dollars(rows.reduce((a, r) => a + r.fees, 0))} l="Mahi Man fees" />
      </section>
      {!rows.length && <AdmEmpty text="No completed jobs in this half-year yet." />}
      {miss.length > 0 && <>
        <h2 className="adm-sub" style={{ margin: "18px 0 10px" }}>Missing details, {miss.length}</h2>
        <div className="mn-list">{miss.map((r) => (
          <button key={r.id} className="mn-row of-row" onClick={() => setOpen(r)}>
            <span className="mn-mid"><b>{r.name || r.full_name}</b><small className="tx-need">No {r.missing.join(", no ")}</small></span>
            <span className="mn-end"><small className="of-sm">{r.reminded_at ? `Reminded ${atoDay(r.reminded_at.slice(0, 10))}` : "Reminder on Monday"}</small></span>
          </button>))}</div>
      </>}
      {rows.length > 0 && <>
        <h2 className="adm-sub" style={{ margin: "18px 0 10px" }}>Everyone</h2>
        <div className="mn-list">{rows.map((r) => (
          <button key={r.id} className="mn-row of-row" onClick={() => setOpen(r)}>
            <span className="mn-mid"><b>{r.name || r.full_name}</b><small>{r.jobs} job{r.jobs === 1 ? "" : "s"}{r.tradie ? ", tradie" : ""}</small></span>
            <span className="mn-end"><b>{money2(r.earned)}</b>{r.missing.length ? <span className="badge r">Missing</span> : <span className="badge g">Ready</span>}</span>
          </button>))}</div>
      </>}
    </>}
    {open && (
      <div className="mn-detail">
        <div className="mn-top"><button className="cx-back" onClick={() => setOpen(null)} aria-label="Back">{Icon.back("var(--ink)")}</button>
          <span><b>{open.name || open.full_name}</b><small>{open.jobs} job{open.jobs === 1 ? "" : "s"}, {money2(open.earned)}</small></span></div>
        <div className="mn-body">
          <dl className="mn-dl">
            {open.business_name && <><dt>Business</dt><dd>{open.business_name}</dd></>}
            <dt>Date of birth</dt><dd className={open.birth_date ? "" : "tx-need"}>{open.birth_date ? atoDay(open.birth_date) : "Missing"}</dd>
            <dt>Address</dt><dd className={atoAddr(open) ? "" : "tx-need"}>{atoAddr(open) ?? "Missing"}</dd>
            <dt>Email</dt><dd>{open.email ?? ""}</dd>
            <dt>Phone</dt><dd>{open.phone ?? ""}</dd>
            <dt>ABN</dt><dd className={open.tradie && !open.abn ? "tx-need" : ""}>{open.abn ? `${open.abn}${open.abn_name ? `, ${open.abn_name}` : ""}` : open.tradie ? "Missing" : "None"}</dd>
            <dt>Bank</dt><dd className={atoBank(open) ? "" : "tx-need"}>{atoBank(open) ?? "Missing"}</dd>
            <dt>Jobs</dt><dd>{open.jobs}, {atoDay(open.first_job)} to {atoDay(open.last_job)}</dd>
            <dt>Earned</dt><dd>{money2(open.earned)}</dd>
            <dt>Mahi Man fees</dt><dd>{money2(open.fees)}</dd>
          </dl>
        </div>
      </div>
    )}
    {pick && <SearchPicker title="Half-year" options={halves.map((x) => ({ id: x.id, label: x.label }))} value={[half]} onClose={() => setPick(false)} onChange={(v) => setHalf(String(v[0]))} />}
  </>;
}

// Price guide: every type of work under each trade, with low, typical and high prices for one area at a time, where the figures came from and when.
// Customers only see a range where a price is marked as shown: a real, sourced price for that area. Anything else shows no number and tradies price it.
// Leads are sized from these figures either way. Prices not checked for 6 months go up by the inflation figure in Settings every 1 July. Saving marks it checked today.
interface PriceRow { id: number; skill_id: number; name: string; sort: number; active: boolean; lo: number | null; mid: number | null; hi: number | null;
  note: string | null; source: string | null; url: string | null; known: boolean; checked_on: string | null; uplifted_on: string | null }
type AreaOpt = { id: number; name: string; state: string };
function PriceGuide() {
  const toast = useToast();
  const [areas, setAreas] = useState<AreaOpt[]>([]);
  const [area, setArea] = useState<number | null>(null);
  const [pickArea, setPickArea] = useState(false);
  const [rows, setRows] = useState<PriceRow[] | null>(null);
  const [skills, setSkills] = useState<{ id: number; name: string }[]>([]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<PriceRow | "new" | null>(null);
  useEffect(() => {
    sb.from("areas").select("id,name,state").eq("active", true).order("sort").then(({ data }) => { const a = (data ?? []) as AreaOpt[]; setAreas(a); setArea((x) => x ?? a[0]?.id ?? null); });
    sb.from("skills").select("id,name").eq("trade", true).eq("kind", "skill").eq("active", true).order("name").then(({ data }) => setSkills((data ?? []) as { id: number; name: string }[]));
  }, []);
  const load = () => { if (area != null) rpc<PriceRow[]>("admin_price_guide", { p_area: area }).then((x) => setRows(x ?? [])).catch((e) => { toast((e as Error).message, "err"); setRows([]); }); };
  useEffect(() => { setRows(null); load(); }, [area]);
  if (!rows || area == null) return <Loading />;
  const here = areas.find((a) => a.id === area);
  const d = (c: number | null) => c == null ? "–" : "$" + (c / 100).toLocaleString("en-AU");
  const old = (r: PriceRow) => r.lo != null && (!r.checked_on || Date.now() - new Date(r.checked_on).getTime() > 180 * 864e5);
  const shown = skills.map((k) => ({ k, list: rows.filter((r) => r.skill_id === k.id && (!q.trim() || (k.name + " " + r.name).toLowerCase().includes(q.trim().toLowerCase()))) }))
    .filter((g) => g.list.length || !q.trim());
  const nShown = rows.filter((r) => r.known && r.active).length;
  return (
    <div className="pg">
      <div className="pg-top">
        <button className="pg-area" onClick={() => setPickArea(true)}><small>Area</small><b>{here ? here.name : "Select"}</b>{Icon.chevron("var(--muted)")}</button>
        <label className="search">{Icon.search("var(--muted)")}<input autoCapitalize="none" autoCorrect="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search trades and jobs" /></label>
        <span className="small muted">{nShown} of {rows.length} shown to customers{rows.filter(old).length ? `, ${rows.filter(old).length} due a re-check` : ""}</span>
        <button className="btn primary small" onClick={() => setEdit("new")}>{Icon.plus("#fff")}Add a job type</button>
      </div>
      {shown.map(({ k, list }) => (
        <section key={k.id} className="pg-sec">
          <h2>{k.name}</h2>
          {list.length ? (
            <table className="adm-table rows">
              <thead><tr><th>Job</th><th>Low</th><th>Typical</th><th>High</th><th>Source</th><th>Customers</th><th /></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className={r.active ? "" : "off"}>
                    <td><b>{r.name}</b><br /><span className="small muted">{r.note}</span></td>
                    <td>{d(r.lo)}</td>
                    <td>{d(r.mid)}</td>
                    <td>{d(r.hi)}</td>
                    <td className="small">{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.source ?? "Source"}</a> : r.source ?? "–"}
                      {r.checked_on && <><br /><span className="muted">Checked {new Date(r.checked_on).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</span></>}
                      {r.uplifted_on && <><br /><span className="muted">Inflation {new Date(r.uplifted_on).toLocaleDateString("en-AU", { month: "short", year: "numeric" })}</span></>}</td>
                    <td>{!r.active ? <span className="badge">Job type off</span> : r.known ? <span className="badge g">Shown</span> : <span className="badge y">No price shown</span>}
                      {old(r) && <span className="badge r" style={{ marginLeft: 6 }}>Re-check</span>}</td>
                    <td><button className="btn stone small" onClick={() => setEdit(r)}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="small muted">No job types yet. Customers see no price range for {k.name.toLowerCase()}.</p>}
        </section>
      ))}
      {pickArea && <SearchPicker title="Area" placeholder="Search areas" value={[area]} options={areas.map((a) => ({ id: a.id, label: `${a.name}, ${a.state}` }))} onClose={() => setPickArea(false)} onChange={(v) => { setArea(Number(v[0])); setPickArea(false); }} />}
      {edit && <PriceEdit row={edit === "new" ? null : edit} area={here ?? null} skills={skills} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast("Saved"); load(); }} />}
    </div>
  );
}
function PriceEdit({ row, area, skills, onClose, onSaved }: { row: PriceRow | null; area: AreaOpt | null; skills: { id: number; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const dollars = (c: number | null | undefined) => (c == null ? "" : String(Math.round(c / 100)));
  const [skill, setSkill] = useState<number | null>(row?.skill_id ?? null);
  const [name, setName] = useState(row?.name ?? "");
  const [lo, setLo] = useState(dollars(row?.lo));
  const [mid, setMid] = useState(dollars(row?.mid));
  const [hi, setHi] = useState(dollars(row?.hi));
  const [note, setNote] = useState(row?.note ?? "");
  const [source, setSource] = useState(row?.source ?? "");
  const [url, setUrl] = useState(row?.url ?? "");
  const [known, setKnown] = useState(row?.known ?? false);
  const [active, setActive] = useState(row?.active ?? true);
  const [pickSkill, setPickSkill] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const c = (v: string) => (v.trim() ? Math.round(Number(v.replace(/[^0-9.]/g, "")) * 100) : null);
  const save = async () => {
    setErr("");
    if (!area) return setErr("Select an area");
    setBusy(true);
    try {
      let id = row?.id;
      if (!id) {
        if (!skill) throw new Error("Select the trade");
        id = await rpc<number>("admin_type_add", { p_skill: skill, p_name: name });
      }
      await rpc("admin_type_price_save", { p_id: id, p_area: area.id, p_name: name, p_active: active, p_lo: c(lo), p_mid: c(mid), p_hi: c(hi), p_note: note, p_source: source, p_url: url, p_known: known });
      onSaved();
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const money3 = ([k, v, set]: [string, string, (x: string) => void]) => (
    <label key={k} className="field"><span className="k">{k}</span><input inputMode="numeric" value={v} placeholder="$" onChange={(e) => set(e.target.value.replace(/[^0-9]/g, ""))} /></label>
  );
  return (
    <Screen title={row ? row.name : "Add a job type"} onBack={onClose}>
      <div className="screen-body" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        {!row && <button className="field" onClick={() => setPickSkill(true)}><span className="k">Trade</span><b>{skills.find((k) => k.id === skill)?.name ?? "Select"}</b></button>}
        <label className="field"><span className="k">Job</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="New metal roof" /></label>
        <h3 className="pg-h sh">Price in {area?.name ?? "this area"}</h3>
        <label className="field"><span className="k">What the price covers</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Full re-roof, single storey" /></label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>{([["Low", lo, setLo], ["Typical", mid, setMid], ["High", hi, setHi]] as [string, string, (x: string) => void][]).map(money3)}</div>
        <label className="field"><span className="k">Source</span><input value={source} onChange={(e) => setSource(e.target.value)} placeholder={`Where the ${area?.name ?? ""} prices came from`} /></label>
        <label className="field"><span className="k">Source link</span><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></label>
        <button className="opt" onClick={() => setKnown(!known)}>
          <span className="stack" style={{ gap: 2 }}><b>Show this range to customers in {area?.name ?? "this area"}</b><span className="small muted light">Only for a real price from a source for this area. Off: customers see no number.</span></span>
          <span className="on">{known && Icon.tick("var(--emerald)")}</span>
        </button>
        {row && <button className="opt" onClick={() => setActive(!active)}><span className="stack" style={{ gap: 2 }}><b>Job type in use</b><span className="small muted light">Off hides it from customers and tradies in every area</span></span><span className="on">{active && Icon.tick("var(--emerald)")}</span></button>}
        {err && <p className="err">{err}</p>}
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      </div>
      {pickSkill && <SearchPicker title="Trade" placeholder="Search trades" value={skill ? [skill] : []} options={skills.map((k) => ({ id: k.id, label: k.name }))} onClose={() => setPickSkill(false)} onChange={(v) => { setSkill(Number(v[0])); setPickSkill(false); }} />}
    </Screen>
  );
}
