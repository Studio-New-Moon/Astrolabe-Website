// Ordering a print of your own instrument.
//
// The chart is cast here from the people saved in this browser, and the sheet
// is drawn here too. Nothing is sent until "Continue to checkout", and then
// only the finished picture. Prices come from the order service, as on /prints/.

import { listProfiles, selectedProfileId } from "/app/src/profiles.js";
import { natalPositions } from "/app/src/positions.js";
import { SCHEMES, resolve } from "/chart/src/appearance.js";
import { drawPrintSheet, sheetBlob, canvasInset, prismLayout, isDark, PRINT_SCALE } from "/app/src/print-sheet.js";
import { EXAMPLE, chartOf, birthLine, signsLine, pill, picked, lookRows, lookFromAddress } from "./look.js";
import { prismScene } from "./prism-scene.js";
import { BROKER, call, money } from "/account/src/posters.js";

const $ = (id) => document.getElementById(id);

const people = listProfiles().filter((p) => natalPositions(p));
const example = people.length === 0;
const everyone = example ? [EXAMPLE] : people;
const asked = lookFromAddress();   // from the homepage's prism
let person = everyone.find((p) => p.id === selectedProfileId()) ?? everyone[0];

function problem(message) {
  $("problem").textContent = message;
  $("problem").hidden = !message;
}

const option = (value, text) => Object.assign(document.createElement("option"), { value, textContent: text });

// ------------------------------------------------------------ the sheet

function sheetOptions() {
  return {
    look: resolve({ scheme: $("scheme").value, metal: picked("metal"), tarnished: picked("finish") === "tarnished" }).instrument,
    lines: {
      fontSet: picked("fontSet"),
      paleCenter: center === "pale",
      title: $("title").value.trim(),
      subtitle: $("showBirth").checked ? birthLine(person) : "",
      footer: $("showBig3").checked ? signsLine(person) : "",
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
let background = "clear";
let prismView = "block";
let center = "pale";   // the small circle, on a clear prism in a pale scheme

const wall = () => catalogue.products.find((p) => p.id === product);

/** The sizes of what is chosen: a prism's own, or the prints'. */
const sizesOf = (id) => {
  const p = catalogue.products.find((x) => x.id === id);
  return p?.kind === "prism" ? p.options.size : catalogue.prints;
};

/** The chosen prism's `sheet`, or null for anything else. */
function prismChosen() {
  // Nobody saved here yet: the homepage's prism, as it was left.
  if (example) return asked.product ? { inches: [6, 8], dpi: 0, pixels: null, clear: (asked.background ?? background) === "clear" } : null;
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
    prism?.clear && "With a clear background you see through the block around the instrument and between its rings, and through its palest parts."].filter(Boolean).join(" ");
  $("backgroundSet").hidden = !p?.options.background;
  // The filled background is the colour scheme's own, and two of those are pale.
  const filled = document.querySelector(".background-full");
  if (filled) filled.textContent = isDark(sheetOptions().look.palette.ground) ? "Dark" : "Light";
  // Only a pale scheme on a clear block has a pale circle to offer.
  $("centerSet").hidden = !(prism?.clear && !isDark(sheetOptions().look.palette.ground));
  $("centerNote").hidden = center !== "pale";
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

// The 6 x 8 is the prism with room for the name.
const mediumPrism = (sizes) => Math.max(0, sizes.findIndex((s) => s.key === "6x8"));

/** Prints and prisms come in different sizes, so moving between them starts at one that suits. */
function pick(id) {
  const before = sizesOf(product), after = sizesOf(id);
  product = id;
  if (before === after) return;
  size = mediumPrism(after);
  buildSizes();
  drawPreview();
}
const redrawPrism = () => { if (prismChosen()) drawPreview(); };

const span = (text, className = "") => Object.assign(document.createElement("span"), { textContent: text, className });

function buildOrder() {
  const from = (cents) => span(`from ${money(Math.min(...cents))}`, "from");
  radio($("products"), "product", product === "paper", () => pick("paper"), span("Paper print"),
    from(catalogue.prints.flatMap((p) => p.papers.map((x) => x.unitCents))));
  for (const p of catalogue.products) {
    radio($("products"), "product", product === p.id, () => pick(p.id), span(p.name), from(p.variants.map((v) => v.unitCents)));
    for (const f of p.options.frame ?? []) {
      frame ??= f.key;
      radio($("frames"), "frame", f.key === frame, () => { frame = f.key; }, span(f.label));
    }
  }
  // Clear is the one picked to begin with, so it is listed first.
  const backgrounds = catalogue.products.find((p) => p.options.background)?.options.background ?? [];
  for (const b of [...backgrounds].sort((x, y) => (y.key === "clear") - (x.key === "clear"))) {
    radio($("backgrounds"), "background", b.key === background, () => { background = b.key; redrawPrism(); }, span(b.label, `background-${b.key}`));
  }
  for (const [value, text] of [["pale", "Pale"], ["dark", "Dark"]]) {
    radio($("centers"), "center", value === center, () => { center = value; redrawPrism(); }, span(text));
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
lookRows({ metals: $("metals"), finishes: $("finishes"), fonts: $("fonts") }, {
  metal: asked.metal ?? look.metal.id,
  finish: asked.finish ?? (look.tarnished ? "tarnished" : "polished"),
  fontSet: asked.fontSet ?? "engraved",
}, drawPreview);
for (const [value, text] of [["block", "On a table"], ["flat", "Picture only"]]) {
  pill($("views"), "prismView", value, value === prismView, () => { prismView = value; drawPreview(); }, span(text));
}
$("scheme").value = asked.scheme ?? look.scheme.id;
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
  $("kept").hidden = !asked.product;
  $("caption").textContent = "An example, for an invented person." + (prismChosen()?.clear && !isDark(sheetOptions().look.palette.ground)
    ? " White doesn’t print on clear acrylic, so a pale circle may come out partly see-through. You can choose a dark one when you order." : "");
} else {
  try {
    const res = await fetch(`${BROKER}/catalogue`);
    const data = await res.json();
    if (!res.ok || !data.instrument) throw new Error("no instrument prints");
    // The prisms' list is missing whenever their printer is off.
    const { prisms = [], products, ...rest } = data.instrument;
    catalogue = { ...rest, products: [...products, ...prisms], maxQuantity: data.maxQuantity };
    if (asked.product && prisms.length) {
      product = asked.product;
      background = asked.background ?? background;
      size = mediumPrism(sizesOf(product));
    }
    buildOrder();
    if (prismChosen()) drawPreview();
    $("order").hidden = false;
  } catch (err) {
    console.error(err);
    problem("Ordering is temporarily unavailable. We can't reach the order service, and we'd rather show you nothing than a price we can't honor. Please try again shortly, or email us.");
  }
}
