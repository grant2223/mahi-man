import { useEffect, useRef, useState } from "react";
import { PhotoLink } from "./PhotoView";
import { avatarUrl, mediaUrls, rpc, sb } from "../lib/supabase";
import { shrinkImage } from "../lib/format";
import { Icon, Loading } from "./kit";

interface Msg { id: string; sender_id: string; body: string; created_at: string; photo_path: string | null; thread_worker: string | null }

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m").toLowerCase();
const day = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === new Date(now.getTime() - 864e5).toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "short" });
};

// In-app messages, full screen: neither side ever sees the other's phone number or email.
// Each job has one thread per worker: the booked worker, or, on a trade job, each tradie who sent a price.
export function ChatScreen({ jobId, me, otherName, otherPhoto, sub, onBack, onViewJob, workerId }: {
  jobId: string; me: string; otherName: string; otherPhoto?: string | null; sub?: string; onBack: () => void; onViewJob?: () => void; workerId?: string;
}) {
  const [thread, setThread] = useState<string | null>(workerId ?? null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // The messages couldn't load: Try again, never an empty chat.
  const [loadFailed, setLoadFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const photoIn = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Without a worker given, the thread is the booked worker's.
  // Messages close once a job is done or called off (the database stops them), so say so instead of a box that can't send.
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => {
    sb.from("jobs").select("worker_id,status").eq("id", jobId).single().then(({ data }) => {
      if (!workerId) setThread((data?.worker_id as string | null) ?? null);
      const st = String(data?.status ?? "");
      setClosed(["confirmed", "refunded"].includes(st) ? "This job is done, so messages are closed."
        : ["cancelled", "expired"].includes(st) ? "This job was called off, so messages are closed." : null);
    });
    if (workerId) setThread(workerId);
  }, [jobId, workerId]);

  useEffect(() => {
    if (!thread) return;
    sb.from("messages").select("id,sender_id,body,created_at,photo_path,thread_worker").eq("job_id", jobId).eq("thread_worker", thread).order("created_at")
      .then(({ data, error }) => { if (error) { setLoadFailed(true); return; } setLoadFailed(false); setMsgs((data ?? []) as Msg[]); }, () => setLoadFailed(true));
    rpc("mark_read", { p_job: jobId }).then(() => window.dispatchEvent(new Event("mm:read"))).catch(() => {});
    const ch = sb.channel(`msgs-${jobId}-${thread}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `job_id=eq.${jobId}` }, (p) => {
        const n = p.new as Msg;
        if (n.thread_worker !== thread) return;
        setMsgs((m) => (m.some((x) => x.id === n.id) ? m : [...m, n]));
        rpc("mark_read", { p_job: jobId }).then(() => window.dispatchEvent(new Event("mm:read"))).catch(() => {});
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [jobId, thread, tries]);

  useEffect(() => {
    const need = msgs.map((m) => m.photo_path).filter((p): p is string => !!p && !urls[p]);
    if (need.length) mediaUrls(need).then((u) => setUrls((x) => ({ ...x, ...u })));
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs]);

  async function send(photo?: string) {
    const body = text.trim() || (photo ? "Photo" : "");
    if (!body || !thread) return;
    setText(""); setErr("");
    const { data, error } = await sb.from("messages").insert({ job_id: jobId, sender_id: me, body, photo_path: photo ?? null, thread_worker: thread }).select("id,sender_id,body,created_at,photo_path,thread_worker").single();
    if (!error && data) setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data as Msg]));
    // Not sent: the words go back in the box, so nothing is lost.
    else { if (!photo) setText((t) => t || body); setErr("Your message didn't send. Check your signal and try again."); }
  }

  async function sendPhoto(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      let blob: Blob = f;
      try { blob = await shrinkImage(f); } catch { /* keep */ }
      const p = `${me}/msg-${jobId}-${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from("job-media").upload(p, blob, { contentType: "image/jpeg" });
      if (error) setErr("The photo didn't send. Check your signal and try again.");
      else await send(p);
    } catch { setErr("The photo didn't send. Check your signal and try again."); } finally { setBusy(false); }
  }

  const photo = avatarUrl(otherPhoto);
  let lastDay = "";
  return (
    <div className="screen chat" role="dialog" aria-label={`Messages with ${otherName}`}>
      <div className="chat-top">
        <button className="back" onClick={onBack} aria-label="Back">{Icon.back("var(--ink)")}</button>
        <span className="ph">{photo ? <img src={photo} alt="" /> : otherName.trim().charAt(0).toUpperCase()}</span>
        <span className="t"><b>{otherName}</b>{sub && <span>{sub}</span>}</span>
        {onViewJob && <button className="btn stone small" onClick={onViewJob}>View job</button>}
      </div>
      <div className="chat-body">
        {loadFailed && msgs.length === 0 && <Loading failed onRetry={() => setTries((n) => n + 1)} />}
        {!loadFailed && msgs.length === 0 && <p className="muted small" style={{ textAlign: "center", margin: "24px 0" }}>Messages stay in the app. Your number is never shared.</p>}
        {msgs.map((m) => {
          const dd = day(m.created_at);
          const showDay = dd !== lastDay;
          lastDay = dd;
          const mine = m.sender_id === me;
          return (
            <div key={m.id} className="chat-item" style={{ alignSelf: mine ? "flex-end" : "flex-start" }}>
              {showDay && <span className="chat-day">{dd}</span>}
              {m.photo_path
                ? <PhotoLink className={mine ? "bubble me pic" : "bubble pic"} url={urls[m.photo_path]}>{urls[m.photo_path] ? <img src={urls[m.photo_path]} alt="Photo" /> : "Photo"}</PhotoLink>
                : <div className={mine ? "bubble me" : "bubble"}>{m.body}</div>}
              <span className="chat-time" style={{ alignSelf: mine ? "flex-end" : "flex-start" }}>{time(m.created_at)}</span>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {err && <p className="err" style={{ margin: 0, padding: "8px 16px 0" }}>{err}</p>}
      {closed ? <p className="chat-closed">{closed}</p> : <div className="chat-compose">
        <button className="sq" onClick={() => photoIn.current?.click()} disabled={busy} aria-label="Send a photo">{Icon.camera("var(--emerald)")}</button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${otherName.trim().replace(/ [A-Z]\.$/, "")}`} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="sq go" onClick={() => send()} aria-label="Send">{Icon.arrow("#fff")}</button>
        <input ref={photoIn} type="file" accept="image/*" hidden onChange={(e) => { sendPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      </div>}
    </div>
  );
}
