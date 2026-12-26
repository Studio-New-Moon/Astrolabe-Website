// A poster's canvas print files, one per size.
//
// The canvas folds round its frame, so Gelato prints a sheet 46 mm bigger than
// the front on every side: 32 mm is the frame's own depth and the rest goes
// behind it. The front is the poster's 4:3 middle, all of it; the fold takes
// the strips a print leaves out, then the picture's own edge mirrored.
//
// The signs' files are the same layout (App/Tools/make_canvas_files.py), and
// the order service (handleStudioCanvas) refuses any other shape of file.
import { PRINT, canvasBlob } from "/account/src/shape.js";

const FOLD = 46 / 25.4;                 // inches

/** File name to the height of its front, in inches. */
export const CANVAS_FILES = { canvas12: 12, canvas18: 18, canvas24: 24 };

/** One print file on a new canvas. `art` is a poster's shape or 4:3. */
export function drawCanvas(name, art) {
  const { width: w, height: h } = art;
  const fold = Math.round((h * FOLD) / CANVAS_FILES[name]);
  const front = Math.round(h * PRINT);
  const x = fold - Math.floor((w - front) / 2);
  const canvas = document.createElement("canvas");
  canvas.width = front + 2 * fold;
  canvas.height = h + 2 * fold;
  const ctx = canvas.getContext("2d");
  for (const col of [-1, 0, 1]) {
    for (const row of [-1, 0, 1]) {
      ctx.save();
      ctx.translate(x + (col === 1 ? 2 * w : 0), fold + (row === 1 ? 2 * h : 0));
      ctx.scale(col ? -1 : 1, row ? -1 : 1);
      ctx.drawImage(art, 0, 0);
      ctx.restore();
    }
  }
  return canvas;
}

/** One print file as a JPEG. */
export const canvasFileBlob = (name, art) => canvasBlob(drawCanvas(name, art), "image/jpeg", 0.95);
