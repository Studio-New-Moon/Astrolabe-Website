// The print files for a poster's tapestry, blankets and woven throw.
//
// Prodigi prints each on an upright sheet a little larger than the finished
// piece, and the extra is turned under in the hem. The artwork is sideways,
// so it is laid out sideways and turned a quarter at the end.
//
// The picture is never stretched. The tapestry is the shape a poster is made
// in and shows all of it; the blankets and throw are 4:3 and show its middle
// (account/src/shape.js). The large tapestry is taller than a poster, so it is
// the middle of the wide painting instead, which carries the scene on above
// and below and is uploaded on its own. The hem is the picture's own edge mirrored, so a hem
// sewn a little off never shows bare cloth.
//
// Sizes are inches, upright, from Prodigi's catalogue (2026-12-25). `sheet`
// times `dpi` must match `file` in the order service's src/textiles.js, which
// refuses any other size of file.
import { POSTER, canvasBlob, drawMiddle, isShape } from "/account/src/shape.js";

export const TEXTILE_FILES = {
  tapestrySmall: { sheet: [29, 39], face: [26, 36], dpi: 150 },
  tapestryLarge: { sheet: [54, 63.5], face: [51, 60], dpi: 100 },
  fleeceSmall: { sheet: [32.5, 42.5], face: [30, 40], dpi: 150 },
  fleeceLarge: { sheet: [62.5, 82.5], face: [60, 80], dpi: 100 },
  wovenThrow: { sheet: [60, 80], face: [60, 80], dpi: 96 },
};

/** The files a poster can be made into: an older 4:3 one isn't a tapestry's shape. */
export const textilesFor = (artwork) =>
  Object.keys(TEXTILE_FILES).filter((name) => name !== "tapestryLarge" && (name !== "tapestrySmall" || isShape(artwork, POSTER)));

/** What is wrong with a wide painting, or null. A poster's own file is refused: its sides would be cut off. */
export function widePaintingProblem({ width, height }) {
  if (width / height < 1.6) return `it's ${width}×${height}, not a wide painting`;
  if (height < 5100) return `it's ${height} pixels tall, and the large tapestry needs at least 5100`;
  return null;
}

/** The sheet and the finished face on it, in pixels, sideways. */
export function textileLayout(name) {
  const { sheet, face, dpi } = TEXTILE_FILES[name];
  const width = Math.round(sheet[1] * dpi), height = Math.round(sheet[0] * dpi);
  const w = Math.round(face[1] * dpi), h = Math.round(face[0] * dpi);
  return { width, height, w, h, x: (width - w) / 2, y: (height - h) / 2 };
}

/** Draws one print file on a new canvas, upright, ready to send. */
export function drawTextile(name, bitmap) {
  const l = textileLayout(name);
  const face = drawMiddle(bitmap, l.w / l.h, l.h);
  const canvas = document.createElement("canvas");
  canvas.width = l.height;
  canvas.height = l.width;
  const ctx = canvas.getContext("2d");
  // A quarter turn clockwise: the picture's top runs down the right side.
  ctx.translate(l.height, 0);
  ctx.rotate(Math.PI / 2);
  for (const col of l.x ? [-1, 0, 1] : [0]) {
    for (const row of l.y ? [-1, 0, 1] : [0]) {
      ctx.save();
      ctx.translate(l.x + (col === 1 ? 2 * l.w : 0), l.y + (row === 1 ? 2 * l.h : 0));
      ctx.scale(col ? -1 : 1, row ? -1 : 1);
      ctx.drawImage(face, 0, 0);
      ctx.restore();
    }
  }
  face.width = face.height = 0;
  return canvas;
}

/** One print file as a JPEG. */
export const textileBlob = (name, bitmap) => canvasBlob(drawTextile(name, bitmap), "image/jpeg", 0.92);
