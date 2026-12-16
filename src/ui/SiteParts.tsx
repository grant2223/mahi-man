import { useEffect, useState } from "react";
import { Icon } from "./kit";
import { Phone, type Shot } from "./AppFrames";

/* The parts /business and /tradies are built from (redesign, 16 Dec, Grant: "super clean, super clear").
   Both pages have the same structure, each in its own colour: tone "green" (Mahi Man, Get help) or "lime" (Business, Get work).
   MOCK: ?hero=2 shows the split hero (words on white, photo and app beside them) instead of the full-photo hero. */

export type Tone = "green" | "lime";
export const heroOpt = (): 1 | 2 => (new URLSearchParams(location.search).get("hero") === "2" ? 2 : 1);

export function SHead({ k, title, line, tone = "green" }: { k?: string; title: string; line?: string; tone?: Tone }) {
  return <div className={`sp-head ${tone}`}>{k && <small>{k}</small>}<h2>{title}</h2>{line && <p>{line}</p>}</div>;
}

// The hero. 1: a full-width photo that changes every 2.5 seconds, the words on its dark fade (the front-page exception).
// 2: the words on white, a big photo beside them with the app in front of it.
export function Hero({ h1, line, slides, cta, shot, tone }: { h1: string; line: string; slides: [string, string][]; cta: React.ReactNode; shot: Shot; tone: Tone }) {
  const [slide, setSlide] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => { if (hold) return; const t = setInterval(() => setSlide((x) => (x + 1) % slides.length), 2500); return () => clearInterval(t); }, [hold, slides.length]);
  const pick = (k: number) => { setSlide(k); setHold(true); window.setTimeout(() => setHold(false), 6000); };
  const dots = <div className="bz-dots">{slides.map(([label], k) => <button key={label} className={k === slide ? "on" : ""} onClick={() => pick(k)} aria-label={label} />)}</div>;
  if (heroOpt() === 2) return (
    <section className={`sp-hero2 ${tone}`}>
      <div className="ld-wrap sp-hero2-in">
        <div className="sp-hero2-tx">
          <h1>{h1}</h1>
          <p>{line}</p>
          {cta}
        </div>
        <div className="sp-hero2-pic" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
          <div className="sp-hero2-photo">{slides.map(([label, src], k) => <img key={src} className={k === slide ? "on" : ""} src={src} alt={label} loading={k < 2 ? "eager" : "lazy"} />)}</div>
          <Phone shot={shot} className="sp-hero2-phone" />
          <div className="sp-hero2-cap"><b key={slide}>{slides[slide][0]}</b>{dots}</div>
        </div>
      </div>
    </section>
  );
  return (
    <section className="bz-hero3 sp-hero1" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      {slides.map(([label, src], k) => <img key={src} className={k === slide ? "on" : ""} src={src} alt={label} loading={k < 2 ? "eager" : "lazy"} />)}
      <div className="bz-hero3-in ld-wrap">
        <h1>{h1}</h1>
        <p className="sp-hero1-line">{line}</p>
        <p className="bz-use" key={slide}>{slides[slide][0]}</p>
        {cta}
        {dots}
      </div>
    </section>
  );
}

// How it works: three photos, a numbered circle and a few words each. [photo, title, line]
export function Steps({ title, items, tone }: { title: string; items: [string, string, string][]; tone: Tone }) {
  return (
    <section className="ld-wrap sp-sec">
      <SHead k="How it works" title={title} tone={tone} />
      <div className={`sp-steps ${tone}`}>
        {items.map(([src, b, s], i) => (
          <figure key={b}>
            <img src={src} alt="" loading="lazy" />
            <figcaption><span className="sp-n">{i + 1}</span><b>{b}</b><small>{s}</small></figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

// Questions: words as tabs, then every answer open on its own designed card, and one card to email us.
export function Questions({ groups, tone, mail }: { groups: [string, [string, string][]][]; tone: Tone; mail: string }) {
  const [tab, setTab] = useState(0);
  return (
    <section className="ld-wrap sp-sec">
      <SHead k="Questions" title="Common questions" tone={tone} />
      <div className={`sp-tabs ${tone}`}>{groups.map(([g], i) => <button key={g} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>{g}</button>)}</div>
      <div className="sp-qa">
        {groups[tab][1].map(([q, a]) => <div key={q} className="sp-card"><b>{q}</b><p>{a}</p></div>)}
        <div className={`sp-card sp-ask ${tone}`}>
          <img src="/mascot.png" alt="" />
          <b>Still have a question?</b>
          <span>Email us and we'll answer.</span>
          <a className="btn primary" href={mail}>{Icon.mail("#fff")} Email us</a>
        </div>
      </div>
    </section>
  );
}
