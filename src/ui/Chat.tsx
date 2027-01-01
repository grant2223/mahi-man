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

// What a message's file is, from its path: voice notes are saved as voice-…, videos keep their video extension.
const isVoice = (p: string) => /\/voice-/.test(p);
const isVideo = (p: string) => !isVoice(p) && /\.(mp4|mov|webm|m4v)$/i.test(p);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// In-app messages, full screen: neither side ever sees the other's phone number or email.
// Each job has one thread per worker: the booked worker, or, on a trade job, each tradie who sent a price.
export function ChatScreen({ jobId, me, otherName, otherPhoto, sub, onBack, onViewJob, workerId, quick }: {
  jobId: string; me: string; otherName: string; otherPhoto?: string | null; sub?: string; onBack: () => void; onViewJob?: () => void; workerId?: string;
  // One-tap replies above the message bar (the worker's side: on my way, running late, I'm here).
  quick?: string[];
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
  const box = useRef<HTMLTextAreaElement>(null);
  // The message box fits what's typed (and shrinks back once it's sent).
  useEffect(() => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 132)}px`; }, [text]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Without a worker given, the thread is the booked worker's.
  // Messages close once a job is done or called off (the database stops them), so say so instead of a box that can't send.
  const [closed, setClosed] = useState<string | null>(null);
  const [closesAt, setClosesAt] = useState(0);
  // When the hour is up, the chat closes on screen too.
  useEffect(() => {
    if (!closesAt) return;
    const t = setTimeout(() => setClosed("Job done"), Math.max(0, closesAt - Date.now()));
    return () => clearTimeout(t);
  }, [closesAt]);
  useEffect(() => {
    sb.from("jobs").select("worker_id,status,confirmed_at,finished_at").eq("id", jobId).single().then(({ data }) => {
      if (!workerId) setThread((data?.worker_id as string | null) ?? null);
      const st = String(data?.status ?? "");
      // A done job keeps its messages open for an hour, in case something comes up (Grant, 2 Jan 2027).
      const doneAt = Date.parse(String(data?.confirmed_at ?? data?.finished_at ?? ""));
      const shut = st === "confirmed" && doneAt ? doneAt + 3600e3 : 0;
      if (st === "confirmed" && shut > Date.now()) { setClosed(null); setClosesAt(shut); }
      else setClosed(["confirmed", "refunded"].includes(st) ? "Job done"
        : ["cancelled", "expired"].includes(st) ? "Job called off" : null);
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

  async function send(photo?: string, given?: string) {
    const body = (given ?? text).trim() || (photo ? "Photo" : "");
    if (!body || !thread) return;
    setText(""); setErr("");
    const { data, error } = await sb.from("messages").insert({ job_id: jobId, sender_id: me, body, photo_path: photo ?? null, thread_worker: thread }).select("id,sender_id,body,created_at,photo_path,thread_worker").single();
    if (!error && data) setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data as Msg]));
    // Not sent: the words go back in the box, so nothing is lost.
    else { if (!photo) setText((t) => t || body); setErr("Your message didn't send. Check your signal and try again."); }
  }

  // A photo or a video from the + button. Photos are shrunk; videos go as they are (up to 50 MB, about a minute).
  async function sendFile(f: File | Blob | undefined, kind: "pic" | "voice" = "pic") {
    if (!f) return;
    const video = kind === "pic" && f.type.startsWith("video/");
    if (f.size > 50 * 1024 * 1024) { setErr(video ? "That video is too long. Keep it under a minute." : "That file is too big to send."); return; }
    setBusy(true); setErr("");
    try {
      let blob: Blob = f, ext = "jpg", type = "image/jpeg";
      if (kind === "voice") { type = f.type.split(";")[0] || "audio/mp4"; ext = type.includes("webm") ? "webm" : "m4a"; }
      else if (video) { type = f.type || "video/mp4"; ext = type.includes("quicktime") ? "mov" : type.includes("webm") ? "webm" : "mp4"; }
      else { try { blob = await shrinkImage(f as File); } catch { /* keep */ } }
      const p = `${me}/${kind === "voice" ? "voice" : "msg"}-${jobId}-${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from("job-media").upload(p, blob, { contentType: type });
      if (error) setErr(kind === "voice" ? "Your voice message didn't send. Try again." : "That didn't send. Check your signal and try again.");
      else await send(p, kind === "voice" ? "Voice message" : video ? "Video" : undefined);
    } catch { setErr("That didn't send. Check your signal and try again."); } finally { setBusy(false); }
  }

  // Voice messages: tap the mic to record, then send or cancel. Two minutes at most.
  const [rec, setRec] = useState<{ r: MediaRecorder; started: number } | null>(null);
  const [recSecs, setRecSecs] = useState(0);
  const chunks = useRef<Blob[]>([]);
  const keep = useRef(false);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => { const n = (Date.now() - rec.started) / 1000; setRecSecs(n); if (n >= 120) stopRec(true); }, 250);
    return () => clearInterval(t);
  }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps
  async function startRec() {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunks.current = []; keep.current = false;
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || type || "audio/mp4" });
        if (keep.current && blob.size > 0) void sendFile(blob, "voice");
      };
      r.start();
      setRecSecs(0); setRec({ r, started: Date.now() });
    } catch { setErr("Mahi Man needs your microphone for voice messages. Turn it on in your phone's Settings."); }
  }
  function stopRec(send: boolean) {
    if (!rec) return;
    keep.current = send && (Date.now() - rec.started) > 700;
    rec.r.stop(); setRec(null);
  }

  const photo = avatarUrl(otherPhoto);
  const first = otherName.trim().replace(/ [A-Z]\.$/, "").split(" ")[0];
  const face = (cls: string) => <span className={cls}>{photo ? <img src={photo} alt="" /> : otherName.trim().charAt(0).toUpperCase()}</span>;
  let lastDay = "";
  return (
    <div className="screen chat chat2" role="dialog" aria-label={`Messages with ${otherName}`}>
      {/* Who you're talking to, on the brand's dark hero: their face, their name, the job. */}
      <div className="chat2-top">
        <button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button>
        {face("chat2-face")}
        <span className="chat2-who"><b>{otherName}</b>{sub && <span>{sub}</span>}</span>
        {onViewJob && !closed && <button className="chat2-job" onClick={onViewJob}>View job</button>}
      </div>
      <div className="chat-body chat2-body">
        <p className="chat2-safe">{Icon.lock("#98a2b3")}Your number is never shared.</p>
        {loadFailed && msgs.length === 0 && <Loading failed onRetry={() => setTries((n) => n + 1)} />}
        {!loadFailed && !closed && msgs.length === 0 && (
          <div className="chat2-empty">{face("chat2-face big")}<b>Say hi to {first}</b><span>Ask anything about the job.</span></div>
        )}
        {msgs.map((m, i) => {
          const dd = day(m.created_at);
          const showDay = dd !== lastDay;
          lastDay = dd;
          const mine = m.sender_id === me;
          // Their face sits beside the last message of each run, like iMessage and WhatsApp.
          const next = msgs[i + 1];
          const lastOfRun = !next || next.sender_id !== m.sender_id || day(next.created_at) !== dd;
          return (
            <div key={m.id} className={`chat2-row${mine ? " me" : ""}${lastOfRun ? " end" : ""}`}>
              {showDay && <span className="chat-day chat2-day">{dd}</span>}
              <div className="chat2-line">
                {!mine && (lastOfRun ? face("chat2-face sm") : <span className="chat2-gap" />)}
                {m.photo_path && isVoice(m.photo_path)
                  ? <div className={mine ? "bubble me voice" : "bubble voice"}>{Icon.mic(mine ? "#fff" : "var(--emerald)", 20)}{urls[m.photo_path] ? <audio src={urls[m.photo_path]} controls preload="metadata" /> : <span>Voice message</span>}</div>
                  : m.photo_path && isVideo(m.photo_path)
                  ? <div className={mine ? "bubble me pic" : "bubble pic"}>{urls[m.photo_path] ? <video src={urls[m.photo_path]} controls playsInline preload="metadata" /> : "Video"}</div>
                  : m.photo_path
                  ? <PhotoLink className={mine ? "bubble me pic" : "bubble pic"} url={urls[m.photo_path]}>{urls[m.photo_path] ? <img src={urls[m.photo_path]} alt="Photo" /> : "Photo"}</PhotoLink>
                  : <div className={mine ? "bubble me" : "bubble"}>{m.body}</div>}
              </div>
              {lastOfRun && <span className="chat-time">{time(m.created_at)}</span>}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {err && <p className="err" style={{ margin: 0, padding: "8px 16px 0" }}>{err}</p>}
      {/* A closed chat ends on a clear panel, not a grey line (Grant, 29 Dec): what happened, then the job. */}
      {closed ? <div className="chat-closed">
        <span className="chat-closed-i" aria-hidden="true">{closed === "Job done" ? Icon.tick("#0f6b4f") : Icon.cancel("#667085")}</span>
        <b>{closed}</b>
        <span>Messages are closed.</span>
        {onViewJob && <button className="btn primary" onClick={onViewJob}>View job</button>}
      </div> : <div className="chat2-foot">
        {closesAt > 0 && <p className="chat2-closes">Job done. Messages close at {time(new Date(closesAt).toISOString())}.</p>}
        {!!quick?.length && <div className="chat2-quick">{quick.map((q) => <button key={q} disabled={busy} onClick={() => void send(undefined, q)}>{q}</button>)}</div>}
        <div className="chat-compose chat2-compose">
          {rec ? <>
            <button className="chat2-cancel" onClick={() => stopRec(false)}>Cancel</button>
            <span className="chat2-rec"><i />{clock(recSecs)}</span>
          </> : <>
            <button className="sq" onClick={() => photoIn.current?.click()} disabled={busy} aria-label="Send a photo or video">{Icon.camera("var(--emerald)")}</button>
            {/* Grows with the message, up to about five lines, so the whole message can be read while typing. Return adds a
                line on a phone; on a computer Return sends and Shift+Return adds a line. */}
            <textarea ref={box} className="chat2-text" rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${first}`}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); void send(); } }} />
          </>}
          {/* Nothing typed: the round button records a voice message (WhatsApp's way). Typed: it sends. */}
          {rec ? <button className="sq go" onClick={() => stopRec(true)} aria-label="Send voice message">{Icon.arrow("#fff")}</button>
            : text.trim() ? <button className="sq go" onClick={() => send()} aria-label="Send">{Icon.arrow("#fff")}</button>
            : <button className="sq go mic" onClick={() => void startRec()} disabled={busy} aria-label="Record a voice message">{Icon.mic("#fff", 22)}</button>}
          <input ref={photoIn} type="file" accept="image/*,video/*" hidden onChange={(e) => { void sendFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div>}
    </div>
  );
}
