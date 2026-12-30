/* Solid rounded icons (Google Material Symbols, filled, weight 500): one icon style for the whole app.
   Add a name here to use it; only the icons listed are bundled. */
import key from "@material-symbols/svg-500/rounded/key-fill.svg?raw";
import payments from "@material-symbols/svg-500/rounded/payments-fill.svg?raw";
import verified_user from "@material-symbols/svg-500/rounded/verified_user-fill.svg?raw";
import credit_card from "@material-symbols/svg-500/rounded/credit_card-fill.svg?raw";
import lock from "@material-symbols/svg-500/rounded/lock-fill.svg?raw";
import schedule from "@material-symbols/svg-500/rounded/schedule-fill.svg?raw";
import percent from "@material-symbols/svg-500/rounded/percent-fill.svg?raw";
import receipt_long from "@material-symbols/svg-500/rounded/receipt_long-fill.svg?raw";
import event_available from "@material-symbols/svg-500/rounded/event_available-fill.svg?raw";
import undo from "@material-symbols/svg-500/rounded/undo-fill.svg?raw";
import account_balance_wallet from "@material-symbols/svg-500/rounded/account_balance_wallet-fill.svg?raw";
import handshake from "@material-symbols/svg-500/rounded/handshake-fill.svg?raw";
import account_balance from "@material-symbols/svg-500/rounded/account_balance-fill.svg?raw";
import bolt from "@material-symbols/svg-500/rounded/bolt-fill.svg?raw";
import request_quote from "@material-symbols/svg-500/rounded/request_quote-fill.svg?raw";

const ICONS = { key, payments, verified_user, credit_card, lock, schedule, percent, receipt_long, event_available, undo, account_balance_wallet, handshake, request_quote, account_balance, bolt };
export type SymName = keyof typeof ICONS;

const inner = (svg: string) => svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

export function Sym({ name, size = 28, color = "var(--emerald)" }: { name: SymName; size?: number; color?: string }) {
  return <svg className="sym" width={size} height={size} viewBox="0 -960 960 960" fill={color} aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: inner(ICONS[name]) }} />;
}
