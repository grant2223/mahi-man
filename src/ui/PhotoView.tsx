import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/* A photo opens full screen inside the app, never in the browser with a storage address showing. */
export function PhotoLink({ url, className, children, label = "Open photo" }: { url: string | undefined; className?: string; children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  return (
    <>
      <button type="button" className={`photo-link ${className ?? ""}`} aria-label={label} onClick={() => url && setOpen(true)}>{children}</button>
      {open && url && createPortal(
        <div className="photo-view" role="dialog" aria-label="Photo" onClick={() => setOpen(false)}>
          <img src={url} alt="" onClick={(e) => e.stopPropagation()} />
          <button type="button" className="photo-view-x" aria-label="Close" onClick={() => setOpen(false)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#101828" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
