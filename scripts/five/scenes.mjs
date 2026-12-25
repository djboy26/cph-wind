const slide = (sel, v) => (page) => page.evaluate(([q, x]) => { const el = document.querySelector(q); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, x); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, String(v)]);
const press = (text) => (page) => page.getByText(text, { exact: false }).first().click();
export const SCENES = {
  "five-desktop": { still: true }, "five-phone": { still: true },
  "relief-desktop": {}, "relief-phone": {},
  "relief-desktop-wheels": { act: press("Only wheelchair accessible") }, "relief-desktop-five": { act: slide("#leash", 4) }, "relief-phone-notes": { act: press("Why this map") },
  "hours-desktop": {}, "hours-phone": {}, "hours-desktop-three": { act: async (p) => { for (let i = 0; i < 3; i++) { await press("Add a hospital where")(p); await p.waitForTimeout(500); } } }, "hours-phone-foot": { act: async (p) => { await press("On foot")(p); await press("Add a hospital where")(p); } },
  "metres-desktop": {}, "metres-phone": {}, "metres-desktop-house": { act: press("Houses") },
  "milder-desktop": {}, "milder-phone": {}, "milder-desktop-june": { act: async (p) => { await p.locator(".months button").nth(5).click(); await p.waitForTimeout(900); await p.locator(".found li button").first().click(); } },
  "warm-desktop": {}, "warm-phone": {}, "warm-desktop-all": { act: slide("#money", 100) }, "warm-desktop-one": { act: (p) => p.mouse.click(1062, 668) },
};
