/* Solid rounded icons (Google Material Symbols, filled, weight 500): one icon style for the whole app.
   Add a name here to use it; only the icons listed are bundled. */
import key from "@material-symbols/svg-500/rounded/key-fill.svg?raw";
import payments from "@material-symbols/svg-500/rounded/payments-fill.svg?raw";
import verified_user from "@material-symbols/svg-500/rounded/verified_user-fill.svg?raw";
import credit_card from "@material-symbols/svg-500/rounded/credit_card-fill.svg?raw";
import lock from "@material-symbols/svg-500/rounded/lock-fill.svg?raw";

const ICONS = { key, payments, verified_user, credit_card, lock };
export type SymName = keyof typeof ICONS;

const inner = (svg: string) => svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

export function Sym({ name, size = 28, color = "var(--emerald)" }: { name: SymName; size?: number; color?: string }) {
  return <svg className="sym" width={size} height={size} viewBox="0 -960 960 960" fill={color} aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: inner(ICONS[name]) }} />;
}
