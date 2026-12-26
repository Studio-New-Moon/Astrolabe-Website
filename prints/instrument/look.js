// What the order page and the homepage's prism share: the invented example
// chart, what is lettered under an instrument, and the rows of choices.
// Everything happens in the browser, and nothing here is sent anywhere.

import { natalPositions } from "/app/src/positions.js";
import { POINT_INFO, signAt } from "/app/src/lore.js";
import { METALS, SCHEMES } from "/chart/src/appearance.js";
import { PRINT_FONTS } from "/app/src/print-sheet.js";

// Shown when nobody is saved here. The same invented person as the Chart tab.
export const EXAMPLE = {
  id: null, name: "Alex Rivera", date: "1990-03-16", time: "14:15", timeMode: "exact",
  place: { name: "New York, New York, United States", latitude: 40.7128, longitude: -74.006, timeZoneID: "America/New_York" },
};

/** A saved person's chart, as `drawInstrument` takes it. */
export function chartOf(profile) {
  const p = natalPositions(profile);
  return {
    ascendantLongitude: p.ascendant, midheavenLongitude: p.midheaven, latitude: profile.place.latitude,
    bodies: Object.entries(p.planets).map(([name, b]) => ({ name, longitude: b.longitude, retrograde: b.isRetrograde })),
    // Selena sits opposite Lilith and is left off the instrument, as on the Chart tab.
    points: Object.entries(p.points).filter(([name]) => name !== "whiteMoonSelena")
      .map(([name, b]) => ({ name, longitude: b.longitude, retrograde: b.isRetrograde, isPoint: true, glyph: POINT_INFO[name].glyph })),
  };
}

export function birthLine({ date, time, place }) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  // UTC on both sides, so the reader's own zone can't move the day or hour.
  const at = new Date(Date.UTC(2000, 0, 1, hh, mm));
  at.setUTCFullYear(y, m - 1, d);
  const day = at.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const clock = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return [day, clock, place.name].filter(Boolean).join(" · ");
}

export function signsLine(profile) {
  const p = natalPositions(profile);
  const sign = (longitude) => signAt(longitude).name;
  return `Sun in ${sign(p.planets.sun.longitude)} · Moon in ${sign(p.planets.moon.longitude)} · ${sign(p.ascendant)} Rising`;
}

const span = (text, className = "") => Object.assign(document.createElement("span"), { textContent: text, className });

/** One choice in a row of pills: a radio button inside its label. */
export function pill(parent, name, value, checked, onPick, ...children) {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "radio", name, value, checked });
  input.addEventListener("change", () => onPick(value));
  label.append(input, ...children);
  parent.append(label);
  return label;
}

/** What is picked in a row of pills. */
export const picked = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

/** The metal, finish and lettering rows, with `look` picked to begin with. */
export function lookRows({ metals, finishes, fonts }, look, onPick) {
  METALS.forEach((m) => {
    const swatch = span("", "swatch");
    swatch.style.background = `linear-gradient(135deg, ${m.dark}, ${m.base} 30%, ${m.spec} 48%, ${m.lit} 58%, ${m.mid} 80%, ${m.dark})`;
    pill(metals, "metal", m.id, m.id === look.metal, onPick, swatch, span(m.name));
  });
  for (const [value, text] of [["polished", "Polished"], ["tarnished", "Tarnished"]]) {
    pill(finishes, "finish", value, value === look.finish, onPick, span(text));
  }
  PRINT_FONTS.forEach((f) => {
    pill(fonts, "fontSet", f.id, f.id === look.fontSet, onPick, span(f.name)).style.fontFamily = `"${f.display}", Georgia, serif`;
  });
}

/**
 * Choices carried in the address from the homepage, `?metal=copper&...`. Each
 * is kept only if it is one there is; none of them says anything about anyone.
 * They are remembered until the tab closes, because a visitor with no chart
 * yet goes off to add one and comes back without them.
 */
export function lookFromAddress() {
  const KEY = "astrolabe.print.look";
  let search = location.search;
  try {
    if (search) sessionStorage.setItem(KEY, search);
    else search = sessionStorage.getItem(KEY) ?? "";
  } catch { /* storage switched off: this visit only */ }
  const q = new URLSearchParams(search);
  const one = (name, list) => (list.includes(q.get(name)) ? q.get(name) : null);
  return {
    scheme: one("scheme", SCHEMES.map((s) => s.id)),
    metal: one("metal", METALS.map((m) => m.id)),
    finish: one("finish", ["polished", "tarnished"]),
    fontSet: one("lettering", PRINT_FONTS.map((f) => f.id)),
    product: one("product", ["prism"]),
    background: one("background", ["full", "clear"]),
  };
}
