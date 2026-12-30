import { useState } from "react";
import { money } from "../lib/format";
import { usePlusRule } from "../lib/plusRule";
import { Screen } from "./kit";
import { SUPPORT_EMAIL } from "./Legal";

/* Help (Grant, 30 Dec): one audience at a time, in its own colour. Workers (lime) get help getting more work;
   customers (emerald) get help finding the right people faster. Advice first, then the questions people ask, one list,
   no tabs. Every answer matches the Terms of use. */

type QA = { q: string; a: string; go?: { label: string; to: string } };

function useQs(worker: boolean): QA[] {
  const pr = usePlusRule();
  const from = money(pr.from), year = money(pr.year);
  return worker ? [
    { q: "How do I get more jobs?", a: "Add every skill you can do. Jobs only reach you for skills you've added.", go: { label: "Add skills", to: "skills" } },
    { q: "What makes customers pick me?", a: "A clear photo of your face, your ID tick, good ratings and photos of past work. Customers choose people they trust." , go: { label: "Change your photo", to: "edit" } },
    { q: "How do I keep my ratings high?", a: "Turn up on time, come prepared, do the job well, keep the customer posted and be friendly. Those are the five things you're rated on." },
    { q: "Why add my driver licence?", a: "Driving and moving jobs need a checked licence. Add it and those jobs reach you too.", go: { label: "Add your licence", to: "licence" } },
    { q: "How do I get booked directly?", a: "Share your QR card. Customers who scan it can book you straight away.", go: { label: "Your QR card", to: "card" } },
    { q: "How do I get paid?", a: "The customer pays you directly when the job is finished, by bank transfer or cash. You keep all of it." },
    { q: "Do I need a PayID or bank account?", a: "Only for jobs paid by bank transfer. You can take cash jobs without one.", go: { label: "Add payment details", to: "payid" } },
    { q: "What if I need to cancel?", a: "Cancel early and it's free. Cancelling late, on the way or not turning up costs a fee and a strike. The app shows it before you cancel." },
    { q: "What do I get with Plus?", a: `Jobs of ${from} or more, work hours and local offers, for ${year} a year.`, go: { label: "See Plus", to: "/plus" } },
    { q: "Something unsafe happened", a: "Call 000 in an emergency. Then tap Report on the job. We look at every report within 24 hours." },
  ] : [
    { q: "How do I find the right person fast?", a: "Say exactly what you need, add photos and give a fair price. Clear jobs get taken first." },
    { q: "How do I choose who to book?", a: "Check their ID tick, their ratings and photos of their past work." },
    { q: "Can I book the same person again?", a: "Yes. Everyone you've booked is saved in Your people.", go: { label: "Your people", to: "people" } },
    { q: "How do workers rate me?", a: "On whether the job matched what you said, being ready, paying on time and respect. Good ratings get your jobs taken faster." },
    { q: "When do I pay?", a: "When the job is finished, never before. You pay the worker directly by bank transfer or cash." },
    { q: "What if the job is bigger than I said?", a: "Your worker asks for the extra in the app. You don't pay anything extra unless you approve it." },
    { q: "What if I need to cancel?", a: "It's free until the worker is on the way. After that there's a fee, shown before you cancel, and all of it goes to the worker." },
    { q: "What do I get with Plus?", a: `Jobs of ${from} or more, the best quality tradies and local offers, for ${year} a year.`, go: { label: "See Plus", to: "/plus" } },
    { q: "Something unsafe happened", a: "Call 000 in an emergency. Then tap Report on the job. We look at every report within 24 hours." },
  ];
}

export function HelpCentre({ worker, onBack, open }: { worker: boolean; onBack: () => void; open: (to: string) => void }) {
  const all = useQs(worker);
  const [q, setQ] = useState("");
  const [openQ, setOpenQ] = useState<string | null>(null);
  const t = q.trim().toLowerCase();
  const list = t.length > 1 ? all.filter((x) => `${x.q} ${x.a}`.toLowerCase().includes(t)) : all;
  return (
    <Screen title="Help" onBack={onBack} tone={worker ? "lime" : "brand"}>
      <div className={`hc2-hero${worker ? " w" : ""}`}>
        <img src="/mascot.png" alt="" />
        <h2>{worker ? <>Get more<br />work</> : <>Get the right<br />help, faster</>}</h2>
        <div className="hc2-search"><input type="search" placeholder="Search help" aria-label="Search help" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <div className={`hc2-list${worker ? " w" : ""}`}>
        {list.length === 0 && <p className="hc2-n">Nothing for that. Message us below.</p>}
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
      </section>
    </Screen>
  );
}
