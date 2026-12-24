export const esc = foundry.utils.escapeHTML;

export const t = key => game.i18n.localize(key);

export function keyHints(keys) {
  return keys.map(k => `<span>${esc(t(k))}</span>`).join("");
}

export function flyoutHeader(title) {
  return `<header class="qhud-fly-head"><span>${title}</span>
    <i class="fa-solid fa-lock qhud-lock-icon"></i>
    <small class="qhud-hint-open">${t("QHUD.LockHint")}</small>
    <small class="qhud-hint-pinned">${t("QHUD.CloseHint")}</small></header>`;
}

/** Nothing left to use: no uses, or marked unavailable by the adapter. */
export const isEmpty = entry => (!!entry.uses && (entry.uses.value <= 0)) || !!entry.unavailable;

export function countParts(entry) {
  // A stack of single-use items (potions, rations) counts its copies, not "1/1"
  const isStack = entry.quantity && (entry.uses?.max === 1);
  return {
    uses: entry.uses && !isStack ? `${entry.uses.value}/${entry.uses.max}` : "",
    quantity: entry.quantity ? String(entry.quantity) : ""
  };
}

export function rowCount(entry) {
  const { uses, quantity } = countParts(entry);
  const text = [uses, quantity && `×${quantity}`].filter(Boolean).join(" ");
  return text ? `<span class="qhud-count">${text}</span>` : "";
}

const PLACING = "qhud-placing";
let placements = 0;

export const isPlacing = () => document.body.classList.contains(PLACING);

function setPlacing(on, onChange) {
  if ( on === isPlacing() ) return;
  document.body.classList.toggle(PLACING, on);
  onChange?.();
}

/**
 * Hide the bar while something is placed on the canvas.
 * @param {(done: Function) => Promise} fn  Can call done() to bring the bar back before it settles.
 * @param {Function} [onChange]             Called when the bar is hidden or comes back.
 */
export async function whilePlacing(fn, onChange) {
  let isOpen = true;
  placements++;
  setPlacing(true, onChange);
  const done = () => {
    if ( !isOpen ) return;
    isOpen = false;
    placements = Math.max(0, placements - 1);
    if ( !placements ) setPlacing(false, onChange);
  };
  try { return await fn(done); }
  finally { done(); }
}

/** A placement interrupted by a scene change may never settle. */
export function cancelPlacing(onChange) {
  placements = 0;
  setPlacing(false, onChange);
}

/** An element removed by a redraw gets no pointerleave, so its tooltip would stay on screen. */
export function dropOrphanTooltip() {
  if ( game.tooltip.element && !game.tooltip.element.isConnected ) game.tooltip.deactivate();
}

const REPORT_EVERY_MS = 10000;
let lastReport = -Infinity;

export function reportError(where, err) {
  console.error(`Quickened HUD | ${where}`, err);
  if ( Date.now() - lastReport < REPORT_EVERY_MS ) return;
  lastReport = Date.now();
  ui.notifications.error("QHUD.Error", { localize: true, console: false });
}

export function loadStyles(href) {
  if ( document.querySelector(`link[data-qhud-styles="${href}"]`) ) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.qhudStyles = href;
  document.head.append(link);
}

/** Keys already translated are kept, so a translation module wins over the English shipped with an adapter. */
export async function loadLanguage(url) {
  try {
    const response = await fetch(url);
    if ( !response.ok ) throw new Error(`HTTP ${response.status}`);
    foundry.utils.mergeObject(game.i18n.translations, await response.json(), { overwrite: false });
  } catch ( err ) {
    console.warn(`Quickened HUD | Could not load ${url}`, err);
  }
}
