// The homepage's prism: the example chart in an acrylic block, redrawn as its
// metal, colours, finish, lettering and background are chosen. What is picked goes with
// the visitor to the order page, in the button's address.
//
// The page opens with a picture of the first look (prism.jpg), so nothing here
// is needed to see it. Regenerate that picture if the scene, the instrument or
// the example chart is redrawn.

import { SCHEMES, resolve } from "/chart/src/appearance.js";
import { drawPrintSheet, prismLayout, isDark, PRINT_FONT_CSS } from "/app/src/print-sheet.js";
import { EXAMPLE, chartOf, birthLine, signsLine, pill, picked, lookRows } from "/prints/instrument/look.js";
import { prismScene } from "/prints/instrument/prism-scene.js";

const INCHES = [6, 8];

/** Draws the example prism, `width` pixels wide, or answers null. */
export async function drawExample({ scheme = "brass", metal, finish, fontSet, background }, width) {
  const { instrument } = resolve({ scheme, metal, tarnished: finish === "tarnished" });
  const clear = background === "clear";
  const art = await drawPrintSheet(document.createElement("canvas"), chartOf(EXAMPLE), instrument, {
    title: EXAMPLE.name, subtitle: birthLine(EXAMPLE), footer: signsLine(EXAMPLE), fontSet, paleCenter: true,
    ...prismLayout({ inches: INCHES, dpi: 0, pixels: null, clear }), scale: 1.6,
  });
  return prismScene(art, { inches: INCHES, clear }, width);
}

export function initPrism(section) {
  const $ = (name) => section.querySelector(`[data-prism="${name}"]`);
  const canvas = $("canvas"), button = $("order");
  // Drawn before this arrives, the lettering would come out in a stand-in face.
  const faces = new Promise((done) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: PRINT_FONT_CSS, onload: done, onerror: done });
    document.head.append(link);
  });

  const chosen = () => ({ scheme: picked("scheme"), metal: picked("metal"), finish: picked("finish"), fontSet: picked("fontSet"), background: picked("background") });
  let drawing = 0;
  async function redraw() {
    const mine = ++drawing;
    const look = chosen();
    // Pale ink on clear acrylic is the one thing the picture can't promise.
    const pale = SCHEMES.some((s) => s.id === look.scheme && !isDark(s.ground));
    if ($("paleNote")) $("paleNote").hidden = !(pale && look.background === "clear");
    const { fontSet, ...rest } = look;
    button.href = `/prints/instrument/?${new URLSearchParams({ product: "prism", ...rest, lettering: fontSet })}`;
    const width = Math.round(Math.min(620, canvas.parentNode.clientWidth) * Math.min(devicePixelRatio || 1, 2));
    await faces;
    const scene = await drawExample(look, width);
    if (!scene || mine !== drawing) return;
    canvas.width = scene.width;
    canvas.height = scene.height;
    canvas.getContext("2d").drawImage(scene, 0, 0);
    canvas.hidden = false;
  }

  lookRows({ metals: $("metals"), finishes: $("finishes"), fonts: $("fonts") },
    { metal: "brass", finish: "polished", fontSet: "engraved" }, redraw);
  // The filled background is the scheme's own ground, and two of those are pale.
  const filled = document.createTextNode("Dark");
  for (const s of SCHEMES) {
    const swatch = Object.assign(document.createElement("span"), { className: "swatch" });
    swatch.style.background = `linear-gradient(135deg, ${s.ground} 50%, ${s.resist} 50%)`;
    pill($("schemes"), "scheme", s.id, s.id === "brass", () => {
      filled.data = isDark(s.ground) ? "Dark" : "Light";
      redraw();
    }, swatch, document.createTextNode(s.name));
  }
  for (const [value, text] of [["clear", document.createTextNode("Clear")], ["full", filled]]) {
    pill($("backgrounds"), "background", value, value === "clear", redraw, text);
  }
  $("choices").hidden = false;
}
