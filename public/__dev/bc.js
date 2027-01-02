// Mahi Man brand check (BRAND.md). Paste into the page at phone width; returns a list of problems, empty when it passes.
(() => {
  const out = [];
  const tappable = (el) => !!el.closest("button, a, input, select, textarea, label, [role=button], [onclick]") || getComputedStyle(el).cursor === "pointer";
  const filled = (cs) => { const c = cs.backgroundColor; return (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c) && !/^rgb\(255, 255, 255\)$/.test(c)) || cs.backgroundImage !== "none"; };
  const name = (el) => `${el.tagName.toLowerCase()}.${[...el.classList].join(".")} "${(el.innerText || "").trim().slice(0, 30)}"`;
  const vis = [...document.querySelectorAll("body *")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; });
  for (const el of vis) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), text = (el.innerText || "").trim();
    // 1. A label that looks like a button: a filled, rounded, small shape holding a few words that can't be tapped.
    if (text && text.length < 30 && r.height < 48 && filled(cs) && parseFloat(cs.borderRadius) > 0 && !tappable(el) && !el.querySelector("img") && !/^[A-Z]{1,2}$/.test(text))
      out.push(`Label looks like a button: ${name(el)}`);
    // 2. A box behind an icon: a filled shape whose only content is an svg.
    if (!text && el.children.length === 1 && el.firstElementChild.tagName.toLowerCase() === "svg" && filled(cs) && !tappable(el) && r.width < 72)
      out.push(`Box behind an icon: ${name(el)}`);
    // 3. One font.
    if (text && el.children.length === 0 && !cs.fontFamily.startsWith('"Montserrat Variable"')) out.push(`Not Montserrat: ${name(el)} (${cs.fontFamily.slice(0, 30)})`);
    // 4. Nothing wider than the screen.
    const clipped = (() => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (/hidden|auto|scroll|clip/.test(o.overflowX)) return true; } return false; })();
    if (r.right > innerWidth + 1 && !clipped) out.push(`Wider than the screen: ${name(el)} (${Math.round(r.right)}px)`);
  }
  // 5. Banned words and characters.
  const body = document.body.innerText;
  for (const [re, why] of [[/·/, "middle dot"], [/\bundefined\b|\bNaN\b|\bnull\b/, "undefined/NaN/null"], [/odd jobs?/i, "odd job"], [/no booking fees/i, "no booking fees"]]) if (re.test(body)) out.push(`Banned text: ${why}`);
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`Page scrolls sideways (${document.documentElement.scrollWidth}px)`);
  return [...new Set(out)];
})();
