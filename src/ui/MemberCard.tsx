import { nationalityFlag } from "../lib/people";
import { VerifiedTick } from "../customer/Offers";
import { Logo } from "./kit";

/* The Mahi Man member card (approved 16 Dec, option D): ID-1 size, emerald, fine herringbone weave, gold foil, the brand lockup,
   gold hairlines, photo with a gold edge. One card for both memberships: Plus (Mahi Man) and Premium (Mahi Man for Business).
   Premium wears the tradie colours (2 Jan 2027): deep navy, lime foil and lime hairlines. */
export function MemberCard({ kind, name, photo, no, issued, until, since, nat, verified, live = true, className = "" }: {
  kind: "PLUS" | "PREMIUM"; name: string; photo?: string | null; no: string; issued?: string | null; until?: string | null; since?: number | null;
  nat?: string | null; verified?: boolean; live?: boolean; className?: string;
}) {
  const d = (v: string) => new Date(v).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  const dd = (v: string) => new Date(v).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
  const word = kind === "PLUS" ? "Plus" : "Premium";
  return (
    <div className={`rid-wrap ${className}`.trim()}>
      <div className={`lux lux-d${kind === "PREMIUM" ? " lux-prem" : ""}${live ? "" : " off"}`} aria-label={`${word} member card. ${name}.${verified ? " ID verified." : ""}${nat ? ` ${nat}.` : ""} Member number ${no}.${issued ? ` Issued ${d(issued)}.` : ""}${until ? ` Valid until ${d(until)}.` : ""}${live ? "" : " Not active."}`}>
        <svg className="lux-weave" aria-hidden="true">
          <defs><pattern id={`mm-weave-${kind}`} width="12" height="12" patternUnits="userSpaceOnUse">
            <path d="M0 6L6 0M0 12L6 6M6 0L12 6M6 6L12 12" />
          </pattern></defs>
          <rect width="100%" height="100%" fill={`url(#mm-weave-${kind})`} />
        </svg>
        <span className="lux-sheen" aria-hidden="true" />
        <header className="lux-head"><span className="lux-brand"><Logo w={24} />Mahi Man</span><span className="lux-tr"><span className="lux-sub">{kind} MEMBER</span><span className="lux-no">{no}</span></span></header>
        <div className="lux-body">
          {photo ? <img className="lux-photo" src={photo} alt={`Photo of ${name}`} /> : <span className="lux-photo ini">{name.charAt(0)}</span>}
          <div className="lux-data">
            <small>Name</small><b className={`lux-name${name.length > 22 ? " xl" : name.length > 16 ? " lg" : ""}`}>{name.toUpperCase()}{verified && <span className="lux-v"><VerifiedTick s={16} on="dark" /></span>}</b>
            <div className="lux-grid">
              {nat && <span className="lux-nat"><small>Nationality</small><b>{nationalityFlag(nat) && <i className="lux-flag" aria-hidden="true">{nationalityFlag(nat)}</i>}{nat.toUpperCase()}</b></span>}
              {issued && <span><small>Issued</small><b>{dd(issued)}</b></span>}
              {until && <span><small>Valid until</small><b>{dd(until)}</b></span>}
            </div>
          </div>
        </div>
        <footer className="lux-foot"><span>MEMBER SINCE {since ?? ""}</span><span>{kind}</span></footer>
      </div>
    </div>
  );
}

export const memberNo = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase().replace(/(.{4})/, "$1 ");
