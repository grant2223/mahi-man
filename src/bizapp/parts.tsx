import type { ReactNode } from "react";

// The top of every tab (BRAND.md 4, never text on a plain background): the brand gradient with a work photo fading in,
// the page's name small, and the figure that matters on this page big and bright.
export function BizHero({ label, figure, line, photo, action }: { label: string; figure: string; line?: string; photo: string; action?: ReactNode }) {
  return (
    <section className="bh">
      <span className="bh-ph" style={{ backgroundImage: `url(${photo})` }} aria-hidden="true" />
      <div className="bh-tx">
        <small>{label}</small>
        <b>{figure}</b>
        {line && <span>{line}</span>}
        {action}
      </div>
    </section>
  );
}

// A section on its own full-width tint, with a short colour bar before its heading.
export function Band({ tone, title, children, grow }: { tone: "em" | "lime" | "gold"; title?: string; children: ReactNode; grow?: boolean }) {
  return <section className={`band band-${tone}${grow ? " grow" : ""}`}>{title && <h2>{title}</h2>}{children}</section>;
}

