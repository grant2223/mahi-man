import { useEffect, useRef, useState } from "react";
import { mediaUrls, rpc, sb, errText } from "../lib/supabase";
import { Icon, Loading, Screen, sure, useToast } from "../ui/kit";
import { go } from "../lib/router";
import { isBizApp } from "../lib/app";

/* Your business page: what customers see on a business's profile. A 30-second video, the logo, one line about the business,
   and photos of their work. Nothing shows until Mahi Man has checked it: no phone numbers, emails, websites or social handles
   anywhere, because every booking goes through Mahi Man. */

type Status = "checking" | "live" | "rejected";
interface Item { id: number; path: string | null; text: string | null; poster: string | null; seconds: number | null; status: Status; reason: string | null }
export interface BizPage { worker_id: string; name: string | null; logo: Item | null; video: Item | null; about: Item | null; photos: { live: number; checking: number; rejected: number } }

const MAX_SECONDS = 30;
const MAX_MB = 80;

const said = (i: Item | null) =>
  !i ? null : i.status === "live" ? <span className="bp-st live">{Icon.tick("var(--emerald)", 16)}Live</span>
    : i.status === "checking" ? <span className="bp-st">We're checking it. This usually takes a day.</span>
    : <span className="bp-st no">Not approved{i.reason ? `: ${i.reason}` : ""}</span>;

// Read a video's length and a still from 1 second in, on the phone, before it uploads.
function readVideo(f: File): Promise<{ seconds: number; still: Blob | null }> {
  return new Promise((res, rej) => {
    const v = document.createElement("video");
    v.preload = "metadata"; v.muted = true; v.playsInline = true;
    v.src = URL.createObjectURL(f);
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, v.duration / 2); };
    v.onseeked = () => {
      const c = document.createElement("canvas");
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext("2d")?.drawImage(v, 0, 0);
      c.toBlob((b) => { URL.revokeObjectURL(v.src); res({ seconds: v.duration, still: b }); }, "image/jpeg", 0.85);
    };
    v.onerror = () => rej(new Error("That video can't be read. Try another one."));
  });
}

export function BusinessPage({ onBack, onPhotos }: { onBack: () => void; onPhotos: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<BizPage | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [about, setAbout] = useState("");
  const [busy, setBusy] = useState<"" | "video" | "logo" | "about">("");
  const [rules, setRules] = useState(false);
  const vid = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null), logo = useRef<HTMLInputElement>(null);

  const load = async () => {
    const r = await rpc<BizPage>("business_page_mine");
    setD(r); setAbout(r.about?.text ?? "");
    setUrls(await mediaUrls([r.logo?.path, r.video?.path, r.video?.poster].filter((x): x is string => !!x)));
  };
  const [failed, setFailed] = useState(false);
  const first = () => { setFailed(false); load().catch((e) => { setFailed(true); toast(errText(e), "err"); }); };
  useEffect(first, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function put(file: Blob, name: string) {
    const path = `${d!.worker_id}/biz/${Date.now()}-${name}`;
    const { error } = await sb.storage.from("job-media").upload(path, file, { contentType: file.type || undefined });
    if (error) throw error;
    return path;
  }
  async function addVideo(f: File | undefined) {
    if (!f || !d) return;
    if (f.size > MAX_MB * 1024 * 1024) { toast(`That video is too big. Keep it under ${MAX_MB} MB.`); return; }
    setBusy("video");
    try {
      const { seconds, still } = await readVideo(f);
      if (seconds > MAX_SECONDS + 0.5) { toast(`Videos can be up to ${MAX_SECONDS} seconds long. Trim it on your phone and try again.`); return; }
      const path = await put(f, "video." + (f.name.split(".").pop() || "mp4"));
      const poster = still ? await put(still, "still.jpg") : null;
      await rpc("business_media_add", { p_kind: "video", p_path: path, p_poster: poster, p_seconds: Math.round(seconds), p_text: null });
      toast("Sent. It will show on your page once we've checked it.");
      await load();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(""); }
  }
  async function addLogo(f: File | undefined) {
    if (!f || !d) return;
    setBusy("logo");
    try {
      const path = await put(f, "logo." + (f.name.split(".").pop() || "jpg"));
      await rpc("business_media_add", { p_kind: "logo", p_path: path, p_poster: null, p_seconds: null, p_text: null });
      toast("Sent. It will show on your page once we've checked it.");
      await load();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(""); }
  }
  async function saveAbout() {
    setBusy("about");
    try {
      await rpc("business_media_add", { p_kind: "about", p_path: null, p_poster: null, p_seconds: null, p_text: about.trim() });
      toast("Saved. It will show on your page once we've checked it.");
      await load();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(""); }
  }
  async function remove(i: Item) {
    if (!(await sure({ title: "Remove this from your page?", body: "Customers won't see it any more.", yes: "Yes, remove it" }))) return;
    try { await rpc("business_media_remove", { p_id: i.id }); await load(); } catch (e) { toast(errText(e), "err"); }
  }

  if (!d) return <Screen title="Your business page" onBack={onBack}><Loading failed={failed} onRetry={first} /></Screen>;
  const v = d?.video ?? null, lg = d?.logo ?? null;
  const ph = d?.photos ?? { live: 0, checking: 0, rejected: 0 };
  return (
    <Screen title="Your business page" onBack={onBack}
      right={d && !isBizApp ? <button className="btn stone small" onClick={() => go(`/w/${d.worker_id}`)}>Preview</button> : undefined}>
      <div className="screen-body bp">
        <section className="bp-sec">
          <div className="bp-h"><h2 className="sh">Video</h2><span className="bp-k">Up to {MAX_SECONDS} seconds</span></div>
          <div className="bp-vid" style={v?.poster && urls[v.poster] ? { backgroundImage: `url("${urls[v.poster]}")` } : undefined}>
            {v ? <span className="bz-play">{Icon.play("#fff")}</span> : <span className="bp-empty">{Icon.video("rgba(255,255,255,.8)")}Say who you are and show your work</span>}
          </div>
          {said(v)}
          <div className="bp-btns">
            {v ? <>
              <button className="btn stone" onClick={() => remove(v)}>{Icon.x("currentColor")}Remove</button>
              <button className="btn primary" disabled={busy === "video"} onClick={() => vid.current?.click()}>{Icon.video("#fff")}{busy === "video" ? "Sending…" : "Replace"}</button>
            </> : <>
              <button className="btn stone" disabled={busy === "video"} onClick={() => vid.current?.click()}>{Icon.video("currentColor")}Choose video</button>
              <button className="btn primary" disabled={busy === "video"} onClick={() => cam.current?.click()}>{Icon.camera("#fff")}{busy === "video" ? "Sending…" : "Record now"}</button>
            </>}
          </div>
          <input ref={vid} type="file" accept="video/*" hidden onChange={(e) => { addVideo(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cam} type="file" accept="video/*" capture="environment" hidden onChange={(e) => { addVideo(e.target.files?.[0]); e.target.value = ""; }} />
        </section>

        <section className="bp-sec">
          <div className="bp-row">
            {lg?.path && urls[lg.path] ? <img className="bz-logo" src={urls[lg.path]} alt="" /> : <span className="bp-nologo">{Icon.camera("var(--muted)")}</span>}
            <div className="bp-rt"><h2 className="sh">Logo</h2>{said(lg) ?? <span className="bp-st">A square logo works best</span>}</div>
            <button className="btn stone small" disabled={busy === "logo"} onClick={() => logo.current?.click()}>{lg ? "Replace" : "Add"}</button>
          </div>
          <input ref={logo} type="file" accept="image/*" hidden onChange={(e) => { addLogo(e.target.files?.[0]); e.target.value = ""; }} />
        </section>

        <section className="bp-sec">
          <div className="bp-h"><h2 className="sh">About your business</h2><span className="bp-k">{about.length}/140</span></div>
          <textarea className="bp-about" value={about} maxLength={140} rows={3} placeholder="Say what you do and how long you've been doing it"
            onChange={(e) => setAbout(e.target.value)} />
          {said(d?.about ?? null)}
          {about.trim() !== (d?.about?.text ?? "") && <div className="bp-btns one"><button className="btn primary" disabled={busy === "about" || !about.trim()} onClick={saveAbout}>{Icon.tick("#fff", 20)}Save</button></div>}
        </section>

        <section className="bp-sec">
          <div className="bp-row">
            <div className="bp-rt"><h2 className="sh">Work photos</h2>
              <span className="bp-st">{[`${ph.live} live`, ph.checking ? `${ph.checking} being checked` : "", ph.rejected ? `${ph.rejected} not approved` : ""].filter(Boolean).join(", ")}</span></div>
            <button className="btn stone small" onClick={onPhotos}>Add photos</button>
          </div>
        </section>

        <section className="bp-sec bp-rule">
          <span>{Icon.lock("var(--emerald)")}<b>No phone numbers, emails or websites</b></span>
          <button className="bp-i" onClick={() => setRules(true)} aria-label="What we check">{Icon.info("var(--muted)", 22)}</button>
        </section>
      </div>
      {rules && (
        <Screen title="What we check" onBack={() => setRules(false)}>
          <div className="screen-body bp-rules">
            <p>Every booking goes through Mahi Man, so your page can't show a way to contact you directly.</p>
            <p>That means no phone numbers, emails, websites or social media handles in your video, photos, logo or about line. That includes signs on your ute, shirts, business cards and anything you say in the video.</p>
            <p>We check everything before it goes on your page, usually within a day. If something isn't approved, we tell you why so you can fix it.</p>
          </div>
        </Screen>
      )}
    </Screen>
  );
}
