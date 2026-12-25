// The instrument as a sheet to print: the same drawing the Chart tab shows, on
// a 3:4 portrait ground, with a line or two of lettering beneath it.
//
// The drawing is code, not a picture, so it is struck again at the print's own
// size rather than enlarged: a hairline on the sheet is as sharp as the paper
// allows. It is laid out on a 900 × 1200 grid and `scale` sets the pixels.
//
// Everything here happens in the browser. Nothing is sent anywhere by it.

import { drawInstrument } from "../../chart/src/instrument.js";

export const SHEET = { width: 900, height: 1200 };

// iOS Safari refuses a canvas over 16,777,216 pixels, so this is the largest
// 3:4 sheet every browser can make: 3456 × 4608, which prints at 288 dots an
// inch Small, 192 Medium and 144 Large.
export const PRINT_SCALE = 3.84;

const FACES = { displayFont: "Cinzel, Georgia, serif", bodyFont: "Spectral, Georgia, serif" };

/**
 * How much smaller to draw the sheet for a canvas `inches` wide. About an inch
 * of each side folds round the frame, so at full size the rim met the edge and
 * the last line was cut off (seen on Gelato's own previews, 2026-12-25). Drawn
 * this much smaller, the front face looks as the paper print does.
 */
export const canvasInset = (inches) => (inches - 2) / inches;

/** Shrinks `text` until it fits `max`, and returns the size it settled on. */
function fitFont(ctx, text, font, size, max, floor) {
  let s = size;
  do { ctx.font = font(s); s -= 1; } while (s >= floor && ctx.measureText(text).width > max);
  return ctx.font;
}

/**
 * Draws the sheet into `canvas`.
 *
 * `chart` is what `drawInstrument` takes; `look` is `resolve().instrument`
 * from the Appearance panel. `title`, `subtitle` and `footer` are optional
 * lines, and an empty one leaves no gap.
 */
export async function drawPrintSheet(canvas, chart, look, { title = "", subtitle = "", footer = "", scale = PRINT_SCALE, inset = 1 } = {}) {
  const { width: W, height: H } = SHEET;
  // Lettering is always the site's own faces, so a sheet never depends on what
  // a customer's device happens to have.
  await Promise.all([
    document.fonts.load("600 40px Cinzel", title || "A"),
    document.fonts.load("400 20px Spectral", subtitle || "A"),
    ...["500", "600", "700"].map((w) => document.fonts.load(`${w} 40px Cinzel`)),
    document.fonts.load("600 20px Spectral"),
  ]);

  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't make a picture that large.");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const pal = look.palette;
  ctx.fillStyle = pal.ground;
  ctx.fillRect(0, 0, W, H);
  // The ground still fills the sheet; only what is drawn on it draws in.
  ctx.translate(W / 2 * (1 - inset), H / 2 * (1 - inset));
  ctx.scale(inset, inset);

  // drawInstrument's mater is 0.42 of its square, so a 960 square puts an 806
  // wide instrument on a 900 sheet, 47 clear of each edge. It is struck at the
  // size a screen shows it and scaled up from there, because its hairlines are
  // in points: struck at 960 they come out thin, and struck smaller than this the
  // degree scale grows long enough to touch the numerals.
  const size = 960, struck = 680;
  const lines = [title, subtitle, footer].filter(Boolean).length;
  const cy = lines ? 520 : H / 2;
  const plate = document.createElement("canvas");
  drawInstrument(plate, chart, {
    ...look, ...FACES, size: struck, dpr: scale * size / struck, keepStyleSize: true, numeralScale: 0.8, selectedHouse: null, selectedPlanet: null,
  });
  ctx.drawImage(plate, (W - size) / 2, cy - size / 2, size, size);
  plate.width = plate.height = 0;   // hand the memory back; phones are short of it

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let y = 1040;
  if (title) {
    ctx.fillStyle = pal.resist;
    ctx.font = fitFont(ctx, title, (s) => `600 ${s}px Cinzel, Georgia, serif`, 44, W - 140, 18);
    ctx.fillText(title, W / 2, y);
    y += 42;
  }
  for (const line of [subtitle, footer]) {
    if (!line) continue;
    ctx.fillStyle = line === footer ? pal.brass : pal.muted;
    ctx.font = fitFont(ctx, line, (s) => `400 ${s}px Spectral, Georgia, serif`, 22, W - 140, 12);
    ctx.fillText(line, W / 2, y);
    y += 34;
  }
  return canvas;
}

/** The finished sheet as a PNG blob, or an error if the browser gave up. */
export function sheetBlob(canvas) {
  return new Promise((done, fail) =>
    canvas.toBlob((b) => (b ? done(b) : fail(new Error("This browser couldn't make the print file."))), "image/png"));
}
