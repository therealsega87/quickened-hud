/**
 * Appearance: theme, accent color, size, background opacity and where item descriptions open.
 * One client setting holds them all; the Appearance window edits it with a live preview on the bar.
 */
import { MODULE_ID } from "./settings.mjs";
import { esc, t } from "./helpers.mjs";

const DEFAULT_ACCENT = "#ee9b3a";

const DEFAULTS = Object.freeze({
  theme: "auto",            // auto (follow Foundry), dark, light
  accentMode: "auto",       // auto (Carolingian UI's color when active, else the default), custom
  accent: DEFAULT_ACCENT,
  scale: 100,               // percent
  opacity: 90,              // percent, backgrounds only
  descriptions: "item"      // item (next to it), left, right (top corners)
});

const LIMITS = { scale: [75, 140, 5], opacity: [40, 100, 5] };

/** Values being tried in the open Appearance window, not saved yet. */
let preview = null;

/** The appearance to draw with now: the preview, else the saved values. */
export function getAppearance() {
  return { ...DEFAULTS, ...(preview ?? game.settings.get(MODULE_ID, "appearance")) };
}

/** The accent as a CSS color. Carolingian UI themes Foundry through --color-warm-2. */
export function accentColor({ accentMode, accent }) {
  if ( accentMode === "custom" ) return accent;
  return game.modules.get("crlngn-ui")?.active ? "var(--color-warm-2)" : DEFAULT_ACCENT;
}

/** Is the light theme in use? "auto" follows Foundry's interface color scheme. */
export function isLightTheme({ theme }) {
  if ( theme !== "auto" ) return theme === "light";
  const scheme = game.settings.get("core", "uiConfig")?.colorScheme?.interface
    || (document.body.classList.contains("theme-light") ? "light" : "dark");
  return scheme === "light";
}

/** Class that pins an item description to a corner of the screen, or "" to leave it next to the item. */
export function descriptionClass() {
  const { descriptions } = getAppearance();
  return (descriptions === "item") ? "" : `qhud-corner qhud-corner-${descriptions}`;
}

/** Tell the stylesheet where the free top corners are, clear of Foundry's own interface. */
export function placeCorners() {
  const rect = id => document.getElementById(id)?.getBoundingClientRect();
  const sidebar = rect("sidebar");
  // The scene list grows downwards: with more than one row shown, sit beside it instead of below
  // (a collapsed list keeps its scenes in the page, only invisible)
  const scenes = [...document.querySelectorAll("#scene-navigation li.scene")]
    .filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map(e => e.getBoundingClientRect());
  const rows = new Set(scenes.map(r => Math.round(r.top))).size;
  const beside = rows > 1 ? scenes.map(r => r.right) : [rect("scene-controls")?.right ?? 0];
  const style = document.body.style;
  style.setProperty("--qhud-corner-left", `${Math.round(Math.max(...beside) + 12)}px`);
  style.setProperty("--qhud-corner-right", `${Math.round(window.innerWidth - (sidebar?.left ?? window.innerWidth) + 12)}px`);
}

/**
 * Register the appearance setting and its window.
 * @param {Function} onChange  Redraws the bar.
 */
export function registerAppearance(onChange) {
  game.settings.register(MODULE_ID, "appearance", {
    scope: "client", config: false, type: Object, default: { ...DEFAULTS }, onChange
  });
  // Up to 0.1.9 the accent color was a setting of its own: read once by migrateAppearance
  game.settings.register(MODULE_ID, "accent", { scope: "client", config: false, type: String, default: DEFAULT_ACCENT });
  AppearanceConfig.redraw = onChange;
  game.settings.registerMenu(MODULE_ID, "appearanceMenu", {
    name: "QHUD.Appearance.Title",
    label: "QHUD.Appearance.Open",
    hint: "QHUD.Appearance.Hint",
    icon: "fa-solid fa-palette",
    type: AppearanceConfig,
    restricted: false
  });
}

/** Carry over an accent color chosen in 0.1.x. */
export async function migrateAppearance() {
  const old = String(game.settings.get(MODULE_ID, "accent"));
  if ( old.toLowerCase() === DEFAULT_ACCENT ) return;
  await game.settings.set(MODULE_ID, "appearance", { ...getAppearance(), accentMode: "custom", accent: old });
  await game.settings.set(MODULE_ID, "accent", DEFAULT_ACCENT);
}

/* -------------------------------------------- */

class AppearanceConfig extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "quickened-hud-appearance",
    tag: "form",
    window: { title: "QHUD.Appearance.Title", icon: "fa-solid fa-palette", contentClasses: ["standard-form"] },
    // Beside the scene controls, so the bar under preview stays in view
    position: { width: 460, left: 110, top: 50 },
    form: { handler: AppearanceConfig.#save, closeOnSubmit: true },
    actions: { reset: AppearanceConfig.#reset }
  };

  /** Set by registerAppearance. */
  static redraw = null;

  async _renderHTML() {
    const a = getAppearance();
    const L = key => esc(t(`QHUD.Appearance.${key}`));
    const group = (label, field, hint="") => `<div class="form-group"><label>${L(label)}</label>
      <div class="form-fields">${field}</div>${hint ? `<p class="hint">${L(hint)}</p>` : ""}</div>`;
    const select = (name, choices) => `<select name="${name}">${choices.map(([value, label]) =>
      `<option value="${value}" ${a[name] === value ? "selected" : ""}>${L(label)}</option>`).join("")}</select>`;
    const range = name => {
      const [min, max, step] = LIMITS[name];
      return `<range-picker name="${name}" min="${min}" max="${max}" step="${step}" value="${a[name]}"></range-picker>`;
    };
    return `
      <p class="hint">${L("Preview")}</p>
      ${group("Theme", select("theme", [["auto", "ThemeAuto"], ["dark", "ThemeDark"], ["light", "ThemeLight"]]))}
      ${group("AccentMode", select("accentMode", [["auto", "AccentAuto"], ["custom", "AccentCustom"]]), "AccentHint")}
      ${group("Accent", `<color-picker name="accent" value="${esc(a.accent)}"></color-picker>`)}
      ${group("Scale", range("scale"))}
      ${group("Opacity", range("opacity"))}
      ${group("Descriptions", select("descriptions", [["item", "DescItem"], ["left", "DescLeft"], ["right", "DescRight"]]), "DescHint")}
      <footer class="form-footer">
        <button type="button" data-action="reset"><i class="fa-solid fa-arrow-rotate-left"></i> ${L("Reset")}</button>
        <button type="submit"><i class="fa-solid fa-floppy-disk"></i> ${L("Save")}</button>
      </footer>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    this.#syncAccent();
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    for ( const type of ["input", "change"] ) this.element.addEventListener(type, () => this.#preview());
  }

  _onClose(options) {
    super._onClose(options);
    preview = null;
    AppearanceConfig.redraw?.();
  }

  /** The form's values, limited to what the bar can draw. */
  #values() {
    const data = new foundry.applications.ux.FormDataExtended(this.element).object;
    const out = { ...DEFAULTS };
    for ( const key of Object.keys(DEFAULTS) ) if ( data[key] ) out[key] = data[key];
    for ( const [key, [min, max]] of Object.entries(LIMITS) ) out[key] = Math.clamp(Number(out[key]) || DEFAULTS[key], min, max);
    if ( !/^#[0-9a-f]{6}$/i.test(out.accent) ) out.accent = DEFAULT_ACCENT;
    return out;
  }

  #preview() {
    preview = this.#values();
    this.#syncAccent();
    AppearanceConfig.redraw?.();
  }

  /** The color only matters when it is the custom one. */
  #syncAccent() {
    const mode = this.element.querySelector("[name=accentMode]")?.value;
    const picker = this.element.querySelector("color-picker");
    picker?.closest(".form-group").classList.toggle("hidden", mode !== "custom");
  }

  static async #save() {
    await game.settings.set(MODULE_ID, "appearance", this.#values());
  }

  static async #reset() {
    preview = { ...DEFAULTS };
    await this.render();
    AppearanceConfig.redraw?.();
  }
}
