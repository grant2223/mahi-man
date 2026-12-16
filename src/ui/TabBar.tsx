import type { ReactNode } from "react";
import { go } from "../lib/router";
import { useSession } from "../lib/session";
import { setSide } from "./SideSwitch";
import { useUnread } from "./Messages";
import { isBizApp } from "../lib/app";

// The menu along the bottom of the app, the way Airtasker, Uber and DoorDash do it.
// One bar for both sides of the app. It shows on the five main pages only, never inside a job or a step.
export type Tab = "help" | "work" | "messages" | "offers" | "you" | "leads" | "quotes" | "billing";

const S = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICON: Record<Tab, ReactNode> = {
  leads: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  quotes: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h4" /></>,
  billing: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  help: <path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5" />,
  work: <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
  messages: <path d="M4 5h16v11H9l-5 4z" />,
  offers: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.3" /></>,
  you: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></>,
};
// With leads on, Mahi Man for Business calls its second tab Customers: the people whose details a tradie has got.
export function setBizLeads(on: boolean) { LABEL.quotes = on ? "Customers" : "Quotes"; ICON.quotes = on ? CUSTOMERS : QUOTES; }
const QUOTES = <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h4" /></>;
const CUSTOMERS = <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 13.8c2 .8 3.5 3 3.5 6.2" /></>;
const LABEL: Record<Tab, string> = { help: "Get help", work: "Do work", messages: "Messages", offers: "Offers", you: "Profile", leads: "Leads", quotes: "Quotes", billing: "Billing" };
// Mahi Man for Business has its own five: the work a business does, in the order they use it.
const TABS: Tab[] = isBizApp ? ["leads", "quotes", "messages", "you", "billing"] : ["help", "work", "messages", "offers", "you"];

export function TabBar({ on }: { on: Tab }) {
  const { session, profile } = useSession();
  const unread = useUnread();
  // Signed-out visitors keep the Get help / Do work switch at the top instead.
  if (!session) return null;
  const open = (t: Tab) => {
    if (t === on) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (t === "help") { setSide("help"); go("/post", true); }
    if (t === "work") { setSide("work"); go(profile?.is_worker ? "/work" : "/find", true); }
    if (t === "messages") go("/messages", true);
    if (t === "offers") go("/offers", true);
    if (t === "you") go(isBizApp ? "/profile" : "/settings", true);
    if (t === "leads") go("/leads", true);
    if (t === "quotes") go("/quotes", true);
    if (t === "billing") go("/billing", true);
  };
  return (
    <>
      <div className="tb-space" aria-hidden="true" />
      <nav className={`tb${on === "work" ? " tb-work" : ""}`} aria-label="Main menu">
        {TABS.map((t) => (
          <button key={t} className={t === on ? "on" : ""} aria-current={t === on ? "page" : undefined} onClick={() => open(t)}>
            <span className="tb-i"><svg {...S}>{ICON[t]}</svg>{t === "messages" && unread > 0 ? <b>{unread > 9 ? "9+" : unread}</b> : null}</span>
            <span>{LABEL[t]}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
