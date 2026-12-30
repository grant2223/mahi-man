import { useEffect, useState } from "react";
import { isBizApp } from "../lib/app";
import { BizHero } from "../bizapp/parts";
import { useLeadMode } from "../bizapp/Lead";
import { avatarUrl, rpc, sb } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { ChatScreen } from "./Chat";
import { Empty, Loading } from "./kit";
import { TabBar } from "./TabBar";

export interface Thread {
  job_id: string; thread_worker: string | null; title: string; status: string; start_at: string; other_id: string; other_name: string; other_photo: string | null;
  last_body: string | null; last_at: string | null; last_from_me: boolean | null; unread: number;
}

const STATUS: Record<string, string> = { searching: "getting quotes", accepted: "booked", in_progress: "in progress", finished: "finished", disputed: "problem being reviewed", confirmed: "done", cancelled: "cancelled", refunded: "closed" };

const when = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();
  if (now.getTime() - d.getTime() < 6 * 864e5) return d.toLocaleDateString("en-AU", { weekday: "short" });
  return d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};

export function useUnread() {
  const { session } = useSession();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!session) { setN(0); return; }
    let live = true;
    const load = () => rpc<Thread[]>("my_threads").then((t) => live && setN(t.reduce((a, x) => a + Number(x.unread), 0))).catch(() => {});
    load();
    const t = window.setInterval(load, 20000);
    // Reading a conversation clears the tab's count straight away, not at the next 20-second check.
    window.addEventListener("mm:read", load);
    return () => { live = false; window.clearInterval(t); window.removeEventListener("mm:read", load); };
  }, [session?.user.id]);
  return n;
}

// The "Messages" link in the top bar, with the unread count.
export function MessagesLink() {
  const n = useUnread();
  return (
    <a className="hero-icon" href="/messages" aria-label={n > 0 ? `Messages, ${n} unread` : "Messages"} onClick={(e) => { e.preventDefault(); go("/messages"); }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /></svg>
      {n > 0 && <span className="count">{n > 9 ? "9+" : n}</span>}
    </a>
  );
}

// One job can have a conversation with each tradie who quoted, so a conversation is the job and the tradie (thread).
export function MessagesPage({ jobId, thread }: { jobId?: string; thread?: string }) {
  const { session, profile } = useSession();
  // Mahi Man for Business: with leads on, the Quotes tab lists the customers whose leads they got.
  const leads = !!useLeadMode();
  const [threads, setThreads] = useState<Thread[] | null>(null);
  // Couldn't load: say so with Try again, never "No messages yet".
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); return rpc<Thread[]>("my_threads").then((t) => setThreads(t ?? [])).catch(() => setFailed(true)); };
  useEffect(() => { if (session) load(); }, [session?.user.id]);
  if (!session) return null;
  const open = jobId ? threads?.find((t) => t.job_id === jobId && (!thread || t.thread_worker === thread)) : undefined;
  // Finished or called-off jobs that never had a message are past jobs, not conversations: they stay off this list.
  const shown = threads?.filter((t) => t.last_body || !["confirmed", "cancelled", "refunded"].includes(t.status));

  return (
    <div className={isBizApp ? "app biz-app" : "app"} style={isBizApp ? undefined : { background: "var(--card)" }}>
      {isBizApp
        ? <BizHero label="Messages" />
        : <header className="tab-head"><h1>Messages</h1></header>}
      {!threads && <Loading failed={failed} onRetry={load} />}
      {shown && shown.length > 0 && <div className={isBizApp ? "band band-em grow" : undefined}><div className="threads seg seg-pad msg-seg">
        {shown.map((t) => (
          <button key={`${t.job_id}/${t.thread_worker}`} className={`thread${Number(t.unread) > 0 ? " unread" : ""}`} onClick={() => go(`/messages/${t.job_id}/${t.thread_worker}`)}>
            <span className="ph">{avatarUrl(t.other_photo) ? <img src={avatarUrl(t.other_photo)!} alt="" /> : (t.other_name ?? "").trim().charAt(0).toUpperCase()}</span>
            <span className="t">
              <span className="row between" style={{ gap: 10 }}><b>{t.other_name}</b><span className="w">{when(t.last_at)}</span></span>
              <span className="j">{t.title}, {STATUS[t.status] ?? t.status}</span>
              <span className="row between" style={{ gap: 10 }}>
                <span className="l">{t.last_body ? `${t.last_from_me ? "You: " : ""}${t.last_body}` : "No messages yet"}</span>
                {Number(t.unread) > 0 && <span className="count">{t.unread}</span>}
              </span>
            </span>
          </button>
        ))}
      </div></div>}
      {shown && shown.length === 0 && (
        <Empty title="No messages yet" line={isBizApp ? (leads ? "Message a customer from their page in Customers." : "Send a quote from Leads, then chat with the customer here.") : "Once a job is booked, you can chat here."}>
          {isBizApp && (leads ? <button className="btn primary mm-empty-go" onClick={() => go("/quotes")}>See customers</button>
            : <button className="btn primary mm-empty-go" onClick={() => go("/leads")}>See leads</button>)}
          {!isBizApp && (profile?.is_worker
            ? <button className="btn primary mm-empty-go" onClick={() => go("/work")}>Find work</button>
            : <button className="btn primary mm-empty-go" onClick={() => go("/post")}>Post a job</button>)}
        </Empty>
      )}
      <TabBar on="messages" />
      {open && (
        <ChatScreen jobId={open.job_id} me={session.user.id} workerId={open.thread_worker ?? undefined} otherName={open.other_name} otherPhoto={open.other_photo}
          sub={`${open.title}, ${STATUS[open.status] ?? open.status}`}
          onBack={() => { load(); go("/messages", true); }}
          onViewJob={async () => {
            const { data } = await sb.from("jobs").select("customer_id,status").eq("id", open.job_id).maybeSingle();
            // A worker's job still being done or wrapped up opens on Do work; a finished one is in Profile > Work, Past jobs.
            const live = ["accepted", "in_progress", "finished", "disputed"].includes(data?.status ?? "");
            go(isBizApp ? "/quotes" : data?.customer_id === session.user.id ? `/job/${open.job_id}` : live ? "/work" : "/settings?work=1");
          }} />
      )}
    </div>
  );
}
