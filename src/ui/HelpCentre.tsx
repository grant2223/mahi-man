import { useMemo, useState } from "react";
import { money } from "../lib/format";
import { usePlusRule } from "../lib/plusRule";
import { Screen } from "./kit";
import { SUPPORT_EMAIL } from "./Legal";

/* The Help centre (Grant, 30 Dec): a real one, like Uber's, Airtasker's and DoorDash's help.
   Search first, then topics as word tabs, each a list of real questions that open to a short answer.
   Workers see Getting paid and Get more work first; customers see Booking and Get better help first.
   Every answer comes from the Terms of use, so it's always the same rule as the app. Contact sits at the bottom. */

type QA = { q: string; a: string; go?: { label: string; to: string } };
type Topic = { t: string; for?: "worker" | "customer"; qs: QA[] };

function useTopics(): Topic[] {
  const pr = usePlusRule();
  const from = money(pr.from), year = money(pr.year);
  return [
    { t: "Getting paid", for: "worker", qs: [
      { q: "How do I get paid?", a: "The customer pays you directly when the job is finished, by bank transfer or cash. Mahi Man takes nothing from your pay." },
      { q: "Do I need a PayID or bank account?", a: "Only for jobs paid by bank transfer. You can take cash jobs without one.", go: { label: "Add payment details", to: "payid" } },
      { q: "Why do you need my tax details?", a: "The law says we report what workers earn through the app to the ATO twice a year. We need your home address, your ABN if you have one, and your bank details. We never ask for your tax file number.", go: { label: "Add tax details", to: "tax" } },
      { q: "When is a gift card job paid?", a: "We hold the money until the customer confirms the job, or 2 days pass with no report, then pay you on the next Friday." },
      { q: "What if the customer doesn't pay?", a: "Tap Report on the job. We review every report within 24 hours." },
    ] },
    { t: "Get more work", for: "worker", qs: [
      { q: "How do I get more jobs?", a: "Add every skill you can do, set your work hours so you're online on time, and keep your Turns up score high. Jobs only reach you for skills you've added.", go: { label: "Add skills", to: "skills" } },
      { q: "What makes a good profile photo?", a: "Just you, facing the camera, in good light, with no sunglasses or hat. Customers choose faces they trust.", go: { label: "Change your photo", to: "edit" } },
      { q: "How do ratings work?", a: "After each job the customer rates you on time, being prepared, quality, communication and friendliness, and says if they'd recommend you. Customers see all of it on your profile." },
      { q: "What is my QR card for?", a: "Print it or save it to your phone. Customers who scan it can book you directly.", go: { label: "Your QR card", to: "card" } },
      { q: "Which jobs need a licence?", a: "Driving jobs need a checked driver licence. Skills like electrical work or an RSA need that licence checked and in date.", go: { label: "Add a licence", to: "creds" } },
    ] },
    { t: "Booking", for: "customer", qs: [
      { q: "How do I post a job?", a: "Tap Get help, say what you need, add photos and pick a time. Everyone available nearby is alerted straight away." },
      { q: "When do I pay?", a: "When the job is finished, never before. You pay the worker directly by bank transfer or cash." },
      { q: "What if the job is bigger than I booked?", a: "Your worker asks for the extra work in the app. You don't owe anything extra unless you approve it." },
      { q: "How do I choose the right person?", a: "Look at their Turns up score, their ratings and reviews, and their ID tick. Open their profile to see past work." },
    ] },
    { t: "Get better help", for: "customer", qs: [
      { q: "How do I get keen workers fast?", a: "Add photos, say what done looks like, and give a fair price. Clear jobs get taken first." },
      { q: "Can I book the same person again?", a: "Yes. Save people you liked and book them again from Your people.", go: { label: "Your people", to: "people" } },
      { q: "How do I rate a worker?", a: "After the job, rate them on time, being prepared, quality, communication and friendliness. It helps everyone pick well." },
    ] },
    { t: "Cancelling", qs: [
      { q: "Can a customer cancel?", a: "Free until the worker is on the way. After that a cancellation fee applies, shown before you cancel, and all of it goes to the worker." },
      { q: "Can a worker cancel?", a: "Free until close to the start time. Cancelling late, on the way or not turning up has a fee and a strike. The app shows the fee before you cancel." },
      { q: "What if the worker is very late?", a: "If they're well past the arrival time they gave, or haven't moved, the customer can cancel free." },
      { q: "What about storms or emergencies?", a: "Use Get help on the job. There's no cancellation fee for either side." },
    ] },
    { t: "Plus and costs", qs: [
      { q: "What does Mahi Man cost?", a: `Jobs under ${from} are free to post and free to take. Jobs of ${from} or more need Plus, ${year} a year. Tradie jobs are free for customers.` },
      { q: "What do I get with Plus?", a: `Jobs of ${from} or more, Best quality tradies and local offers. ${year} a year. Customers 60 and over get it free once their ID is checked.`, go: { label: "See Plus", to: "/plus" } },
      { q: "Does Mahi Man take a cut?", a: "No. Workers keep everything the customer pays them." },
      { q: "What is credit?", a: "Credit comes from things like a late cancellation by a worker. It pays for Plus. It can't be cashed out." },
    ] },
    { t: "Your account", qs: [
      { q: "How do I change my password?", a: "Go to Profile, Settings, Password. One email and password signs you in to Mahi Man and Mahi Man for Business.", go: { label: "Change password", to: "password" } },
      { q: "How do I change my name or birthday?", a: "Go to Profile, Settings, Edit your details.", go: { label: "Edit your details", to: "edit" } },
      { q: "Why do I need to check my ID?", a: "Workers check their ID before taking jobs, so everyone knows who's coming. It takes a passport or national ID and a selfie.", go: { label: "Check your ID", to: "verify" } },
      { q: "How do I delete my account?", a: "Go to Profile, Settings, Delete account. It's deleted straight away." },
    ] },
    { t: "Safety", qs: [
      { q: "Something unsafe happened", a: "Call 000 in an emergency. Then tap Report on the job or the person's profile. We review every report within 24 hours." },
      { q: "Can I share my phone number?", a: "No. Keep messages and payments in the app so you're covered." },
      { q: "When is my location shared?", a: "Only between tapping I'm on my way and Start job." },
    ] },
  ];
}

export function HelpCentre({ worker, onBack, open }: { worker: boolean; onBack: () => void; open: (to: string) => void }) {
  const all = useTopics();
  // Their side's topics first: a worker sees Getting paid first, a customer sees Booking.
  const topics = useMemo(() => [...all].sort((a, b) => rank(a) - rank(b)), [all]); // eslint-disable-line react-hooks/exhaustive-deps
  function rank(x: Topic) { return x.for === (worker ? "worker" : "customer") ? 0 : x.for ? 2 : 1; }
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState("");
  const [openQ, setOpenQ] = useState<string | null>(null);
  const found = q.trim().length > 1 ? topics.flatMap((t) => t.qs).filter((x) => `${x.q} ${x.a}`.toLowerCase().includes(q.trim().toLowerCase())) : null;
  const list = found ?? topics[tab].qs;
  return (
    <Screen title="Help" onBack={onBack} tone={worker ? "lime" : "brand"}>
      <div className={`hc2-hero${worker ? " w" : ""}`}>
        <img src="/mascot.png" alt="" />
        <h2>How can we<br />help?</h2>
        <div className="hc2-search"><input type="search" placeholder="Search help" aria-label="Search help" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {!found && (
        <div className={`hc2-tabs${worker ? " w" : ""}`} role="tablist">
          {topics.map((t, i) => <button key={t.t} role="tab" aria-selected={tab === i} className={tab === i ? "on" : ""} onClick={() => { setTab(i); setOpenQ(null); }}>{t.t}</button>)}
        </div>
      )}
      <div className="hc2-list">
        {found && <p className="hc2-n">{found.length ? `${found.length} answer${found.length === 1 ? "" : "s"}` : "No answers for that. Message us below."}</p>}
        {list.map((x) => (
          <div key={x.q} className={`hc2-q${openQ === x.q ? " open" : ""}`}>
            <button onClick={() => setOpenQ(openQ === x.q ? null : x.q)} aria-expanded={openQ === x.q}><b>{x.q}</b><i aria-hidden="true" /></button>
            {openQ === x.q && <div className="a"><p>{x.a}</p>{x.go && <button className="btn primary small" onClick={() => open(x.go!.to)}>{x.go.label}</button>}</div>}
          </div>
        ))}
      </div>
      <section className={`hc2-contact${worker ? " w" : ""}`}>
        <b>Still need help?</b>
        <small>We reply within one business day.</small>
        <a className="btn primary" href={`mailto:${SUPPORT_EMAIL}?subject=Mahi%20Man%20help`}>Message us</a>
        <small className="urgent">Unsafe or an emergency? Call 000, then tap Report.</small>
      </section>
    </Screen>
  );
}
