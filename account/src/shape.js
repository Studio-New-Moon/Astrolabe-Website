// The shape of a Custom Chart Poster, for the studio and the posters page.
//
// A poster is made 36 x 26, the small tapestry's shape. Everything else but a
// mug is 4:3 and uses the middle of it, so the outer 2% at each side holds
// only quiet background. Posters made before 2026-12-25 are 4:3 themselves.
// Nothing is ever stretched: a picture is cut to a shape or not used for it.

export const POSTER = 36 / 26;
export const PRINT = 4 / 3;

/** Whether an image is one of these shapes, give or take a few pixels. */
export const isShape = (image, shape) => Math.abs(image.width / image.height - shape) <= 0.02;

/** The largest centred part of an image in a shape: [x, y, width, height]. */
export function middle({ width, height }, shape) {
  const w = Math.min(width, height * shape), h = Math.min(height, width / shape);
  return [(width - w) / 2, (height - h) / 2, w, h];
}

/** That part drawn on a new canvas, `height` pixels tall. */
export function drawMiddle(image, shape, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(height * shape);
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, ...middle(image, shape), 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A canvas as a file; the canvas is emptied, since these are large. */
export async function canvasBlob(canvas, type, quality) {
  const blob = await new Promise((done) => canvas.toBlob(done, type, quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("the browser couldn't draw the file");
  return blob;
}
