import { useEffect, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { useSession } from "../lib/session";
import { DeleteAccount } from "./Settings";
import { go } from "../lib/router";
import { rpc } from "../lib/supabase";
import { StepHero } from "./kit";
import { money } from "../lib/format";
import { useSiteFees, WebDoc } from "./Landing";
import { usePlusRule } from "../lib/plusRule";
import { leadLine, useLeads } from "../lib/leads";
const hrs = (min: number) => min % 60 === 0 ? `${min / 60} hour${min === 60 ? "" : "s"}` : `${min} minutes`;

export const SUPPORT_EMAIL = "hello@mahiman.app";
const UPDATED = "9 December 2026";

// Terms and Privacy show when they were last updated; Help and Payouts aren't documents, so they don't.
function Page({ title, dated = true, children }: { title: string; dated?: boolean; children: ReactNode }) {
  const sub = dated ? `Last updated ${UPDATED}` : undefined;
  if (!Capacitor.isNativePlatform()) return <WebDoc title={title} sub={sub}><div className="legal wd-legal">{children}</div></WebDoc>;
  return (
    <div className="app">
      <StepHero title={title} sub={sub} onBack={() => (history.length > 1 ? history.back() : go("/"))} />
      <div className="legal">{children}</div>
    </div>
  );
}

// Account deletion lives at the end of the privacy policy, away from Sign out (Apple 5.1.1(v) only asks that it's in the app).
function DeleteHere() {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  if (!session || !Capacitor.isNativePlatform()) return null;
  return (
    <>
      <h2 className="sh">Delete your account</h2>
      <p>This removes your account, photos and messages for good.</p>
      <button className="btn stone" onClick={() => setOpen(true)}>Delete my account</button>
      {open && <DeleteAccount onBack={() => setOpen(false)} />}
    </>
  );
}

export function Privacy() {
  return (
    <Page title="Privacy">
      <p>This policy explains how Mahi Man ("we") handles your information: what we collect, why, and what you can do about it. We follow the Australian Privacy Principles.</p>
      <h2 className="sh">What we collect</h2>
      <ul>
        <li>Account details: your name, email address and profile photo; your date of birth, gender, nationality, suburb, how you heard about us and, if you add it, your mobile number and whether it's on WhatsApp. Only the Mahi Man team sees these, never other users.</li>
        <li>ID check: a photo of your passport, national ID card or driver licence and a selfie. These are seen only by the Mahi Man team, used only to confirm who you are, and deleted as soon as the check is decided. We keep the result (verified or not) and the ID type and country. The selfie shows your face: a person on the Mahi Man team compares it by eye with your ID photo and your profile photo. We never use face recognition and never make a face scan, face template or any other biometric data from it. The photos are kept in private storage with our hosting provider, Supabase, are never shared with anyone else, and are also deleted if you delete your account before the check is decided.</li>
        <li>Jobs: the job you book or take, the photos and video you add, your description, the address and suburb, times, prices and reviews. A review is whether you'd recommend the other person, a rating for each thing that matters (for workers: on time, prepared, quality, communication and friendliness; for customers: job description, prepared, paid on completion and respect), and an optional comment.</li>
        <li>Messages you send through the app.</li>
        <li>Workers: PayID or bank account (shown to a customer only once their job is done), ABN if you give one, your home address for tax reporting, suburb and travel distance, the job types you do with your skills, experience and gear, and any licences or certificates you add (a photo, the number and the expiry date). These are checked by the Mahi Man team and only "verified" is shown to customers.</li>
        <li>Payments: if you add a card, it is collected and stored by our payment provider, Stripe. We never see or keep your full card number. We keep the card type, last 4 digits and expiry so you can see which card is saved, plus a record of fees charged and refunded.</li>
        <li>Location when you open the app: your phone's location is used on your phone to show your area and the jobs near you. It isn't sent to us.</li>
        <li>Setting your suburb: if you tap "Use my location" or move the map, that spot is sent to us only to find the suburb. We keep the suburb, not the spot.</li>
        <li>Location on the way to a job: when a worker taps "I'm on my way", their phone's location is shared with that job's customer until they tap Start job. It is never collected at any other time, and the trip is deleted when it ends. We keep where and when the trip started, and where the worker was when they tapped "I'm here", so we can settle a late arrival or a customer who wasn't home.</li>
        <li>Tradie jobs: each business's quote, any note and when they can come; a business name if they give one. For every worker and business: whether they're on Premium, and their Mahi Man fee invoices and payments.</li>
        <li>Local offers: which partner offers you see, open and use (call, get directions or copy the code), counted once a day. Partners only ever see totals, never who you are.</li>
        <li>Partners: the business name, ABN, contact name, email, phone and offer a business sends us when it applies, and its invoices.</li>
        <li>Reliability and cancellations: when a job is cancelled, who cancelled, when, and any fee; a worker's strikes and their "Turns up" score; and any credit a customer has.</li>
        <li>Basic technical information needed to run the app, such as sign-in times.</li>
        <li>App use: when the app is opened, on which kind of phone (iPhone or Android) and which version of the app, and, for workers, when they are online. We use this to count how many people use Mahi Man and when it is busiest.</li>
        <li>Broadcasts: which news and offers from Mahi Man we sent you, and whether you opened them.</li>
      </ul>
      <p>We do not track you across other apps or websites and we do not sell your information.</p>
      <h2 className="sh">Why we use it</h2>
      <p>We use it to match jobs with nearby workers, show each side who they are dealing with, keep people safe, handle reports and disputes, and meet our legal obligations.</p>
      <p>Tax reporting: the law requires Mahi Man to report what workers and businesses earn on jobs through the app to the Australian Taxation Office twice a year. For each worker and business we send their name, date of birth, home address, email, phone, ABN if they have one, bank details, and their jobs and total earned in that half-year. We never ask for or keep a tax file number.</p>
      <h2 className="sh">Who sees what</h2>
      <ul>
        <li>Workers who can take a job see its photos, video, description, suburb and the customer's first name, last initial, photo, whether they are ID verified, and their average ratings and how many workers recommend them. The street address is only shown to the worker who takes the job.</li>
        <li>Customers see their worker's first name, last initial, photo, average ratings, how many customers recommend them, their "Turns up" score, skills, experience, gear, verified licences and whether they are ID verified. While the worker is on the way to their job, the customer also sees the worker's location on a map.</li>
        <li>A worker's work: customers who see that worker is available see the after photos from their finished jobs, with the suburb only and never the address, and the reviews they were given. The customer of each job can keep their after photos off it when they leave their review. Photos a worker adds of their own past work are always shown as added by them.</li>
        <li>On tradie jobs, the customer sees each business's quote, any note, when they can come and their business name.</li>
        <li>A worker's or business's plan and fee invoices are only shown to them and the Mahi Man team.</li>
        <li>A worker's strikes are only shown to that worker and the Mahi Man team.</li>
        <li>Phone numbers and email addresses are never shown to the other person.</li>
      </ul>
      <h2 className="sh">Voice, photos and licence reading</h2>
      <p>If you use "Just say it", your phone's speech service turns your voice into text. If you use "Snap it", the photos of your job are read too. Either way, what you said or showed is sent to an AI service (Anthropic) to fill in the job for you to check. You can always edit it, or type instead.</p>
      <p>When you add a licence or certificate, its photo or PDF is read by the same AI service to fill in its type, number, expiry and name for you to check. We still check every one by hand. The AI service doesn't keep what it reads to train its models.</p>
      <h2 className="sh">Where it is stored</h2>
      <p>Your information is stored with our hosting provider, Supabase, in its Sydney, Australia region. Cards and payments are handled by Stripe. Maps are shown with Apple Maps, and directions open in your phone's maps app. Some service providers we use may process information outside Australia.</p>
      <h2 className="sh">Keeping and deleting</h2>
      <p>You can delete your account at any time, here at the bottom of this page in the app. This deletes your profile, photos, ID check, messages and reviews straight away. Jobs you finished stay in the other person's history without your name.</p>
      <h2 className="sh">Your rights</h2>
      <p>You can ask to see or correct the information we hold about you, or complain about how we have handled it, by emailing <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. If you're not happy with our answer you can contact the Office of the Australian Information Commissioner at oaic.gov.au.</p>
      <DeleteHere />
    </Page>
  );
}

export function Terms() {
  const f = useSiteFees();
  const pr = usePlusRule();
  const ld = useLeads();
  const lo = !!ld?.on;
  return (
    <Page title="Terms of use">
      <p>These terms apply when you use Mahi Man ("we"). By creating an account you agree to them.</p>
      <h2 className="sh">What Mahi Man is</h2>
      <p>Mahi Man is a marketplace. We connect people who need a job done with independent workers and businesses. We are not their employer and we do not do the work ourselves. Workers and businesses are responsible for their own tax, insurance and the quality of their work. An ABN is optional for workers and required for businesses.</p>
      <h2 className="sh">Bookings and prices</h2>
      <ul>
        <li>Every job has an agreed price, for the job or by the hour, that covers what is listed as included. Anything not included needs the customer's agreement in the app before it is done.</li>
        <li>During the pilot, the customer pays the worker directly by bank transfer or cash when the job is finished, never before.</li>
        <li>Price guides in the app, such as "Usually $X to $Y" or "Most people pay", are general estimates from public market data and past jobs. They are a guide only, not a quote, a valuation or a promise of what any job will cost. The price that counts is the one agreed in the app, or the quote the customer selects. We don't guarantee that any price guide is accurate, complete or current for a particular job or area.</li>
      </ul>
      <h2 className="sh">Cancelling</h2>
      <ul>
        <li>Customers can cancel free of charge until their worker is on the way. Once the worker is on the way, a cancellation fee applies (shown in the app before you cancel, currently {money(f.cancel)}), and all of it goes to the worker for their time.</li>
        <li>A worker is on the way from when they tap "I'm on my way". For a job booked for later, this only counts from 60 minutes before the start time.</li>
        <li>Cancelling is free for the customer if the worker is more than {f.late} minutes past the arrival time they gave, if the worker hasn't moved, or if the worker changed their arrival time and the customer doesn't accept the new time.</li>
        <li>If the customer isn't there or the worker can't get in, the worker waits {f.wait} minutes and can then cancel. The customer pays the cancellation fee to the worker.</li>
        <li>During the pilot, a customer pays a cancellation fee directly to the worker, and can't post another job until it's marked paid. Once card payments start, it's charged to the customer's saved card.</li>
        <li>A customer who cancels {f.fc30} posted jobs in 30 days can't post another job for {f.pause} days. Only jobs that were posted count. Cancelling before a job is posted, including one not yet paid for, never counts.</li>
        <li>After {f.lc30} late cancellations in 30 days, a customer pays for their next jobs upfront in the app.</li>
        <li>Workers can cancel free of charge more than {hrs(f.window)} before the start. Within {hrs(f.window)} it costs the worker {money(f.soon)}, and once they're on the way or if they don't turn up, {money(f.cancel)}. The fee goes to the customer as credit against Mahi Man fees.</li>
        <li>A worker can change their arrival time once per job, before it passes. Their first emergency in 90 days, told to us when they cancel, has no fee.</li>
        <li>A worker gets a strike for cancelling within {hrs(f.window)}, cancelling on the way, not turning up, or arriving more than {f.late} minutes after their arrival time. {f.s30} strikes in 30 days take them offline for {f.off} days, and {f.s90} in 90 days means we review their account. Strikes last 90 days.</li>
        <li>Storms, emergencies and safety problems are handled through Get help, with no cancellation fee for either side.</li>
        <li>The amounts and times above can change. The app always shows what applies before you cancel.</li>
      </ul>
      <h2 className="sh">Fees for customers</h2>
      {pr.on ? <ul>
        <li>Helping-hand jobs under {money(pr.from)} are free to post. There's no booking fee on any job.</li>
        <li>Posting a helping-hand job of {money(pr.from)} or more needs Mahi Man Plus. Tradie jobs are free for customers, whatever the price.</li>
        <li>Plus: {money(pr.year)} a year, for jobs of {money(pr.from)} or more, Best quality tradies and local offers. While we're in beta it's paid by bank transfer. Once you confirm you've paid, Plus is on for 24 hours while we check, and for the year from the day your payment is confirmed. If the payment doesn't arrive, Plus is switched off. A false or misleading confirmation may lead to your Plus membership being cancelled and your account being suspended. Plus doesn't renew by itself.</li>
        <li>Customers aged 60 and over get Plus at no cost. It switches on automatically once your ID confirms your age.</li>
        <li>Every job alerts everyone available nearby the moment it's posted, whoever posted it.</li>
        <li>Credit: you may get credit, for example when a worker cancels late. Gift cards work differently (see below). Credit pays for Plus. It can't be used to pay workers, transferred, exchanged for cash or refunded, except where Australian Consumer Law requires it.</li>
        <li>By saving a card you allow us to charge the purchases you agree to. You can remove a saved card at any time in the app, under Profile, Money, Card.</li>
      </ul> : <ul>
        <li>Customers pay Mahi Man a booking fee on each job that goes ahead: {f.pct}% of the job price, minimum {money(f.min)} and never more than {money(f.max)}. There's no booking fee on tradie jobs. The fee is shown before you post.</li>
        <li>The fee is charged when you select someone. If you cancel once your worker is on the way, the fee stays. If your worker cancels, or you cancel before they're on the way, it comes off your invoice, or back as credit if you've already paid it.</li>
        <li>Plus: {money(f.plusYear)} a year, with no booking fees on any job, and Best quality tradies. While we're in beta it's paid by bank transfer. Once you confirm you've paid, Plus is on for 24 hours while we check, and for the year from the day your payment is confirmed. If the payment doesn't arrive, Plus is switched off. A false or misleading confirmation may lead to your Plus membership being cancelled and your account being suspended. Plus doesn't renew by itself.</li>
        <li>Customers aged 60 and over pay no booking fees and get Plus at no cost. It switches on automatically once your ID confirms your age.</li>
        <li>Every job alerts everyone available nearby the moment it's posted, whoever posted it.</li>
        <li>Pay as you go: the fee is invoiced and paid by bank transfer, using the invoice number as the reference. You choose to be invoiced after each job (due in 3 days), weekly or every 2 weeks (made the evening before your payday and due on your payday). No fee waits more than about 2 weeks to be invoiced.</li>
        <li>If an invoice is not paid by its due date we send one reminder. If it is still unpaid 3 days after the due date, you can't post new jobs until it is paid.</li>
        <li>Credit: you may get credit, for example when a worker cancels late. Gift cards work differently (see below). Booking fees are taken from your credit while it covers them. Credit only pays Mahi Man booking fees. It can't be used to pay workers, transferred, exchanged for cash or refunded, except where Australian Consumer Law requires it.</li>
        <li>By saving a card you allow us to charge the booking fees and purchases you agree to. You can remove a saved card at any time in the app, under Profile, Money, Card.</li>
      </ul>}
      <h2 className="sh">Fees for workers and businesses</h2>
      <ul>
        {pr.on && <li>Helping-hand workers: Mahi Man takes nothing from your pay. Jobs under {money(pr.from)} are free to take. Taking a job of {money(pr.from)} or more needs Mahi Man Plus, {money(pr.year)} a year, on the same terms as for customers above.</li>}
        {lo && <li>Businesses quoting on tradie jobs: you see every job in your trades for free. To get the customer's details and quote, you pay for the lead: {leadLine(ld!.tiers)}. Leads are paid from credit you top up by bank transfer. Jobs of $2,000 or more are for Premium members. Mahi Man takes nothing from the job price.</li>}
        {!lo && <li>{pr.on ? "Businesses quoting on tradie jobs" : "One rule for everyone who works on Mahi Man"}: when a customer selects you, Mahi Man takes {f.wpct}% of the agreed job price, never more than {money(f.wmax)} a job. It's invoiced when you're selected and payable by bank transfer within 7 days, with a reminder before it's due. If the job then doesn't go ahead through no fault of yours, the fee is cancelled.</li>}
        {!lo && <li>Owing {money(f.block)} or more in Mahi Man fees stops you saying you're available and sending quotes until it's paid. The app shows what you owe and how to pay it.</li>}
        <li>Premium: {money(f.pyear)} a year{lo ? ", with every lead free and access to jobs of $2,000 or more" : ", and Mahi Man takes nothing on any job"}. Premium renews each year until stopped, with no contract. If stopped, Premium runs to the end of what's paid. Until card payments start, Premium is paid by bank transfer and starts once it's paid. If a renewal isn't paid within 7 days, you go back to paying per {lo ? "lead" : "job"}.</li>
        <li>Customers pay you the job price directly, by bank transfer or cash. Mahi Man never holds your money, except for jobs paid by gift card (see below).</li>
      </ul>
      <p>Mahi Man is owned and operated by Find Fit People Pty Ltd, which is not registered for GST, so no GST is charged on our fees or memberships. Rates, minimums, caps and prices are shown in the app and can change with notice; the fee shown when a job is posted or a quote is selected is the one that applies to it.</p>
      <h2 className="sh">Gift cards</h2>
      <ul>
        <li>A Mahi Man gift card pays for jobs booked on Mahi Man: the price agreed with the worker, and any approved extras. It can't be swapped for cash.</li>
        <li>Each gift card lasts 3 years from the day it's paid for. The expiry date is shown with the gift code. There are no fees once it's bought.</li>
        <li>A gift card is added to one Mahi Man account, by opening its link, entering its code, or signing up with the email it was sent to. Keep the code private: anyone with it can add it to their account.</li>
        <li>When a job paid by a gift card is finished, Mahi Man holds the money until the customer confirms the job is done, or 2 days pass without a report, and then pays the worker on the following Friday. If the job doesn't go ahead or is refunded, the money goes back onto the gift card.</li>
        <li>If a gift card covers only part of a job, the customer pays the worker the rest directly.</li>
        <li>A gift card paid by bank transfer is sent once the money arrives. You can cancel it until then. After that, refunds are as required by Australian Consumer Law.</li>
      </ul>
      <h2 className="sh">Driving jobs</h2>
      <ul>
        <li>Pick-up and delivery, moving and tip runs only go to workers whose driver licence we have checked and found to be in date. A worker sends a photo of the front and back of their licence and its class (C, LR, MR or HR), and we check it. It's separate from the ID check, and the same licence can be used for both.</li>
        <li>We remind the worker 30 days before their licence runs out. If it lapses, they stop getting driving jobs until the new one is checked.</li>
        <li>Driving jobs are for goods only. Mahi Man doesn't offer passenger transport: no job on Mahi Man is for driving people anywhere.</li>
      </ul>
      <h2 className="sh">Tradie jobs</h2>
      <ul>
        <li>A tradie job is work done by a business at the customer's place, such as landscaping, carpentry, concreting, roofing, painting, tiling, fencing, decking, electrical, plumbing and gas work, air conditioning, bond cleaning, carpet cleaning, pressure washing, window cleaning, mobile mechanic work, appliance repair and locksmithing. The business comes to the customer, unless the work is done from their own office, like a tax return. Mahi Man decides which kinds of work are tradie jobs. Lawn mowing, yard tidy-ups, regular house cleaning, moving help, rubbish and tip runs, flat-pack assembly and small handyman jobs are helping hand jobs: the customer sets the price and workers take them.</li>
        <li>When posting a tradie job, the customer picks Lowest price, Good value or Best quality. Every tradie quoting is licensed where the work needs it, insured and ID checked. Lowest price jobs go to tradies whose quotes on Mahi Man usually sit at or under the middle of the other quotes for the same jobs. Good value jobs go to every checked tradie for that work. Best quality jobs go only to tradies on Premium whose rating (Mahi Man and Google reviews together), number of reviews, Mahi Man jobs in the last 12 months and share of job alerts answered within 24 hours meet the levels Mahi Man sets, and only Plus members can post them. These are worked out automatically from each tradie's record and change as it changes; they can't be bought on their own and nobody at Mahi Man picks them.</li>
        <li>A business quotes once its business profile is complete: sole trader or company, ABN, business name, address, phone and email, and its services. Only businesses whose ABN and public liability insurance we have checked can quote on a licensed job. Work that always needs a licence, such as electrical, plumbing, gas, air conditioning (a refrigerant handling licence) or locksmith work, also needs that licence checked. A business can also take normal jobs at the customer's price, like any other worker. In Queensland, a quote over $3,300 for building work, including labour, materials and GST, needs a QBCC licence; under $3,300, an ABN and insurance are enough.</li>
        <li>The customer describes the job and adds photos. Every business available nearby is alerted at once and can send a fixed quote and when they can come. The quote the customer selects becomes the job's fixed price, and the customer pays the business directly. Tradie jobs are free for the customer.</li>
        <li>Once a customer selects a business, the job follows the same rules as every other job, including Cancelling.</li>
      </ul>
      <h2 className="sh">Local offers</h2>
      <ul>
        <li>Offers for customers are for Mahi Man Plus members; offers for workers are open to every worker. Offers are discounts on goods and services used in store or when booking.</li>
        <li>Offers in the app come from local partner businesses, which pay Mahi Man to show them. Each offer is the partner's own, on its own terms; the partner, not Mahi Man, is responsible for honouring it.</li>
        <li>Partners pay monthly, by invoice until card payments start, with no contract. An offer goes live once the first month is paid and is taken down if a month isn't paid. Prices are shown on the Partner with us page. No GST is charged.</li>
        <li>We can decline or remove any offer, for example if it is misleading or not honoured.</li>
      </ul>
      <h2 className="sh">Licences and live location</h2>
      <ul>
        <li>Some skills need a licence or certificate, such as an electrical licence or an RSA. Only workers whose licence we have checked and found to be in date can take those jobs. Workers must keep their licences current and tell us if one is suspended or cancelled.</li>
        <li>A worker's location is shared with the customer only between tapping "I'm on my way" and tapping Start job.</li>
      </ul>
      <h2 className="sh">Workers, businesses and tax</h2>
      <ul>
        <li>Workers and businesses are independent contractors, not employees of Mahi Man or of the customer. You are responsible for your own tax, including declaring what you earn, and for GST if you are registered for it.</li>
        <li>Mahi Man reports what you earn on jobs through the app to the Australian Taxation Office twice a year, as required by law (the Sharing Economy Reporting Regime). Keep your tax details up to date in Profile, Money, Tax details: your home address, your ABN if you have one (businesses must have one) and your bank details.</li>
        <li>We never ask for your tax file number. If your tax details are missing we'll remind you; your account keeps working.</li>
      </ul>
      <h2 className="sh">Your account</h2>
      <ul>
        <li>You must be 18 or over and give your real name and a real photo of yourself.</li>
        <li>Workers must verify their ID before taking jobs. Customers may be asked to verify too.</li>
        <li>Keep access to your email and Apple ID secure, and never share a sign-in code. You are responsible for what happens on your account.</li>
      </ul>
      <h2 className="sh">Behaviour</h2>
      <p>No abuse, harassment, threats, discrimination, sexual content, scams or illegal work. Don't ask for or share phone numbers to take jobs off the app. Report anything unsafe using Report in the app, or call 000 in an emergency. We review every report within 24 hours and can pause or remove accounts.</p>
      <h2 className="sh">Liability</h2>
      <p>To the extent the law allows, we are not responsible for the work a worker does, for loss or damage that happens during a job, or for a price guide being different from what a job really costs. Nothing in these terms limits your rights under the Australian Consumer Law.</p>
      <h2 className="sh">Changes and contact</h2>
      <p>We may update these terms and will tell you in the app when we do. These terms are governed by the laws of Queensland. Questions: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </Page>
  );
}

// Where Stripe sends a worker after payout setup started in the app.
export function PayoutsDone() {
  return (
    <Page title="Payouts set up" dated={false}>
      <p>Thanks, your payout details are saved with Stripe.</p>
      <p>Go back to the Mahi Man app to continue. If anything else needs doing, the app will show you.</p>
    </Page>
  );
}

// The "Stop these emails" link in the weekly update. Works without signing in.
export function Unsubscribe() {
  const t = new URLSearchParams(location.search).get("t") ?? "";
  const [state, setState] = useState<"busy" | "done" | "bad">("busy");
  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(t)) { setState("bad"); return; }
    rpc<boolean>("email_unsubscribe", { p_token: t }).then((ok) => setState(ok ? "done" : "bad")).catch(() => setState("bad"));
  }, [t]);
  return (
    <Page title={state === "bad" ? "That link didn't work" : "You won't get the weekly update"} dated={false}>
      {state === "busy" && <p>One moment.</p>}
      {state === "done" && <p>We've stopped the weekly update email. You'll still get emails about your own jobs and payments. To turn it back on, open Mahi Man, Profile, Alerts.</p>}
      {state === "bad" && <p>The link may be old. Open Mahi Man, Profile, Alerts, and turn off Weekly update there.</p>}
    </Page>
  );
}

export function Support() {
  return (
    <Page title="Help" dated={false}>
      <h2 className="sh">Something urgent or unsafe?</h2>
      <p>Call 000 in an emergency. Then use Report on the job or the person's profile in the app so we can act.</p>
      <h2 className="sh">Contact us</h2>
      <p>Email <a href={`mailto:${SUPPORT_EMAIL}?subject=Mahi%20Man%20help`}>{SUPPORT_EMAIL}</a>. We reply within one business day, and we review reports within 24 hours.</p>
      <h2 className="sh">Common questions</h2>
      <p><b className="w5">When do I pay?</b> You pay your worker directly, by bank transfer or cash, when the job is finished. You never pay before.</p>
      <p><b className="w5">What if the job is bigger than I booked?</b> Your worker asks for the extra work in the app. You don't owe anything extra unless you approve it.</p>
      <p><b className="w5">How do I become a worker?</b> Go to <a href="/work" onClick={(e) => { e.preventDefault(); go("/work"); }}>Work with Mahi Man</a>. You'll need a photo and your passport or national ID. To be paid by bank transfer, you'll also need your PayID or bank account.</p>
      <h2 className="sh" id="delete">Delete your account</h2>
      <p>In the app, go to Profile, then Account, then tap Delete account. Your account is deleted straight away.</p>
      <p>Can't get into the app? Email <a href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20Mahi%20Man%20account`}>{SUPPORT_EMAIL}</a> from the email address you signed up with and we'll delete it within 7 days.</p>
      <p>Deleting removes your profile, photos, ID check, messages and reviews. Jobs you finished stay in the other person's history without your name, and records of fees and payments are kept as long as the law requires.</p>
    </Page>
  );
}
