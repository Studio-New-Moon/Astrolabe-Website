// Ordering a print of your own instrument.
//
// The chart is cast here from the people saved in this browser, and the sheet
// is drawn here too. Nothing is sent until "Continue to checkout", and then
// only the finished picture. Prices come from the order service, as on /prints/.

import { listProfiles, selectedProfileId } from "/app/src/profiles.js";
import { natalPositions } from "/app/src/positions.js";
import { POINT_INFO, signAt } from "/app/src/lore.js";
import { SCHEMES, METALS, resolve } from "/chart/src/appearance.js";
import { drawPrintSheet, sheetBlob, canvasInset, prismLayout, isDark, PRINT_SCALE, PRINT_FONTS } from "/app/src/print-sheet.js";
import { prismScene } from "./prism-scene.js";
import { BROKER, call, money } from "/account/src/posters.js";

const $ = (id) => document.getElementById(id);

// Shown when nobody is saved here. The same invented person as the Chart tab.
const EXAMPLE = {
  id: null, name: "Alex Rivera", date: "1990-03-16", time: "14:15", timeMode: "exact",
  place: { name: "New York, New York, United States", latitude: 40.7128, longitude: -74.006, timeZoneID: "America/New_York" },
};

const people = listProfiles().filter((p) => natalPositions(p));
const example = people.length === 0;
const everyone = example ? [EXAMPLE] : people;
let person = everyone.find((p) => p.id === selectedProfileId()) ?? everyone[0];

function problem(message) {
  $("problem").textContent = message;
  $("problem").hidden = !message;
}

/** What is picked in a row of pills. */
const picked = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

const option = (value, text) => Object.assign(document.createElement("option"), { value, textContent: text });

// ------------------------------------------------------------ the sheet

function chartOf(profile) {
  const p = natalPositions(profile);
  return {
    ascendantLongitude: p.ascendant, midheavenLongitude: p.midheaven, latitude: profile.place.latitude,
    bodies: Object.entries(p.planets).map(([name, b]) => ({ name, longitude: b.longitude, retrograde: b.isRetrograde })),
    // Selena sits opposite Lilith and is left off the instrument, as on the Chart tab.
    points: Object.entries(p.points).filter(([name]) => name !== "whiteMoonSelena")
      .map(([name, b]) => ({ name, longitude: b.longitude, retrograde: b.isRetrograde, isPoint: true, glyph: POINT_INFO[name].glyph })),
  };
}

function birthLine({ date, time, place }) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  // UTC on both sides, so the reader's own zone can't move the day or hour.
  const at = new Date(Date.UTC(2000, 0, 1, hh, mm));
  at.setUTCFullYear(y, m - 1, d);
  const day = at.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const clock = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return [day, clock, place.name].filter(Boolean).join(" · ");
}

function sheetOptions() {
  const p = natalPositions(person);
  const sign = (longitude) => signAt(longitude).name;
  return {
    look: resolve({ scheme: $("scheme").value, metal: picked("metal"), tarnished: picked("finish") === "tarnished" }).instrument,
    lines: {
      fontSet: picked("fontSet"),
      title: $("title").value.trim(),
      subtitle: $("showBirth").checked ? birthLine(person) : "",
      footer: $("showBig3").checked
        ? `Sun in ${sign(p.planets.sun.longitude)} · Moon in ${sign(p.planets.moon.longitude)} · ${sign(p.ascendant)} Rising` : "",
    },
  };
}

// Redraws are asynchronous (fonts), so a newer one always wins: each is drawn
// off to the side and shown only if nothing has been asked for since.
let drawing = 0;
async function drawPreview() {
  const mine = ++drawing;
  const { look, lines } = sheetOptions();
  let next = document.createElement("canvas");
  try {
    const prism = prismChosen();
    // A prism's file is a hair larger than its block; the preview is the block.
    await drawPrintSheet(next, chartOf(person), look, { ...lines, ...(prism ? { ...prismLayout(prism), pixels: null } : {}), scale: prism ? 1.6 : 1.2 });
  } catch (err) {
    console.error(err);
    problem("This browser can't draw the instrument. Please try a newer one.");
    $("buy").disabled = true;
    return;
  }
  if (mine !== drawing) return;
  const prism = prismChosen();
  // Standing on a table, or the picture alone where the lettering can be read.
  const scene = prism && prismView === "block"
    ? prismScene(next, prism, Math.round(Math.min(560, $("sheet").parentNode.clientWidth) * Math.min(devicePixelRatio || 1, 2))) : null;
  $("sheet").classList.toggle("scene", Boolean(scene));
  if (scene) next = scene;
  const canvas = $("preview");
  canvas.width = next.width;
  canvas.height = next.height;
  canvas.style.aspectRatio = `${next.width} / ${next.height}`;
  canvas.getContext("2d").drawImage(next, 0, 0);
  canvas.setAttribute("aria-label", `${lines.title || "A birth chart"}, drawn as an instrument${lines.footer ? `: ${lines.footer}` : ""}`);
}

function choosePerson(next) {
  person = next;
  $("title").value = person.name;
  drawPreview();
}

// ------------------------------------------------------------ the order

let catalogue = null;
let product = "paper";
let size = 0;
let frame = null;
let background = "full";
let prismView = "block";

const wall = () => catalogue.products.find((p) => p.id === product);

/** The sizes of what is chosen: a prism's own, or the prints'. */
const sizesOf = (id) => {
  const p = catalogue.products.find((x) => x.id === id);
  return p?.kind === "prism" ? p.options.size : catalogue.prints;
};

/** The chosen prism's `sheet`, or null for anything else. */
function prismChosen() {
  return (catalogue && wall()?.kind === "prism" && chosen().sheet) || null;
}

/** What would be ordered: `{ productUid, unitCents }`. */
function chosen(atSize = size, paper = Number($("paper").value) || 0) {
  if (product === "paper") return catalogue.prints[atSize].papers[paper];
  const p = wall();
  const key = p.options.size[atSize].key;
  return p.variants.find((v) => v.options.size === key && (!p.options.frame || v.options.frame === frame)
    && (!p.options.background || v.options.background === background));
}

function refresh() {
  const isPaper = product === "paper";
  const p = isPaper ? null : wall();
  $("paperSet").hidden = !isPaper;
  $("frameSet").hidden = !p?.options.frame;
  $("productDetail").hidden = isPaper;
  const prism = prismChosen();
  const alone = prism && prismLayout(prism).alone;
  $("productDetail").textContent = [p?.detail, alone && "This size shows the instrument on its own, without the name or birth details.",
    prism?.clear && "With a clear background you see through the block around the instrument, and through its palest parts."].filter(Boolean).join(" ");
  $("backgroundSet").hidden = !p?.options.background;
  // The filled background is the colour scheme's own, and two of those are pale.
  const filled = document.querySelector(".background-full");
  if (filled) filled.textContent = isDark(sheetOptions().look.palette.ground) ? "Dark" : "Light";
  for (const id of ["title", "showBirth", "showBig3"]) $(id).disabled = Boolean(alone);
  $("sheet").classList.toggle("prism", Boolean(prism));
  $("views").hidden = !prism;
  document.querySelectorAll("#sizes .price").forEach((el, i) => { el.textContent = money(chosen(i).unitCents); });
  [...$("paper").options].forEach((o, i) => {
    const paper = catalogue.prints[size].papers[i];
    o.textContent = `${paper.paper} — ${money(paper.unitCents)}`;
  });
  $("paperDetail").textContent = catalogue.prints[size].papers[Number($("paper").value) || 0].detail;
  if (p?.options.frame) $("sheet").dataset.frame = frame; else delete $("sheet").dataset.frame;
  $("caption").textContent = example
    ? "An example, for an invented person."
    : isPaper || p.options.frame
      ? "A preview. Colors on a screen are only a guide."
      : prism
        ? "An illustration of your prism, not a photograph. Colors on a screen are only a guide."
        : `This picture goes on your ${p.noun}. Colors on a screen are only a guide.`;
  $("total").textContent = money(chosen().unitCents * Number($("qty").value));
}

function radio(parent, name, checked, onPick, ...children) {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "radio", name, checked });
  input.addEventListener("change", () => { onPick(); refresh(); });
  label.append(input, ...children);
  parent.append(label);
}
/** The size rows, for whichever sizes the chosen product comes in. */
function buildSizes() {
  $("sizes").replaceChildren();
  sizesOf(product).forEach((s, i) =>
    radio($("sizes"), "size", i === size, () => { size = i; redrawPrism(); }, span(s.label), span(s.dimensions, "dim"), span("", "price")));
}

/** Prints and prisms come in different sizes, so moving between them starts at one that suits. */
function pick(id) {
  const before = sizesOf(product), after = sizesOf(id);
  product = id;
  if (before === after) return;
  // The 6 x 8 is the one with room for the name.
  size = Math.max(0, after.findIndex((s) => s.key === "6x8"));
  buildSizes();
  drawPreview();
}
const redrawPrism = () => { if (prismChosen()) drawPreview(); };

const span = (text, className = "") => Object.assign(document.createElement("span"), { textContent: text, className });

function buildOrder() {
  const from = (cents) => span(`from ${money(Math.min(...cents))}`, "from");
  radio($("products"), "product", true, () => pick("paper"), span("Paper print"),
    from(catalogue.prints.flatMap((p) => p.papers.map((x) => x.unitCents))));
  for (const p of catalogue.products) {
    radio($("products"), "product", false, () => pick(p.id), span(p.name), from(p.variants.map((v) => v.unitCents)));
    for (const f of p.options.frame ?? []) {
      frame ??= f.key;
      radio($("frames"), "frame", f.key === frame, () => { frame = f.key; }, span(f.label));
    }
  }
  for (const b of catalogue.products.find((p) => p.options.background)?.options.background ?? []) {
    radio($("backgrounds"), "background", b.key === background, () => { background = b.key; redrawPrism(); }, span(b.label, `background-${b.key}`));
  }
  buildSizes();
  catalogue.prints[0].papers.forEach((_, i) => $("paper").append(option(i, "")));
  for (let q = 1; q <= catalogue.maxQuantity; q++) $("qty").append(option(q, q));
  $("paper").addEventListener("change", refresh);
  $("qty").addEventListener("change", refresh);
  refresh();
}

/** Draws the full-size sheet, sends it, and answers its id. */
async function sendSheet() {
  const { look, lines } = sheetOptions();
  // The preview is the front of a canvas; the file also needs the part that folds.
  const inset = product === "canvas" ? canvasInset(parseInt(catalogue.prints[size].dimensions, 10)) : 1;
  const prism = prismChosen();
  const canvas = await drawPrintSheet(document.createElement("canvas"), chartOf(person), look, { ...lines, scale: PRINT_SCALE, inset, ...(prism ? prismLayout(prism) : {}) });
  const blob = await sheetBlob(canvas);
  canvas.width = canvas.height = 0;
  const res = await fetch(`${BROKER}/instrument/file`, { method: "PUT", headers: { "Content-Type": "image/png" }, body: blob });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.instrumentId) throw new Error(body.error || "Your print file couldn't be sent. Please try again.");
  return body.instrumentId;
}

$("order").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (example) return;
  problem("");
  const buy = $("buy");
  const { productUid, unitCents } = chosen();
  const quantity = Number($("qty").value);
  // Nothing may change under an order that is already being drawn.
  const controls = [...$("order").querySelectorAll("fieldset")];
  controls.forEach((c) => { c.disabled = true; });
  buy.disabled = true;
  buy.textContent = "Making your print file…";
  try {
    const instrumentId = await sendSheet();
    buy.textContent = "Taking you to checkout…";
    const { ok, body } = await call("/create-checkout-session", { instrumentId, productUid, priceCents: unitCents, quantity, channel: "web" });
    if (!ok || !body.url) throw new Error(body.error || "Couldn't start checkout. Please try again.");
    location.href = body.url;
  } catch (err) {
    problem(err instanceof TypeError ? "We couldn't reach the order service. Please check your connection and try again." : err.message);
    restore();
  }
});

function restore() {
  $("order").querySelectorAll("fieldset").forEach((c) => { c.disabled = false; });
  $("buy").disabled = false;
  $("buy").textContent = "Continue to checkout";
}
// Back from Stripe can restore this page mid-order, with its button still off.
window.addEventListener("pageshow", (e) => { if (e.persisted) restore(); });

// ------------------------------------------------------------ opening

const look = resolve();
SCHEMES.forEach((s) => $("scheme").append(option(s.id, s.name)));
const pill = (parent, name, value, checked, ...children) => {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "radio", name, value, checked });
  input.addEventListener("change", drawPreview);
  label.append(input, ...children);
  parent.append(label);
  return label;
};
METALS.forEach((m) => {
  const swatch = span("", "swatch");
  swatch.style.background = `linear-gradient(135deg, ${m.dark}, ${m.base} 30%, ${m.spec} 48%, ${m.lit} 58%, ${m.mid} 80%, ${m.dark})`;
  pill($("metals"), "metal", m.id, m.id === look.metal.id, swatch, span(m.name));
});
for (const [value, text] of [["polished", "Polished"], ["tarnished", "Tarnished"]]) {
  pill($("finishes"), "finish", value, (value === "tarnished") === look.tarnished, span(text));
}
PRINT_FONTS.forEach((f, i) => {
  pill($("fonts"), "fontSet", f.id, i === 0, span(f.name)).style.fontFamily = `"${f.display}", Georgia, serif`;
});
for (const [value, text] of [["block", "On a table"], ["flat", "Picture only"]]) {
  pill($("views"), "prismView", value, value === prismView, span(text))
    .querySelector("input").addEventListener("change", () => { prismView = value; drawPreview(); });
}
$("scheme").value = look.scheme.id;
everyone.forEach((p, i) => $("person").append(option(i, p.name)));
$("person").value = everyone.indexOf(person);
$("personRow").hidden = everyone.length < 2;
$("person").addEventListener("change", () => choosePerson(everyone[Number($("person").value)]));
$("title").addEventListener("input", drawPreview);
for (const id of ["showBirth", "showBig3", "scheme"]) $(id).addEventListener("change", drawPreview);
$("scheme").addEventListener("change", () => { if (catalogue) refresh(); });
choosePerson(person);

if (example) {
  $("addCard").hidden = false;
  $("caption").textContent = "An example, for an invented person.";
} else {
  try {
    const res = await fetch(`${BROKER}/catalogue`);
    const data = await res.json();
    if (!res.ok || !data.instrument) throw new Error("no instrument prints");
    // The prisms' list is missing whenever their printer is off.
    const { prisms = [], products, ...rest } = data.instrument;
    catalogue = { ...rest, products: [...products, ...prisms], maxQuantity: data.maxQuantity };
    buildOrder();
    $("order").hidden = false;
  } catch (err) {
    console.error(err);
    problem("Ordering is temporarily unavailable. We can't reach the order service, and we'd rather show you nothing than a price we can't honor. Please try again shortly, or email us.");
  }
}
