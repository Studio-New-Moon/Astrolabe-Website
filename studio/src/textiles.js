// The print files for a poster's tapestries, blankets and woven throw.
//
// Prodigi prints each on an upright sheet a little larger than the finished
// piece, and the extra is turned under in the hem. The artwork is sideways
// 4:3, so it is laid out sideways and turned a quarter at the end.
//
// The whole picture fills the finished face and nothing is trimmed, because
// figures stand close to its sides. Three of the five are 4:3 already. The
// tapestries aren't, so the picture is stretched to them: up to 4% evenly,
// which the eye doesn't catch, and any more only in the outer eighth at each
// end, growing toward the edge, where the sky and the ground are. The hem is
// the picture's own edge mirrored, so a hem sewn a little off never shows
// bare cloth.
//
// Sizes are inches, upright, from Prodigi's catalogue (2026-12-25). `sheet`
// times `dpi` must match TEXTILES in the order service's src/textiles.js,
// which refuses any other size of file.

export const TEXTILE_FILES = {
  tapestrySmall: { sheet: [29, 39], face: [26, 36], dpi: 150 },
  tapestryLarge: { sheet: [54, 63.5], face: [51, 60], dpi: 100 },
  fleeceSmall: { sheet: [32.5, 42.5], face: [30, 40], dpi: 150 },
  fleeceLarge: { sheet: [62.5, 82.5], face: [60, 80], dpi: 100 },
  wovenThrow: { sheet: [60, 80], face: [60, 80], dpi: 96 },
};

const EVEN_STRETCH = 1.04;
const OUTER = 0.12;

/** The sheet and the finished face on it, in pixels, sideways. */
export function textileLayout(name) {
  const { sheet, face, dpi } = TEXTILE_FILES[name];
  const width = Math.round(sheet[1] * dpi), height = Math.round(sheet[0] * dpi);
  const w = Math.round(face[1] * dpi), h = Math.round(face[0] * dpi);
  return { width, height, w, h, x: (width - w) / 2, y: (height - h) / 2 };
}

/**
 * How one side of the picture is laid along one side of the face: a list of
 * [start, end] pairs, as fractions of the picture, against whole pixels of
 * the face. `length` is the face's side and `natural` the picture's at its
 * true proportions; the pieces always cover both completely.
 */
export function stretchPieces(length, natural) {
  const even = Math.min(length / natural, EVEN_STRETCH);
  const extra = (length - natural * even) / 2;
  if (extra < 1) return [{ from: [0, 1], to: [0, length] }];
  const outer = natural * even * OUTER;
  const k = (2 * extra) / outer;
  // From the edge of the middle outward; u is 0 there and 1 at the end.
  const reach = (u) => outer * (u + (k * u * u) / 2);
  const steps = Math.ceil((outer + extra) / 8);
  const near = Math.round(outer + extra);
  const ends = [];
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps, u1 = (i + 1) / steps;
    const d0 = Math.round(reach(u0)), d1 = Math.round(reach(u1));
    ends.push({ from: [OUTER * (1 - u1), OUTER * (1 - u0)], to: [near - d1, near - d0] });
    ends.push({ from: [1 - OUTER * (1 - u0), 1 - OUTER * (1 - u1)], to: [length - near + d0, length - near + d1] });
  }
  return [{ from: [OUTER, 1 - OUTER], to: [near, length - near] }, ...ends];
}

function drawFace(bitmap, l) {
  const face = document.createElement("canvas");
  face.width = l.w;
  face.height = l.h;
  const ctx = face.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  const scale = Math.min(l.w / bitmap.width, l.h / bitmap.height);
  const across = stretchPieces(l.w, bitmap.width * scale);
  const down = stretchPieces(l.h, bitmap.height * scale);
  for (const a of across) {
    for (const d of down) {
      ctx.drawImage(bitmap,
        a.from[0] * bitmap.width, d.from[0] * bitmap.height,
        (a.from[1] - a.from[0]) * bitmap.width, (d.from[1] - d.from[0]) * bitmap.height,
        a.to[0], d.to[0], a.to[1] - a.to[0], d.to[1] - d.to[0]);
    }
  }
  return face;
}

/** Draws one print file on a new canvas, upright, ready to send. */
export function drawTextile(name, bitmap) {
  const l = textileLayout(name);
  const face = drawFace(bitmap, l);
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
      ctx.translate(l.x + (col === 0 ? 0 : col === 1 ? 2 * l.w : 0), l.y + (row === 0 ? 0 : row === 1 ? 2 * l.h : 0));
      ctx.scale(col ? -1 : 1, row ? -1 : 1);
      ctx.drawImage(face, 0, 0);
      ctx.restore();
    }
  }
  face.width = face.height = 0;
  return canvas;
}

/** One print file as a JPEG. */
export async function textileBlob(name, bitmap) {
  const canvas = drawTextile(name, bitmap);
  const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("the browser couldn't draw the file");
  return blob;
}
