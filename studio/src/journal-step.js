// The studio's journal step: six close-ups marked on the finished artwork, the
// cover and pages made from them, and the paid journals waiting to be sent. Circles are shares of the width of the
// artwork's 4:3 middle, which is what the shop keeps (handleStudioJournal).
import { PRINT, canvasBlob, drawMiddle } from "/account/src/shape.js";
import { NAME_CHARS, closeupTitle, coverCanvas, closeupsCanvas, coverName, journalPdf, readyNames, startingFade } from "/studio/src/journal.js";

const CAPTION_CHARS = 44, SMALLEST = 0.03, LARGEST = 0.2, SPOT = 0.03;

// Work not yet saved survives the page redrawing the order around it.
const drafts = new Map();

function startingPlan(p) {
  if (p.journal) return structuredClone(p.journal);
  // Something to drag: the first placements, in two rows. A pair starts with
  // three from each chart, a row each.
  const own = (side) => p.journalChoices.filter((c) => c.side === side);
  const six = p.pair ? [...own(0).slice(0, 3), ...own(1).slice(0, 3)] : own(0).slice(0, 6);
  return {
    closeups: six.map((c, i) => ({ side: c.side, label: c.label, caption: c.caption, x: 0.2 + 0.3 * (i % 3), y: i < 3 ? 0.2 : 0.55, r: 0.1, keep: /^(Sun|Moon) in/.test(c.label) })),
    keeps: [], fade: null,       // set from the sky once the artwork is open
  };
}

/** The whole card for one order. `getArt` gives the finished artwork as a Blob. */
export function journalStep(p, { api, el, tell, complain, renderList, getArt }) {
  const card = el("section", { className: "plate journal" }, el("span", { className: "plate-label" }, "Chart Journal"),
    ...(p.journalOnSale || p.journalsWaiting?.length ? [] : [el("p", { className: "note" }, "Not on sale yet. This makes the book from a finished poster, so you can judge it.")]));
  const orders = el("div", {});
  const openWords = p.journal ? "Open the close-ups" : "Set the close-ups";
  const open = el("button", { className: "plain quiet-button", type: "button" }, openWords);
  card.append(orders, open);
  let order = null;            // the paid journal being made
  let useOrder = () => {};     // set once the artwork is open
  let opening = null;
  const openArt = () => (opening ??= (async () => {
    open.disabled = true; open.textContent = "Loading the artwork…";
    try {
      const art = await createImageBitmap(await getArt());
      open.remove();
      build(art);
    } catch (e) {
      if (e.message !== "unauthorized") complain(`The artwork didn't load: ${e.message}`);
      open.disabled = false; open.textContent = openWords; opening = null;
      throw e;
    }
  })());
  open.addEventListener("click", () => openArt().catch(() => {}));
  showOrders();
  return card;

  function showOrders() {
    const waiting = p.journalsWaiting ?? [];
    orders.replaceChildren(...(waiting.length ? [el("p", {}, waiting.length === 1 ? "One paid journal is waiting:" : `${waiting.length} paid journals are waiting:`)] : []),
      ...waiting.map((h) => {
        const make = el("button", { className: "plain quiet-button", type: "button" }, order?.session === h.session ? "Making this one" : "Make this one");
        make.disabled = order?.session === h.session;
        make.addEventListener("click", async () => {
          make.disabled = true;
          try { await openArt(); order = h; showOrders(); useOrder(); } catch { make.disabled = false; }
        });
        const drop = el("button", { className: "plain quiet-button", type: "button" }, "Refunded, don't make it");
        drop.addEventListener("click", async () => {
          drop.disabled = true;
          try {
            const res = await api("/studio/journals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ poster: p.id, drop: h.session }) });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error ?? "the order service refused");
            finished(body.journalsWaiting, h);
            tell("That journal won't be made.");
          } catch (e) { if (e.message !== "unauthorized") complain(`It's still waiting: ${e.message}`); drop.disabled = false; }
        });
        return el("div", { className: "journal-order" }, el("b", {}, h.names?.join(" & ") || h.itemName),
          el("span", {}, `${h.quantity === 1 ? "1 copy" : `${h.quantity} copies`} · paid ${new Date(h.paidAt).toLocaleDateString(undefined, { month: "long", day: "numeric" })}`), make, drop);
      }));
  }

  function finished(waiting, h) {
    p.journalsWaiting = waiting;
    if (order?.session === h.session) { order = null; useOrder(); }
    showOrders(); renderList();
  }

  function build(art) {
    const draftKey = `${p.id}:${p.final.uploadedAt}`;
    const state = drafts.get(draftKey) ?? { plan: startingPlan(p), names: p.pair ? ["", ""] : [""], saved: Boolean(p.journal) };
    drafts.set(draftKey, state);
    const { plan, names } = state;
    let at = 0;                                    // which circle is being worked on: 0-5, then the spots
    const all = () => [...plan.closeups, ...plan.keeps];
    const small = drawMiddle(art, PRINT, 900);     // light enough to redraw while dragging
    plan.fade ??= startingFade(small);

    const board = el("div", { className: "journal-art" }, small);
    const tabs = el("div", { className: "journal-tabs", role: "group" });
    tabs.setAttribute("aria-label", "Close-ups");
    const place = el("select", { id: "journalPlace" });
    const add = (into, side) => p.journalChoices.filter((c) => c.side === side).forEach((c) => into.append(new Option(c.label, `${c.side}:${c.label}`)));
    if (p.pair) ["First chart", "Second chart"].forEach((label, side) => { const g = el("optgroup", { label }); add(g, side); place.append(g); }); else add(place, 0);
    const caption = el("input", { type: "text", id: "journalCaption", maxLength: CAPTION_CHARS });
    const captionLabel = el("label", { htmlFor: "journalCaption" });
    const size = el("input", { type: "range", id: "journalSize", min: SMALLEST, max: LARGEST, step: 0.002 });
    const keep = el("input", { type: "checkbox", id: "journalKeep" });
    const closeupFields = el("div", { className: "journal-fields" },
      el("div", { className: "field" }, el("label", { htmlFor: "journalPlace" }, "Placement"), place),
      el("div", { className: "field" }, captionLabel, caption),
      el("label", { className: "journal-check" }, keep, " Keep this bright where the cover's sky fades"));
    const drop = el("button", { className: "plain quiet-button", type: "button" }, "Remove this spot");
    const spotFields = el("div", { className: "journal-fields" }, el("p", { className: "note" }, "A keep-bright spot: put it over a planet, star, or figure in the sky that should stay clear on the cover. It isn't printed as a close-up."), drop);
    const addSpot = el("button", { className: "plain quiet-button", type: "button" }, "Add a keep-bright spot");
    const nameFields = names.map((value, i) => {
      const input = el("input", { type: "text", id: `journalName${i}`, maxLength: NAME_CHARS, value, autocomplete: "off" });
      input.addEventListener("input", () => { names[i] = input.value; stale(); draw(); });
      return el("div", { className: "field" }, el("label", { htmlFor: input.id }, p.pair ? `${i ? "Second" : "First"} person’s name, on the cover` : "Name on the cover"), input);
    });
    const fade = el("input", { type: "range", id: "journalFade", min: 5, max: 60, step: 1, value: plan.fade });
    const fadeLabel = el("label", { htmlFor: "journalFade" });
    const problemLine = el("p", { className: "warn", role: "status" });
    const pagePreview = el("figure", {}), coverPreview = el("figure", {});
    const save = el("button", { className: "plain quiet-button", type: "button" }, "Save the close-ups");
    const cover = el("button", { className: "plain quiet-button", type: "button" }, "Show the cover");
    const book = el("button", { className: "plain quiet-button", type: "button" }, "Download the 100-page file");
    // Only for a paid order, and only once its cover, as it stands, is on the screen.
    const send = el("button", { className: "buy metal-button wide", type: "button" });
    const sendNote = el("p", { className: "note" });
    let coverShown = false, busy = false;

    const touched = () => { state.saved = false; stale(); };
    const stale = () => { coverShown = false; if (coverPreview.firstChild) coverPreview.classList.add("old"); };
    const clamp = (c) => {
      c.r = Math.min(LARGEST, Math.max(plan.keeps.includes(c) ? 0.01 : SMALLEST, c.r));
      c.x = Math.min(1 - c.r, Math.max(c.r, c.x)); c.y = Math.min(0.75 - c.r, Math.max(c.r, c.y));
      if (c.r < 0.02) c.r = 0.02;
    };

    function trouble() {
      const seen = new Set();
      for (const [i, c] of plan.closeups.entries()) {
        const key = `${c.side}:${c.label}`;
        if (seen.has(key)) return `${c.label} is used twice.`;
        seen.add(key);
        if (!c.caption.trim()) return `Close-up ${i + 1} needs a caption.`;
      }
      return "";
    }

    function rings() {
      board.querySelectorAll("button").forEach((b) => b.remove());
      tabs.replaceChildren();
      all().forEach((c, i) => {
        const spot = i >= 6, label = spot ? `Keep-bright spot ${i - 5}` : `Close-up ${i + 1}`;
        const ring = el("button", { type: "button", className: spot ? "ring spot" : "ring" }, el("b", {}, spot ? "✦" : String(i + 1)));
        ring.addEventListener("pointerdown", (e) => {
          select(i); ring.setPointerCapture(e.pointerId);
          const scale = 1 / board.clientWidth, dx = e.clientX * scale - c.x, dy = e.clientY * scale - c.y;
          ring.onpointermove = (m) => { c.x = m.clientX * scale - dx; c.y = m.clientY * scale - dy; touched(); draw(); };
        });
        for (const end of ["pointerup", "pointercancel"]) ring.addEventListener(end, () => { ring.onpointermove = null; });
        ring.addEventListener("focus", () => select(i));
        ring.addEventListener("keydown", (e) => {
          const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (!by) return;
          e.preventDefault(); c.x += by[0] * 0.004; c.y += by[1] * 0.004; touched(); draw();
        });
        const tab = el("button", { type: "button", className: "plain" }, spot ? "✦" : String(i + 1));
        for (const b of [ring, tab]) b.setAttribute("aria-label", label);
        tab.addEventListener("click", () => select(i));
        board.append(ring); tabs.append(tab);
      });
    }

    function select(i) {
      if (at === i && size.dataset.ready) return;
      at = i; size.dataset.ready = "1";
      const c = all()[at];
      closeupFields.hidden = at >= 6; spotFields.hidden = at < 6;
      size.min = at >= 6 ? 0.02 : SMALLEST; size.value = c.r;
      if (at < 6) { place.value = `${c.side}:${c.label}`; caption.value = c.caption; keep.checked = c.keep; }
      draw();
    }

    let queued = false;
    function draw() {
      const rows = [...board.querySelectorAll(".ring")];
      all().forEach((c, i) => {
        clamp(c);
        rows[i].style.cssText = `left:${c.x * 100}%;top:${(c.y / 0.75) * 100}%;width:${c.r * 200}%`;
        rows[i].classList.toggle("on", i === at);
        tabs.children[i].setAttribute("aria-pressed", String(i === at));
      });
      const c = all()[at];
      if (at < 6) captionLabel.textContent = `Caption (${CAPTION_CHARS - c.caption.length} letters left)`;
      fadeLabel.textContent = `How far the painting's sky fades on the cover: ${plan.fade} mm`;
      const wrong = trouble();
      problemLine.textContent = wrong;
      save.disabled = Boolean(wrong) || state.saved;
      save.textContent = state.saved ? "Close-ups saved" : "Save the close-ups";
      const named = readyNames(names);
      book.disabled = busy || Boolean(wrong) || !named; cover.disabled = busy;
      send.hidden = sendNote.hidden = !order;
      if (order && !busy) {
        const who = coverName(names), copies = order.quantity === 1 ? "" : ` (${order.quantity} copies)`;
        send.textContent = `Send ${who || "this"}${who ? "’s" : ""} journal to the printer${copies}`;
        send.disabled = Boolean(wrong) || !named || !state.saved || !coverShown;
        const ordered = order.names?.join(" & ");
        sendNote.textContent = !named ? "A name needs letters, without symbols or emoji."
          : !state.saved ? "Place the six close-ups and save them before you send it."
          : `${coverShown ? "Check the cover and the close-ups first. Once it's sent, it can't be changed here." : "Press “Show the cover” to see it as it stands before you send it."}` +
            (ordered && ordered !== who ? ` The customer typed “${ordered}”.` : "");
      }
      if (queued) return;
      queued = true;
      requestAnimationFrame(async () => {
        queued = false;
        const page = await closeupsCanvas(small, plan, names, p.pair, 90);
        page.setAttribute("role", "img");
        page.setAttribute("aria-label", `The close-ups page: ${plan.closeups.map((x) => closeupTitle(x, names, p.pair)).join(", ")}`);
        pagePreview.replaceChildren(page, el("figcaption", {}, "The close-ups page, as you go"));
      });
    }

    place.addEventListener("change", () => {
      const c = plan.closeups[at], picked = p.journalChoices.find((x) => `${x.side}:${x.label}` === place.value);
      const was = p.journalChoices.find((x) => x.side === c.side && x.label === c.label);
      // A caption Morgan wrote stays; the one it started with changes with the placement.
      if (!c.caption.trim() || c.caption === was?.caption) c.caption = caption.value = picked.caption;
      c.side = picked.side; c.label = picked.label; touched(); draw();
    });
    caption.addEventListener("input", () => { plan.closeups[at].caption = caption.value; touched(); draw(); });
    size.addEventListener("input", () => { all()[at].r = Number(size.value); touched(); draw(); });
    keep.addEventListener("change", () => { plan.closeups[at].keep = keep.checked; touched(); draw(); });
    fade.addEventListener("input", () => { plan.fade = Number(fade.value); touched(); draw(); });
    addSpot.addEventListener("click", () => {
      if (plan.keeps.length >= 12) return complain("That's the most keep-bright spots a cover can have.");
      plan.keeps.push({ x: 0.5, y: 0.1, r: SPOT }); touched(); rings(); select(all().length - 1);
    });
    drop.addEventListener("click", () => { plan.keeps.splice(at - 6, 1); touched(); rings(); delete size.dataset.ready; select(0); });

    async function keepPlan() {
      const res = await api(`/studio/journal?poster=${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(plan) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "the order service refused");
      Object.assign(p, body.poster); state.saved = true; draw();
    }
    save.addEventListener("click", async () => {
      save.disabled = true;
      try { await keepPlan(); tell("Close-ups saved."); } catch (e) { if (e.message !== "unauthorized") complain(`The close-ups didn't save: ${e.message}`); draw(); }
    });

    useOrder = () => {
      if (order?.names?.length === names.length) order.names.forEach((n, i) => { names[i] = n; $name(i).value = n; });
      stale(); draw();
      if (order) { showIt().then(() => coverPreview.scrollIntoView({ block: "nearest" })); }
    };
    const $name = (i) => nameFields[i].querySelector("input");

    // Drawing holds the page for a second or two, so the words go up first.
    const shown = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    async function showCover() {
      const shows = JSON.stringify([plan, names]);
      const full = await coverCanvas(art, plan, names);
      const view = el("img", { alt: `The cover: the painting below, ${coverName(names) || "no name yet"} above`, src: URL.createObjectURL(await canvasBlob(full, "image/jpeg", 0.9)) });
      const old = coverPreview.querySelector("img"); if (old) URL.revokeObjectURL(old.src);
      coverPreview.classList.remove("old");
      coverPreview.replaceChildren(view, el("figcaption", {}, "The cover, with the trimmed edge"));
      // Something may have changed while it was being drawn.
      if (shows === JSON.stringify([plan, names])) coverShown = true; else stale();
    }
    async function showIt() {
      cover.disabled = true; cover.textContent = "Drawing the cover…"; await shown();
      try { await showCover(); } catch (e) { complain(`The cover didn't draw: ${e.message}`); }
      cover.textContent = "Show the cover"; draw();
    }
    cover.addEventListener("click", showIt);

    // The book is made from exactly what the cover on screen was drawn from.
    send.addEventListener("click", async () => {
      const making = order;
      if (!making || !coverShown || !state.saved || busy) return;
      busy = true; send.disabled = true; draw();
      const lock = [...card.querySelectorAll("input, select, button")].filter((x) => !x.disabled);
      lock.forEach((x) => { x.disabled = true; });
      let done = null;
      try {
        const file = await journalPdf(art, plan, names, p.pair, (m) => { send.textContent = m; });
        send.textContent = "Sending it to the printer…";
        const res = await api(`/studio/journal-order?poster=${p.id}&session=${encodeURIComponent(making.session)}`, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: file });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "the order service refused");
        done = body.journalsWaiting;
      } catch (e) { if (e.message !== "unauthorized") complain(`The journal wasn't sent: ${e.message}`); }
      busy = false;
      lock.forEach((x) => { x.disabled = false; });
      if (done) { tell("The journal is on its way to the printer, and the customer has been emailed."); finished(done, making); }
      draw();
    });
    book.addEventListener("click", async () => {
      book.disabled = true; busy = true;
      try {
        if (!state.saved) await keepPlan();
        const file = await journalPdf(art, plan, names, p.pair, async (m) => { book.textContent = m; });
        const link = el("a", { href: URL.createObjectURL(file), download: `Chart Journal, ${coverName(names)}.pdf` });
        link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        await showCover();
        tell("The 100-page file is in your downloads. Nothing was sent to the printer.");
      } catch (e) { if (e.message !== "unauthorized") complain(`The journal wasn't made: ${e.message}`); }
      busy = false; book.textContent = "Download the 100-page file"; draw();
    });

    card.append(
      el("p", { className: "note" }, "Drag each circle onto a figure, set its size, then check its placement and caption."),
      el("div", { className: "journal-grid" },
        el("div", {}, board, tabs, closeupFields, spotFields,
          el("div", { className: "field" }, el("label", { htmlFor: "journalSize" }, "Circle size"), size)),
        pagePreview),
      problemLine, save, el("hr", { className: "divider" }),
      ...nameFields, el("p", { className: "note" }, "A paid journal brings its own name. Change it here only to fix a mistake, or to try one out."),
      el("div", { className: "field" }, fadeLabel, fade), addSpot, cover, coverPreview, sendNote, send, book);
    rings(); select(0);
  }
}
