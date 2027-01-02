import { WorkerPage } from "./ui/WorkerPage";
import { startOpens } from "./lib/opens";
import { startScreens } from "./lib/track";
import { startFaceId } from "./lib/faceid";
import { OfferDetail, OffersPage } from "./ui/LocalOffers";
import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from "@capacitor/core";
import { usePath, go } from "./lib/router";
import { SessionProvider, useSession } from "./lib/session";
import { Icon, ToastProvider } from "./ui/kit";
import { ResetPassword } from "./ui/Auth";
import { Book } from "./customer/Book";
import { Feed } from "./customer/Feed";
import { MessagesPage } from "./ui/Messages";
import { Track } from "./customer/Track";
import { MyJobs } from "./customer/MyJobs";
import { Work } from "./worker/Work";
import { Settings } from "./ui/Settings";
import { isBizApp } from "./lib/app";
import { BizApp } from "./bizapp/BizApp";
import { BusinessAccountPage, sellsBusiness } from "./ui/BusinessAccount";
import { AuthScreen, signingIn } from "./ui/Auth";
import { VerifyPage } from "./ui/Verify";
import { PayoutsDone, Privacy, Support, Terms, Unsubscribe } from "./ui/Legal";
import { AddCodePage, ClaimPage, GiftPage, GiveHelpPage } from "./ui/Gifts";
import { TrackLinkPage } from "./ui/Delivery";
import { HistoryPage, ReceiptPage } from "./ui/History";
import { HowYouPay, PaymentsPage, PlusPage } from "./ui/Payments";
import { lastSide } from "./ui/SideSwitch";
import { GetAppPage, Landing, WebShell } from "./ui/Landing";
import { FinishProfile } from "./ui/Profile";
const nameOf = (p: unknown) => String((p as { first_name?: string } | null)?.first_name ?? "").trim();
import { lazy, Suspense, useEffect, useState } from "react";
import { sb } from "./lib/supabase";
import { startPush } from "./lib/push";

// The phone apps are built WITHOUT admin and the business console (30 Dec, Grant: "It's an APP"). In an app build
// these are empty, so none of their code is inside the app at all; only the website and admin.mahiman.app carry them.
const APP_BUILD = import.meta.env.VITE_TARGET === "app" || import.meta.env.VITE_APP === "business";
const Nothing = () => null;
// Website pages are not in either phone app (31 Dec, Grant: you cannot go out of the app). Mahi Man sends their links
// home; Mahi Man for Business sends them to Leads (bizTarget).
const PartnerPage = APP_BUILD ? Nothing : lazy(() => import("./ui/PartnerPage").then((m) => ({ default: m.PartnerPage })));
const TradiesPage = APP_BUILD ? Nothing : lazy(() => import("./ui/Tradies").then((m) => ({ default: m.TradiesPage })));
const ServicesPage = APP_BUILD ? Nothing : lazy(() => import("./ui/Services").then((m) => ({ default: m.ServicesPage })));
const BusinessPage = APP_BUILD ? Nothing : lazy(() => import("./ui/Business").then((m) => ({ default: m.BusinessPage })));
const Admin = APP_BUILD ? Nothing : lazy(() => import("./admin/Admin").then((m) => ({ default: m.Admin })));
const Console = APP_BUILD ? Nothing : lazy(() => import("./business/Console").then((m) => ({ default: m.Console })));
const SetupPreview = APP_BUILD ? Nothing : lazy(() => import("./business/Console").then((m) => ({ default: m.SetupPreview })));
const OverviewPreview = APP_BUILD ? Nothing : lazy(() => import("./business/Console").then((m) => ({ default: m.OverviewPreview })));
const LeadsMoneyPreview = APP_BUILD ? Nothing : lazy(() => import("./business/Console").then((m) => ({ default: m.LeadsMoneyPreview })));
const SignupPreview = APP_BUILD ? Nothing : lazy(() => import("./business/Console").then((m) => ({ default: m.SignupPreview })));

void startPush();
startOpens();
startScreens();
startFaceId();

// Dev server only: localStorage "mm-dev-app" = "1" shows the phone app's screens in a desktop browser, for checking designs.
const devApp = import.meta.env.DEV && (() => { try { return localStorage.getItem("mm-dev-app") === "1"; } catch { return false; } })();
// The phone app, or the dev server showing app screens: every route checks this one thing, so testing matches the phone.
const inApp = APP_BUILD || Capacitor.isNativePlatform() || devApp;

// Phone app: the status bar clock and battery turn dark on the lime Do work page (white is unreadable on lime),
// and white everywhere else (emerald strip). Follows the page as screens open and close.
if (Capacitor.isNativePlatform() && typeof MutationObserver !== "undefined") {
  let last = "", queued = false;
  const check = () => {
    queued = false;
    const lime = !!document.querySelector(".hero.work-hero") && !document.querySelector(".screen");
    const want = lime ? SystemBarsStyle.Light : SystemBarsStyle.Dark;
    if (want === last) return;
    last = want;
    SystemBars.setStyle({ style: want, bar: SystemBarType.StatusBar }).catch(() => { last = ""; });
  };
  const start = () => { new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(check); } }).observe(document.body, { childList: true, subtree: true }); check(); };
  if (document.body) start(); else addEventListener("DOMContentLoaded", start);
}

// The phone apps never show admin or the business console: a link or alert that asks for one lands on home instead.
function GoHome() {
  useEffect(() => { go("/", true); }, []);
  return null;
}

// Mahi Man for Business is its own app: every link, alert or Back press that names a Mahi Man, website, admin or
// console page lands on the Business screen that does that job. Nothing falls through to the Mahi Man screens.
const BIZ_KEEP = /^\/(reset|privacy|terms|verify|unsubscribe)$/;
function bizTarget(path: string): string | null {
  if (BIZ_KEEP.test(path)) return null;
  const q = new URLSearchParams(location.search);
  if (path.startsWith("/work")) {
    if (q.get("pay") === "fees") return "/billing";
    if (path === "/work/top" || q.get("trade") === "premium") return "/profile?p=level";
    return "/leads";
  }
  if (path.startsWith("/settings")) return "/profile";
  if (/^\/job\/[0-9a-f-]{36}$/.test(path)) return "/quotes";
  if (path === "/support" || path === "/help") return "/profile?p=help";
  return "/leads";
}
function Redirect({ to }: { to: string }) {
  useEffect(() => { go(to, true); }, [to]);
  return null;
}

function GetRedirect() {
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
    // /get?app=business: Mahi Man for Business instead (the weekly email for tradies links here).
    const biz = new URLSearchParams(location.search).get("app") === "business";
    sb.from("settings").select("key,value").in("key", ["app_store_url", "play_store_url", "testflight_url", "biz_app_store_url", "biz_play_store_url"]).then(({ data }) => {
      const v = (k: string) => data?.find((r) => r.key === k)?.value || "";
      // Until Mahi Man is in the App Store, iPhones go to the TestFlight pilot.
      const url = biz ? (ios ? v("biz_app_store_url") : android ? v("biz_play_store_url") : "")
        : ios ? v("app_store_url") || v("testflight_url") : android ? v("play_store_url") : "";
      if (url) location.replace(url); else location.replace(biz ? "/tradies" : "/#app");
    });
  }, []);
  return null;
}

function Routes() {
  const path = usePath().split("?")[0];
  const { session, ready, profile } = useSession();
  // Is a sign-in screen open? It asks for the profile itself, so the "Your profile" screen below waits until it closes.
  const [authOpen, setAuthOpen] = useState(signingIn());
  useEffect(() => { const f = (e: Event) => setAuthOpen((e as CustomEvent<number>).detail > 0); window.addEventListener("mm-auth", f); return () => window.removeEventListener("mm-auth", f); }, []);
  // Mahi Man for Business (its own app, docs/two-apps.md): its five tabs and its own front door. Job pages, help and
  // everything else shared still open from the routes below.
  if (isBizApp && (path === "/" || /^\/(leads|quotes|profile|billing|credit)$/.test(path) || path === "/messages" || path.startsWith("/messages/"))) return <BizApp path={path === "/" ? "/leads" : path} />;
  const biz = isBizApp ? bizTarget(path) : null;
  if (biz) return <Redirect to={biz} />;
  if (path === "/reset") return inApp ? <div className="app"><ResetPassword onDone={() => go("/", true)} /></div> : <WebShell><div className="app"><ResetPassword onDone={() => go("/", true)} /></div></WebShell>;
  // Admin lives ONLY on admin.mahiman.app, and that address shows only admin (30 Dec: Grant). The phone apps never show
  // admin or the business console, whatever link, alert or Back press asks for it: they go home instead. The public
  // website never shows admin: /admin there goes to admin.mahiman.app.
  if (location.hostname.startsWith("admin.")) return <Admin />;
  if (inApp && (/^\/(admin|console)/.test(path) || /^\/(business|tradies|services|partners|get)(\/account)?$/.test(path))) return <GoHome />;
  if (path.startsWith("/admin") && import.meta.env.DEV) return <Admin />;
  if (!APP_BUILD && path.startsWith("/admin")) { location.replace("https://admin.mahiman.app" + path.replace(/^\/admin/, "") + location.search); return null; }
  // The business console: leads, billing and the business profile on a desktop, for businesses that take tradie leads.
  if (import.meta.env.DEV && path === "/setup-preview") return <SetupPreview />;
  if (import.meta.env.DEV && path === "/overview-preview") return <OverviewPreview />;
  if (import.meta.env.DEV && path === "/leads-money-preview") return <LeadsMoneyPreview />;
  if (import.meta.env.DEV && path === "/signup-preview") return <SignupPreview />;
  if (location.hostname.startsWith("business.") || path.startsWith("/console")) return <Console />;
  // Signed in on the app with a profile from before these details were asked: finish it first, once.
  // Workers use the app: in a browser, /work is the get-the-app page for workers (phone = app, computer = console).
  if (path.startsWith("/work")) return inApp ? <Work /> : <GetAppPage />;
  // The scanned code: phones go to the store when the app is listed there, otherwise straight into Mahi Man.
  if (path === "/get") return <GetRedirect />;
  if (path === "/privacy") return <Privacy />;
  if (path === "/terms") return <Terms />;
  if (path === "/support") return <Support />;
  if (path === "/payouts-done") return <PayoutsDone />;
  if (path === "/unsubscribe") return <Unsubscribe />;
  // Gift cards work on the website too: buy one, or open the link it came in.
  if (path === "/gift") return inApp ? <GiveHelpPage /> : <WebShell><GiveHelpPage /></WebShell>;
  // A live delivery map, texted to the person at the pickup or drop-off. No sign-in.
  const tk = path.match(/^\/t\/([a-f0-9]{40,80})$/);
  if (tk) return <TrackLinkPage code={tk[1]} />;
  const gc = path.match(/^\/g\/([A-Za-z0-9-]{6,20})$/);
  if (gc) return <ClaimPage code={gc[1]} />;
  const gm = path.match(/^\/gifts\/(\d+)$/);
  if (gm || path === "/gift-code") {
    if (ready && !session) { go(gm ? "/gift" : "/", true); return null; }
    if (!session) return null;
    return gm ? <GiftPage id={Number(gm[1])} /> : <AddCodePage />;
  }
  if (path === "/pricing") return <HowYouPay />;
  if (path === "/partners") return <PartnerPage />;
  if (path === "/tradies") return <TradiesPage />;
  if (path === "/services") return <ServicesPage />;
  // iPhone app: no Business sales page (Business is sold on the website only), so /business opens the account instead.
  if (path === "/business/account" || (path === "/business" && !sellsBusiness)) {
    if (!ready) return null;
    // Signed out: sign up or sign in first, then straight back here.
    if (!session) return <AuthScreen title="Mahi Man for Business" reason="Sign up or sign in first, then set up your business." quick="customer" password onDone={() => {}} onBack={() => go(sellsBusiness ? "/business" : "/", true)} />;
    return <BusinessAccountPage />;
  }
  if (path === "/business") return <BusinessPage />;
  // A worker's card or link. Mahi Man is app only: with the app installed the link opens their page in the app
  // (Book starts a job sent to them); in a browser it goes straight to the App Store or Google Play.
  const wk = path.match(/^\/w\/([A-Za-z0-9-]{2,60})$/);
  if (wk) return inApp ? <WorkerPage id={wk[1]} /> : <GetRedirect />;
  // A business on a computer opens its jobs from the console: the job page (replies, select who, messages, pay) works in
  // the browser too, in a phone-width column with a way back to the console. Signed out, it goes to the console sign-in.
  const wj = path.match(/^\/job\/([0-9a-f-]{36})$/);
  if (wj && !inApp) {
    if (ready && !session) { go("/console", true); return null; }
    if (!session) return null;
    return <div className="web-job"><a className="web-job-back" href="/console">{Icon.back("currentColor")}Back to console</a><div className="web-job-in"><Track id={wj[1]} /></div></div>;
  }
  // The ID check works in a browser too (webcam, or a photo from the computer), for businesses setting up in the console.
  if (path === "/verify" && !inApp) {
    if (ready && !session) { go("/console", true); return null; }
    if (!session) return null;
    return <div className="web-job"><a className="web-job-back" href="/console">{Icon.back("currentColor")}Back to console</a><div className="web-job-in"><VerifyPage onClose={() => go("/console")} /></div></div>;
  }
  // Mahi Man is an app. The website is the landing page only; any app screen opened in a browser points to the app.
  if (!inApp) return path === "/" ? <Landing /> : <GetAppPage />;
  // Signed in without a name or a photo (they left sign-up early, or the account is from before the photo was asked):
  // the short profile comes first, every time, until both are there (Grant, 24 Dec). Never in the middle of signing in,
  // where the sign-in screen asks for it itself.
  if (session && profile && (!nameOf(profile) || !profile.photo_path) && !authOpen && !path.startsWith("/reset"))
    return <div className="app"><FinishProfile worker={!!profile.is_worker} /></div>;
  if (path === "/settings") {
    if (ready && !session) { go("/", true); return null; }
    return <Settings />;
  }
  // Paying Mahi Man: credit and Plus. /topup only opens a top-up already waiting (new top-ups have ended). Old /invoice links open Payments.
  const rc = path.match(/^\/payments\/receipt\/([a-z_]+)\/([\w-]+)$/);
  if (path === "/payments/history" || rc) {
    if (ready && !session) { go("/", true); return null; }
    if (!session) return null;
    return rc ? <ReceiptPage kind={rc[1]} id={rc[2]} /> : <HistoryPage />;
  }
  const inv = path.match(/^\/invoice\/(\d+)$/);
  if (path === "/payments" || path === "/topup" || path === "/plus" || inv) {
    if (ready && !session) { go("/", true); return null; }
    if (!session) return null;
    return path === "/plus" ? <PlusPage /> : <PaymentsPage />;
  }
  if (path === "/verify") {
    if (ready && !session) { go("/", true); return null; }
    return <VerifyPage onClose={() => (history.length > 1 ? history.back() : go("/"))} />;
  }
  const m = path.match(/^\/job\/([0-9a-f-]{36})$/);
  if (m) {
    if (ready && !session) { go("/", true); return null; }
    return <Track id={m[1]} />;
  }
  if (path === "/jobs") {
    if (ready && !session) { go("/", true); return null; }
    return <MyJobs />;
  }
  if (path === "/messages" || path.startsWith("/messages/")) return <MessagesPage jobId={path.split("/")[2]} thread={path.split("/")[3]} />;
  if (path === "/find") return <Feed />;
  if (path === "/offers") return <OffersPage />;
  if (/^\/offers\/\d+$/.test(path)) return <OfferDetail id={Number(path.split("/")[2])} />;
  if (path === "/") {
    // Opens on the side they used last. Everyone else starts on Get help.
    if (lastSide() === "work") {
      if (!ready || (session && !profile)) return null;
      go(profile?.is_worker ? "/work" : "/find", true); return null;
    }
    return <Book />;
  }
  return <Book />;
}

export default function App() {
  return (
    <SessionProvider>
      <ToastProvider>
        <Suspense fallback={null}><Routes /></Suspense>
      </ToastProvider>
    </SessionProvider>
  );
}
