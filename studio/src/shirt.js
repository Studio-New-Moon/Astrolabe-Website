// A poster's shirt print file, for T-shirts and sweatshirts alike.
//
// Their print area is 12 x 16 in, upright. Gelato centres a landscape picture
// in it, which is too low on the body, so this is the whole area at 300 dpi
// with the poster's 4:3 middle across the top and nothing below it.
//
// The signs' files are the same layout (App/Tools/make_shirt_files.py), and
// the order service (handleStudioShirt) refuses any other size.
import { PRINT, canvasBlob, middle } from "/account/src/shape.js";

const WIDTH = 3600, HEIGHT = 4800;

/** The print file as a PNG, clear below the picture. */
export function shirtFileBlob(art) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(art, ...middle(art, PRINT), 0, 0, WIDTH, WIDTH / PRINT);
  return canvasBlob(canvas, "image/png");
}
