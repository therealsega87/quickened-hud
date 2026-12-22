/**
 * Small helpers shared by the core and handed to system adapters through their context.
 */

export const esc = foundry.utils.escapeHTML ?? (s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`));

export const t = key => game.i18n.localize(key);

/**
 * One line of mouse and key hints, from localization keys.
 * @param {string[]} keys  Full localization keys.
 * @returns {string} HTML
 */
export function keyHints(keys) {
  return keys.map(k => `<span>${esc(t(k))}</span>`).join("");
}

/**
 * The header every flyout starts with: title, lock icon, open and pinned hints.
 * @param {string} title  HTML, already escaped.
 * @returns {string} HTML
 */
export function flyoutHeader(title) {
  return `<header class="qhud-fly-head"><span>${title}</span>
    <i class="fa-solid fa-lock qhud-lock-icon"></i>
    <small class="qhud-hint-open">${t("QHUD.LockHint")}</small>
    <small class="qhud-hint-pinned">${t("QHUD.CloseHint")}</small></header>`;
}

/**
 * Hide the bar while something is placed on the canvas (an area, a teleport destination), then bring it back.
 * @param {Function} fn  Async work during which the bar is hidden.
 */
export async function whilePlacing(fn) {
  document.body.classList.add("qhud-placing");
  try { return await fn(); }
  finally { document.body.classList.remove("qhud-placing"); }
}

/**
 * Close Foundry's tooltip when the element it belongs to was removed by a redraw.
 * Without its element it gets no pointerleave, so it would stay on screen.
 */
export function dropOrphanTooltip() {
  if ( game.tooltip?.element && !game.tooltip.element.isConnected ) game.tooltip.deactivate();
}

/**
 * Add a stylesheet to the page, once.
 * @param {string} href
 */
export function loadStyles(href) {
  if ( document.querySelector(`link[data-qhud-styles="${href}"]`) ) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.qhudStyles = href;
  document.head.append(link);
}

/**
 * Merge a language file into Foundry's translations. Keys already translated are kept,
 * so a translation module loaded by Foundry wins over the English text shipped with an adapter.
 * @param {string} url
 */
export async function loadLanguage(url) {
  try {
    const strings = await (await fetch(url)).json();
    foundry.utils.mergeObject(game.i18n.translations, strings, { overwrite: false });
  } catch ( err ) {
    console.warn(`Quickened HUD | Could not load ${url}`, err);
  }
}
