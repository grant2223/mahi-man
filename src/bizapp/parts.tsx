import type { ReactNode } from "react";

// The top of every tab, after hipages for Business and Thumbtack Pro (15 Dec): a white page, the page's name big and
// dark, then one dark summary card with the figure that matters, a work photo in its corner and the one action.
// Words never sit on a photo or on a colour wash, so they read in sunlight on site.
export function BizHero({ label, figure, line, photo, action }: { label: string; figure?: string; line?: string; photo?: string; action?: ReactNode }) {
  // With no figure it is just the page title, like hipages: no card explaining the page.
  if (!figure) return <section className="bh2 bh2-solo"><h1>{label}</h1></section>;
  return (
    <section className="bh2">
      <h1>{label}</h1>
      <div className="bh2-card">
        <div className="bh2-tx">
          <b>{figure}</b>
          {line && <span>{line}</span>}
        </div>
        <span className="bh2-ph" style={{ backgroundImage: `url(${photo})` }} aria-hidden="true" />
        {action && <div className="bh2-act">{action}</div>}
      </div>
    </section>
  );
}

// A section of the page: white, a small grey capital heading, then rows that each carry a photo, face or icon.
export function Band({ tone, title, children, grow }: { tone: "em" | "lime" | "gold"; title?: string; children: ReactNode; grow?: boolean }) {
  return <section className={`band band-${tone}${grow ? " grow" : ""}`}>{title && <h2>{title}</h2>}{children}</section>;
}

