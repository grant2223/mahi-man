import { useEffect, useMemo, useRef, useState } from "react";
import { api, mediaUrls, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { AuthScreen } from "../ui/Auth";
import { Icon, Loading, SearchPicker } from "../ui/kit";
import { AddCredential, latestCreds, useCatalog, useMine } from "../worker/Skills";
import type { Offer } from "../worker/Work";

/* The business console: Mahi Man on a desktop for a business that takes tradie leads (a roofing company's office, say).
   Leads on one page: New (jobs near them for the work they tick, with what the lead costs) and Yours (leads they've got:
   the customer's phone, email and address, the job, and messages). Billing: one bill a month for leads. Your business: the
   profile customers see, licences and insurance, and the leads they get (the jobs they tick, where they work).
   How they run the job after that (visits, quotes, their own software) is up to them. */

type Page = "leads" | "billing" | "business";
interface Biz { kind: string | null; abn: string | null; name: string | null; address: string | null; dial: string | null; phone: string | null; email: string | null; website: string | null; established: number | null }
interface LeadJob { id: string; title: string; details: string | null; customer: string; suburb: string | null; postcode: string | null; got_at: string; cents: number; status: string;
  size: string | null; access: string | null; asap: boolean; start_at: string | null; band: [number, number] | null; priority: string | null; types: string[]; photos: string[]; won: boolean }
interface Contact { name: string; first: string; phone: string | null; email: string | null; address: string | null; suburb: string | null; postcode: string | null; got_at: string; cents: number }
interface Leads { on: boolean; month_cents: number; month_count: number; prices: { upto: number | null; cents: number }[];
  bills: { id: number; note: string | null; cents: number; count: number; status: string; at: string }[];
  items: { at: string; cents: number; job: string; suburb: string | null; billed: boolean }[] }
interface Area { id: number; name: string; postcode: string | null }

const $ = (c: number) => "$" + (c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const $k = (c: number) => (c >= 100000 ? "$" + Math.round(c / 100000) + "k" : $(c));
const ago = (iso: string | null | undefined) => {
  if (!iso) return "";
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} minute${m === 1 ? "" : "s"} ago` : m < 1440 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? "" : "s"} ago` : `${Math.round(m / 1440)} days ago`;
};
const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date();
  return d.toDateString() === t.toDateString() ? "Today" : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};
const whenText = (asap: boolean, at: string | null) => asap ? "As soon as possible" : at ? new Date(at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) : "Flexible";
const nextMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); };
const thisMonth = () => new Date().toLocaleString("en-AU", { month: "long" });

export function Console() {
  const { session, profile, ready } = useSession();
  const [page, setPage] = useState<Page>(() => (new URLSearchParams(location.search).get("p") as Page) || "leads");
  const [biz, setBiz] = useState<Biz | null>(null);
  const [isWorker, setIsWorker] = useState<boolean | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [bizTab, setBizTab] = useState<"profile" | "leads">("profile");
  useEffect(() => {
    if (!session) return;
    rpc<Biz | null>("trade_business").then((b) => { setBiz(b); setIsWorker(true); }).catch(() => setIsWorker(false));
  }, [session?.user.id]);
  if (!ready) return null;
  if (!session) return <div className="bz-auth"><AuthScreen title="Business sign in" reason="Sign in with your Mahi Man business account." askProfile={false} onBack={() => go("/")} onDone={() => {}} /></div>;
  if (isWorker === null) return <div className="bz-auth"><Loading /></div>;
  const setUp = !!(biz?.kind && biz?.abn && biz?.name && biz?.address);
  const open = (p: Page, tab?: "profile" | "leads") => { setPage(p); if (tab) setBizTab(tab); history.replaceState(null, "", `/console?p=${p}`); window.scrollTo(0, 0); };
  return (
    <div className="bz">
      <aside className="bz-side">
        <span className="bz-brand"><img src="/mascot.png" alt="" />Mahi Man</span>
        <span className="bz-biz"><b>{biz?.name || profile?.full_name || "Your business"}</b><small>{biz?.address?.split(",").slice(-1)[0]?.trim() || ""}</small></span>
        <nav>
          <button className={page === "leads" ? "on" : ""} onClick={() => open("leads")}>{Icon.msg(page === "leads" ? "#fff" : "var(--ink)")}<span>Leads</span>{newCount > 0 && <i>{newCount}</i>}</button>
          <button className={page === "billing" ? "on" : ""} onClick={() => open("billing")}>{Icon.doc(page === "billing" ? "#fff" : "var(--ink)")}<span>Billing</span></button>
          <button className={page === "business" ? "on" : ""} onClick={() => open("business")}>{Icon.home(page === "business" ? "#fff" : "var(--ink)")}<span>Your business</span></button>
        </nav>
        <div className="bz-foot">
          <a href="mailto:hello@mahiman.app">{Icon.help("var(--ink)")}<span>Help</span></a>
          <button onClick={() => sb.auth.signOut()}>{Icon.back("var(--muted)")}<span>Sign out</span></button>
        </div>
      </aside>
      <main className="bz-main">
        {!setUp && page !== "business"
          ? <SetUp biz={biz} onOpen={() => open("business", "profile")} />
          : page === "leads" ? <LeadsPage onCount={setNewCount} onSettings={() => open("business", "leads")} />
          : page === "billing" ? <Billing />
          : <Business biz={biz} tab={bizTab} setTab={setBizTab} onSaved={setBiz} />}
      </main>
    </div>
  );
}

// Before any leads: the business details customers and Mahi Man need.
function SetUp({ biz, onOpen }: { biz: Biz | null; onOpen: () => void }) {
  const steps: [string, boolean][] = [["Sole trader or company", !!biz?.kind], ["ABN", !!biz?.abn], ["Business name", !!biz?.name], ["Business address", !!biz?.address]];
  return (
    <div className="bz-setup">
      <h1>Get set up</h1>
      <p className="bz-sub">A few details and you start getting leads</p>
      <div className="bz-card">
        {steps.map(([l, ok]) => <div key={l} className={`bz-step${ok ? " ok" : ""}`}><i>{ok && Icon.tick("#fff", 14)}</i>{l}</div>)}
        <button className="btn primary" onClick={onOpen}>Add your details {Icon.arrow("#fff")}</button>
      </div>
    </div>
  );
}

// ---------- Leads: New and Yours on one page ----------
function LeadsPage({ onCount, onSettings }: { onCount: (n: number) => void; onSettings: () => void }) {
  const [tab, setTab] = useState<"new" | "yours">("new");
  const [fresh, setFresh] = useState<Offer[] | null>(null);
  const [mine, setMine] = useState<LeadJob[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const load = () => {
    rpc<Offer[]>("available_jobs_v2").then((x) => {
      const list = (x ?? []).filter((o) => (o as Offer & { trade?: boolean }).trade !== false && o.can_reply !== false);
      setFresh(list); onCount(list.length);
      const paths = list.map((o) => (o as Offer & { cover_path?: string | null }).cover_path).filter((p): p is string => !!p);
      if (paths.length) mediaUrls(paths).then((u) => setCovers((c) => ({ ...c, ...u })));
    }).catch(() => setFresh([]));
    rpc<LeadJob[]>("my_lead_jobs").then((x) => {
      setMine(x ?? []);
      const paths = (x ?? []).map((j) => j.photos[0]).filter(Boolean);
      if (paths.length) mediaUrls(paths).then((u) => setCovers((c) => ({ ...c, ...u })));
    }).catch(() => setMine([]));
  };
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = tab === "new" ? fresh : mine;
  useEffect(() => { if (list && list.length && !list.some((x) => x.id === sel)) setSel(list[0].id); if (list && !list.length) setSel(null); }, [tab, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const got = (id: string) => { setTab("yours"); setSel(id); load(); };
  return (
    <div className="bz-leads">
      <div className="bz-head">
        <h1>Leads</h1>
        <div className="bz-tabs">
          <button className={tab === "new" ? "on" : ""} onClick={() => setTab("new")}>New {fresh?.length ?? ""}</button>
          <button className={tab === "yours" ? "on" : ""} onClick={() => setTab("yours")}>Yours {mine?.length ?? ""}</button>
        </div>
        <button className="btn stone bz-change" onClick={onSettings}>{Icon.filter("var(--ink)")}Change the leads I get</button>
      </div>
      {!list ? <Loading /> : !list.length ? (
        <div className="bz-empty">{tab === "new" ? "No new leads right now. New jobs show here as they're posted, and you get an alert." : "Leads you get show here, with the customer's details."}</div>
      ) : (
        <div className={tab === "new" ? "bz-split" : "bz-split three"}>
          <div className="bz-list">
            {tab === "new" ? (fresh ?? []).map((o) => {
              const cover = covers[(o as Offer & { cover_path?: string | null }).cover_path ?? ""];
              return (
                <button key={o.id} className={sel === o.id ? "on" : ""} onClick={() => setSel(o.id)}>
                  <span className="ph" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
                  <span className="t"><b>{o.job_name}</b><small>{o.suburb}</small></span>
                  <span className="r">{o.lead_cents != null && <b>{$(o.lead_cents)}</b>}{o.quote_cap ? <small>{o.quotes_in ?? 0} of {o.quote_cap}</small> : null}</span>
                </button>
              );
            }) : (mine ?? []).map((j) => (
              <button key={j.id} className={sel === j.id ? "on" : ""} onClick={() => setSel(j.id)}>
                <span className="ph" style={covers[j.photos[0]] ? { backgroundImage: `url("${covers[j.photos[0]]}")` } : undefined} />
                <span className="t"><b>{j.customer}</b><small>{j.title}{j.suburb ? `, ${j.suburb}` : ""}</small></span>
                <span className="r"><small>{dayLabel(j.got_at)}</small></span>
              </button>
            ))}
          </div>
          {tab === "new" && sel && fresh?.find((o) => o.id === sel) && <NewLead o={fresh.find((o) => o.id === sel)!} onGot={got} onGone={load} />}
          {tab === "yours" && sel && mine?.find((j) => j.id === sel) && <YourLead j={mine.find((j) => j.id === sel)!} />}
        </div>
      )}
    </div>
  );
}

function Photos({ jobId, paths }: { jobId?: string; paths?: string[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
    const go2 = (p: string[]) => mediaUrls(p).then((u) => setUrls(p.map((x) => u[x]).filter(Boolean)));
    if (paths) { go2(paths); return; }
    if (jobId) sb.from("job_media").select("path,sort").eq("job_id", jobId).eq("kind", "photo").order("sort").then(({ data }) => go2(((data ?? []) as { path: string }[]).map((r) => r.path)));
  }, [jobId, paths?.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!urls.length) return <div className="bz-pic empty" />;
  return (
    <div className="bz-pic" style={{ backgroundImage: `url("${urls[i]}")` }}>
      {urls.length > 1 && <>
        <button className="l" onClick={() => setI((i + urls.length - 1) % urls.length)} aria-label="Previous photo">{Icon.back("var(--ink)")}</button>
        <button className="r" onClick={() => setI((i + 1) % urls.length)} aria-label="Next photo">{Icon.chevron("var(--ink)")}</button>
        <span>{i + 1} of {urls.length}</span>
      </>}
    </div>
  );
}

function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  return <div className="bz-facts">{rows.filter(([, v]) => v).map(([k, v]) => <span key={k}><small>{k}</small><b>{v}</b></span>)}</div>;
}

function NewLead({ o, onGot, onGone }: { o: Offer; onGot: (id: string) => void; onGone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [bill, setBill] = useState<number | null>(null);
  useEffect(() => { setSure(false); setErr(""); }, [o.id]);
  useEffect(() => { rpc<Leads>("my_leads").then((x) => setBill(x.month_cents)).catch(() => {}); }, [o.id]);
  const x = o as Offer & { searching_at?: string; customer_card?: boolean; customer_paid_jobs?: number; trade_name?: string };
  const get = async () => {
    setBusy(true); setErr("");
    try { await rpc("get_lead", { p_job: o.id }); onGot(o.id); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setErr(m.replace(/^PAY_FEES: /, "")); if (/taken|not available|closed|all the tradies/i.test(m)) onGone(); }
    setBusy(false);
  };
  if (sure && o.lead_cents != null) return (
    <div className="bz-detail bz-confirm">
      <h2>Get this lead for {$(o.lead_cents)}?</h2>
      <div className="bz-cjob"><b>{o.job_name}</b><small>{o.suburb}{o.band ? `, ${$k(o.band[0])} to ${$k(o.band[1])}` : ""}</small></div>
      <div className="bz-sum">
        <span><small>Lead</small><b>{$(o.lead_cents)}</b></span>
        <span><small>{thisMonth()} bill so far</small><b>{$((bill ?? 0) + o.lead_cents)}</b></span>
      </div>
      <p className="bz-fine">Billed on {nextMonth()}. Leads can't be refunded once you have the customer's details.</p>
      {err && <p className="err">{err}</p>}
      <div className="bz-btns">
        <button className="btn stone" onClick={() => setSure(false)}>{Icon.back("var(--ink)")}Back</button>
        <button className="btn primary" disabled={busy} onClick={get}>{Icon.tick("#fff")}{busy ? "Getting it" : "Yes, get it"}</button>
      </div>
    </div>
  );
  return (
    <div className="bz-detail">
      <Photos jobId={o.id} />
      <div className="bz-dbody">
        <h2>{o.job_name}</h2>
        <span className="bz-meta">{[o.types?.join(", "), x.searching_at ? `Posted ${ago(x.searching_at)}` : ""].filter(Boolean).join(". ")}</span>
        <Facts rows={[["Job size", o.band ? `${$k(o.band[0])} to ${$k(o.band[1])}` : null], ["How big", o.size], ["When", whenText(o.asap, o.start_at)], ["Where", o.suburb], ["Access", o.access]]} />
        {o.details && <p className="bz-quote">"{o.details}"</p>}
        <div className="bz-ticks">
          {o.customer_verified && <span>{Icon.tick("var(--emerald)", 16)}ID checked</span>}
          {x.customer_card && <span>{Icon.tick("var(--emerald)", 16)}Card on file</span>}
          {!!x.customer_paid_jobs && <span>{Icon.tick("var(--emerald)", 16)}{x.customer_paid_jobs} jobs done on Mahi Man</span>}
        </div>
        <span className="bz-lock">{Icon.lock("var(--muted)")}Name, phone and street address open when you get the lead</span>
      </div>
      <div className="bz-buy">
        {o.lead_cents != null ? <b>{$(o.lead_cents)}</b> : <b className="off">Leads open soon</b>}
        <span>{o.quote_cap ? <><strong>{o.quotes_in ?? 0} of {o.quote_cap}</strong> have this lead</> : null}<br />Goes on your {thisMonth()} bill</span>
        <button className="btn primary" disabled={o.lead_cents == null} onClick={() => setSure(true)}>Get this lead {Icon.arrow("#fff")}</button>
      </div>
      {err && <p className="err" style={{ padding: "0 28px 20px" }}>{err}</p>}
    </div>
  );
}

function YourLead({ j }: { j: LeadJob }) {
  const [c, setC] = useState<Contact | null>(null);
  useEffect(() => { setC(null); rpc<Contact>("lead_contact", { p_job: j.id }).then(setC).catch(() => {}); }, [j.id]);
  return (
    <>
      <div className="bz-detail bz-contact">
        <h2>{j.customer}</h2>
        <span className="bz-meta">{j.title}. You got this lead {dayLabel(j.got_at).toLowerCase() === "today" ? "today" : `on ${dayLabel(j.got_at)}`} at {new Date(j.got_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>
        <dl>
          <dt>Phone</dt><dd>{c?.phone ?? "–"}</dd>
          <dt>Email</dt><dd>{c?.email ?? "–"}</dd>
          <dt>Address</dt><dd>{[c?.address, c?.suburb && `${c.suburb} ${c.postcode ?? ""}`].filter(Boolean).join(", ") || "–"}</dd>
        </dl>
        <div className="bz-btns">
          <a className="btn primary" href={c?.phone ? `tel:${c.phone.replace(/\s/g, "")}` : undefined}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" /></svg>Call</a>
          <a className="btn stone" href={c?.email ? `mailto:${c.email}` : undefined}>{Icon.mail("var(--ink)")}Email</a>
        </div>
        <Thumbs paths={j.photos} />
        <Facts rows={[["Job", j.types.join(", ") || null], ["Job size", j.band ? `${$k(j.band[0])} to ${$k(j.band[1])}` : null], ["How big", j.size], ["When", whenText(j.asap, j.start_at)]]} />
        {j.details && <p className="bz-quote">"{j.details}"</p>}
      </div>
      <Messages jobId={j.id} first={j.customer.split(" ")[0]} />
    </>
  );
}

function Thumbs({ paths }: { paths: string[] }) {
  const [u, setU] = useState<Record<string, string>>({});
  useEffect(() => { if (paths.length) mediaUrls(paths).then(setU); }, [paths.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths.length) return null;
  return <div className="bz-thumbs">{paths.slice(0, 3).map((p) => <span key={p} style={u[p] ? { backgroundImage: `url("${u[p]}")` } : undefined} />)}</div>;
}

// Messages with the customer: they read and answer in their Mahi Man app.
function Messages({ jobId, first }: { jobId: string; first: string }) {
  const { session } = useSession();
  const me = session?.user.id ?? "";
  const [msgs, setMsgs] = useState<{ id: string; sender_id: string; body: string; created_at: string }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = () => sb.from("messages").select("id,sender_id,body,created_at").eq("job_id", jobId).eq("thread_worker", me).order("created_at").then(({ data }) => setMsgs((data ?? []) as typeof msgs));
  useEffect(() => {
    load();
    const ch = sb.channel(`bz-${jobId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `job_id=eq.${jobId}` }, () => load()).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    const { error } = await sb.from("messages").insert({ job_id: jobId, sender_id: me, body, thread_worker: me });
    setBusy(false);
    if (!error) { setText(""); load(); }
  };
  return (
    <div className="bz-detail bz-msgs">
      <h2>Messages</h2>
      <span className="bz-meta">{first} sees these in the Mahi Man app</span>
      <div className="bz-thread">
        {msgs.map((m) => (
          <div key={m.id} className={m.sender_id === me ? "me" : "them"}>
            <p>{m.body}</p><small>{new Date(m.created_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="bz-send">
        <input value={text} placeholder="Write a message" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{Icon.arrow("#fff")}Send</button>
      </div>
    </div>
  );
}

// ---------- Billing: one bill a month for leads ----------
function Billing() {
  const [l, setL] = useState<Leads | null>(null);
  useEffect(() => { rpc<Leads>("my_leads").then(setL).catch(() => {}); }, []);
  if (!l) return <Loading />;
  const open = l.items.filter((i) => !i.billed);
  return (
    <div className="bz-billing">
      <h1>Billing</h1>
      <p className="bz-sub">One bill a month for the leads you get</p>
      <div className="bz-kpis">
        <span className="hi"><small>{thisMonth()} so far</small><b>{$(l.month_cents)}</b></span>
        <span><small>Leads this month</small><b>{l.month_count}</b></span>
        <span><small>Billed on</small><b>{nextMonth()}</b></span>
      </div>
      <div className="bz-bill-grid">
        <section>
          <h2>This month</h2>
          {open.length ? (
            <table className="bz-table">
              <thead><tr><th>Date</th><th>Lead</th><th>Price</th></tr></thead>
              <tbody>{open.map((i, n) => <tr key={n}><td>{new Date(i.at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</td><td><b>{i.job}{i.suburb ? `, ${i.suburb}` : ""}</b></td><td>{$(i.cents)}</td></tr>)}</tbody>
            </table>
          ) : <p className="bz-empty">No leads yet this month.</p>}
        </section>
        <section>
          <h2>Past bills</h2>
          {l.bills.length ? l.bills.map((b) => (
            <div key={b.id} className="bz-row"><span>{b.note ?? "Leads"}</span><b>{$(b.cents)}, {b.status === "paid" ? "paid" : b.status === "claimed" ? "checking payment" : "to pay"}</b></div>
          )) : <p className="bz-empty">No bills yet.</p>}
          <h2 style={{ marginTop: 24 }}>Lead prices</h2>
          {l.prices.map((p, n) => (
            <div key={n} className="bz-row"><span>{p.upto ? `Jobs up to ${$k(p.upto)}` : `Jobs over ${$k(l.prices[n - 1]?.upto ?? 0)}`}</span><b>{$(p.cents)}</b></div>
          ))}
          <p className="bz-fine">Each bill is emailed with the bank details, due 14 days after it's sent.</p>
        </section>
      </div>
    </div>
  );
}

// ---------- Your business: the profile, and the leads they get ----------
function Business({ biz, tab, setTab, onSaved }: { biz: Biz | null; tab: "profile" | "leads"; setTab: (t: "profile" | "leads") => void; onSaved: (b: Biz) => void }) {
  return (
    <div className="bz-business">
      <h1>Your business</h1>
      <p className="bz-sub">{biz?.name || "Add your details"}</p>
      <div className="bz-tabs" style={{ marginBottom: 20 }}>
        <button className={tab === "profile" ? "on" : ""} onClick={() => setTab("profile")}>Profile</button>
        <button className={tab === "leads" ? "on" : ""} onClick={() => setTab("leads")}>Leads you get</button>
      </div>
      {tab === "profile" ? <Profile biz={biz} onSaved={onSaved} /> : <LeadsYouGet />}
    </div>
  );
}

function Saved({ on }: { on: boolean }) { return on ? <div className="bz-saved">{Icon.tick("#fff", 18)}Saved</div> : null; }

function Profile({ biz, onSaved }: { biz: Biz | null; onSaved: (b: Biz) => void }) {
  const [b, setB] = useState({ kind: biz?.kind ?? "", abn: biz?.abn ?? "", acn: "", gst: false, name: biz?.name ?? "", address: biz?.address ?? "", dial: biz?.dial ?? "61", phone: biz?.phone ?? "", email: biz?.email ?? "", website: biz?.website ?? "", established: biz?.established ? String(biz.established) : "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [add, setAdd] = useState(false);
  useEffect(() => { rpc<{ acn: string | null; gst: boolean | null }>("trade_business").then((x) => x && setB((o) => ({ ...o, acn: x.acn ?? "", gst: !!x.gst }))).catch(() => {}); }, []);
  const set = (x: Partial<typeof b>) => { setErr(""); setB({ ...b, ...x }); };
  const save = async () => {
    setBusy(true); setErr("");
    try {
      await rpc("trade_save_business", { p: { ...b, kind: b.kind || null } });
      const x = await rpc<Biz>("trade_business"); onSaved(x);
      setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const latest = mine ? latestCreds(mine.creds) : new Map();
  const credName = (id: number) => cat?.creds.find((c) => c.id === id)?.name ?? "Licence";
  return (
    <>
      <Saved on={saved} />
      <div className="bz-cols">
        <section className="bz-card">
          <h2>Details</h2>
          <div className="bz-seg">{(["sole", "company"] as const).map((k) => <button key={k} className={b.kind === k ? "on" : ""} onClick={() => set({ kind: k })}>{k === "sole" ? "Sole trader" : "Company"}</button>)}</div>
          <label className="bz-f"><span>Business name</span><input value={b.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="bz-f"><span>ABN</span><input value={b.abn} inputMode="numeric" onChange={(e) => set({ abn: e.target.value })} /></label>
          {b.kind === "company" && <label className="bz-f"><span>ACN</span><input value={b.acn} inputMode="numeric" onChange={(e) => set({ acn: e.target.value })} /></label>}
          <div className="bz-seg">{([true, false] as const).map((g) => <button key={String(g)} className={b.gst === g ? "on" : ""} onClick={() => set({ gst: g })}>{g ? "Registered for GST" : "Not registered for GST"}</button>)}</div>
          <div className="bz-phone">
            <label className="bz-f"><span>Code</span><input value={"+" + b.dial} onChange={(e) => set({ dial: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></label>
            <label className="bz-f"><span>Phone</span><input value={b.phone} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} /></label>
          </div>
          <label className="bz-f"><span>Email</span><input value={b.email} inputMode="email" onChange={(e) => set({ email: e.target.value })} /></label>
          <label className="bz-f"><span>Address</span><input value={b.address} onChange={(e) => set({ address: e.target.value })} /></label>
          <label className="bz-f"><span>Website</span><input value={b.website} onChange={(e) => set({ website: e.target.value })} placeholder="Optional" /></label>
          <label className="bz-f"><span>Year started</span><input value={b.established} inputMode="numeric" onChange={(e) => set({ established: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="Optional" /></label>
        </section>
        <section className="bz-card">
          <h2>Licences and insurance</h2>
          <p className="bz-meta">Leads pause if one runs out. We remind you 30 and 7 days before.</p>
          {[...latest.values()].map((c) => (
            <div key={c.id} className="bz-lic">
              <span><b>{credName(c.credential_type_id)}{c.number ? ` ${c.number}` : ""}</b><small>{c.expiry ? `Ends ${new Date(c.expiry).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : ""}</small></span>
              <em className={c.status}>{c.status === "verified" ? <>{Icon.tick("var(--emerald)", 14)}Checked</> : c.status === "pending" ? "Checking" : "Not accepted"}</em>
            </div>
          ))}
          {!latest.size && <p className="bz-empty">Nothing added yet.</p>}
          <button className="btn stone" onClick={() => setAdd(true)}>{Icon.plus("var(--ink)")}Upload a licence or insurance</button>
        </section>
      </div>
      <div className="bz-savebar">{err && <span className="err">{err}</span>}<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("#fff")}{busy ? "Saving" : "Save"}</button></div>
      {add && cat && <div className="bz-overlay"><AddCredential types={cat.creds} initial={null} onBack={() => setAdd(false)} onSaved={() => { setAdd(false); load(); }} /></div>}
    </>
  );
}

function LeadsYouGet() {
  const cat = useCatalog();
  const { mine, load } = useMine();
  const [types, setTypes] = useState<{ id: number; skill_id: number; name: string; sort: number }[]>([]);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [trades, setTrades] = useState<number[] | null>(null);
  const [areas, setAreas] = useState<{ radius_km: number; base: { id: number; name: string; postcode: string | null } | null; extra: Area[] } | null>(null);
  const [radius, setRadius] = useState(30);
  const [extra, setExtra] = useState<Area[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<(Area & { state: string; km: number | null })[]>([]);
  const [addTrade, setAddTrade] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    sb.from("skill_types").select("id,skill_id,name,sort").eq("active", true).order("sort").then(({ data }) => setTypes((data ?? []) as typeof types));
    rpc<number[]>("my_skill_types").then((x) => setPicked(x ?? [])).catch(() => setPicked([]));
    rpc<typeof areas>("my_areas").then((a) => { setAreas(a); if (a) { setRadius(a.radius_km); setExtra(a.extra); } }).catch(() => {});
  }, []);
  const tradeSkills = useMemo(() => (cat?.skills ?? []).filter((k) => (k as { trade?: boolean }).trade && k.kind === "skill"), [cat]);
  useEffect(() => { if (mine && cat && trades == null) setTrades(mine.skills.filter((id) => tradeSkills.some((k) => k.id === id))); }, [mine, cat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return; }
    const h = setTimeout(() => rpc<typeof hits>("area_find", { p_q: t }).then((x) => setHits(x ?? [])).catch(() => setHits([])), 200);
    return () => clearTimeout(h);
  }, [q]);
  if (!cat || !picked || trades == null) return <Loading />;
  const mineTrades = tradeSkills.filter((k) => trades.includes(k.id));
  const has = (id: number) => extra.some((a) => a.id === id);
  const addAreas = (list: Area[]) => { setExtra([...extra, ...list.filter((a) => !has(a.id))]); setQ(""); };
  const pc = /^\d{4}$/.test(q.trim()) ? hits.filter((h) => h.postcode === q.trim()) : [];
  const codes = [...new Set(extra.map((a) => a.postcode ?? "Other"))];
  const save = async () => {
    const missing = mineTrades.find((k) => types.some((t) => t.skill_id === k.id) && !types.some((t) => t.skill_id === k.id && picked.includes(t.id)));
    if (missing) { setErr(`Tick what you do in ${missing.name.toLowerCase()}`); return; }
    setBusy(true); setErr("");
    try {
      await rpc("trade_set_trades", { p_skills: trades });
      for (const k of tradeSkills.filter((x) => types.some((t) => t.skill_id === x.id))) {
        await rpc("save_skill_types", { p_skill: k.id, p_types: trades.includes(k.id) ? types.filter((t) => t.skill_id === k.id && picked.includes(t.id)).map((t) => t.id) : [] });
      }
      if (areas?.base && radius !== areas.radius_km) await api("worker_save", { base_suburb_id: areas.base.id, radius_km: radius });
      await rpc("save_extra_areas", { p_suburbs: extra.map((a) => a.id) });
      await load();
      setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  return (
    <>
      <Saved on={saved} />
      <div className="bz-cols">
        <div className="bz-stack">
          {mineTrades.map((k) => {
            const list = types.filter((t) => t.skill_id === k.id);
            return (
              <section key={k.id} className="bz-card">
                <h2>{k.name} work you do</h2>
                <p className="bz-meta">You only see leads for what's ticked</p>
                {list.length ? list.map((t) => {
                  const on = picked.includes(t.id);
                  return <button key={t.id} className={`bz-check${on ? " on" : ""}`} onClick={() => { setErr(""); setPicked(on ? picked.filter((x) => x !== t.id) : [...picked, t.id]); }}><i>{on && Icon.tick("#fff", 14)}</i>{t.name}</button>;
                }) : <p className="bz-empty">All {k.name.toLowerCase()} jobs come to you.</p>}
                <button className="bz-remove" onClick={() => setTrades(trades.filter((x) => x !== k.id))}>Stop {k.name.toLowerCase()} leads</button>
              </section>
            );
          })}
          <button className="btn stone" style={{ alignSelf: "flex-start" }} onClick={() => setAddTrade(true)}>{Icon.plus("var(--ink)")}Add another trade</button>
        </div>
        <section className="bz-card">
          <h2>Where you work</h2>
          <p className="bz-meta">Distance from your base, plus any suburbs or postcodes further out</p>
          <div className="bz-radius"><b>{radius} km</b><input type="range" min={5} max={150} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /><small>from {areas?.base ? `${areas.base.name} ${areas.base.postcode ?? ""}` : "your base"}</small></div>
          <div className="bz-codes">{codes.map((c) => <button key={c} onClick={() => setExtra(extra.filter((a) => (a.postcode ?? "Other") !== c))}>{c} {extra.filter((a) => (a.postcode ?? "Other") === c).map((a) => a.name).slice(0, 2).join(", ")}{extra.filter((a) => (a.postcode ?? "Other") === c).length > 2 ? "…" : ""}{Icon.x("#fff", 14)}</button>)}</div>
          <label className="bz-f"><span>Add an area</span><input value={q} placeholder="Search a suburb or postcode to add" onChange={(e) => setQ(e.target.value)} /></label>
          {(pc.length > 0 || hits.length > 0) && (
            <div className="bz-hits">
              {pc.length > 0 && <button onClick={() => addAreas(pc)}><b>All of {q.trim()}</b><small>{pc.map((h) => h.name).join(", ")}</small></button>}
              {hits.filter((h) => !pc.includes(h)).map((h) => <button key={h.id} disabled={has(h.id)} onClick={() => addAreas([h])}><b>{h.name} {h.postcode}</b><small>{h.state}{h.km != null ? `, ${h.km} km away` : ""}</small></button>)}
            </div>
          )}
        </section>
      </div>
      <div className="bz-savebar">{err && <span className="err">{err}</span>}<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("#fff")}{busy ? "Saving" : "Save"}</button></div>
      {addTrade && <SearchPicker title="Add a trade" placeholder="Search trades" value={trades} multi options={tradeSkills.map((k) => ({ id: k.id, label: k.name }))}
        onClose={() => setAddTrade(false)} onChange={(v) => setTrades(v.map(Number))} />}
    </>
  );
}
