// The chart as the app draws it: a brass instrument, struck on a canvas.
//
// A port of `AstrolabeWheel.swift`, draw call for draw call, with the metal
// rules from `Brass.swift` and the stud from `PlanetStud.swift`. The comments
// in those files carry the reasons for almost every number here; they are not
// repeated, only pointed at where a choice would otherwise look arbitrary.
//
// SwiftUI's `Canvas` and the HTML canvas are close cousins: paths, linear,
// radial and conic gradients, clipping, and layers all map straight across.
// What doesn't map is noted where it happens:
//
// - A SwiftUI `.shadow` shadows everything composited so far, including the
//   shadows before it. Canvas `shadowColor` applied while drawing an image of
//   a finished layer does exactly that, so stacked shadows are built one layer
//   at a time.
// - The app bands a translucent wire inside a `drawLayer` so its overlapping
//   caps don't composite twice. Here each wire is one path filled once with
//   the nonzero rule, which gets the same result with no layer. See
//   `strokeWire`.
// - Text is centred by its measured ink, not its line box, which is what the
//   app has to measure CoreText to get.
//
// Units are points, as in the app. The canvas is scaled by devicePixelRatio
// once, so every fixed hairline (0.5, 0.6, 1.4) means what it means there.
//
// `wheel.js` stays: it is SVG, which is what a print file needs.

import { retePoint, capricornRadius, cancerRadius, almucantar, ecliptic } from "./projection.js";
import { SIGNS, signIndex, degreeWithinSign } from "./angles.js";

const D2R = Math.PI / 180;
const TEXT = "︎";
const SIGN_GLYPHS = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"].map((c) => c + TEXT);
const PLANET_GLYPHS = {
  sun: "☉", moon: "☽", mercury: "☿", venus: "♀", mars: "♂",
  jupiter: "♃", saturn: "♄", uranus: "♅", neptune: "♆", pluto: "♇",
};
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

// The stars a rete reaches for — `Stars.onRete` in AstrolabeCore, unchanged.
const STARS = [
  { name: "Aldebaran", longitude: 69.8, latitude: -5.5, magnitude: 0.87 },
  { name: "Betelgeuse", longitude: 88.8, latitude: -16.0, magnitude: 0.45 },
  { name: "Sirius", longitude: 104.1, latitude: -39.6, magnitude: -1.46 },
  { name: "Regulus", longitude: 149.8, latitude: 0.5, magnitude: 1.36 },
  { name: "Spica", longitude: 203.8, latitude: -2.1, magnitude: 0.98 },
  { name: "Arcturus", longitude: 204.2, latitude: 30.7, magnitude: -0.05 },
  { name: "Pollux", longitude: 113.2, latitude: 6.7, magnitude: 1.14 },
  { name: "Vega", longitude: 285.4, latitude: 61.7, magnitude: 0.03 },
  { name: "Altair", longitude: 301.8, latitude: 29.3, magnitude: 0.76 },
  { name: "Deneb", longitude: 335.3, latitude: 59.9, magnitude: 1.25 },
  { name: "Capella", longitude: 81.9, latitude: 22.9, magnitude: 0.08 },
];

// ---------------------------------------------------------------------------
// Palettes. Brass & Ink with the brass finish is the app's original scheme,
// and the one this site is dressed in. The other metals are the app's
// `MetalFinish` ramps, laid over the same palette.

const METALS = {
  brass:    { deep: "#3D2F14", dark: "#6D5424", mid: "#B08C3F", base: "#C9A24C", lit: "#F0D493", spec: "#FDF1CD", patina: "#4E8C7A", onMetal: "#1A1408" },
  bronze:   { deep: "#2E1D0E", dark: "#5A3A1C", mid: "#AD7239", base: "#B97C42", lit: "#D1A268", spec: "#F0D8AE", patina: "#3E7F6B", onMetal: "#160F06" },
  copper:   { deep: "#3A1608", dark: "#6E2C12", mid: "#C46A3E", base: "#CF7A4B", lit: "#E39160", spec: "#F8CDA8", patina: "#2E9C86", onMetal: "#2A1006" },
  sterling: { deep: "#2B2C2E", dark: "#55585C", mid: "#8A8E93", base: "#B4B8BD", lit: "#DCDFE3", spec: "#F9FAFB", patina: "#6B5F55", onMetal: "#141516" },
};

const BRASS_AND_INK = {
  ground: "#14100A", brass: "#B8963F", resist: "#F3E6C4", muted: "#9A8A66", fire: "#DD6440",
  plate: "#150F07", engraving: "#6F6A52", horizonLine: "#8FB0A8",
};

/**
 * The app's `Theme.wearAmount` and `patinaAmount`. Polished is not zero wear:
 * a handled instrument carries fine swirl marks, and a surface with none reads
 * as plastic. Polished IS zero oxide — the app tried a trace of it at rest and
 * it read as patina showing through on the one state that promises none.
 */
const WEAR_POLISHED = 0.16;
const WEAR_TARNISHED = 1.0;

// ---------------------------------------------------------------------------
// Colour and gradient helpers.

function hexParts(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgba(hex, a = 1) {
  const [r, g, b] = hexParts(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}

/** `Brass.mix`: a point between two ramp tones, in sRGB. */
function mix(a, b, t) {
  const f = Math.min(Math.max(t, 0), 1);
  const [r1, g1, b1] = hexParts(a);
  const [r2, g2, b2] = hexParts(b);
  const c = (x, y) => Math.round(x + (y - x) * f).toString(16).padStart(2, "0");
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

function addStops(gradient, stops) {
  for (const [location, color] of stops) gradient.addColorStop(Math.min(Math.max(location, 0), 1), color);
  return gradient;
}

const even = (colors) => colors.map((c, i) => [i / (colors.length - 1), c]);

/**
 * SwiftUI's angular gradient. Its angle is measured clockwise from the
 * trailing edge, which is the canvas's own convention, so it carries over.
 */
const conic = (stops, cx, cy, degrees) => (ctx) =>
  addStops(ctx.createConicGradient(degrees * D2R, cx, cy), stops);

const linear = (stops, x0, y0, x1, y1) => (ctx) =>
  addStops(ctx.createLinearGradient(x0, y0, x1, y1), stops);

const radial = (stops, cx, cy, r0, r1) => (ctx) =>
  addStops(ctx.createRadialGradient(cx, cy, r0, cx, cy, r1), stops);

const solid = (color) => () => color;

/** `Brass.spun`: turned metal seen face-on, two bright lobes and two dark. */
function spunStops(m, polished = true) {
  const hi = polished ? m.spec : m.lit;
  const low = polished ? m.dark : m.mid;
  const mm = polished ? m.mid : m.base;
  return [
    [0.00, hi], [0.11, m.base], [0.20, mm], [0.25, low], [0.31, mm], [0.42, m.base],
    [0.50, hi], [0.60, m.base], [0.70, mm], [0.75, low], [0.82, mm], [0.92, m.base], [1.00, hi],
  ];
}

// ---------------------------------------------------------------------------
// `SeededRandom`: xorshift64, exactly as the app has it, so wear lands in the
// same places given the same seed.

class SeededRandom {
  constructor(seed) {
    this.state = BigInt.asUintN(64, BigInt(seed === 0 ? 0x9E3779B9 : seed));
  }
  next() {
    let s = this.state;
    s = BigInt.asUintN(64, s ^ (s << 13n));
    s = BigInt.asUintN(64, s ^ (s >> 7n));
    s = BigInt.asUintN(64, s ^ (s << 17n));
    this.state = s;
    return Number(s % 100000n) / 100000;
  }
}

// ---------------------------------------------------------------------------
// Lilith and Selena's crescent over a cross, on the same 24-unit grid as
// `moonApsideGlyph` in app/src/icons.js. Lilith is filled *and* stroked, so
// its silhouette grows by the same half line width Selena's outline does
// (the reason is in MoonApsideGlyph.swift).

const APSIDE_CRESCENT = "M15.6 2.6a6.4 6.4 0 1 0 0 11.6 5.3 5.3 0 1 1 0-11.6Z";
const APSIDE_CROSS = "M10.4 15v6.6M7.4 18.4h6";

function drawApside(c, cx, cy, size, filled, color) {
  c.save();
  c.translate(cx - size / 2, cy - size / 2);
  c.scale(size / 24, size / 24);
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineJoin = "round";
  c.lineCap = "round";
  const crescent = new Path2D(APSIDE_CRESCENT);
  if (filled) c.fill(crescent);
  c.lineWidth = 1.5;
  c.stroke(crescent);
  c.lineWidth = 1.6;
  c.stroke(new Path2D(APSIDE_CROSS));
  c.restore();
}

// ---------------------------------------------------------------------------
// Layers.

function makeLayer(width, height, dpr) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(width * dpr));
  c.height = Math.max(1, Math.ceil(height * dpr));
  const x = c.getContext("2d");
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { canvas: c, ctx: x };
}

// ---------------------------------------------------------------------------
// Geometry.

function geometryFor(size, room = 0) {
  const mater = size * 0.42;
  const limbInner = mater * 0.84;
  const plate = limbInner * 0.97;
  return {
    size,
    c: { x: size / 2 + room, y: size / 2 + room },
    mater, limbInner, plate,
    equator: plate / capricornRadius(1),
    hub: size * 0.15,
  };
}

const hypot = Math.hypot;

// ---------------------------------------------------------------------------
// The instrument.

/**
 * Draws the instrument into `canvas`.
 *
 * `chart` is `{ ascendantLongitude, latitude?, bodies: [{ name, longitude,
 * retrograde }] }` — the same data `wheelSVG` takes. Leave `latitude` out for
 * a positions-only chart: the plate then keeps its three reference circles and
 * skips the horizon and almucantars, as the app does.
 *
 * Returns where the houses and the studs are, in the canvas's own CSS pixels,
 * so a page can make them tappable if it wants to.
 */
export function drawInstrument(canvas, chart, options = {}) {
  const size = options.size ?? (canvas.clientWidth || 360);
  const dpr = options.dpr ?? (window.devicePixelRatio || 1);
  const m = METALS[options.metal ?? "brass"] ?? METALS.brass;
  const pal = { ...BRASS_AND_INK, ...(options.palette ?? {}) };
  const tarnished = options.tarnished === true;
  const wear = tarnished ? WEAR_TARNISHED : WEAR_POLISHED;
  const patinaAmount = tarnished ? 1 : 0;
  const font = {
    body: options.bodyFont ?? "Spectral, Georgia, serif",
    display: options.displayFont ?? "Cinzel, Georgia, serif",
    symbol: options.symbolFont ?? "'Apple Symbols', 'Segoe UI Symbol', 'Noto Sans Symbols 2', 'Noto Sans Symbols', 'DejaVu Sans', sans-serif",
  };

  // `room` widens the canvas on every side without enlarging the instrument,
  // for the scrollwork of a crowded chart, which can run past the square.
  const room = options.room ?? 0;
  const across = size + 2 * room;
  canvas.width = Math.round(across * dpr);
  canvas.height = Math.round(across * dpr);
  if (!options.keepStyleSize) {
    canvas.style.width = `${across}px`;
    canvas.style.height = `${across}px`;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, across, across);

  const g = geometryFor(size, room);
  const asc = chart.ascendantLongitude;
  const ascAngle = retePoint(asc, 0, 1).angle;
  const screenAngle = (a) => a - ascAngle + 180;

  const point = (longitude, latitude = 0) => {
    const p = retePoint(longitude, latitude, g.equator);
    const a = screenAngle(p.angle) * D2R;
    return { x: g.c.x + p.radius * Math.cos(a), y: g.c.y - p.radius * Math.sin(a) };
  };

  // ---- stroking and filling in the app's vocabulary ----

  const circlePath = (cx, cy, r) => {
    const p = new Path2D();
    p.arc(cx, cy, Math.max(r, 0), 0, Math.PI * 2);
    return p;
  };

  const fill = (c, path, shading) => {
    c.fillStyle = shading(c);
    c.fill(path);
  };

  const stroke = (c, path, shading, width, { cap = "butt", join = "miter" } = {}) => {
    c.lineWidth = width;
    c.lineCap = cap;
    c.lineJoin = join;
    c.strokeStyle = shading(c);
    c.stroke(path);
  };

  const polyPath = (pts, close = false) => {
    const p = new Path2D();
    pts.forEach((q, i) => (i === 0 ? p.moveTo(q.x, q.y) : p.lineTo(q.x, q.y)));
    if (close) p.closePath();
    return p;
  };

  /**
   * `WearMarks.drawColony`: one colony of spreading oxide. A nucleus puts out
   * two to five lobes at shrinking radii, each a circle perturbed by a slow
   * sine for lumpiness and a fast one for a ragged edge, with a darker offset
   * core so the patch has depth, and dark creep at the rim now and then.
   * Draws from `rng` in the app's order, so a seed gives the app's growth.
   */
  function drawColony(c, rng, cx0, cy0, spread, heavy) {
    const lobes = 2 + Math.floor(rng.next() * 4);
    for (let lobe = 0; lobe < lobes; lobe++) {
      const drift = spread * 0.55 * lobe / Math.max(lobes - 1, 1);
      const dir = rng.next() * Math.PI * 2;
      const cx = cx0 + Math.cos(dir) * drift;
      const cy = cy0 + Math.sin(dir) * drift;
      const base = spread * (0.85 - 0.5 * lobe / lobes) * (0.5 + rng.next() * 0.9);
      if (!(base > 0.6)) continue;
      const wobbleSlow = 0.22 + rng.next() * 0.30;
      const wobbleFast = 0.06 + rng.next() * 0.14;
      const phase1 = rng.next() * Math.PI * 2;
      const phase2 = rng.next() * Math.PI * 2;
      const freqFast = 5 + Math.round(rng.next() * 5);
      const outline = (ox, oy) => {
        const pts = [];
        for (let i = 0; i <= 44; i++) {
          const t = i / 44 * Math.PI * 2;
          const r = base * (1 + wobbleSlow * Math.sin(t * 2 + phase1) + wobbleFast * Math.sin(t * freqFast + phase2));
          pts.push({ x: cx + ox + Math.cos(t) * r, y: cy + oy + Math.sin(t) * r });
        }
        return polyPath(pts, true);
      };
      const blob = outline(0, 0);
      const a = (0.05 + rng.next() * 0.11) * (0.35 + heavy);
      fill(c, blob, solid(rgba(m.patina, a)));
      fill(c, outline(base * 0.12, base * 0.10), solid(rgba(m.patina, a * 0.75)));
      if (rng.next() > 0.55) stroke(c, blob, solid(rgba(m.deep, a * 1.2)), 0.5);
    }
  }

  /**
   * `strokeWire`: a sampled wire whose thickness varies along its run.
   *
   * The app strokes it in short round-capped bands, and a partly transparent
   * wire has to be banded inside a layer and faded as a whole, or each
   * overlapping cap composites twice and the thread breaks into bright pips.
   *
   * Here the whole wire is one path instead: a disc at every station and a
   * quad joining each pair, every piece wound the same way, filled once with
   * the nonzero rule. A single fill paints each pixel once however many
   * pieces cover it, so a translucent wire needs no layer at all — and
   * copying layers back was nearly all of the drawing time. The thickness
   * also follows each station rather than a band's average.
   */
  const strokeWire = (c, samples, base, shading, opacity = 1) => {
    if (samples.length < 2) return;
    c.save();
    c.globalAlpha = opacity;
    c.fillStyle = shading(c);
    c.fill(ribbon(samples, base), "nonzero");
    c.restore();
  };

  const ribbon = (s, base) => {
    const path = new Path2D();
    const half = (i) => Math.max(base * s[i].w, 0) / 2;
    for (let i = 0; i < s.length; i++) {
      const { x, y } = s[i].p;
      const r = half(i);
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, Math.PI * 2, false);
    }
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i].p, b = s[i + 1].p;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      const nx = -dy / len, ny = dx / len;
      const ra = half(i), rb = half(i + 1);
      // With y growing down, this order is clockwise on screen, the same
      // way `arc(..., false)` winds the discs.
      path.moveTo(a.x + nx * ra, a.y + ny * ra);
      path.lineTo(a.x - nx * ra, a.y - ny * ra);
      path.lineTo(b.x - nx * rb, b.y - ny * rb);
      path.lineTo(b.x + nx * rb, b.y + ny * rb);
      path.closePath();
    }
    return path;
  };

  /** Draws text with its measured ink centred on a point. */
  const inkText = (c, text, cssFont, color, x, y, { tracking = 0 } = {}) => {
    c.font = cssFont;
    c.fillStyle = color;
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    if (!tracking) {
      const mt = c.measureText(text);
      const w = mt.actualBoundingBoxRight + mt.actualBoundingBoxLeft;
      const h = mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent;
      c.fillText(text, x - w / 2 + mt.actualBoundingBoxLeft, y + h / 2 - mt.actualBoundingBoxDescent);
      return { w, h };
    }
    const chars = [...text];
    const widths = chars.map((ch) => c.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
    const mt = c.measureText(text);
    const h = mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent;
    let cx = x - total / 2;
    const by = y + h / 2 - mt.actualBoundingBoxDescent;
    chars.forEach((ch, i) => { c.fillText(ch, cx, by); cx += widths[i] + tracking; });
    return { w: total, h };
  };

  /** Draws text centred on its line box, as SwiftUI's `draw(_:at:)` does. */
  const boxText = (c, text, cssFont, color, x, y) => {
    c.font = cssFont;
    c.fillStyle = color;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, x, y);
  };

  // ================================================================ the mater

  const houseMidAngle = (h) => (180 - (h - 0.5) * 30) * D2R;

  function drawMater(c) {
    const full = circlePath(g.c.x, g.c.y, g.mater);
    fill(c, full, solid(m.mid));
    fill(c, full, conic(even([m.base, m.dark, m.base, m.deep, m.base]), g.c.x, g.c.y, -135));

    const limb = circlePath(g.c.x, g.c.y, (g.mater + g.limbInner) / 2);
    stroke(c, limb, conic(even([m.spec, m.mid, m.dark, m.base, m.spec, m.mid, m.dark, m.base, m.spec]),
      g.c.x, g.c.y, -135), g.mater - g.limbInner);

    // wear on the limb: swirl from polishing
    const rng = new SeededRandom(90210);
    const marks = 14 + Math.floor(wear * 90);
    for (let i = 0; i < marks; i++) {
      const a0 = rng.next() * Math.PI * 2;
      const sweep = 0.05 + rng.next() * 0.5;
      const rr = g.limbInner + rng.next() * (g.mater - g.limbInner);
      const arc = new Path2D();
      arc.arc(g.c.x, g.c.y, rr, a0, a0 + sweep, false);
      const alpha = (0.05 + rng.next() * 0.14) * (0.35 + wear);
      const tone = rng.next() > 0.5 ? m.deep : m.spec;
      stroke(c, arc, solid(rgba(tone, alpha)), 0.4 + rng.next() * 0.7, { cap: "round" });
    }
    if (wear > 0.4) {
      // Oxide caught against the raised edge where a cloth can't reach: the
      // same colony every stud tarnishes with, clipped to the disc so a
      // colony's spread never reaches past the limb onto the page behind it.
      c.save();
      c.clip(full);
      const blooms = Math.floor(wear * 10);
      for (let i = 0; i < blooms; i++) {
        const a0 = rng.next() * Math.PI * 2;
        const rr = g.limbInner + rng.next() * (g.mater - g.limbInner);
        const spread = g.size * (0.012 + rng.next() * 0.022);
        drawColony(c, rng, g.c.x + Math.cos(a0) * rr, g.c.y + Math.sin(a0) * rr, spread, wear);
      }
      c.restore();
    }

    // degree scale, engraved
    for (let d = 0; d < 360; d += 5) {
      const major = d % 30 === 0;
      const a = d * D2R;
      const r1 = major ? g.limbInner + 2 : g.mater - 7;
      const tick = polyPath([
        { x: g.c.x + Math.cos(a) * r1, y: g.c.y + Math.sin(a) * r1 },
        { x: g.c.x + Math.cos(a) * (g.mater - 2), y: g.c.y + Math.sin(a) * (g.mater - 2) },
      ]);
      stroke(c, tick, solid(rgba(m.deep, 0.8)), major ? 1.6 : 0.7);
    }

    // house numerals, cut into the limb
    for (let h = 1; h <= 12; h++) {
      const mid = houseMidAngle(h);
      const r = (g.mater + g.limbInner) / 2;
      // The app asks for semibold, but only Spectral's regular face ships with
      // it, so regular is what it actually draws. A print sets them a little
      // smaller (numeralScale) to keep VII and XII clear of the degree scale.
      boxText(c, ROMAN[h - 1], `400 ${g.size * 0.032 * (options.numeralScale ?? 1)}px ${font.body}`, options.selectedHouse === h ? m.spec : m.deep,
        g.c.x + Math.cos(mid) * r, g.c.y + Math.sin(mid) * r);
    }
    stroke(c, circlePath(g.c.x, g.c.y, g.limbInner), solid(m.deep), 1.4);
  }

  // ================================================================ the plate

  function drawPlate(c) {
    const rim = circlePath(g.c.x, g.c.y, g.plate);
    // `openPlate`, for clear acrylic: the disc is cut away instead of filled,
    // so you see through between the rings, and its lines are drawn darker,
    // because their own colours are meant for the plate behind them.
    const open = options.openPlate === true;
    if (open) {
      c.save();
      c.globalCompositeOperation = "destination-out";
      fill(c, rim, solid("#000000"));
      c.restore();
    } else {
      fill(c, rim, solid(pal.plate));
    }
    const line = (hex) => (open ? `#${hexParts(hex).map((v) => Math.round(v * 0.5).toString(16).padStart(2, "0")).join("")}` : hex);
    c.save();
    c.clip(rim);
    for (const r of [g.plate, g.equator, cancerRadius(g.equator)]) {
      stroke(c, circlePath(g.c.x, g.c.y, r), solid(rgba(line(pal.engraving), 0.45)), 0.9);
    }
    const lat = chart.latitude;
    if (Number.isFinite(lat)) {
      for (let altitude = 15; altitude <= 75; altitude += 15) {
        const a = almucantar(altitude, lat, g.equator);
        if (!a) continue;
        const fade = 0.34 - (altitude / 75) * 0.16;
        // Drawn at the magnitude of the radius: in the southern hemisphere the
        // projection hands back a negative one for the same circle, which
        // CoreGraphics quietly normalises and a canvas arc refuses.
        stroke(c, circlePath(g.c.x, g.c.y - a.offset, Math.abs(a.radius)),
          solid(rgba(line(pal.horizonLine), fade)), 0.6);
      }
      const h = almucantar(0, lat, g.equator);
      if (h) {
        stroke(c, circlePath(g.c.x, g.c.y - h.offset, Math.abs(h.radius)),
          solid(rgba(line(pal.horizonLine), 0.85)), 1.8);
      }
    }
    c.restore();
  }

  // ================================================================ the rete

  function ringGeometry() {
    const e = ecliptic(g.equator);
    const turn = (-ascAngle + 180) * D2R;
    return {
      centre: {
        x: g.c.x + e.offset * Math.cos(turn - Math.PI / 2),
        y: g.c.y - e.offset * Math.sin(turn - Math.PI / 2),
      },
      radius: e.radius,
    };
  }

  const bladeShoulder = 0.74;
  const bladeProfile = (t) => {
    const s = bladeShoulder;
    const shank = 1 - 0.52 * Math.pow(Math.min(t / s, 1), 0.8);
    const pt = t <= s ? 1 : Math.pow(1 - (t - s) / (1 - s), 1.7);
    const flare = 1 + 0.20 * Math.exp(-t * 18);
    return shank * pt * flare;
  };

  function starPointers(ringCentre, ringRadius) {
    const out = [];
    for (const star of STARS) {
      const tip = point(star.longitude, star.latitude);
      const dx = tip.x - ringCentre.x, dy = tip.y - ringCentre.y;
      const len = Math.max(Math.sqrt(dx * dx + dy * dy), 0.001);
      const reach = Math.abs(len - ringRadius);
      if (!(reach > g.size * 0.02)) continue;
      const mag = Math.max(-1.5, Math.min(1.5, star.magnitude));
      const halfWidth = g.size * (0.0082 - mag * 0.0018);
      const pin = { x: ringCentre.x + dx / len * ringRadius, y: ringCentre.y + dy / len * ringRadius };
      const run = Math.max(hypot(tip.x - pin.x, tip.y - pin.y), 0.001);
      const ux = (tip.x - pin.x) / run, uy = (tip.y - pin.y) / run;
      const nx = -uy, ny = ux;
      const tuck = g.size * 0.010;
      const heel = { x: pin.x - ux * tuck, y: pin.y - uy * tuck };
      const towardLight = (-nx - ny) >= 0;
      out.push({
        star, pin, heel, tip, halfWidth,
        axis: { dx: ux, dy: uy },
        lit: { dx: towardLight ? nx : -nx, dy: towardLight ? ny : -ny },
        reach: run + tuck,
      });
    }
    return out;
  }

  const bladeStops = () => [
    [0.00, m.base], [0.13, m.spec], [0.27, m.lit], [0.52, m.mid], [0.78, m.dark], [1.00, m.deep],
  ];

  function bladePath(ptr) {
    const steps = 44;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const w = bladeProfile(t) * ptr.halfWidth;
      const s = t * ptr.reach;
      pts.push({ x: ptr.heel.x + ptr.axis.dx * s + ptr.lit.dx * w, y: ptr.heel.y + ptr.axis.dy * s + ptr.lit.dy * w });
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const w = bladeProfile(t) * ptr.halfWidth;
      const s = t * ptr.reach;
      pts.push({ x: ptr.heel.x + ptr.axis.dx * s - ptr.lit.dx * w, y: ptr.heel.y + ptr.axis.dy * s - ptr.lit.dy * w });
    }
    return polyPath(pts, true);
  }

  function drawStarBlade(c, ptr) {
    const blade = bladePath(ptr);
    stroke(c, blade, solid(rgba(m.deep, 0.5)), g.size * 0.0034, { join: "round" });
    const mid = { x: ptr.heel.x + ptr.axis.dx * ptr.reach * 0.3, y: ptr.heel.y + ptr.axis.dy * ptr.reach * 0.3 };
    const w = ptr.halfWidth * 1.15;
    fill(c, blade, linear(bladeStops(),
      mid.x + ptr.lit.dx * w, mid.y + ptr.lit.dy * w, mid.x - ptr.lit.dx * w, mid.y - ptr.lit.dy * w));
    stroke(c, blade, solid(rgba(m.deep, 0.45)), 0.5);
    const spine = [];
    for (let i = 0; i <= 26; i++) {
      const t = 0.03 + (0.87 - 0.03) * i / 26;
      const f = bladeProfile(t);
      const s = t * ptr.reach;
      const off = f * ptr.halfWidth * 0.30;
      spine.push({
        p: { x: ptr.heel.x + ptr.axis.dx * s + ptr.lit.dx * off, y: ptr.heel.y + ptr.axis.dy * s + ptr.lit.dy * off },
        w: Math.max(f, 0.06),
      });
    }
    strokeWire(c, spine, ptr.halfWidth * 0.52, solid(m.spec), 0.55);
  }

  function drawStarJoint(c, ptr, ringCentre, ringRadius, ringWidth) {
    const u = ptr.axis, n = ptr.lit;
    const sPin = (ptr.pin.x - ptr.heel.x) * u.dx + (ptr.pin.y - ptr.heel.y) * u.dy;
    const half = ringWidth / 2;
    const sEdge = sPin + half;
    const sFoot = sPin + half * 0.92;
    const free = ptr.reach - sEdge;
    if (!(free > g.size * 0.002)) return;

    let lift = Math.min(ptr.halfWidth * 1.35, free * 0.5);
    lift = Math.max(lift, g.size * 0.0015);
    const sTop = sEdge + lift;
    const wTop = bladeProfile(sTop / ptr.reach) * ptr.halfWidth;
    const wFoot = wTop + lift * 0.95;

    const p = (s, w) => ({ x: ptr.heel.x + u.dx * s + n.dx * w, y: ptr.heel.y + u.dy * s + n.dy * w });

    const base = p(sFoot, 0);
    const rFoot = hypot(base.x - ringCentre.x, base.y - ringCentre.y);
    const aFoot = Math.atan2(base.y - ringCentre.y, base.x - ringCentre.x);
    const dPhi = wFoot / Math.max(rFoot, 0.001);
    const onRing = (d) => ({ x: ringCentre.x + rFoot * Math.cos(aFoot + d), y: ringCentre.y + rFoot * Math.sin(aFoot + d) });
    const probe = onRing(dPhi);
    const side = ((probe.x - base.x) * n.dx + (probe.y - base.y) * n.dy) >= 0 ? 1 : -1;
    const alongRing = (d) => {
      const a = aFoot + d;
      const s = d >= 0 ? -1 : 1;
      return { dx: -Math.sin(a) * s, dy: Math.cos(a) * s };
    };

    const flank = (sign, inset) => {
      const start = p(sTop, sign * wTop * inset);
      const d = side * sign * dPhi * inset;
      const end = onRing(d);
      const c1 = { x: start.x - u.dx * lift * 0.6, y: start.y - u.dy * lift * 0.6 };
      const back = alongRing(d);
      const c2 = { x: end.x + back.dx * wFoot * 0.55, y: end.y + back.dy * wFoot * 0.55 };
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16, mm = 1 - t;
        const b0 = mm * mm * mm, b1 = 3 * mm * mm * t, b2 = 3 * mm * t * t, b3 = t * t * t;
        pts.push({
          x: b0 * start.x + b1 * c1.x + b2 * c2.x + b3 * end.x,
          y: b0 * start.y + b1 * c1.y + b2 * c2.y + b3 * end.y,
        });
      }
      return pts;
    };

    const litFlank = flank(1, 1), farFlank = flank(-1, 1);
    const cove = [...litFlank];
    const arcSteps = 12;
    for (let i = 1; i <= arcSteps; i++) cove.push(onRing(side * dPhi * (1 - 2 * i / arcSteps)));
    for (const q of [...farFlank].reverse()) cove.push(q);
    const covePath = polyPath(cove, true);

    const fading = (pts) => pts.map((q, i) => ({ p: q, w: Math.max(0.05, Math.pow(1 - i / (pts.length - 1), 0.85)) }));

    for (const f of [litFlank, farFlank]) {
      strokeWire(c, fading(f), g.size * 0.0034, solid(rgba(m.deep, 0.5)));
    }

    const mid = p(sEdge, 0);
    const w = wFoot * 1.05;
    fill(c, covePath, linear(bladeStops(), mid.x + n.dx * w, mid.y + n.dy * w, mid.x - n.dx * w, mid.y - n.dy * w));

    strokeWire(c, fading(flank(1, 0.86)), Math.max(g.size * 0.0016, 0.7), solid(m.spec), 0.5);
    strokeWire(c, fading(flank(-1, 0.96)), Math.max(g.size * 0.0017, 0.7), solid(m.deep), 0.55);

    const spine = [];
    for (let i = 0; i <= 8; i++) {
      const s = sFoot + (sTop - sFoot) * i / 8;
      const f = bladeProfile(s / ptr.reach);
      const ease = 1 + 0.9 * Math.pow(1 - i / 8, 1.6);
      spine.push({ p: p(s, f * ease * ptr.halfWidth * 0.30), w: f * ease });
    }
    strokeWire(c, spine, ptr.halfWidth * 0.42, solid(m.spec), 0.42);

    const sBand = Math.min(sTop + lift * 0.55, sEdge + free * 0.40);
    if (!(sBand < ptr.reach * 0.92)) return;
    const wBand = bladeProfile(sBand / ptr.reach) * ptr.halfWidth * 0.80;
    stroke(c, polyPath([p(sBand, wBand), p(sBand, -wBand)]), solid(rgba(m.deep, 0.7)),
      Math.max(g.size * 0.0013, 0.6), { cap: "round" });

    const toLight = { dx: -0.7071, dy: -0.7071 };
    const lipSign = (u.dx * toLight.dx + u.dy * toLight.dy) >= 0 ? 1 : -1;
    const sLip = sBand + lipSign * Math.max(g.size * 0.0012, 0.55);
    const wLip = bladeProfile(sLip / ptr.reach) * ptr.halfWidth * 0.76;
    stroke(c, polyPath([p(sLip, wLip), p(sLip, -wLip)]), solid(rgba(m.spec, 0.35)),
      Math.max(g.size * 0.0009, 0.5), { cap: "round" });
  }

  function drawBead(c, at, r) {
    const path = circlePath(at.x, at.y, r);
    fill(c, path, (cc) => addStops(
      cc.createRadialGradient(at.x - r * 0.34, at.y - r * 0.34, 0, at.x - r * 0.34, at.y - r * 0.34, r * 1.6),
      even([m.spec, m.lit, m.base, m.dark, m.deep])));
    stroke(c, path, solid(rgba(m.deep, 0.55)), 0.6);
  }

  function drawStarHead(c, ptr) {
    const mag = Math.max(-1.5, Math.min(1.5, ptr.star.magnitude));
    const r = g.size * (0.0050 - mag * 0.0006);
    const sr = r * 1.08;
    fill(c, circlePath(ptr.tip.x + r * 0.34, ptr.tip.y + r * 0.34, sr), solid(rgba(m.deep, 0.5)));

    // Four needles, one fill: overlapping at the centre, so they are wound
    // alike and filled once rather than layered, for the same reason wires are.
    const glint = new Path2D();
    for (const [deg, reach] of [[0, 3.0], [180, 3.0], [90, 2.2], [270, 2.2]]) {
      const a = deg * D2R;
      const dx = Math.cos(a), dy = Math.sin(a);
      const len = r * reach, halfW = r * 0.20;
      const p0 = { x: ptr.tip.x - dy * halfW, y: ptr.tip.y + dx * halfW };
      const p1 = { x: ptr.tip.x + dx * len, y: ptr.tip.y + dy * len };
      const p2 = { x: ptr.tip.x + dy * halfW, y: ptr.tip.y - dx * halfW };
      const clockwise = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x) > 0;
      const [q1, q2] = clockwise ? [p1, p2] : [p2, p1];
      glint.moveTo(p0.x, p0.y); glint.lineTo(q1.x, q1.y); glint.lineTo(q2.x, q2.y); glint.closePath();
    }
    c.save();
    c.globalAlpha = 0.45;
    c.fillStyle = m.spec;
    c.fill(glint, "nonzero");
    c.restore();
    drawBead(c, ptr.tip, r);
  }

  const glyphInk = new Map();
  function inkOf(c, i) {
    if (glyphInk.has(i)) return glyphInk.get(i);
    c.font = `100px ${font.symbol}`;
    const mt = c.measureText(SIGN_GLYPHS[i]);
    const w = (mt.actualBoundingBoxLeft + mt.actualBoundingBoxRight) / 100;
    const h = (mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent) / 100;
    const ink = { w: w > 0 ? w : 0.75, h: h > 0 ? h : 0.75 };
    glyphInk.set(i, ink);
    return ink;
  }

  const reteWidth = g.size * 0.026;

  function drawRete(c, ring, pointers) {
    const { centre, radius: r } = ring;
    for (const ptr of pointers) drawStarBlade(c, ptr);

    const ringWidth = reteWidth;
    stroke(c, circlePath(centre.x, centre.y, r),
      // The app ends this ramp in one brass tone whatever the metal, which left a
      // gold patch on a silver ring; here each other metal ends in its own.
      linear(even([m.spec, m.deep, m.lit, m.dark, m === METALS.brass ? "#E8C87A" : m.lit]), centre.x - r, centre.y - r, centre.x + r, centre.y + r),
      ringWidth);

    for (const ptr of pointers) drawStarJoint(c, ptr, centre, r, ringWidth);

    const half = ringWidth / 2;
    const engravingFit = 0.80;
    let glyphSize = g.size * 0.038;
    for (let i = 0; i < 12; i++) {
      const mm = point(i * 30 + 15);
      const dx = mm.x - centre.x, dy = mm.y - centre.y;
      const d = Math.max(hypot(dx, dy), 0.001);
      const ink = inkOf(c, i);
      const extent = ink.w * Math.abs(dx / d) + ink.h * Math.abs(dy / d);
      if (!(extent > 0.0001)) continue;
      glyphSize = Math.min(glyphSize, ringWidth * engravingFit / extent);
    }

    for (let i = 0; i < 12; i++) {
      const lambda = i * 30;
      const p = point(lambda);
      const px = p.x - centre.x, py = p.y - centre.y;
      const pd = Math.max(hypot(px, py), 0.001);
      const reach = half * engravingFit;
      stroke(c, polyPath([
        { x: p.x - px / pd * reach, y: p.y - py / pd * reach },
        { x: p.x + px / pd * reach, y: p.y + py / pd * reach },
      ]), solid(rgba(m.deep, 0.8)), 1);

      const mid = point(lambda + 15);
      inkText(c, SIGN_GLYPHS[i], `${glyphSize}px ${font.symbol}`, m.deep, mid.x, mid.y);
    }

    for (const ptr of pointers) drawStarHead(c, ptr);
  }

  function drawRule(c) {
    const a = 20 * D2R;
    stroke(c, polyPath([
      { x: g.c.x - Math.cos(a) * g.limbInner, y: g.c.y - Math.sin(a) * g.limbInner },
      { x: g.c.x + Math.cos(a) * g.limbInner, y: g.c.y + Math.sin(a) * g.limbInner },
    ]), linear(even([m.dark, m.spec, m.mid, m.deep]), g.c.x, g.c.y - 4, g.c.x, g.c.y + 4), g.size * 0.014);
  }

  // ================================================================ armature

  function clusters(bodies) {
    const sorted = [...bodies].sort((a, b) => a.longitude - b.longitude);
    const out = [];
    let i = 0;
    const maxRadius = g.mater;
    while (i < sorted.length) {
      let j = i + 1;
      while (j < sorted.length && sorted[j].longitude - sorted[j - 1].longitude < 9) j += 1;
      const group = [];
      sorted.slice(i, j).forEach((body, k) => {
        const base = point(body.longitude);
        const dx = base.x - g.c.x, dy = base.y - g.c.y;
        const len = Math.max(Math.sqrt(dx * dx + dy * dy), 0.001);
        const reach = Math.min(len + k * g.size * 0.052, maxRadius);
        group.push({ body, pos: { x: g.c.x + dx / len * reach, y: g.c.y + dy / len * reach } });
      });
      out.push(group);
      i = j;
    }
    return out;
  }

  const leadSteps = 20;
  const taper = (i, total) => 1 - 0.56 * Math.pow(i / Math.max(total, 1), 1.5);

  function voluteSamples(origin, heading, hand, lead, leadRadius, turns, outerRadius, eyeRatio) {
    const out = [];
    let p = { ...origin };
    let h = heading;
    const na = lead > 0.001 ? leadSteps : 0;
    const nb = 72;
    const total = na + nb;
    if (na > 0) {
      let w = Array.from({ length: na }, (_, k) => Math.sin(Math.PI * (k + 0.5) / na));
      const sum = Math.max(w.reduce((a, b) => a + b, 0), 0.0001);
      w = w.map((x) => x / sum);
      const ds = lead * leadRadius / na;
      for (let i = 0; i < na; i++) {
        p = { x: p.x + Math.cos(h) * ds, y: p.y + Math.sin(h) * ds };
        h += -hand * lead * w[i];
        out.push({ p, w: taper(out.length + 1, total) });
      }
    }
    let e = Array.from({ length: nb }, (_, k) => Math.min(1, ((k + 0.5) / nb) / 0.18));
    const esum = Math.max(e.reduce((a, b) => a + b, 0), 0.0001);
    e = e.map((x) => x / esum);
    const sweep = hand * turns * 2 * Math.PI;
    for (let i = 0; i < nb; i++) {
      const t = i / nb;
      const r = outerRadius * Math.pow(eyeRatio, t);
      const dTheta = sweep * e[i];
      const ds = r * Math.abs(dTheta);
      p = { x: p.x + Math.cos(h) * ds, y: p.y + Math.sin(h) * ds };
      h += dTheta;
      out.push({ p, w: taper(out.length + 1, total) });
    }
    return out;
  }

  function cascadeSamples(orn, hand, scale) {
    if (orn.length <= 12) return [];
    const eye = orn[orn.length - 1].p;
    const bulk = orn[Math.floor(orn.length / 3)].p;
    const h = Math.atan2(eye.y - bulk.y, eye.x - bulk.x);
    const s = g.size * scale;
    return voluteSamples(eye, h, -hand, 0.62, s * 0.030, 1.15, s * 0.019, 0.30);
  }

  const scrollSamples = (s) => s.filter((_, i) => i % 3 === 0).map((x) => x.p);

  function clashes(root, tip, halfWidth, scroll) {
    const vx = tip.x - root.x, vy = tip.y - root.y;
    const vv = Math.max(vx * vx + vy * vy, 0.0001);
    const arm = g.size * 0.015, gap = g.size * 0.007;
    for (const q of scroll) {
      const t = Math.min(Math.max(((q.x - root.x) * vx + (q.y - root.y) * vy) / vv, 0), 1);
      const d = hypot(q.x - (root.x + vx * t), q.y - (root.y + vy * t));
      if (d < bladeProfile(t) * halfWidth + arm + gap) return true;
    }
    return false;
  }

  const seatSettings = (() => {
    const leads = [1.45, 1.15, 1.75, 0.95];
    const swings = [0.0, 0.35, -0.35, 0.62, -0.62, 0.90, -0.90];
    const out = [];
    for (const size of [1.0, 0.86, 0.74]) {
      for (const flip of [false, true]) {
        for (const swing of swings) {
          for (const lead of leads) out.push({ lead, swing, size, flip });
        }
      }
    }
    return out;
  })();

  function armature(cluster, blades, ring) {
    if (!cluster.length) return null;
    const seat = point(cluster[0].body.longitude);
    const nodes = [seat];
    for (const { pos } of cluster) {
      const last = nodes[nodes.length - 1];
      if (hypot(pos.x - last.x, pos.y - last.y) > 1) nodes.push(pos);
    }
    if (nodes.length <= 1) return null;

    const outward = { x: seat.x - g.c.x, y: seat.y - g.c.y };
    const oLen = Math.max(hypot(outward.x, outward.y), 0.001);
    const bx = -outward.y / oLen, by = outward.x / oLen;

    const body = [{ p: nodes[0], w: 1 }];
    const bow = g.size * 0.030;
    for (let k = 1; k < nodes.length; k++) {
      const a = nodes[k - 1], b = nodes[k];
      const ctrl = { x: (a.x + b.x) / 2 + bx * bow, y: (a.y + b.y) / 2 + by * bow };
      const steps = 22;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        body.push({
          p: { x: u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x, y: u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y },
          w: 1,
        });
      }
    }
    body.forEach((s, i) => { s.w = 1 + 0.10 * Math.sin(Math.PI * (i / Math.max(body.length - 1, 1))); });

    const headOut = Math.atan2(body[1].p.y - body[0].p.y, body[1].p.x - body[0].p.x);
    const n = body.length;
    const headEnd = Math.atan2(body[n - 1].p.y - body[n - 2].p.y, body[n - 1].p.x - body[n - 2].p.x);
    const bowSign = (Math.cos(headOut) * by - Math.sin(headOut) * bx) >= 0 ? 1 : -1;

    const seatTerminal = (s) => {
      const hand = s.flip ? -bowSign : bowSign;
      const orn = voluteSamples(seat, headOut + Math.PI + s.swing * bowSign, hand,
        s.lead, g.size * 0.044 * s.size, 1.35, g.size * 0.032 * s.size, 0.26);
      return { orn, curl: cascadeSamples(orn, hand, s.size) };
    };

    const covered = g.size * 0.026;
    const inside = ring.radius - g.size * 0.008;
    const placeable = (end) => {
      const pts = scrollSamples([...end.orn, ...end.curl]).filter((q) => hypot(q.x - seat.x, q.y - seat.y) > covered);
      if (pts.some((q) => hypot(q.x - ring.centre.x, q.y - ring.centre.y) > inside)) return false;
      return !blades.some((b) => clashes(b.heel, b.tip, b.halfWidth, pts));
    };

    let setting = seatSettings[0];
    let seatEnd = seatTerminal(setting);
    for (const next of seatSettings.slice(1)) {
      if (placeable(seatEnd)) break;
      setting = next;
      seatEnd = seatTerminal(next);
    }
    const tailOrn = voluteSamples(body[n - 1].p, headEnd, -bowSign, 1.55, g.size * 0.026, 1.45, g.size * 0.020, 0.26);

    return {
      seat, body, seatOrn: seatEnd.orn, seatCurl: seatEnd.curl, tailOrn,
      seatScale: setting.size, studs: cluster.map((x) => x.pos),
    };
  }

  function flankOf(s, shift, sign) {
    if (s.length <= 1) return s;
    const lx = -0.7071, ly = -0.7071;
    return s.map((sample, i) => {
      const a = s[Math.max(i - 1, 0)].p, b = s[Math.min(i + 1, s.length - 1)].p;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.max(Math.sqrt(dx * dx + dy * dy), 0.0001);
      const nx = -dy / len, ny = dx / len;
      const d = shift * (lx * nx + ly * ny) * sample.w * sign;
      return { p: { x: sample.p.x + nx * d, y: sample.p.y + ny * d }, w: sample.w };
    });
  }

  function strikeWire(c, s, width, shading) {
    const w = g.size * width;
    strokeWire(c, s, w * 1.42, solid(m.deep), 0.5);
    strokeWire(c, s, w, shading);
    strokeWire(c, flankOf(s, w * 0.30, -1), w * 0.30, solid(m.deep), 0.34);
    strokeWire(c, flankOf(s, w * 0.30, 1), w * 0.26, solid(m.spec), 0.6);
  }

  function voluteEye(s) {
    if (s.length < 3) return null;
    const a = s[s.length - 3].p, b = s[s.length - 2].p, c = s[s.length - 1].p;
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (!(Math.abs(d) > 1e-9)) return null;
    const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
    const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
    const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
    return { centre: { x: ux, y: uy }, radius: hypot(c.x - ux, c.y - uy) };
  }

  const wireHalf = (width, s) => g.size * width * (s.length ? s[s.length - 1].w : 1) / 2;

  function drawEyeBoss(c, at, r) {
    const path = circlePath(at.x, at.y, r);
    fill(c, path, (cc) => addStops(
      cc.createRadialGradient(at.x - r * 0.30, at.y - r * 0.30, 0, at.x - r * 0.30, at.y - r * 0.30, r * 1.85),
      even([m.spec, m.lit, m.base, m.mid, m.dark])));
    stroke(c, path, solid(rgba(m.deep, 0.45)), 0.6);
  }

  function drawCascade(c, curl, from, scale) {
    if (curl.length <= 1) return;
    const width = 0.0085 * (0.6 + 0.4 * scale);
    const end = curl[curl.length - 1].p;
    strikeWire(c, curl, width, linear(even([m.base, m.lit, m.mid, m.dark]), from.x, from.y, end.x, end.y));
    const tip = voluteEye(curl);
    if (tip) drawEyeBoss(c, tip.centre, tip.radius + wireHalf(width, curl) * 0.85);
  }

  function drawBezel(c, head) {
    const r = g.size * 0.026;
    const path = circlePath(head.x, head.y, r);
    fill(c, path, conic(even([m.lit, m.dark, m.base, m.deep, m.lit]), head.x, head.y, -135));
    stroke(c, path, solid(rgba(m.deep, 0.7)), 0.8);
  }

  function drawArmature(c, cluster, blades, ring) {
    const arm = armature(cluster, blades, ring);
    if (!arm) return;
    const wire = [...arm.seatOrn].reverse().concat(arm.body, arm.tailOrn);
    const tail = arm.body[arm.body.length - 1].p;
    strikeWire(c, wire, 0.014, linear(even([m.dark, m.base, m.lit, m.mid, m.dark]), arm.seat.x, arm.seat.y, tail.x, tail.y));
    if (arm.seatOrn.length) drawCascade(c, arm.seatCurl, arm.seatOrn[arm.seatOrn.length - 1].p, arm.seatScale);
    const seatEye = voluteEye(arm.seatOrn);
    if (seatEye) drawEyeBoss(c, seatEye.centre, seatEye.radius + wireHalf(0.014, arm.seatOrn) * 0.85);
    const tailEye = voluteEye(arm.tailOrn);
    if (tailEye) drawEyeBoss(c, tailEye.centre, tailEye.radius + wireHalf(0.014, arm.tailOrn) * 0.85);
    for (const stud of arm.studs) drawBezel(c, stud);
  }

  // ================================================================ the hub

  function drawHub(c, ring) {
    const sun = chart.bodies.find((b) => b.name === "sun");
    const r = g.hub;
    // Solid on clear acrylic: with no plate behind it, the rule and the horizon
    // would show through the lettering.
    fill(c, circlePath(g.c.x, g.c.y, r), solid(rgba(pal.ground, options.openPlate === true ? 1 : 0.96)));
    // strokeBorder: the 2pt line sits inside the circle's edge
    // A single stroked circle has no overlaps, so plain alpha is exact.
    c.save();
    c.globalAlpha = 0.7;
    stroke(c, circlePath(g.c.x, g.c.y, r - 1), conic(spunStops(m, false), g.c.x, g.c.y, -135), 2);
    c.restore();

    const signName = SIGNS[signIndex(asc)];
    const lines = [
      { text: "RISING", font: `400 11px ${font.body}`, color: pal.brass, tracking: 1.6, size: 11, leading: 1.54 },
      { text: `${SIGN_GLYPHS[signIndex(asc)]} ${signName}`, font: `700 ${g.size * 0.052}px ${font.display}`, color: pal.resist, size: g.size * 0.052, leading: 1.36 },
      {
        text: `${Math.round(degreeWithinSign(asc))}° · Sun in ${sun ? SIGNS[signIndex(sun.longitude)] : ""}`,
        font: `400 ${g.size * 0.026}px ${font.body}`, color: pal.muted, size: g.size * 0.026, leading: 1.54,
      },
    ];
    // Line boxes at each font's own line height (Spectral's is tall), stacked
    // with 1pt between them and centred as a block, as the app's VStack does.
    const heights = lines.map((ln) => ln.size * ln.leading);
    const total = heights.reduce((a, b) => a + b, 0) + (lines.length - 1);
    let y = g.c.y - total / 2;
    const widest = (r - g.size * 0.012) * 2;
    // The ring lies over one edge of the hub, so a line beside it narrows to
    // stay clear, still centred.
    const inner = ring.radius - reteWidth / 2 - g.size * 0.008;
    const clearOfRing = (at) => {
      const dy = at - ring.centre.y;
      return 2 * (Math.sqrt(Math.max(inner * inner - dy * dy, 0)) - Math.abs(g.c.x - ring.centre.x));
    };
    lines.forEach((ln, i) => {
      const cy = y + heights[i] / 2;
      const maxWidth = Math.min(widest, clearOfRing(cy - ln.size * 0.4), clearOfRing(cy + ln.size * 0.4));
      let ink = inkLine(ln, ln.font, maxWidth);
      if (ink && ink.width > maxWidth) {
        const scale = Math.max(0.6, maxWidth / ink.width);
        ink = inkLine(ln, ln.font.replace(/([\d.]+)px/, (_, px) => `${Number(px) * scale}px`), maxWidth);
      }
      if (ink) {
        c.drawImage(ink.canvas, ink.lo, 0, ink.hi - ink.lo, ink.canvas.height,
          g.c.x - ink.width / 2, cy - ink.height / 2, ink.width, ink.height);
      }
      y += heights[i] + 1;
    });
  }

  // Centring a hub line on what canvas *reports* is not safe: iPhone Safari
  // has measured the sign line ("♑︎ Capricorn" in Didot) as nearly zero wide,
  // so `textAlign = "center"` started it at the hub's centre and the
  // shrink-to-fit never fired. So each line is drawn into a scratch layer and
  // centred, and shrunk, by the ink it actually left there.
  function inkLine(ln, fontCss, maxWidth) {
    const pad = ln.size * 2;
    const w = maxWidth * 3 + pad * 2;
    const h = ln.size * 2.4;
    const l = makeLayer(w, h, dpr);
    const lc = l.ctx;
    lc.font = fontCss;
    lc.fillStyle = ln.color;
    lc.textAlign = "left";
    lc.textBaseline = "middle";
    if (ln.tracking) {
      let x = pad;
      for (const ch of ln.text) { lc.fillText(ch, x, h / 2); x += lc.measureText(ch).width + ln.tracking; }
    } else {
      lc.fillText(ln.text, pad, h / 2);
    }
    const W = l.canvas.width, H = l.canvas.height;
    const data = lc.getImageData(0, 0, W, H).data;
    let lo = -1, hi = -1;
    for (let x = 0; x < W && lo < 0; x++) for (let yy = 0; yy < H; yy++) if (data[(yy * W + x) * 4 + 3]) { lo = x; break; }
    if (lo < 0) return null;
    for (let x = W - 1; x >= lo && hi < 0; x--) for (let yy = 0; yy < H; yy++) if (data[(yy * W + x) * 4 + 3]) { hi = x + 1; break; }
    return { canvas: l.canvas, lo, hi, width: (hi - lo) / dpr, height: h };
  }

  // ================================================================ studs

  /** A layer built up by SwiftUI-style stacked shadows. */
  function withShadow(src, w, h, color, alpha, dx, dy, radius) {
    const out = makeLayer(w, h, dpr);
    const oc = out.ctx;
    oc.save();
    oc.setTransform(1, 0, 0, 1, 0, 0);
    oc.shadowColor = rgba(color, alpha);
    oc.shadowOffsetX = dx * dpr;
    oc.shadowOffsetY = dy * dpr;
    oc.shadowBlur = radius * dpr;
    oc.drawImage(src.canvas, 0, 0);
    oc.restore();
    return out;
  }

  function drawStud(c, body, at) {
    const d = g.size * 0.072;
    const pad = 8;
    const box = d + pad * 2;
    const o = pad + d / 2;
    const s = makeLayer(box, box, dpr);
    const sc = s.ctx;
    const disc = circlePath(o, o, d / 2);

    fill(sc, disc, conic(spunStops(m, true), o, o, -135));
    if (patinaAmount > 0) {
      // oxide gathers in the rim, where a thumb never quite reaches
      const rimAlpha = (body.retrograde ? 0.55 : 0.24) * patinaAmount;
      stroke(sc, circlePath(o, o, d * 0.39), radial([[0, rgba(m.patina, 0)], [1, rgba(m.patina, rimAlpha)]], o, o, d * 0.18, d * 0.5), d * 0.22);
      if (body.retrograde) {
        // a darker bloom across one side, as though it has sat unturned
        const bx = o - d / 2 + d * 0.72, by = o - d / 2 + d * 0.74;
        sc.save();
        sc.clip(disc);
        fill(sc, disc, radial([[0, rgba(m.patina, 0.34 * patinaAmount)], [1, rgba(m.patina, 0)]], bx, by, 0, d * 0.55));
        sc.restore();
      }
    }
    stroke(sc, circlePath(o, o, d / 2 - 0.5), linear([[0, "rgba(255,255,255,0.6)"], [1, "rgba(0,0,0,0.45)"]], o, o - d / 2, o, o + d / 2), 1);

    // wear under the glyph
    sc.save();
    sc.clip(disc);
    const heavy = wear * (body.retrograde ? 1.25 : 1);
    let seed = 7;
    for (const ch of body.name) seed = (seed * 31 + ch.charCodeAt(0)) % 100000;
    const rng = new SeededRandom(seed + 7);
    const x0 = o - d / 2, y0 = o - d / 2;
    // Oxide colonies come first and only once the metal is really tarnished;
    // the app gates them the same way so Polished never grows oxide.
    const colonies = heavy > 0.4 ? 2 + Math.floor(heavy * 5) : 0;
    for (let i = 0; i < colonies; i++) {
      const nx = x0 + rng.next() * d, ny = y0 + rng.next() * d;
      const spread = d * (0.10 + rng.next() * 0.34) * (0.5 + heavy);
      drawColony(sc, rng, nx, ny, spread, heavy);
    }
    const strokes = 6 + Math.floor(heavy * 26);
    const grain = rng.next() * Math.PI;
    for (let i = 0; i < strokes; i++) {
      const angle = grain + (rng.next() - 0.5) * 0.7;
      const len = d * (0.15 + rng.next() * 0.55);
      const sx = x0 + rng.next() * d, sy = y0 + rng.next() * d;
      const dx = Math.cos(angle) * len, dy = Math.sin(angle) * len;
      const a = (0.06 + rng.next() * 0.16) * (0.4 + heavy);
      stroke(sc, polyPath([{ x: sx, y: sy }, { x: sx + dx, y: sy + dy }]), solid(rgba(m.deep, a)), 0.5 + rng.next() * 0.6, { cap: "round" });
      stroke(sc, polyPath([{ x: sx + 0.5, y: sy - 0.5 }, { x: sx + dx + 0.5, y: sy + dy - 0.5 }]), solid(rgba(m.spec, a * 0.7)), 0.4, { cap: "round" });
    }
    const nicks = Math.floor(heavy * 7);
    for (let i = 0; i < nicks; i++) {
      const cx = x0 + rng.next() * d, cy = y0 + rng.next() * d;
      const r = d * (0.012 + rng.next() * 0.030);
      const a0 = rng.next() * Math.PI * 2;
      const chip = new Path2D();
      chip.moveTo(cx, cy);
      chip.arc(cx, cy, r, a0, a0 + 1.6 + rng.next(), false);
      chip.closePath();
      fill(sc, chip, solid(rgba(m.deep, 0.42 + rng.next() * 0.28)));
      stroke(sc, chip, solid(rgba(m.spec, 0.5)), 0.5);
    }
    const pits = Math.floor(heavy * 40);
    for (let i = 0; i < pits; i++) {
      const cx = x0 + rng.next() * d, cy = y0 + rng.next() * d;
      const r = d * (0.004 + rng.next() * 0.008);
      fill(sc, circlePath(cx, cy, r), solid(rgba(m.deep, 0.25 + rng.next() * 0.35)));
    }
    sc.restore();

    // The glyph, engraved: dark above-left, light below-right, stacked the
    // way SwiftUI stacks shadows, then laid onto the metal. Lilith and Selena
    // (`body.apside`: true filled, false outlined) are drawn rather than
    // typed, as `MoonApsideGlyph` does, since no system font carries both
    // forms; they take the same engraving. An empty glyph leaves the face bare.
    const glyph = body.glyph ?? PLANET_GLYPHS[body.name] ?? "?";
    if (glyph || typeof body.apside === "boolean") {
      let t = makeLayer(box, box, dpr);
      if (typeof body.apside === "boolean") drawApside(t.ctx, o, o, d * 0.56, body.apside, m.onMetal);
      else inkText(t.ctx, glyph + TEXT, `${d * 0.52}px ${font.symbol}`, m.onMetal, o, o);
      t = withShadow(t, box, box, m.deep, 0.95, -1.0, -1.0, 0);
      t = withShadow(t, box, box, m.deep, 0.55, -0.5, -0.5, 0);
      t = withShadow(t, box, box, m.spec, 0.95, 1.0, 1.0, 0);
      t = withShadow(t, box, box, m.spec, 0.55 * 0.95, 0.5, 0.5, 0);
      t = withShadow(t, box, box, m.deep, 0.5, -0.4, -0.4, 2.2);
      sc.save();
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.drawImage(t.canvas, 0, 0);
      sc.restore();
    }

    const shadowed = withShadow(s, box, box, "#000000", 0.5, 0, 1, 2);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(shadowed.canvas, Math.round((at.x - o) * dpr), Math.round((at.y - o) * dpr));
    c.restore();
  }

  // One stud on its own, for `studImage`: the canvas becomes the stud's box
  // and nothing else of the instrument is struck.
  if (options.studOnly) {
    const box = g.size * 0.072 + 16;
    canvas.width = Math.ceil(box * dpr);
    canvas.height = Math.ceil(box * dpr);
    const sctx = canvas.getContext("2d");
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStud(sctx, options.studOnly, { x: box / 2, y: box / 2 });
    return { box };
  }

  // ================================================================ compose

  const ring = ringGeometry();
  const pointers = starPointers(ring.centre, ring.radius);
  const planets = chart.bodies.filter((b) => PLANET_GLYPHS[b.name]);
  const groups = clusters(planets);

  drawMater(ctx);
  drawPlate(ctx);
  drawRete(ctx, ring, pointers);
  drawRule(ctx);

  // A selected house, lit where its numeral is cut: the app's tap target
  // shows a faint disc of specular metal with a brighter ring round it.
  if (options.selectedHouse >= 1 && options.selectedHouse <= 12) {
    const a = houseMidAngle(options.selectedHouse);
    const lr = (g.mater + g.limbInner) / 2;
    const hx = g.c.x + Math.cos(a) * lr, hy = g.c.y + Math.sin(a) * lr;
    const d = g.size * 0.11;
    fill(ctx, circlePath(hx, hy, d / 2), solid(rgba(m.spec, 0.16)));
    stroke(ctx, circlePath(hx, hy, d / 2 - 0.75), solid(rgba(m.spec, 0.6)), 1.5);
  }

  for (const cluster of groups) drawArmature(ctx, cluster, pointers, ring);
  drawHub(ctx, ring);

  // The ring always crosses the hub's edge near 0° Cancer, and some pointers
  // reach inside it, so the whole rete is laid over the hub again, clipped
  // there. Redrawing the pointers without the ring would leave their heels,
  // which are meant to be tucked beneath it, lying bare on top. The rule goes
  // back over the ring too, so it isn't cut off part of the way across.
  //
  // It is drawn on a layer and laid down once: clipped stroke by stroke, the
  // clip's soft edge lets each heel show through the ring as a line of specks.
  // The clip is a point wider than the hub, to cover the hub's rim.
  const over = g.hub + 1;
  const left = Math.floor((g.c.x - over) * dpr), top = Math.floor((g.c.y - over) * dpr);
  const side = Math.ceil(over * 2) + 2;
  const layer = makeLayer(side, side, dpr);
  const lc = layer.ctx;
  lc.setTransform(dpr, 0, 0, dpr, -left, -top);
  drawRete(lc, ring, pointers);
  const half = reteWidth / 2;
  const band = circlePath(ring.centre.x, ring.centre.y, ring.radius + half);
  band.addPath(circlePath(ring.centre.x, ring.centre.y, ring.radius - half));
  lc.save();
  lc.clip(band, "evenodd");
  drawRule(lc);
  lc.restore();
  ctx.save();
  ctx.clip(circlePath(g.c.x, g.c.y, over));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer.canvas, left, top);
  ctx.restore();

  const studs = groups.flat();
  for (const { body, pos } of studs) drawStud(ctx, body, pos);

  // A selected planet: the app rings its stud in the palette's fire colour,
  // with a soft glow of the same.
  const picked = studs.find(({ body }) => body.name === options.selectedPlanet);
  if (picked) {
    const d = g.size * 0.072;
    ctx.save();
    ctx.shadowColor = rgba(pal.fire, 0.7);
    ctx.shadowBlur = 5 * dpr;
    stroke(ctx, circlePath(picked.pos.x, picked.pos.y, d / 2 - 1), solid(pal.fire), 2);
    ctx.restore();
  }

  const limbR = (g.mater + g.limbInner) / 2;
  return {
    houses: Array.from({ length: 12 }, (_, i) => {
      const a = houseMidAngle(i + 1);
      return { house: i + 1, x: g.c.x + Math.cos(a) * limbR, y: g.c.y + Math.sin(a) * limbR, r: g.size * 0.055 };
    }),
    planets: studs.map(({ body, pos }) => ({ name: body.name, x: pos.x, y: pos.y, r: g.size * 0.036 })),
  };
}

/**
 * One stud exactly as the instrument strikes it, as a PNG data URL, for the
 * Wheel: the app puts the same `PlanetStud` on both of its charts, so the
 * site does too rather than keeping a second, flatter stud of its own.
 *
 * `body` is `{ name, retrograde, glyph?, apside? }` — `apside` true or false
 * draws Lilith's or Selena's crescent; a `glyph` of "" leaves the face bare. `diameter` is the stud's on-screen size in CSS pixels, so the wear's
 * hairlines come out as fine as they are on the instrument. The image is the
 * stud's whole box, shadow included: `box` CSS pixels square, centred on the
 * stud. Options are `drawInstrument`'s metal, tarnish and dpr.
 */
export function studImage(body, diameter, options = {}) {
  const canvas = document.createElement("canvas");
  const { box } = drawInstrument(canvas, { ascendantLongitude: 0, bodies: [] }, {
    ...options, size: diameter / 0.072, keepStyleSize: true, studOnly: body,
  });
  return { href: canvas.toDataURL("image/png"), box };
}
