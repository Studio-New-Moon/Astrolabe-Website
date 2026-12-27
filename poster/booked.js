// Whether the poster shop can take another order. Posters are made one at a
// time, so the order service takes only so many at once (OPEN_ORDER_LIMIT in
// Server/gelato-broker/src/posters.js in the app repo).

import { BROKER } from "/account/src/posters.js";

/** False when there's no answer: checkout asks again before anyone pays. */
export async function isFullyBooked() {
  try {
    const res = await fetch(`${BROKER}/poster/availability`, { signal: AbortSignal.timeout(4000) });
    return res.ok && (await res.json()).fullyBooked === true;
  } catch {
    return false;
  }
}

/** Hides the order form and shows the "Fully Booked" notice at the top of the page. */
export function showFullyBooked(form) {
  const notice = document.getElementById("booked");
  form.hidden = true;
  notice.hidden = false;
  return notice;
}
