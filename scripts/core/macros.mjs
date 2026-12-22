/**
 * Foundry's hotbar inside the bar.
 *
 * The hotbar is only hidden with CSS and keeps working: clicks here are passed on to its own buttons,
 * so running macros, pages, lock and mute behave as Foundry does, and the 1-0 keys never stop working.
 * It comes back whenever the bar is not on screen.
 */
import { getSetting } from "./settings.mjs";
import { esc, flyoutHeader, t } from "./helpers.mjs";

/** Where the macros are: "inside" the bar, behind a "button" on it, or in Foundry's own hotbar ("foundry"). */
export const macroMode = () => ui.hotbar?.element ? getSetting("hotbar") : "foundry";

/** Hide Foundry's hotbar while the bar stands in for it. */
export function syncHotbar(barVisible) {
  document.body.classList.toggle("qhud-hide-hotbar", barVisible && (macroMode() !== "foundry"));
}

/** Click one of the hotbar's own elements. */
export function clickHotbar(selector) {
  ui.hotbar?.element?.querySelector(selector)?.click();
}

/** The macro row under the bar's columns: volume and menu, ten slots, page and lock. */
export function renderMacroRow() {
  const hotbar = ui.hotbar;
  const slots = (hotbar.slots ?? []).map(s => {
    const number = `<span class="qhud-macro-key">${s.key}</span>`;
    if ( !s.macro ) return `<button type="button" class="qhud-macro" data-hotbar=".slot[data-slot='${s.slot}']"
      data-macro-slot="${s.slot}" data-slot="${s.slot}" aria-label="${esc(t("HOTBAR.Empty"))}">${number}</button>`;
    return `<button type="button" class="qhud-macro full" draggable="true" data-hotbar=".slot[data-slot='${s.slot}']"
      data-macro-slot="${s.slot}" data-slot="${s.slot}" data-tooltip-text="${esc(s.macro.name)}" aria-label="${esc(s.macro.name)}">
      <img src="${esc(s.macro.img)}" alt="" draggable="false">${number}</button>`;
  }).join("");
  const control = (selector, icon, label) => `<button type="button" class="qhud-macro-control" data-hotbar="${selector}"
    data-tooltip="${label}" aria-label="${esc(t(label))}"><i class="fa-solid ${icon}"></i></button>`;
  const muted = game.audio?.globalMute;
  const locked = hotbar.locked;
  return `<div class="qhud-macros">
    ${control("[data-action='mute']", muted ? "fa-volume-xmark" : "fa-volume", muted ? "HOTBAR.ACTIONS.Unmute" : "HOTBAR.ACTIONS.Mute")}
    ${control("[data-action='menu']", "fa-bars", "HOTBAR.ACTIONS.Menu")}
    <div class="qhud-macro-slots">${slots}</div>
    ${control("[data-action='page'][data-direction='-1']", "fa-caret-left", "HOTBAR.ACTIONS.PagePrev")}
    <span class="qhud-macro-page">${hotbar.page}</span>
    ${control("[data-action='page'][data-direction='1']", "fa-caret-right", "HOTBAR.ACTIONS.PageNext")}
    ${control("[data-action='lock']", locked ? "fa-lock" : "fa-lock-open", locked ? "HOTBAR.ACTIONS.Unlock" : "HOTBAR.ACTIONS.Lock")}
  </div>`;
}

/** The Macros button's flyout: the current page as a list, with arrows to change page. */
export function buildMacroFlyout() {
  const slots = ui.hotbar?.slots ?? [];
  // Filled slots, plus the first empty one as a drop target
  const firstEmpty = slots.find(s => !s.macro);
  const rows = slots.filter(s => s.macro || (s === firstEmpty)).map(s => {
    if ( !s.macro ) return `<div class="qhud-row empty" data-macro-slot="${s.slot}"><span class="qhud-row-main"><span class="qhud-key">${s.key}</span>
      <span class="qhud-row-name">${t("QHUD.MacroDrop")}</span></span></div>`;
    return `<div class="qhud-row qhud-macro-row" data-macro-slot="${s.slot}" data-slot="${s.slot}">
      <button type="button" class="qhud-row-main" data-action="macro" data-hotbar=".slot[data-slot='${s.slot}']">
      <span class="qhud-key">${s.key}</span><img src="${esc(s.macro.img)}" alt="">
      <span class="qhud-row-name">${esc(s.macro.name)}</span></button></div>`;
  }).join("");
  const arrow = (direction, icon) => `<button type="button" data-action="macro-page" data-direction="${direction}"
    aria-label="${esc(t(direction > 0 ? "HOTBAR.ACTIONS.PageNext" : "HOTBAR.ACTIONS.PagePrev"))}"><i class="fa-solid ${icon}"></i></button>`;
  const pager = `<span class="qhud-pager">${arrow(-1, "fa-caret-left")}
    ${game.i18n.format("QHUD.MacroPage", { page: ui.hotbar?.page ?? 1 })}${arrow(1, "fa-caret-right")}</span>`;
  return `${flyoutHeader(`${t("QHUD.Macros")} ${pager}`)}<div class="qhud-list qhud-scroll">${rows}</div>
    <p class="qhud-note">${t("QHUD.MacroHint")}</p>`;
}

/**
 * Right-click menu (edit, remove, delete) and drag and drop on the macros of an element, as on Foundry's hotbar.
 * @param {HTMLElement} root  The bar or its flyout.
 */
export function activateMacros(root) {
  const options = ui.hotbar?._getContextMenuOptions?.() ?? [];
  Hooks.callAll("getMacroContextOptions", ui.hotbar, options);
  new foundry.applications.ux.ContextMenu.implementation(root, ".qhud-macro.full, .qhud-macro-row", options, { fixed: true, jQuery: false });

  root.addEventListener("dragstart", event => {
    const slot = event.target.closest?.(".qhud-macro.full")?.dataset.macroSlot;
    const macro = slot && game.macros.get(game.user.hotbar[slot]);
    if ( !macro ) return;
    if ( ui.hotbar.locked ) {
      ui.notifications.warn("HOTBAR.IsLocked", { localize: true });
      return event.preventDefault();
    }
    event.dataTransfer.setData("text/plain", JSON.stringify({ ...macro.toDragData(), slot }));
  });
  root.addEventListener("dragover", event => {
    if ( event.target.closest("[data-macro-slot]") ) event.preventDefault();
  });
  root.addEventListener("drop", event => {
    const slot = event.target.closest("[data-macro-slot]")?.dataset.macroSlot;
    if ( slot ) dropOnSlot(event, slot);
  });
}

/** Assign what was dropped to a slot: macros move, other documents get a macro that uses or opens them. */
async function dropOnSlot(event, slot) {
  event.preventDefault();
  if ( ui.hotbar.locked ) return ui.notifications.warn("HOTBAR.IsLocked", { localize: true });
  const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  if ( data.slot === slot ) return;
  // Game systems and modules make their own macros here (dnd5e: items and spells)
  if ( Hooks.call("hotbarDrop", ui.hotbar, data, slot) === false ) return;
  const cls = foundry.utils.getDocumentClass(data.type);
  const doc = await cls?.fromDropData(data);
  if ( !doc ) return;
  let macro;
  if ( data.type === "Macro" ) macro = game.macros.has(doc.id) ? doc : await cls.create(doc.toObject());
  else if ( data.type === "RollTable" ) macro = await ui.hotbar._createRollTableRollMacro(doc);
  else macro = await ui.hotbar._createDocumentSheetToggle(doc);
  if ( macro ) await game.user.assignHotbarMacro(macro, slot, { fromSlot: data.slot });
}
