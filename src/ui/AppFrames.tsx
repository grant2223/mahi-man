/* The phone apps on the website: real app screens (cut from the store screenshots) in a phone frame.
   MOCK (16 Dec): three looks to choose from, picked with ?apps=a, b or c. Once Grant picks one, the others go. */

export type Shot = [src: string, caption: string, alt: string];

// Mahi Man for Business, for tradies: see the lead, see the whole job, call the customer.
export const BIZ_SHOTS: Shot[] = [
  ["/apps/biz-01-leads.jpg", "Leads near you", "Leads near you in the Mahi Man for Business app"],
  ["/apps/biz-02-lead.jpg", "See the whole job", "A lead with photos, the price range and when it's needed"],
  ["/apps/biz-04-customer.jpg", "Call the customer", "The customer's name, phone and address after getting the lead"],
];
// Mahi Man, for businesses booking help: post a job, select who comes, pay them when it's done.
export const MM_SHOTS: Shot[] = [
  ["/apps/mm-01-home.jpg", "Post a job", "The Mahi Man home screen with Post a job now"],
  ["/apps/mm-05-select.jpg", "Select who comes", "People who can come, with their photos and ratings"],
  ["/apps/mm-06-done.jpg", "Pay them when it's done", "A finished job showing what to pay"],
];

export const appsOpt = (): "a" | "b" | "c" => {
  const v = new URLSearchParams(location.search).get("apps");
  return v === "b" || v === "c" ? v : "a";
};

export function Phone({ shot, className = "" }: { shot: Shot; className?: string }) {
  return <figure className={`af-phone ${className}`}><img src={shot[0]} alt={shot[2]} loading="lazy" /></figure>;
}

// A: a soft tinted section, three phones in a row with what each one shows under it. Swipes on a phone.
export function AppsRow({ title, line, shots }: { title: string; line: string; shots: Shot[] }) {
  return (
    <section className="af-row">
      <div className="ld-wrap">
        <h2>{title}</h2>
        <p className="af-line">{line}</p>
        <div className="af-row-list">
          {shots.map((s) => <div key={s[0]} className="af-row-i"><Phone shot={s} /><b>{s[1]}</b></div>)}
        </div>
      </div>
    </section>
  );
}

// B: a dark band, the words on the left and three phones fanned on the right.
export function AppsFan({ title, line, shots }: { title: string; line: string; shots: Shot[] }) {
  return (
    <section className="af-fan">
      <div className="ld-wrap af-fan-in">
        <div className="af-fan-tx">
          <h2>{title}</h2>
          <p>{line}</p>
          <ol>{shots.map((s, i) => <li key={s[0]}><span>{i + 1}</span>{s[1]}</li>)}</ol>
        </div>
        <div className="af-fan-ph">
          {shots.map((s, i) => <Phone key={s[0]} shot={s} className={`f${i}`} />)}
        </div>
      </div>
    </section>
  );
}

// C: an emerald band, the heading on top and the phones rising out of the bottom edge, the middle one highest.
export function AppsRise({ title, line, shots }: { title: string; line: string; shots: Shot[] }) {
  return (
    <section className="af-rise">
      <div className="ld-wrap">
        <h2>{title}</h2>
        <p className="af-line">{line}</p>
        <div className="af-rise-ph">
          {shots.map((s, i) => <div key={s[0]} className={`af-rise-i r${i}`}><b>{s[1]}</b><Phone shot={s} /></div>)}
        </div>
      </div>
    </section>
  );
}

export function AppsSection(p: { title: string; line: string; shots: Shot[] }) {
  const o = appsOpt();
  return o === "b" ? <AppsFan {...p} /> : o === "c" ? <AppsRise {...p} /> : <AppsRow {...p} />;
}
