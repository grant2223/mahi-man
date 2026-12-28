import { Cannons } from "../bizapp/Lead";
import { Logo } from "../ui/kit";
import { initials, money } from "../lib/format";

// Mahi Man colours for the confetti: lime, white, emerald, pale lime, ink.
const MM = ["#d2e34a", "#ffffff", "#11845f", "#eef7a8", "#2a2d32"];
const GOLD = ["#f5c518", "#fde68a", "#ffffff", "#d9a520", "#11845f"];

// You got the job (Mahi Man app): the worker a customer just chose. Same celebration as the business app's
// You got the lead, in Mahi Man emerald and lime; Plus members get the Mahi Man mark in gold.
export function GotJob({ name, photo, suburb, km, when, earn, plus, onSee, onJobs }: {
  name: string; photo?: string | null; suburb?: string | null; km?: number | null; when: string; earn: number;
  address?: string | null; plus?: boolean; onMessage: () => void; onSee: () => void; onJobs: () => void;
}) {
  const place = [suburb, km != null && km >= 1 ? `${km} km away` : null].filter(Boolean).join(", ");
  return (
    <div className={`screen gl3 gl3-mm${plus ? " gl3-pm" : ""}`} role="dialog" aria-label="You got the job">
      <span className="gl3-rays" aria-hidden="true" />
      <Cannons pal={plus ? GOLD : MM} />
      <div className="screen-body gl3-body">
        <div className="gl3-hero">
          {plus ? (
            <div className="gl3-mark">
              <span className="gl3-ring" aria-hidden="true" /><span className="gl3-ring r2" aria-hidden="true" />
              <Logo w={112} />
              <span className="gl3-lock">Mahi Man</span>
              <span className="gl3-tier">PLUS</span>
            </div>
          ) : <img className="gl3-mahi" src="/mascot.png" alt="" />}
        </div>
        <h1 className="gl3-h">{"You got the job".split(" ").map((w, i) => <span key={i} style={{ animationDelay: `${0.55 + i * 0.09}s` }}>{w}</span>)}</h1>
        <div className="gl3-lead">
          {photo ? <img className="gl3-ava gl3-pic" src={photo} alt="" /> : <span className="gl3-ava">{initials(name)}</span>}
          <b className="gl3-name">{name}</b>
          <span className="gl3-ph">{when}</span>
          {place && <span className="gl3-pl">{place}</span>}
        </div>
        {/* The confirmed price on its own, big: not a small line under the address. Message and Directions live on the job. */}
        <div className="gl3-price"><small>Confirmed price</small><b>{money(earn)}</b></div>
        <div className="gl3-foot">
          <button className={`btn block gl3-call${plus ? " gold" : ""}`} onClick={onSee}><span>Open the job</span></button>
          <button className="gl3-link" onClick={onJobs}>Back to jobs</button>
        </div>
      </div>
    </div>
  );
}
