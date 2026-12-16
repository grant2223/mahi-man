/* The phone apps on the website: real app screens (cut from the store screenshots) in a phone frame.
   Look B, picked by Grant 16 Dec: a band with the words on the left and three phones fanned on the right.
   Mahi Man for Business carries its lime (its app icon and the console's Get work mode); Mahi Man stays green. */

export type Shot = [src: string, caption: string, alt: string];

// Mahi Man for Business, for tradies: see the lead, see the whole job, call the customer.
export const BIZ_SHOTS: Shot[] = [
  ["/apps/biz-01-leads.jpg", "Leads near you", "Leads near you in the Mahi Man for Business app"],
  ["/apps/biz-02-lead.jpg", "See the whole job", "A lead with photos, the price range and when it's needed"],
  ["/apps/biz-04-customer.jpg", "Call and quote", "The customer's name, phone and address after getting the lead"],
];
// Mahi Man, for businesses booking help: post a job, select who comes, pay them when it's done.
export const MM_SHOTS: Shot[] = [
  ["/apps/mm-01-home.jpg", "Post a job", "The Mahi Man home screen with Post a job now"],
  ["/apps/mm-05-select.jpg", "Select who comes", "People who can come, with their photos and ratings"],
  ["/apps/mm-06-done.jpg", "Pay them when it's done", "A finished job showing what to pay"],
];

export function Phone({ shot, className = "" }: { shot: Shot; className?: string }) {
  return <figure className={`af-phone ${className}`}><img src={shot[0]} alt={shot[2]} loading="lazy" /></figure>;
}

// MOCK: ?band=dark shows the Business band in dark green, to compare with the lime. Goes once Grant has seen it.
const dark = () => new URLSearchParams(location.search).get("band") === "dark";

// desk: a console screen shown behind the phones, so the desk and the phone are seen together (Grant, 16 Dec).
// The same band on /business (Mahi Man, green, Get help) and /tradies (Mahi Man for Business, lime, Get work): siblings,
// only the colour and the words change. cta: the one action under the steps.
export function AppsSection({ title, line, shots, lime, desk, cta, points }: { title: string; line: string; shots: Shot[]; lime?: boolean; desk?: [src: string, alt: string]; cta?: React.ReactNode; points?: string[] }) {
  return (
    <section className={`af-fan${lime && !dark() ? " lime" : ""}`}>
      <div className="ld-wrap af-fan-in">
        <div className="af-fan-tx">
          <h2>{title}</h2>
          <p>{line}</p>
          <ol>{(points ?? shots.map((s) => s[1])).map((p, i) => <li key={p}><span>{i + 1}</span>{p}</li>)}</ol>
          {cta && <div className="af-cta">{cta}</div>}
        </div>
        <div className={`af-fan-ph${desk ? " desk" : ""}`}>
          {desk && <img className="af-fan-desk" src={desk[0]} alt={desk[1]} loading="lazy" />}
          {shots.map((s, i) => <Phone key={s[0]} shot={s} className={`f${i}`} />)}
        </div>
      </div>
    </section>
  );
}

