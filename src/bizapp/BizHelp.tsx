import { Screen } from "../ui/kit";
import { SUPPORT_EMAIL } from "../ui/Legal";
import { sellsBusiness } from "../ui/BusinessAccount";
import { leadsFree, useLeads } from "../lib/leads";
import { premiumFrom } from "../worker/Trade";

/* Help for Mahi Man for Business: how leads, credit and Premium work, deleting the account, and how to reach us.
   Its own page: the Mahi Man help (/support) is about booking and doing jobs, not about leads.
   The reply time here is the same one the Help row on Profile shows (REPLY_TIME). */
export const REPLY_TIME = "We reply within one business day";

export function BizHelp({ onBack }: { onBack: () => void }) {
  const L = useLeads();
  const big = L ? premiumFrom(L.tiers) : "$1,000";
  const free = !!L && leadsFree(L.tiers);
  const leads = L?.on !== false;
  return (
    <Screen title="Help" onBack={onBack}>
      <div className="screen-body of-info">
        <h2 className="sh">{leads ? "How leads work" : "How quoting works"}</h2>
        {leads
          ? <p>Every job in your trades and areas shows in Leads. Get a lead and you have the customer's name, phone number and address straight away. Call or text them to arrange a visit, then quote your own way. Up to 5 businesses can get each lead, and leads can't be refunded.</p>
          : <p>Every job in your trades and areas shows in Leads. Quoting is free: send your price and when you can come, and the customer picks who they want.</p>}
        <p>Customers pay you directly. Mahi Man never takes a share of your job.</p>
        {leads && <>
          <h2 className="sh">{free ? "What a lead costs" : "Lead credit"}</h2>
          <p>{free ? `Leads are free on jobs under ${big}. Jobs of ${big} and up are for Premium members.` : "Each lead shows its price, and it comes off your lead credit when you get it. Billing shows your credit and everything it's been spent on."}</p>
        </>}
        {/* iPhone (Apple 3.1.3): no Premium here; the app never sells it or sends anyone elsewhere to buy. */}
        {sellsBusiness && <>
          <h2 className="sh">Premium</h2>
          <p>{leads ? (free ? `On Premium, you can get jobs of ${big} and up.` : `On Premium, every lead is free, and you can get jobs of ${big} and up.`) : `On Premium, you can quote on jobs of ${big} and up.`}</p>
        </>}
        <h2 className="sh">Delete your account</h2>
        <p>Go to Profile, Delete account. Your account is deleted straight away.</p>
        <h2 className="sh">Contact us</h2>
        <p>Email <a href={`mailto:${SUPPORT_EMAIL}?subject=Mahi%20Man%20for%20Business%20help`}>{SUPPORT_EMAIL}</a>. {REPLY_TIME}.</p>
      </div>
    </Screen>
  );
}
