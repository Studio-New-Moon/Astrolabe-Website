// The chart journal, drawn in the studio: a 100-page wire-bound notebook
// carrying a customer's poster on its cover and in its first pages. The studio
// makes the print file; the customer's order page shows the cover.
//
// Gelato's "LG" notebook, 5.5 x 8.5 in with 4 mm of bleed. The 100 pages
// include both covers and their insides, as Gelato counts them. The wire side
// is the left of odd pages and the right of even ones, and keeps 12 mm clear.
//
// The design is Morgan's, approved 2026-12-26 (Docs/Stationery Samples).
import { PRINT, drawMiddle, middle } from "/account/src/shape.js";

const BLEED = 4, PAGE_W = 139.71 + 2 * BLEED, PAGE_H = 215.91 + 2 * BLEED;
const STRIP = BLEED + 13;              // plain cover beside the wire
const DPI = 300, MM = DPI / 25.4;
const INK = "#26305c", SOFT = "#6d7396", LINE = "#c3c6d6", MOON = "#ecd9a4", GOLD = "#dcbc78";
const NAVY = [22, 31, 68], COVER_BACK = "#161f44";
const FONT = "Journal Spectral";
export const NAME_CHARS = 24;           // JOURNAL_NAME_CHARS in the shop's journal.js

/**
 * Names tidied for a cover, or null if the shop would refuse them: the same
 * rule as `journalNames` in the shop's journal.js.
 */
export function readyNames(names) {
  const tidy = names.map((n) => n.normalize("NFC").replace(/\s+/g, " ").trim());
  return tidy.every((n) => /\p{L}/u.test(n) && /^[\p{L}\p{M}\p{N} .,'’&-]+$/u.test(n) && [...n].length <= NAME_CHARS) ? tidy : null;
}

let fontBytes;
/** The journal's typeface, for the canvas and for the print file alike. */
export async function loadFont() {
  if (fontBytes) return fontBytes;
  const res = await fetch("/studio/src/spectral-regular.ttf");
  if (!res.ok) throw new Error("the typeface didn't load");
  const bytes = await res.arrayBuffer();
  const face = new FontFace(FONT, bytes.slice(0));
  await face.load();
  document.fonts.add(face);
  return (fontBytes = new Uint8Array(bytes));
}

const newCanvas = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.round(w), height: Math.round(h) });
const context = (canvas) => { const ctx = canvas.getContext("2d", { willReadFrequently: true }); ctx.imageSmoothingQuality = "high"; return ctx; };
const smooth = (t) => { const v = Math.min(1, Math.max(0, t)); return v * v * (3 - 2 * v); };
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const light = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;

/** A fade to start from: long for a dark sky, short for a bright one, which shows everything that thins out in it. */
export function startingFade(canvas) {
  // The same strip of sky, measured the same way, as `coverCanvas` judges by.
  const { width, height } = canvas, rows = Math.max(1, Math.round((height * 30) / 1158));
  const top = context(canvas).getImageData(0, 0, width, rows).data;
  const column = (x, c) => { let sum = 0; for (let y = 0; y < rows; y++) sum += top[(y * width + x) * 4 + c]; return sum / rows; };
  return light([0, 1, 2].map((c) => median(Array.from({ length: width }, (_, x) => column(x, c))))) < 105 ? 46 : 14;
}

/** The names as the cover shows them. */
export const coverName = (names) => names.map((n) => n.trim()).filter(Boolean).join(" & ");

/** What a close-up is called on its page: in a pair, whose it is comes first. */
export const closeupTitle = (c, names, pair) => (pair && names[c.side]?.trim() ? `${names[c.side].trim()}’s ${c.label}` : c.label);

// ---------------------------------------------------------------- the cover

/** Even noise between -1 and 1, the same every time, `cell` pixels to a grain. */
function noise(w, h, cell, seed) {
  const cols = Math.ceil(w / cell) + 2, rows = Math.ceil(h / cell) + 2, grid = new Float32Array(cols * rows);
  let s = seed;
  for (let i = 0; i < grid.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; grid[i] = (s / 2 ** 31) - 1; }
  return (x, y) => {
    const u = x / cell, v = y / cell, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * cols + i;
    return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + cols] * (1 - a) + grid[k + cols + 1] * a) * b;
  };
}

/** The painting's own stars that stand alone in a dark sky, to copy higher up. */
function loneStars(data, w, h, bright, held) {
  const seen = new Uint8Array(w * h), found = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !bright[start]) continue;
    const queue = [start]; seen[start] = 1;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let q = 0; q < queue.length && queue.length < 6000; q++) {
      const at = queue[q], x = at % w, y = (at / w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, n = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[n] && bright[n]) { seen[n] = 1; queue.push(n); }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, size = Math.max(bw, bh);
    if (size < 14 || size > 62 || Math.min(bw, bh) / size < 0.6 || queue.length > 0.62 * bw * bh) continue;
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, r = size * 0.85;
    if (x < r || y < r || x > w - r || y > h - r || held(x, y) > 0) continue;
    let alone = true;
    for (let yy = Math.floor(y - r); yy <= y + r && alone; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
      if (bright[yy * w + xx] && (xx < x0 - 1 || xx > x1 + 1 || yy < y0 - 1 || yy > y1 + 1)) { alone = false; break; }
    }
    // A star is white in the middle; a glint of a sunset cloud isn't one.
    const core = [0, 1, 2].map((c) => data[(Math.round(y) * w + Math.round(x)) * 4 + c]);
    if (alone && Math.max(...core) - Math.min(...core) < 70) found.push({ x, y, r, size });
  }
  return found.sort((a, b) => b.size - a.size).slice(0, 9);
}

// Where the copied stars go: across (0-1), down (mm), which one, its size, its turn.
const SKY_STARS = [[0.1, 20, 2, 46, 12], [0.27, 33, 4, 32, 40], [0.88, 24, 0, 58, -14], [0.72, 15, 7, 22, 25], [0.06, 52, 5, 34, 8], [0.94, 57, 1, 46, -20],
  [0.5, 19, 3, 38, 33], [0.17, 86, 8, 20, -8], [0.83, 89, 4, 36, 18], [0.38, 10, 6, 32, 5], [0.6, 93, 3, 38, 28], [0.93, 100, 6, 34, -10], [0.04, 99, 1, 38, 20], [0.4, 98, 8, 16, 41]];

/**
 * The front cover at 300 dpi: the poster's 4:3 middle across the bottom, and
 * its own sky carried on above to hold the name. The painted sky fades into
 * that over `fade` mm; the circles marked to keep, and the stars, don't fade.
 */
export async function coverCanvas(art, { closeups, keeps, fade }, names) {
  await loadFont();
  const W = Math.round(PAGE_W * MM), H = Math.round(PAGE_H * MM), left = Math.round(STRIP * MM);
  const w = W - left, h = Math.round(w / PRINT), top = H - h;
  const canvas = newCanvas(W, H), ctx = context(canvas);

  const small = newCanvas(w, h), sctx = context(small);
  sctx.drawImage(art, ...middle(art, PRINT), 0, 0, w, h);
  const paint = sctx.getImageData(0, 0, w, h).data;

  // The sky's color along the painting's top edge, and what it eases into.
  const edge = [0, 1, 2].map((c) => Array.from({ length: w }, (_, x) => {
    let sum = 0;
    for (let y = 0; y < 30; y++) sum += paint[(y * w + x) * 4 + c];
    return sum / 30;
  }));
  const mid = edge.map(median), dark = light(mid) < 105;
  const row = edge.map((line, c) => {
    // Anything much brighter than the sky (a star or the sun at the edge) isn't sky.
    let out = line.map((v) => Math.min(v, mid[c] * 1.25 + 6));
    const span = Math.round(w / 6);
    for (let pass = 0; pass < 3; pass++) {
      const sums = [0];
      for (let x = 0; x < w; x++) sums.push(sums[x] + out[x]);
      out = out.map((_, x) => { const a = Math.max(0, x - span), b = Math.min(w, x + span + 1); return (sums[b] - sums[a]) / (b - a); });
    }
    return out;
  });
  const high = dark ? mid.map((v, c) => 0.6 * NAVY[c] + 0.4 * Math.min(v, NAVY[c] * 1.6)) : mid.map((v) => v * 0.97);

  const circles = [...closeups.filter((c) => c.keep), ...keeps].map((c) => ({ x: c.x * w, y: c.y * w, r: c.r * w * 1.12 }));
  const held = (x, y) => circles.reduce((most, c) => Math.max(most, (c.r - Math.hypot(x - c.x, y - c.y)) / (0.3 * c.r)), 0);

  // Stars, and whatever inside a kept circle stands out from the sky.
  let keep = new Float32Array(w * h);
  const starry = new Uint8Array(w * h), floor = Math.max(...mid);
  const tint = [0, 0, 0]; let tinted = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, r = paint[i * 4], g = paint[i * 4 + 1], b = paint[i * 4 + 2], low = Math.min(r, g, b);
    const inside = held(x, y);
    let k = smooth(inside);
    if (dark && y < 0.5 * h) { const star = (low - Math.max(125, floor + 30)) / 45; k = Math.max(k, star); if (star > 0) starry[i] = 1; }
    if (inside > -0.25 && inside < 1 && circles.length) {
      const near = circles.some((c) => Math.hypot(x - c.x, y - c.y) < c.r * 1.06);
      if (near) k = Math.max(k, (Math.abs(r - row[0][x]) + Math.abs(g - row[1][x]) + Math.abs(b - row[2][x]) - 170) / 90);
    }
    keep[i] = Math.min(1, Math.max(0, k));
    if (y > 0.08 * h && y < 0.3 * h && k <= 0) { tint[0] += r; tint[1] += g; tint[2] += b; tinted++; }
  }
  for (let c = 0; c < 3; c++) tint[c] = tinted ? tint[c] / tinted : mid[c];
  // Grow it a pixel and soften it, so nothing kept has a cut edge.
  for (const pick of [(a, b, c) => Math.max(a, b, c), (a, b, c) => (a + 2 * b + c) / 4]) for (const step of [1, w]) {
    const from = keep; keep = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) keep[i] = pick(from[Math.max(0, i - step)], from[i], from[Math.min(w * h - 1, i + step)]);
  }

  const image = ctx.createImageData(w, H), out = image.data;
  const grain = noise(w, H, 3, 7), mottle = noise(w, H, 90, 11), rise = 80 * MM, deep = fade * MM, rough = dark ? 1 : 0.55;
  for (let y = 0; y < H; y++) {
    const t = smooth((top - y) / rise), down = (y - top) / MM, into = y - top;
    const f = smooth(into / deep), breath = Math.exp(-(((down - 18) / 34) ** 2)) * 0.5;
    for (let x = 0; x < w; x++) {
      const at = (y * w + x) * 4, g = 1 + rough * (0.045 * grain(x, y) + 0.06 * mottle(x, y));
      const glow = breath * Math.exp(-(((x / w - 0.55) / 0.42) ** 2));
      const i = into >= 0 ? into * w + x : -1;
      const a = i < 0 ? 0 : Math.max(f, keep[i] * Math.min(1, into / 8));
      for (let c = 0; c < 3; c++) {
        const base = (row[c][x] * (1 - t) + high[c] * t) * (1 - glow) + tint[c] * glow;
        out[at + c] = base * g * (1 - a) + (i < 0 ? 0 : paint[i * 4 + c] * a);
      }
      out[at + 3] = 255;
    }
  }
  ctx.putImageData(image, left, 0);

  const name = coverName(names), center = (STRIP + (PAGE_W - BLEED - STRIP) / 2) * MM, pt = DPI / 72;
  const fit = (text, size, spacing, widest) => {
    for (let s = size; ; s -= 0.5) {
      ctx.font = `${s * pt}px "${FONT}"`; ctx.letterSpacing = `${spacing * s * pt}px`;
      const wide = ctx.measureText(text).width;
      if (wide <= widest * MM || s <= 12) return { size: s, wide };
    }
  };
  // A pair too long for one line goes on two.
  const parts = names.map((n) => n.trim()).filter(Boolean);
  const lines = parts.length > 1 && fit(name, 31, 0.1, 104).size < 23 ? [`${parts[0]} &`, parts[1]] : [name];
  const fitted = lines.map((l) => fit(l, lines.length > 1 ? 26 : 31, 0.1, 104)), size = Math.min(...fitted.map((l) => l.size));
  const widest = Math.max(...fitted.map((l) => l.wide)) / w;

  if (dark) {
    const stars = loneStars(paint, w, h, starry, held);
    if (stars.length >= 3) for (const [x, y, n, width, turn] of SKY_STARS) {
      if (y > 40 && y < 66 && widest > 0.7) continue;      // a long name needs the room
      const s = stars[n % stars.length], scale = width / s.size, r = Math.round(s.r * scale);
      const sprite = newCanvas(2 * r, 2 * r), pctx = context(sprite), from = w / middle(art, PRINT)[2];
      pctx.translate(r, r); pctx.rotate((turn * Math.PI) / 180);
      const [mx, my] = middle(art, PRINT), wide = s.r * 1.45;
      pctx.drawImage(art, mx + (s.x - wide) / from, my + (s.y - wide) / from, (2 * wide) / from, (2 * wide) / from, -wide * scale, -wide * scale, 2 * wide * scale, 2 * wide * scale);
      const pixels = pctx.getImageData(0, 0, 2 * r, 2 * r), d = pixels.data;
      // Only the star itself: joined to its middle, and white rather than sky.
      const side = 2 * r, low = (i) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      const sky = median(Array.from({ length: side * side }, (_, i) => low(i)));
      let peak = 0, start = 0;
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const i = (r + y) * side + r + x; if (low(i) > peak) { peak = low(i); start = i; } }
      const alpha = (i) => {
        const off = Math.hypot((i % side) - r, ((i / side) | 0) - r) / r;
        return smooth(((low(i) - sky) / (peak - sky) - 0.22) / 0.4) * Math.min(1, Math.max(0, (0.97 - off) / 0.2));
      };
      const mask = new Float32Array(side * side), queue = [start]; mask[start] = 1;
      for (let q = 0; q < queue.length; q++) for (const step of [1, -1, side, -side]) {
        const n = queue[q] + step;
        if (n < 0 || n >= mask.length || mask[n]) continue;
        if ((mask[n] = alpha(n))) queue.push(n);
      }
      for (let i = 0; i < mask.length; i++) d[i * 4 + 3] = 255 * mask[i];
      pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.putImageData(pixels, 0, 0);
      ctx.drawImage(sprite, Math.round(left + x * w - r), Math.round((y + BLEED) * MM - r));
    }
  }

  // The strip, in the sky's own dark, or midnight under a pale sky.
  const strip = dark ? high.map((v) => v * 0.78) : NAVY.map((v) => v * 0.9);
  ctx.fillStyle = `rgb(${strip.map(Math.round)})`; ctx.fillRect(0, 0, left, H);
  ctx.fillStyle = GOLD; ctx.fillRect(left, 0, Math.round(0.3 * MM), H);

  // Gold on a dark sky; otherwise midnight or cream, whichever reads better.
  const linear = (v) => { const u = v / 255; return u <= 0.04 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
  const bright = 0.2126 * linear(high[0]) + 0.7152 * linear(high[1]) + 0.0722 * linear(high[2]);
  const cream = 0.95 / (bright + 0.05) > (bright + 0.05) / 0.065;
  ctx.fillStyle = dark ? GOLD : cream ? "#fff5df" : COVER_BACK; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const put = (text, s, spacing, y) => {
    ctx.font = `${s * pt}px "${FONT}"`; ctx.letterSpacing = `${spacing * s * pt}px`;
    ctx.fillText(text, center - (ctx.measureText(text).width - spacing * s * pt) / 2, y * MM);
  };
  lines.forEach((l, i) => put(l, size, 0.1, BLEED + 56 + (i - (lines.length - 1)) * size * 0.46));
  put("CHART JOURNAL", 10, 0.3, BLEED + 66);
  return canvas;
}

/** The cover as the finished book shows it: trimmed, with its wire, `width` pixels wide. */
export async function coverPreview(art, look, names, width) {
  const small = drawMiddle(art, PRINT, 1160);          // the size the cover uses it at
  const full = await coverCanvas(small, { closeups: [], keeps: look?.keeps ?? [], fade: look?.fade ?? startingFade(small) }, names);
  const edge = BLEED * MM, k = width / (PAGE_W - 2 * BLEED), wire = 4 * k;
  const canvas = newCanvas(width + wire, (PAGE_H - 2 * BLEED) * k), ctx = context(canvas);
  ctx.drawImage(full, edge, edge, full.width - 2 * edge, full.height - 2 * edge, wire, 0, width, canvas.height);
  small.width = full.width = 0;
  for (let y = 8; y < PAGE_H - 2 * BLEED - 6; y += 8.47) {   // three loops to an inch
    ctx.fillStyle = "#0a0f24"; ctx.fillRect(wire + 3 * k, y * k, 3.4 * k, 4 * k);
    for (const dy of [0.7, 2.6]) {
      const shine = ctx.createLinearGradient(0, 0, wire + 5 * k, 0);
      shine.addColorStop(0, "#6b6f7c"); shine.addColorStop(0.45, "#e9ebf1"); shine.addColorStop(1, "#8b8f9b");
      ctx.strokeStyle = shine; ctx.lineWidth = 0.8 * k; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(wire + 4.8 * k, (y + dy) * k); ctx.lineTo(wire - 1.5 * k, (y + dy) * k); ctx.arcTo(0.6 * k, (y + dy) * k, 0.6 * k, (y + dy + 0.5) * k, 0.5 * k); ctx.stroke();
    }
  }
  return canvas;
}

// ---------------------------------------------------------- the close-ups

/** The close-ups page, or the same page small for the screen. */
export async function closeupsCanvas(art, { closeups }, names, pair, dpi = 450) {
  await loadFont();
  const k = dpi / 25.4, pt = dpi / 72, canvas = newCanvas(PAGE_W * k, PAGE_H * k), ctx = context(canvas);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const l = BLEED + 18, r = PAGE_W - BLEED - 11, col = (r - l) / 2;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const text = (words, size, x, y, color) => { ctx.font = `${size * pt}px "${FONT}"`; ctx.fillStyle = color; ctx.fillText(words, x * k, y * k); };
  // One line if it fits, else two, broken where they come out most even.
  const block = (words, size, x, y, color) => {
    ctx.font = `${size * pt}px "${FONT}"`;
    const wide = (s) => ctx.measureText(s).width / k;
    let lines = [words];
    if (wide(words) > col - 1.5) {
      const w = words.split(" ");
      lines = w.slice(1).map((_, i) => [w.slice(0, i + 1).join(" "), w.slice(i + 1).join(" ")]).sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))[0] ?? [words];
      size = Math.min(size, (size * (col - 1.5)) / Math.max(...lines.map(wide)));
    }
    lines.forEach((line, i) => text(line, size, x, y + i * size * 0.42, color));
    return y + (lines.length - 1) * size * 0.42;
  };
  ctx.letterSpacing = `${0.03 * 18 * pt}px`;
  text("The Sky in Your Poster", 18, (l + r) / 2, BLEED + 19, INK);
  ctx.letterSpacing = "0px";
  const [mx, my, mw] = middle(art, PRINT);
  closeups.forEach((c, i) => {
    const x = l + col * ((i % 2) + 0.5), y = BLEED + 31 + ((i / 2) | 0) * 58, d = 36;
    ctx.save(); ctx.beginPath(); ctx.arc(x * k, (y + d / 2) * k, (d / 2) * k, 0, 7); ctx.clip();
    ctx.drawImage(art, mx + (c.x - c.r) * mw, my + (c.y - c.r) * mw, 2 * c.r * mw, 2 * c.r * mw, (x - d / 2) * k, y * k, d * k, d * k);
    ctx.restore();
    const below = block(closeupTitle(c, names, pair), 10.5, x, y + d + 5.6, INK);
    block(c.caption, 8.5, x, below + 4.6, SOFT);
  });
  return canvas;
}

async function titleCanvas(names) {
  await loadFont();
  const dpi = 450, k = dpi / 25.4, pt = dpi / 72, canvas = newCanvas(PAGE_W * k, PAGE_H * k), ctx = context(canvas);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center"; ctx.fillStyle = INK;
  const x = (BLEED + 18 + PAGE_W - BLEED - 11) / 2;
  let size = 23; const name = coverName(names);
  do ctx.font = `${size * pt}px "${FONT}"`; while (ctx.measureText(name).width > 100 * k && (size -= 0.5) > 9);
  ctx.fillText(name, x * k, (BLEED + 70) * k);
  ctx.fillStyle = SOFT; ctx.font = `${10 * pt}px "${FONT}"`; ctx.letterSpacing = `${0.6 * pt}px`;
  ctx.fillText("Chart Journal", x * k, (BLEED + 80) * k);
  return canvas;
}

// --------------------------------------------------------- the print file

const latin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const num = (n) => String(Math.round(n * 1000) / 1000);
const rgb = (hex) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

/** Drawing commands for one page, in mm from its top left. */
class Page {
  constructor(widths) { this.widths = widths; this.ops = []; }
  #x(mm) { return num((mm * 72) / 25.4); }
  #y(mm) { return num(((PAGE_H - mm) * 72) / 25.4); }
  fill(color, x, y, w, h) { this.ops.push(`${rgb(color)} rg ${this.#x(x)} ${this.#y(y + h)} ${this.#x(w)} ${this.#x(h)} re f`); }
  line(x0, x1, y) { this.ops.push(`${rgb(LINE)} RG ${this.#x(0.2)} w ${this.#x(x0)} ${this.#y(y)} m ${this.#x(x1)} ${this.#y(y)} l S`); }
  text(words, size, x, y, { color = INK, align = "left", spacing = 0 } = {}) {
    const wide = [...words].reduce((sum, c) => sum + this.widths[c.charCodeAt(0) - 32], 0) * size / 1000 + spacing * size * (words.length - 1);
    const from = (x * 72) / 25.4 - (align === "center" ? wide / 2 : align === "right" ? wide : 0);
    this.ops.push(`BT ${rgb(color)} rg /F ${size} Tf ${num(spacing * size)} Tc ${num(from)} ${this.#y(y)} Td (${words.replace(/[\\()]/g, "\\$&")}) Tj ET`);
  }
  // `age` 0 is new and 0.5 full; lit on the right as it grows, as the Northern Hemisphere sees it.
  moon(age, x, y, r, outline = true) {
    const K = 0.5523, at = (px, py) => `${this.#x(x + px * r)} ${this.#y(y + py * r)}`;
    const round = `${at(0, -1)} m ${at(K, -1)} ${at(1, -K)} ${at(1, 0)} c ${at(1, K)} ${at(K, 1)} ${at(0, 1)} c ${at(-K, 1)} ${at(-1, K)} ${at(-1, 0)} c ${at(-1, -K)} ${at(-K, -1)} ${at(0, -1)} c h`;
    this.ops.push(`${rgb(INK)} rg ${round} f`);
    if (age > 0.012 && age < 0.988) {
      const s = age <= 0.5 ? 1 : -1, c = Math.cos(2 * Math.PI * age) * s;     // where the shadow's edge crosses
      this.ops.push(`${rgb(MOON)} rg ${at(0, -1)} m ${at(s * K, -1)} ${at(s, -K)} ${at(s, 0)} c ${at(s, K)} ${at(s * K, 1)} ${at(0, 1)} c ` +
        `${at(c * K, 1)} ${at(c, K)} ${at(c, 0)} c ${at(c, -K)} ${at(c * K, -1)} ${at(0, -1)} c h f`);
    }
    if (outline) this.ops.push(`${rgb(INK)} RG ${this.#x(0.12)} w ${round} S`);
  }
  image(name) { this.ops.push(`q ${this.#x(PAGE_W)} 0 0 ${this.#x(PAGE_H)} 0 0 cm /${name} Do Q`); }
}

const PHASES = { 1: "New Moon", 8: "First Quarter", 16: "Full Moon", 23: "Last Quarter" };
const MOONS = ["First", "Second", "Third"];

/** All 100 pages as a PDF, ready for Gelato. */
export async function journalPdf(art, plan, names, pair, progress = () => {}) {
  const font = await loadFont();
  const measure = newCanvas(1, 1).getContext("2d");
  measure.font = `1000px "${FONT}"`; measure.fontKerning = "none";
  const widths = Array.from({ length: 95 }, (_, i) => Math.round(measure.measureText(String.fromCharCode(32 + i)).width));

  const jpeg = async (canvas, quality) => {
    const { width, height } = canvas, blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("the browser couldn't draw the file");
    return { width, height, bytes: new Uint8Array(await blob.arrayBuffer()) };
  };
  progress("Drawing the cover…");
  const pictures = { Cover: await jpeg(await coverCanvas(art, plan, names), 0.95) };
  progress("Drawing the first pages…");
  pictures.Title = await jpeg(await titleCanvas(names), 0.93);
  pictures.Sky = await jpeg(await closeupsCanvas(art, plan, names, pair), 0.94);

  const pages = [];
  const add = (draw) => { const p = new Page(widths), odd = pages.length % 2 === 0; draw(p, odd ? BLEED + 18 : BLEED + 11, PAGE_W - BLEED - (odd ? 11 : 18), odd); pages.push(p); };
  const ruled = (p, l, r, from, count) => { for (let i = 0; i < count; i++) p.line(l, r, from + 7.2 * i); };
  const plain = () => add((p) => p.fill(COVER_BACK, 0, 0, PAGE_W, PAGE_H));
  add((p) => p.image("Cover"));
  plain();
  add((p, l, r) => {
    p.image("Title");
    [0.13, 0.25, 0.37, 0.5, 0.63, 0.75, 0.87].forEach((age, i) => p.moon(age, (l + r) / 2 + (i - 3) * 10, BLEED + 97.5, 3.15));
    p.text("Follow My Astrolabe", 8, (l + r) / 2, BLEED + 188, { color: SOFT, align: "center", spacing: 0.06 });
  });
  add((p, l, r) => {
    const x = (l + r) / 2, say = (lines, y) => lines.forEach((t, i) => p.text(t, 11.5, x, y + i * 6.3, { align: "center" }));
    p.text("A Page a Day, Three Moons", 18, x, BLEED + 36, { align: "center", spacing: 0.03 });
    say(["The moon takes about 29 and a half days to go from", "new to full and back again. This journal has a page", "for each day of that journey, three times over."], BLEED + 52);
    say(["Start on any new moon. The small moon at the top", "of each page shows about how it will look that night,", "seen from the Northern Hemisphere."], BLEED + 80);
  });
  add((p) => p.image("Sky"));
  for (const which of MOONS) {
    add((p, l, r) => {
      const x = (l + r) / 2;
      p.moon(0.13, x, BLEED + 27, 9.9);
      p.text(`The ${which} Moon`, 18, x, BLEED + 50, { align: "center", spacing: 0.03 });
      p.text("Began on", 10, x - 32, BLEED + 60, { color: SOFT, spacing: 0.04 }); p.line(x - 14, x + 32, BLEED + 60.6);
      p.text("What I want to begin", 11.5, l, BLEED + 78); ruled(p, l, r, BLEED + 88, 6);
      p.text("What I noticed by the full moon", 11.5, l, BLEED + 140); ruled(p, l, r, BLEED + 150, 7);
    });
    for (let day = 1; day <= 30; day++) add((p, l, r, odd) => {
      p.moon((day - 1) / 29.53, odd ? r - 5 : l + 5, BLEED + 14, 4.5);
      const x = odd ? r - 13 : l + 13, align = odd ? "right" : "left";
      p.text(`Day ${day}`, 11, x, BLEED + 14, { align });
      if (PHASES[day]) p.text(PHASES[day], 8.5, x, BLEED + 18, { align, color: SOFT });
      ruled(p, l, r, BLEED + 31, 25);
    });
  }
  plain();
  add((p) => {
    const x = (PAGE_W - 13) / 2;
    p.fill(COVER_BACK, 0, 0, PAGE_W, PAGE_H);
    p.moon(0.13, x, BLEED + 99, 6.3, false);
    p.text("FOLLOWMYASTROLABE.COM", 8, x, BLEED + 198, { color: GOLD, align: "center", spacing: 0.28 });
  });
  if (pages.length !== 100) throw new Error(`the journal came to ${pages.length} pages, not 100`);

  progress("Putting the 100 pages together…");
  const parts = [], offsets = []; let length = 0;
  const write = (piece) => { const bytes = typeof piece === "string" ? latin(piece) : piece; parts.push(bytes); length += bytes.length; };
  const object = (n, dictionary, stream) => {
    offsets[n] = length;
    if (stream) { write(`${n} 0 obj\n<< ${dictionary} /Length ${stream.length} >>\nstream\n`); write(stream); write("\nendstream\nendobj\n"); } else write(`${n} 0 obj\n${dictionary}\nendobj\n`);
  };
  write("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const first = 10, box = `[0 0 ${num((PAGE_W * 72) / 25.4)} ${num((PAGE_H * 72) / 25.4)}]`, cut = (BLEED * 72) / 25.4;
  const trim = `[${num(cut)} ${num(cut)} ${num(((PAGE_W - BLEED) * 72) / 25.4)} ${num(((PAGE_H - BLEED) * 72) / 25.4)}]`;
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count 100 /MediaBox ${box} /TrimBox ${trim} /Resources << /Font << /F 3 0 R >> /XObject << /Cover 6 0 R /Title 7 0 R /Sky 8 0 R >> >> /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`);
  object(3, `<< /Type /Font /Subtype /TrueType /BaseFont /Spectral-Regular /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 126 /Widths [${widths.join(" ")}] /FontDescriptor 4 0 R >>`);
  object(4, "<< /Type /FontDescriptor /FontName /Spectral-Regular /Flags 32 /FontBBox [-300 -463 1400 1059] /ItalicAngle 0 /Ascent 1059 /Descent -463 /CapHeight 670 /StemV 80 /FontFile2 5 0 R >>");
  object(5, `/Length1 ${font.length}`, font);
  Object.values(pictures).forEach((p, i) => object(6 + i, `/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, p.bytes));
  object(9, "<< /Title (Chart Journal) /Producer (Follow My Astrolabe) >>");
  pages.forEach((p, i) => {
    object(first + i * 2, `<< /Type /Page /Parent 2 0 R /TrimBox ${trim} /Contents ${first + i * 2 + 1} 0 R >>`);
    object(first + i * 2 + 1, "", latin(p.ops.join("\n")));
  });
  const start = length, count = first + pages.length * 2;
  write(`xref\n0 ${count}\n0000000000 65535 f \n` + Array.from({ length: count - 1 }, (_, i) => `${String(offsets[i + 1]).padStart(10, "0")} 00000 n \n`).join(""));
  write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 9 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
