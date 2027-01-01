import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { avatarUrl } from "../lib/supabase";
import { initials } from "../lib/format";
import sym_pin from "@material-symbols/svg-500/rounded/location_on-fill.svg?raw";
import sym_mail from "@material-symbols/svg-500/rounded/mail-fill.svg?raw";
import sym_search from "@material-symbols/svg-500/rounded/search-fill.svg?raw";
import sym_arrow from "@material-symbols/svg-500/rounded/arrow_forward-fill.svg?raw";
import sym_back from "@material-symbols/svg-500/rounded/arrow_back-fill.svg?raw";
import sym_tick from "@material-symbols/svg-500/rounded/check-fill.svg?raw";
import sym_chevron from "@material-symbols/svg-500/rounded/chevron_right-fill.svg?raw";
import sym_msg from "@material-symbols/svg-500/rounded/chat-fill.svg?raw";
import sym_repeat from "@material-symbols/svg-500/rounded/repeat-fill.svg?raw";
import sym_camera from "@material-symbols/svg-500/rounded/photo_camera-fill.svg?raw";
import sym_lock from "@material-symbols/svg-500/rounded/lock-fill.svg?raw";
import sym_shield from "@material-symbols/svg-500/rounded/shield-fill.svg?raw";
import sym_mic from "@material-symbols/svg-500/rounded/mic-fill.svg?raw";
import sym_video from "@material-symbols/svg-500/rounded/videocam-fill.svg?raw";
import sym_play from "@material-symbols/svg-500/rounded/play_arrow-fill.svg?raw";
import sym_card from "@material-symbols/svg-500/rounded/credit_card-fill.svg?raw";
import sym_clockLine from "@material-symbols/svg-500/rounded/schedule-fill.svg?raw";
import sym_lockLine from "@material-symbols/svg-500/rounded/lock-fill.svg?raw";
import sym_filter from "@material-symbols/svg-500/rounded/tune-fill.svg?raw";
import sym_down from "@material-symbols/svg-500/rounded/keyboard_arrow_down-fill.svg?raw";
import sym_plus from "@material-symbols/svg-500/rounded/add-fill.svg?raw";
import sym_x from "@material-symbols/svg-500/rounded/close-fill.svg?raw";
import sym_cross from "@material-symbols/svg-500/rounded/close-fill.svg?raw";
import sym_spark from "@material-symbols/svg-500/rounded/stars-fill.svg?raw";
import sym_doc from "@material-symbols/svg-500/rounded/description-fill.svg?raw";
import sym_frame from "@material-symbols/svg-500/rounded/crop_free-fill.svg?raw";
import sym_sun from "@material-symbols/svg-500/rounded/light_mode-fill.svg?raw";
import sym_layers from "@material-symbols/svg-500/rounded/layers-fill.svg?raw";
import sym_shieldTick from "@material-symbols/svg-500/rounded/verified_user-fill.svg?raw";
import sym_idcard from "@material-symbols/svg-500/rounded/badge-fill.svg?raw";
import sym_face from "@material-symbols/svg-500/rounded/face-fill.svg?raw";
import sym_minus from "@material-symbols/svg-500/rounded/remove-fill.svg?raw";
import sym_cal from "@material-symbols/svg-500/rounded/calendar_month-fill.svg?raw";
import sym_clock from "@material-symbols/svg-500/rounded/schedule-fill.svg?raw";
import sym_flag from "@material-symbols/svg-500/rounded/flag-fill.svg?raw";
import sym_more from "@material-symbols/svg-500/rounded/more_horiz.svg?raw";
import sym_star from "@material-symbols/svg-500/rounded/star-fill.svg?raw";
import sym_share from "@material-symbols/svg-500/rounded/ios_share-fill.svg?raw";
import sym_info from "@material-symbols/svg-500/rounded/info-fill.svg?raw";
import sym_help from "@material-symbols/svg-500/rounded/help-fill.svg?raw";
import sym_person from "@material-symbols/svg-500/rounded/person-fill.svg?raw";
import sym_cancel from "@material-symbols/svg-500/rounded/cancel-fill.svg?raw";
import sym_bell from "@material-symbols/svg-500/rounded/notifications-fill.svg?raw";
import sym_warn from "@material-symbols/svg-500/rounded/warning-fill.svg?raw";
import sym_home from "@material-symbols/svg-500/rounded/home-fill.svg?raw";
import sym_star_line from "@material-symbols/svg-500/rounded/star.svg?raw";

/* ---------- Icons (stroke only, never boxed) ---------- */
const P = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/* ---------- Category icons (white line icons for the emerald tiles) ---------- */
const CAT: Record<string, ReactNode> = {
  cleaning: <><path d="M8 9h6l1 3v9H7v-9z" /><path d="M9 9V6h4l3-2v5" /><path d="M16 6h3M18 3.5l1.5-1M18 8.5l1.5 1" /><path d="M7 15h8" /></>,
  garden: <><path d="M12 21v-9" /><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6z" /><path d="M12 14c0-3-2.5-5-6-5 0 3 2.5 5 6 5z" /><path d="M5 21h14" /></>,
  moving: <><path d="M2 7h11v10H2z" /><path d="M13 10h4l3 3.5V17h-7" /><circle cx="6" cy="18" r="1.8" /><circle cx="16.5" cy="18" r="1.8" /></>,
  assembly: <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z" />,
  handyman: <><path d="M9.5 7.5L13 4l2 .5 4.5 4.5-2 2-1.5-1.5-3 3z" /><path d="M12.5 11L4.5 19a1.5 1.5 0 0 0 2 2l8-8" /></>,
  pets: <><ellipse cx="12" cy="16" rx="4.5" ry="3.8" /><circle cx="6" cy="10.5" r="1.8" /><circle cx="9.5" cy="6.5" r="1.8" /><circle cx="14.5" cy="6.5" r="1.8" /><circle cx="18" cy="10.5" r="1.8" /></>,
  errands: <><path d="M5 8h14l-1 13H6z" /><path d="M9 10V6a3 3 0 0 1 6 0v4" /></>,
  delivery: <><path d="M3 7.5l9-4 9 4v9l-9 4-9-4z" /><path d="M3 7.5l9 4 9-4" /><path d="M12 11.5v9" /><path d="M7.5 5.5l9 4" /></>,
  car: <><path d="M3 16v-4l2.5-5h13L21 12v4z" /><path d="M3 12h18" /><circle cx="7.5" cy="16.5" r="1.8" /><circle cx="16.5" cy="16.5" r="1.8" /></>,
  pool: <><path d="M8 15V4.5a1.5 1.5 0 0 1 3 0M16 15V4.5a1.5 1.5 0 0 0-3 0" /><path d="M8 8h8M8 12h8" /><path d="M2 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5" /><path d="M2 21.5c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5" /></>,
  // Shovel: General labour.
  labour: <><path d="M14 3l7 7" /><path d="M17.5 6.5L9 15" /><path d="M9 15l-2.5-.5-3 3a2.8 2.8 0 0 0 4 4l3-3L10 16z" /></>,
  // Name badge on a lanyard: Promo and event staff.
  promo: <><path d="M9 3l3 4 3-4" /><rect x="5" y="7" width="14" height="14" rx="2" /><circle cx="12" cy="12.5" r="2" /><path d="M8.5 18c.8-1.4 2-2 3.5-2s2.7.6 3.5 2" /></>,
  rubbish: <><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 14h10l1-14" /><path d="M10 11v6M14 11v6" /></>,
  maintenance: <><path d="M3 6h18v7H3z" /><path d="M6 10h12" /><path d="M7 17c0 1.5-1 2-1 3M12 17c0 1.5-1 2-1 3M17 17c0 1.5-1 2-1 3" /></>,
  events: <><path d="M7 3h10l-1 7a4 4 0 0 1-8 0z" /><path d="M12 14v7M8.5 21h7" /><path d="M7.5 7h9" /></>,
  kids: <><path d="M4 4h7v7H4zM13 13h7v7h-7z" /><path d="M16.5 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM4 20l3.5-7 3.5 7z" /></>,
  tech: <><path d="M4 5h16v11H4z" /><path d="M2 19h20" /><path d="M10 16v3M14 16v3" /></>,
  design: <><path d="M12 3l6 9-6 9-6-9z" /><path d="M12 3v7" /><circle cx="12" cy="12" r="1.6" /><path d="M8 21h8" /></>,
  web: <><path d="M3 5h18v14H3z" /><path d="M3 9h18" /><path d="M6 7h.01M8.5 7h.01" /><path d="M9.5 13l-2 2 2 2M14.5 13l2 2-2 2" /></>,
  writing: <><path d="M4 20l1-5L16 4l4 4L9 19z" /><path d="M14 6l4 4" /><path d="M4 20h7" /></>,
  camera: <><path d="M3 8h4l2-3h6l2 3h4v12H3z" /><circle cx="12" cy="13.5" r="3.8" /></>,
  admin: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4" /><path d="M9 12h7M9 15.5h7M9 19h4" /></>,
  accounting: <><path d="M5 3h14v18H5z" /><path d="M8 6h8v3H8z" /><path d="M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01" /></>,
  social: <><path d="M3 10v4h3l6 4V6L6 10z" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" /></>,
  fitness: <><path d="M6.5 6.5v11M17.5 6.5v11" /><path d="M3.5 9v6M20.5 9v6" /><path d="M6.5 12h11" /></>,
  barber: <><circle cx="6" cy="18" r="2.5" /><circle cx="6" cy="6" r="2.5" /><path d="M8 7.5L20 18M8 16.5L20 6" /></>,
  beauty: <><path d="M9 21h6V11H9z" /><path d="M10 11V7l4-3v7" /><path d="M9 15h6" /></>,
  cooking: <><path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" /><path d="M2 11h2M20 11h2" /><path d="M9 4c0 1.5 1 1.5 1 3M13 4c0 1.5 1 1.5 1 3" /></>,
  bike: <><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9L8.5 6H7M15 9l-3 7h-2" /></>,
  sewing: <><path d="M18 3L6 15" /><path d="M16.5 4.5a2 2 0 1 1 3 3" /><path d="M6 15c-2 1-3 3-2 5 2 1 4 0 5-2" /><path d="M12 21c3 0 5-1.5 8-1" /></>,
  other: <><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" /><path d="M19 17v4M17 19h4" /></>,
};
export function CatIcon({ name, size = 32, color = "#fff" }: { name: string | null | undefined; size?: number; color?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" {...P} stroke={color} strokeWidth="1.8" aria-hidden="true">{CAT[name ?? "other"] ?? CAT.other}</svg>;
}
const SYM = { pin: sym_pin, mail: sym_mail, search: sym_search, arrow: sym_arrow, back: sym_back, tick: sym_tick, chevron: sym_chevron, msg: sym_msg, repeat: sym_repeat, camera: sym_camera, lock: sym_lock, shield: sym_shield, mic: sym_mic, video: sym_video, play: sym_play, card: sym_card, clockLine: sym_clockLine, lockLine: sym_lockLine, filter: sym_filter, down: sym_down, plus: sym_plus, x: sym_x, cross: sym_cross, spark: sym_spark, doc: sym_doc, frame: sym_frame, sun: sym_sun, layers: sym_layers, shieldTick: sym_shieldTick, idcard: sym_idcard, face: sym_face, minus: sym_minus, cal: sym_cal, clock: sym_clock, flag: sym_flag, more: sym_more, star: sym_star, share: sym_share, info: sym_info, help: sym_help, person: sym_person, cancel: sym_cancel, bell: sym_bell, warn: sym_warn, home: sym_home, star_line: sym_star_line };
const symInner = (svg: string) => svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
function MSym({ svg, c, s }: { svg: string; c: string; s: number }) {
  return <svg width={s} height={s} viewBox="0 -960 960 960" fill={c} aria-hidden="true" style={{ flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: symInner(svg) }} />;
}
/* Every icon in the app: solid rounded (Google Material Symbols, filled, weight 500). Same calls as before. */
export const Icon = {
  pin: (c = "currentColor") => <MSym svg={SYM.pin} c={c} s={15} />,
  mail: (c = "currentColor") => <MSym svg={SYM.mail} c={c} s={20} />,
  search: (c = "currentColor") => <MSym svg={SYM.search} c={c} s={20} />,
  arrow: (c = "currentColor") => <MSym svg={SYM.arrow} c={c} s={20} />,
  back: (c = "currentColor") => <MSym svg={SYM.back} c={c} s={24} />,
  tick: (c = "currentColor", s = 22) => <MSym svg={SYM.tick} c={c} s={s} />,
  chevron: (c = "currentColor") => <MSym svg={SYM.chevron} c={c} s={20} />,
  msg: (c = "currentColor") => <MSym svg={SYM.msg} c={c} s={18} />,
  repeat: (c = "currentColor", s = 20) => <MSym svg={SYM.repeat} c={c} s={s} />,
  camera: (c = "currentColor") => <MSym svg={SYM.camera} c={c} s={20} />,
  lock: (c = "currentColor") => <MSym svg={SYM.lock} c={c} s={22} />,
  shield: (c = "currentColor") => <MSym svg={SYM.shield} c={c} s={24} />,
  mic: (c = "currentColor", s = 26) => <MSym svg={SYM.mic} c={c} s={s} />,
  video: (c = "currentColor") => <MSym svg={SYM.video} c={c} s={26} />,
  play: (c = "#fff") => <MSym svg={SYM.play} c={c} s={10} />,
  card: (c = "currentColor") => <MSym svg={SYM.card} c={c} s={26} />,
  clockLine: (c = "currentColor") => <MSym svg={SYM.clockLine} c={c} s={22} />,
  lockLine: (c = "currentColor") => <MSym svg={SYM.lockLine} c={c} s={22} />,
  filter: (c = "currentColor") => <MSym svg={SYM.filter} c={c} s={20} />,
  down: (c = "currentColor") => <MSym svg={SYM.down} c={c} s={20} />,
  plus: (c = "currentColor") => <MSym svg={SYM.plus} c={c} s={26} />,
  x: (c = "currentColor", s = 18) => <MSym svg={SYM.x} c={c} s={s} />,
  cross: (c = "currentColor") => <MSym svg={SYM.cross} c={c} s={20} />,
  spark: (c = "currentColor", s = 20) => <MSym svg={SYM.spark} c={c} s={s} />,
  doc: (c = "currentColor", s = 22) => <MSym svg={SYM.doc} c={c} s={s} />,
  frame: (c = "currentColor", s = 30) => <MSym svg={SYM.frame} c={c} s={s} />,
  sun: (c = "currentColor", s = 30) => <MSym svg={SYM.sun} c={c} s={s} />,
  layers: (c = "currentColor", s = 30) => <MSym svg={SYM.layers} c={c} s={s} />,
  shieldTick: (c = "currentColor", s = 16, _w?: number) => <MSym svg={SYM.shieldTick} c={c} s={s} />,
  idcard: (c = "currentColor") => <MSym svg={SYM.idcard} c={c} s={34} />,
  face: (c = "currentColor") => <MSym svg={SYM.face} c={c} s={34} />,
  minus: (c = "currentColor", s = 22) => <MSym svg={SYM.minus} c={c} s={s} />,
  cal: (c = "currentColor", s = 22) => <MSym svg={SYM.cal} c={c} s={s} />,
  clock: (c = "currentColor", s = 72) => <MSym svg={SYM.clock} c={c} s={s} />,
  flag: (c = "currentColor") => <MSym svg={SYM.flag} c={c} s={18} />,
  more: (c = "currentColor") => <MSym svg={SYM.more} c={c} s={26} />,
  star: (c = "currentColor", filled = false) => <MSym svg={filled ? SYM.star : SYM.star_line} c={c} s={34} />,
  share: (c = "currentColor", s = 22) => <MSym svg={SYM.share} c={c} s={s} />,
  info: (c = "currentColor", s = 20) => <MSym svg={SYM.info} c={c} s={s} />,
  help: (c = "currentColor", s = 20) => <MSym svg={SYM.help} c={c} s={s} />,
  person: (c = "currentColor", s = 22) => <MSym svg={SYM.person} c={c} s={s} />,
  cancel: (c = "currentColor", s = 22) => <MSym svg={SYM.cancel} c={c} s={s} />,
  bell: (c = "currentColor", s = 22) => <MSym svg={SYM.bell} c={c} s={s} />,
  warn: (c = "currentColor", s = 22) => <MSym svg={SYM.warn} c={c} s={s} />,
  home: (c = "currentColor", s = 22) => <MSym svg={SYM.home} c={c} s={s} />,
};

/* ---------- Loading: a spinning ring, shown wherever a page is still fetching ---------- */
// Every loading state gives up after 12 seconds with a way through, never a spinner forever.
// onRetry re-runs the load; without it, Try again reloads the screen.
export function Loading({ label = "Loading", failed, onRetry }: { label?: string; failed?: boolean; onRetry?: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 12000); return () => window.clearTimeout(t); }, []);
  if (failed || slow) return (
    <div className="load-fail" role="alert">
      <b>We couldn't load this page</b>
      <span>Check your connection, then try again.</span>
      <button className="btn primary small" onClick={() => { setSlow(false); if (onRetry) onRetry(); else location.reload(); }}>Try again</button>
    </div>
  );
  return <div className="loading" role="status" aria-label={label}><span className="spinner" /></div>;
}

/* ---------- Brand mark: house and tick ---------- */
// The Mahi Man mark: his head, as drawn on the mascot. `w` is its height in the header.
export function Logo({ w = 40 }: { w?: number; light?: boolean }) {
  return <img className="logo-mark" src="/mahi-head.png" width={w} height={w} alt="" aria-hidden="true" />;
}

/* ---------- Step header used by every booking and ID step ---------- */
export function StepHero({ step, of, title, sub, why, onBack }: { step?: number; of?: number; title: string; sub?: string; why?: string; onBack?: () => void }) {
  const [whyOpen, setWhyOpen] = useState(false);
  return (
    <section className="step-hero">
      <div className="top">
        {onBack ? <button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button> : <span />}
        {step && of ? <span className="count">Step {step} of {of}</span> : null}
        {why && <button className="of-i" onClick={() => setWhyOpen(true)} aria-label="Why we ask">{Icon.info("#fff", 22)}</button>}
      </div>
      {whyOpen && why && <WhyScreen text={why} onBack={() => setWhyOpen(false)} />}
      {step && of ? (
        <div className="bars" style={{ gridTemplateColumns: `repeat(${of}, minmax(0, 1fr))` }}>
          {Array.from({ length: of }, (_, i) => <span key={i} className={i < step ? "on" : ""} />)}
        </div>
      ) : null}
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </section>
  );
}

/* ---------- Ticket pieces ---------- */
export const Perf = () => <div className="perf"><i /></div>;

export function Tile({ name, photo, size = 56 }: { name: string; photo?: string | null; size?: number }) {
  const url = avatarUrl(photo);
  return (
    <span className="tile" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" /> : initials(name)}
    </span>
  );
}

/* ---------- Full-bleed screen (every menu, picker and sheet) ---------- */
// Every full-screen page has the emerald brand header. Emergency is red so it stands out; reports use dark ink.
// why: whenever a screen asks for something, an information dot in the header opens the reason, so nobody is asked for details without one.
export function Screen({ title, onBack, children, right, why, whyTitle, tone = "brand" }: { title: string; onBack: () => void; children: ReactNode; right?: ReactNode; why?: string; whyTitle?: string; brand?: boolean; tone?: "brand" | "danger" | "ink" | "lime" }) {
  const [whyOpen, setWhyOpen] = useState(false);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="screen" role="dialog" aria-label={title}>
      <div className={`screen-head brand ${tone}`}>
        <button className="back" onClick={onBack} aria-label="Back">{Icon.back("#fff")}</button>
        <h3>{title}</h3>
        {right}
        {why && <button className="of-i" onClick={() => setWhyOpen(true)} aria-label="Why we ask">{Icon.info(tone === "lime" ? "#101828" : "#fff", 22)}</button>}
      </div>
      {children}
      {whyOpen && why && <WhyScreen text={why} title={whyTitle} onBack={() => setWhyOpen(false)} />}
    </div>
  );
}

// The information dot opens this: why we ask, full screen.
export function WhyScreen({ text, title = "Why we ask", onBack }: { text: string; title?: string; onBack: () => void }) {
  return <Screen title={title} onBack={onBack}><div className="screen-body of-info"><p>{text}</p></div></Screen>;
}

/* ---------- Info button: a small (i) beside a label. Tapping it opens the full explanation on its own screen.
   Use it when a detail would crowd the page: keep one short line on the page, put the rest here. ---------- */
export function InfoButton({ title, text, color = "var(--muted)" }: { title: string; text: string; color?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="of-i" onClick={(e) => { e.stopPropagation(); setOpen(true); }} aria-label={title}>{Icon.info(color, 20)}</button>
      {open && <Screen title={title} onBack={() => setOpen(false)}><div className="screen-body of-info">{text.split("\n\n").map((t, i) => <p key={i}>{t}</p>)}</div></Screen>}
    </>
  );
}

/* ---------- Date field: looks like every other field, opens the phone's date wheel ---------- */
export function DateField({ label, value, onChange, min, max }: { label: string; value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const shown = value ? new Date(`${value}T00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : "";
  return (
    <label className="field date-field">
      <span className="row between" style={{ width: "100%" }}>
        <span className="stack" style={{ gap: 2 }}><span className="k">{label}</span><span className={shown ? "v" : "v ph"}>{shown || "DD / MM / YYYY"}</span></span>
        {Icon.down()}
      </span>
      <input type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} aria-label={label} />
    </label>
  );
}

/* ---------- Searchable dropdown, full bleed ---------- */
export interface Option { id: number | string; label: string; hint?: string; disabled?: boolean; right?: string; action?: () => void; keywords?: string[] }

export function SearchPicker(props: {
  title: string; options: Option[]; value: (number | string)[]; multi?: boolean;
  onClose: () => void; onChange: (v: (number | string)[]) => void; placeholder?: string;
  /** false for lists nobody types into, like times: the box only opened the keyboard over the list. */
  search?: boolean;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(props.value);
  const searchable = props.search !== false && props.options.filter((o) => !o.action).length > 8;
  // Action rows (like "Not in Cairns?") stay visible while searching, so there's always a way out.
  // Search matches the label, or any of the option's keywords (everyday job names like "move a piano"), every word typed.
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase(); const words = t.split(/\s+/).filter(Boolean);
    return props.options.filter((o) => o.action || o.label.toLowerCase().includes(t)
      || (words.length > 0 && (o.keywords ?? []).some((k) => { const l = k.toLowerCase(); return words.every((w) => l.includes(w)); })));
  }, [q, props.options]);
  const pick = (id: number | string) => {
    const opt = props.options.find((o) => o.id === id);
    if (opt?.action) { opt.action(); return; }
    if (!props.multi) { props.onChange([id]); props.onClose(); return; }
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };
  return (
    <Screen title={props.title} onBack={props.onClose}
      right={props.multi ? <button className="btn primary small" onClick={() => { props.onChange(sel); props.onClose(); }}>Save</button> : undefined}>
      {/* Short lists need no search: a box that opens the keyboard made the first tap on "Yes" only close it.
          Multi-pick lists (skills) don't open the keyboard either: the first tap on a row only closed it. */}
      {searchable && <div style={{ background: "var(--card)" }}>
        <label className="search">
          {Icon.search("var(--muted)")}
          <input autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={!props.multi} value={q} onChange={(e) => setQ(e.target.value)} placeholder={props.placeholder ?? "Search"} />
        </label>
      </div>}
      <div className="screen-body" style={{ background: "var(--card)" }}>
        {shown.map((o) => {
          const on = (props.multi ? sel : props.value).includes(o.id);
          return (
            <button key={o.id} className="opt" disabled={o.disabled} onClick={() => pick(o.id)} style={o.disabled ? { opacity: 0.45 } : undefined}>
              <span className="stack" style={{ gap: 2 }}>
                <b>{o.label}</b>
                {o.hint && <span className={o.action ? "small em" : "small muted light"}>{o.hint}</span>}
              </span>
              <span className="row" style={{ gap: 14 }}>
                {o.right !== undefined && <span className="t15 light muted">{o.right}</span>}
                <span className="on" style={{ width: 22, display: "flex" }}>{on && Icon.tick("var(--emerald)")}</span>
              </span>
            </button>
          );
        })}
        {shown.length === 0 && <p className="muted" style={{ padding: 20 }}>Nothing matches "{q}".</p>}
      </div>
    </Screen>
  );
}

/* ---------- Toast ---------- */
// The full-width strap across the top. "err" is for anything that didn't work: red, no tick.
type ToastKind = "ok" | "err" | "wait";
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: ToastKind; id: number } | null>(null);
  const show = useCallback((msg: string, kind: ToastKind = "ok") => {
    const id = Date.now() + Math.random();
    setT({ msg, kind, id });
    window.setTimeout(() => setT((cur) => (cur?.id === id ? null : cur)), kind === "err" ? 5000 : 4500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <SureHost />
      {t && <div className={`toast${t.kind === "err" ? " err" : ""}`} role={t.kind === "err" ? "alert" : "status"}>{t.kind === "ok" ? Icon.tick("#d2e34a", 30) : t.kind === "wait" ? Icon.clock("#d2e34a", 30) : null}{t.msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Empty screen ---------- */
// When a list has nothing in it yet: the mascot, one bold line, one line on what will show here, centred.
// Never a heading with a grey sentence under it on an empty page.
export function Empty({ title, line, children }: { title: string; line: string; children?: ReactNode }) {
  return (
    <div className="mm-empty">
      <img className="sure-face" src="/mascot.png" alt="" />
      <b>{title}</b>
      <span>{line}</span>
      {children}
    </div>
  );
}

/* ---------- Are you sure? ---------- */
// One check before anything that cancels, removes, stops or can't be undone, the same full screen everywhere
// (app, console, admin): what it is, what happens, then "Keep" or the red "Yes" button. `await sure({...})` gives true or false.
type SureAsk = { title: string; body?: string; yes: string; no?: string; danger?: boolean };
let openSure: ((a: SureAsk & { done: (ok: boolean) => void }) => void) | null = null;
export function sure(a: SureAsk): Promise<boolean> {
  return new Promise((done) => { if (openSure) openSure({ ...a, done }); else done(window.confirm(a.title)); });
}
function SureHost() {
  const [a, setA] = useState<(SureAsk & { done: (ok: boolean) => void }) | null>(null);
  useEffect(() => { openSure = setA; return () => { openSure = null; }; }, []);
  if (!a) return null;
  const end = (ok: boolean) => { a.done(ok); setA(null); };
  return (
    <div className="sure-screen" role="alertdialog" aria-label={a.title}>
      <Screen title="Are you sure?" onBack={() => end(false)}>
        <div className="screen-body" style={{ background: "var(--card)", display: "flex", flexDirection: "column", paddingTop: 16 }}>
          <div className="sure-mid">
            <img className="sure-face" src="/mascot.png" alt="" />
            <h2 className="sure-h">{a.title}</h2>
            {a.body && <p className="sure-p">{a.body}</p>}
          </div>
          <div className="actionbar">
            <button className="btn stone" style={{ flex: 1 }} onClick={() => end(false)}>{a.no ?? "Keep it"}</button>
            <button className={a.danger === false ? "btn primary" : "btn danger"} style={{ flex: 1 }} onClick={() => end(true)} autoFocus>{a.yes}</button>
          </div>
        </div>
      </Screen>
    </div>
  );
}

/* ---------- Hooks ---------- */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(t); }, [ms]);
  return now;
}

export function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="row" style={{ gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} onClick={() => onChange(n)} aria-label={`${n} star${n === 1 ? "" : "s"}`} style={{ background: "none", border: 0, padding: 2, cursor: "pointer" }}>
          {Icon.star(n <= value ? "var(--emerald)" : "var(--faint)", n <= value)}
        </button>
      ))}
    </div>
  );
}

/* ---------- Name: first, middle and last, never one free-text box ---------- */
export interface NameParts { first: string; middle: string; last: string }
export const emptyName: NameParts = { first: "", middle: "", last: "" };
export const nameError = (n: NameParts) => (!n.first.trim() ? "Add your first name." : !n.last.trim() ? "Add your last name." : "");
export const nameRow = (n: NameParts) => ({ first_name: n.first.trim(), middle_names: n.middle.trim() || null, last_name: n.last.trim() });

// bad: "first" or "last" turns that field red with the problem (msg) right under it (BRAND.md 7a).
export function NameFields({ value, onChange, bad, msg }: { value: NameParts; onChange: (n: NameParts) => void; bad?: "first" | "last" | null; msg?: string }) {
  const under = (k: "first" | "last") => bad === k && msg ? <p className="pf-badmsg" role="alert">{msg}</p> : null;
  return (
    <div className="stack">
      <div className={bad === "first" ? "pf-bad" : undefined}><label className="field"><span className="k">First name</span>
        <input value={value.first} onChange={(e) => onChange({ ...value, first: e.target.value })} autoComplete="given-name" autoCapitalize="words" /></label>{under("first")}</div>
      <label className="field"><span className="k">Middle names</span>
        <input value={value.middle} onChange={(e) => onChange({ ...value, middle: e.target.value })} autoComplete="additional-name" autoCapitalize="words" /></label>
      <div className={bad === "last" ? "pf-bad" : undefined}><label className="field"><span className="k">Last name</span>
        <input value={value.last} onChange={(e) => onChange({ ...value, last: e.target.value })} autoComplete="family-name" autoCapitalize="words" /></label>{under("last")}</div>
      <span className="small light muted">Enter your name as it appears on your passport or ID.</span>
    </div>
  );
}
