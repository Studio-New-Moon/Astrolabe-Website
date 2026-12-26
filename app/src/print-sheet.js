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

/** A stylesheet with every face below, for a page that doesn't link its own. */
export const PRINT_FONT_CSS = "https://fonts.googleapis.com/css2?family=Spectral:wght@400;600&family=Cinzel:wght@600;700&family=Bodoni+Moda:opsz,wght@6..96,600..700&family=Marcellus&family=Cormorant+SC:wght@600;700&family=EB+Garamond:wght@400;600&family=Source+Serif+4:wght@600;700&family=Inter:wght@400;600&display=swap";

/**
 * The app's four type sets, as a print has them. On screen three of them use
 * faces a device may or may not have (Didot, Copperplate, New York), so a print
 * uses the nearest face the site can load itself: a customer on any device gets
 * the lettering they chose. The page's font link must carry every one of these.
 */
export const PRINT_FONTS = [
  { id: "engraved", name: "Engraved", display: "Cinzel", body: "Spectral" },
  { id: "celestialEditorial", name: "Celestial Editorial", display: "Bodoni Moda", body: "Marcellus" },
  { id: "ancientInstrument", name: "Ancient Instrument", display: "Cormorant SC", body: "EB Garamond" },
  { id: "nativeSky", name: "Native Sky", display: "Source Serif 4", body: "Inter" },
];

/**
 * How much smaller to draw the sheet for a canvas `inches` wide. About an inch
 * of each side folds round the frame, so at full size the rim met the edge and
 * the last line was cut off (seen on Gelato's own previews, 2026-12-25). Drawn
 * this much smaller, the front face looks as the paper print does.
 */
export const canvasInset = (inches) => (inches - 2) / inches;

/**
 * How an acrylic prism's picture is laid out, from its `sheet` in the order
 * service's catalogue (src/prisms.js there): the same grid, 900 across, as
 * tall as the block's shape makes it. A square block shows the instrument
 * alone, since there is no room beneath it for lettering.
 */
export function prismLayout({ inches: [w, h], dpi, pixels, clear }) {
  return { height: SHEET.width * h / w, scale: dpi * w / SHEET.width, pixels, clear, alone: w === h };
}

const lightness = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

/** Whether a ground colour is a dark one. */
export const isDark = (hex) => lightness(hex) < 128;

// The least clear space, on the 900 grid, between the edge of the sheet and
// anything that sticks out past the instrument's rim. The rim itself is 47 clear.
const CLEARANCE = 30;

/**
 * How far the instrument's ink reaches from its centre, sideways or up and
 * down, in the pixels of a `struck` one. Planets close together push outward,
 * and the scroll that ends their arm can run well past the rim. It is read off
 * a small drawing, so it holds whatever the instrument draws.
 */
function reachOf(chart, options, struck) {
  const probe = document.createElement("canvas");
  drawInstrument(probe, chart, { ...options, size: struck, dpr: 1, room: Math.round(struck * 0.15) });
  const n = probe.width;
  const { data } = probe.getContext("2d").getImageData(0, 0, n, n);
  let reach = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (data[(y * n + x) * 4 + 3] > 8) reach = Math.max(reach, Math.abs(x + 0.5 - n / 2), Math.abs(y + 0.5 - n / 2));
    }
  }
  probe.width = probe.height = 0;
  return reach + 1;
}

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
 * lines, and an empty one leaves no gap. `fontSet` is one of PRINT_FONTS' ids.
 *
 * `height` is the grid's, when the piece isn't 3:4. `pixels` is the file's
 * exact size where a printer asks for a little more than the piece itself; the
 * ground fills it. `clear` leaves the ground out, for clear acrylic, and
 * the instrument's plate with it (the small circle in the middle stays filled,
 * dark unless `paleCenter` keeps a pale scheme's own colour there).
 * It letters in the darker colour, because pale ink doesn't show there.
 */
export async function drawPrintSheet(canvas, chart, look, { title = "", subtitle = "", footer = "", scale = PRINT_SCALE, inset = 1,
  height: H = SHEET.height, pixels = null, clear = false, paleCenter = false, alone = false, fontSet = PRINT_FONTS[0].id } = {}) {
  const W = SHEET.width;
  if (alone) title = subtitle = footer = "";
  // Lettering is always the site's own faces, so a sheet never depends on what
  // a customer's device happens to have.
  const type = PRINT_FONTS.find((f) => f.id === fontSet) ?? PRINT_FONTS[0];
  const display = `"${type.display}", Georgia, serif`, body = `"${type.body}", Georgia, serif`;
  await Promise.all([
    document.fonts.load(`600 40px "${type.display}"`, title || "A"),
    document.fonts.load(`400 20px "${type.body}"`, subtitle || "A"),
    ...["600", "700"].map((w) => document.fonts.load(`${w} 40px "${type.display}"`)),
    document.fonts.load(`600 20px "${type.body}"`),
  ]);

  [canvas.width, canvas.height] = pixels ?? [Math.round(W * scale), Math.round(H * scale)];
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't make a picture that large.");
  const pal = look.palette;
  if (!clear) {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
  const dark = lightness(pal.ground) < lightness(pal.resist) ? pal.ground : pal.resist;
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
  const options = { ...look, displayFont: display, bodyFont: body, keepStyleSize: true, openPlate: clear, paleHub: paleCenter, numeralScale: 0.8, selectedHouse: null, selectedPlanet: null };
  // Most charts are drawn at full size. One that sticks out is drawn just
  // small enough to keep its clearance, and never moved off centre.
  const reach = reachOf(chart, options, struck);
  const fit = Math.min(1, (W / 2 - CLEARANCE) / (reach * size / struck));
  const dpr = scale * fit * size / struck;
  const plate = document.createElement("canvas");
  drawInstrument(plate, chart, { ...options, size: struck, dpr, room: Math.max(0, Math.ceil(reach - struck / 2)) });
  const across = plate.width / scale;
  ctx.drawImage(plate, W / 2 - across / 2, cy - across / 2, across, across);
  plate.width = plate.height = 0;   // hand the memory back; phones are short of it

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let y = 1040;
  if (title) {
    ctx.fillStyle = clear ? dark : pal.resist;
    ctx.font = fitFont(ctx, title, (s) => `600 ${s}px ${display}`, 44, W - 140, 18);
    ctx.fillText(title, W / 2, y);
    y += 42;
  }
  for (const line of [subtitle, footer]) {
    if (!line) continue;
    ctx.fillStyle = clear ? dark : line === footer ? pal.brass : pal.muted;
    ctx.font = fitFont(ctx, line, (s) => `400 ${s}px ${body}`, 22, W - 140, 12);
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
