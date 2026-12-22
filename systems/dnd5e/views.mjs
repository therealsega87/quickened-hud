/**
 * dnd5e buttons and flyouts: the Spells button with its slot dots, the spells flyout with upcasting,
 * and the basic actions flyout. Each function returns HTML built with the core's helpers (h).
 */
import {
  BASIC_ACTIONS, getCheckRows, getDeathSaves, getFeatureGroups, getItemGroups, getRestInfo, getRituals, getSlotSummary, getSpellColumns
} from "./data.mjs";

/**
 * The Spells button: book icon and one row of dots per slot level, or the slots left at each level
 * when there are more than three.
 * @param {Actor} actor
 * @param {object} h  Core helpers.
 */
export function renderSpellsButton(actor, h) {
  const levels = getSlotSummary(actor);
  if ( levels.length > 3 ) {
    const cells = levels.map(r => {
      const left = r.pips.filter(p => p.full).length;
      return `<span class="${left ? "" : "none"}"><b>${r.level}</b>${left}</span>`;
    }).join("");
    return `<button type="button" class="qhud-slot qhud-spells" data-flyout="spells" aria-label="${h.t("QHUD.Spells")}">
      <i class="fa-solid fa-book-sparkles"></i><div class="qhud-slot-grid">${cells}</div>
    </button>`;
  }
  const rows = levels.map(r => `<div class="qhud-dotrow"><b>${r.level}</b>${
    r.pips.map(p => `<i class="${p.full ? "full" : ""} ${p.pact ? "pact" : ""}"></i>`).join("")}</div>`).join("");
  return `<button type="button" class="qhud-slot qhud-spells" data-flyout="spells" aria-label="${h.t("QHUD.Spells")}">
    <i class="fa-solid fa-book-sparkles"></i><div class="qhud-dots">${rows}</div>
  </button>`;
}

/**
 * The spells flyout: one column per level, with a button for each higher slot level a spell can use.
 * On the exploration bar a first column casts rituals without a slot.
 * @param {Actor} actor
 * @param {object} h  Core helpers.
 */
export function buildSpellsFlyout(actor, h) {
  const columns = getSpellColumns(actor);
  const rituals = h.exploring ? getRituals(actor) : [];
  if ( !columns.length && !rituals.length ) return null;
  const tag = (on, key, cls) => on ? `<span class="qhud-tag ${cls}">${h.t(`QHUD.Tag.${key}`)}</span>` : "";
  const cols = columns.map(col => {
    const pips = col.slots.flatMap(s => s.pips.map(full => `<i class="${full ? "full" : ""} ${s.pact ? "pact" : ""}"></i>`)).join("");
    const count = col.max ? `<span class="qhud-count">${col.value}/${col.max}${col.higher ? ` <em>+${col.higher}</em>` : ""}</span>` : "";
    const rows = col.spells.map(s => {
      const upcast = s.upcast.map(u => `<button type="button" class="qhud-up ${u.pact ? "pact" : ""}" data-action="use"
        data-item-id="${s.itemId}" data-slot="${u.key}" data-tooltip="${h.esc(game.i18n.format("QHUD.CastAt", { level: u.level }))}">${u.level}</button>`).join("");
      return `<div class="qhud-row ${s.available ? "" : "dim"} ${h.slotClass(s)}">
        <button type="button" class="qhud-row-main" data-action="use" data-item-id="${s.itemId}" ${h.tooltip(s, "LEFT")}>
          <img src="${h.esc(s.img)}" alt=""><span class="qhud-row-name">${h.esc(s.name)}</span>
          ${tag(s.tags.bonus, "Bonus", "bonus")}${tag(s.tags.reaction, "Reaction", "reaction")}
          ${tag(s.tags.concentration, "Concentration", "")}${tag(s.tags.ritual, "Ritual", "")}
        </button>
        <span class="qhud-ups">${upcast}</span>
      </div>`;
    }).join("");
    return `<section class="qhud-lvl">
      <div class="qhud-lvl-head"><span>${h.esc(col.label)}</span><span class="qhud-pips">${pips}</span>${count}</div>
      <div>${rows}</div>
    </section>`;
  }).join("");
  const ritualCol = rituals.length ? `<section class="qhud-lvl">
      <div class="qhud-lvl-head" data-tooltip="QHUD.RitualsHint"><span>${h.t("QHUD.Rituals")}</span><span class="qhud-count qhud-end-note">${
        h.t("QHUD.NoSlot")}</span></div>
      <div>${rituals.map(e => entryRow(e, h, ` data-ritual="1"`)).join("")}</div>
    </section>` : "";
  return `${h.header(h.t("QHUD.Spells"))}<div class="qhud-lvls qhud-scroll">${ritualCol}${cols}</div>`;
}

/** One usable row: icon, name, uses or quantity. */
function entryRow(entry, h, attributes="") {
  // A single-use item in several copies (rations, potions) counts by its copies
  const single = entry.quantity && (entry.uses?.max === 1);
  const count = [
    entry.uses && !single ? `${entry.uses.value}/${entry.uses.max}` : "", entry.quantity ? `×${entry.quantity}` : ""
  ].filter(Boolean).join(" ");
  const dim = (entry.uses && (entry.uses.value <= 0)) || (entry.unavailable && !attributes);
  return `<div class="qhud-row ${dim ? "dim" : ""} ${h.slotClass(entry)}">
    <button type="button" class="qhud-row-main" data-action="use" data-item-id="${entry.itemId}"${attributes} ${h.tooltip(entry, "LEFT")}>
      <img src="${h.esc(entry.img)}" alt=""><span class="qhud-row-name">${h.esc(entry.name)}</span>
      ${count ? `<span class="qhud-count">${count}</span>` : ""}
    </button></div>`;
}

/** A flyout with one column per group of entries, or null when there is none. */
function groupsFlyout(title, groups, h) {
  if ( !groups.length ) return null;
  const cols = groups.map(g => `<section class="qhud-lvl">
    <div class="qhud-lvl-head"><span>${h.esc(g.label)}</span></div>
    <div>${g.entries.map(e => entryRow(e, h)).join("")}</div>
  </section>`).join("");
  return `${h.header(h.t(title))}<div class="qhud-lvls qhud-scroll">${cols}</div>`;
}

/** The items flyout: consumables, tools, other usable gear. */
export const buildItemsFlyout = (actor, h) => groupsFlyout("QHUD.Items", getItemGroups(actor), h);

/** The features flyout, by origin. */
export const buildFeaturesFlyout = (actor, h) => groupsFlyout("QHUD.Features", getFeatureGroups(actor), h);

/**
 * The rests flyout: short and long rest, which open dnd5e's own dialogs, and the hit dice left.
 * @param {Actor} actor
 * @param {object} h  Core helpers.
 */
export function buildRestFlyout(actor, h) {
  const { hitDice, allowed } = getRestInfo(actor);
  const row = (type, icon, key) => `<div class="qhud-row"><button type="button" class="qhud-row-main" data-action="rest" data-rest="${type}">
    <i class="${icon} qhud-row-icon"></i><span class="qhud-row-name">${h.t(key)}</span></button></div>`;
  const rows = allowed ? row("short", "fa-solid fa-utensils", "QHUD.ShortRest") + row("long", "fa-solid fa-campground", "QHUD.LongRest") : "";
  const dice = hitDice ? `<p class="qhud-note">${h.esc(game.i18n.format("QHUD.HitDice", hitDice))}</p>` : "";
  return `${h.header(h.t("QHUD.Rest"))}<div class="qhud-list">${rows}</div>${
    allowed ? "" : `<p class="qhud-note">${h.t("QHUD.RestByGM")}</p>`}${dice}`;
}

/**
 * The basic actions flyout: Dash, Disengage, Dodge, Help, Hide, Ready.
 * @param {Actor} actor
 * @param {object} h  Core helpers.
 */
export function buildBasicFlyout(actor, h) {
  const rows = BASIC_ACTIONS.map(b => `<div class="qhud-row">
    <button type="button" class="qhud-row-main" data-action="basic" data-basic="${b.id}">
      <i class="${b.icon} qhud-row-icon"></i><span class="qhud-row-name">${h.t(`QHUD.Basics.${b.id.capitalize()}`)}</span>
    </button></div>`).join("");
  return `${h.header(h.t("QHUD.Basic"))}<div class="qhud-list">${rows}</div>`;
}

/**
 * The death save button of a character at 0 HP, with its successes and failures.
 * @param {Actor} actor
 * @param {object} h  Core helpers.
 */
export function renderDeathButton(actor, h) {
  const d = getDeathSaves(actor);
  const marks = (n, cls) => Array.from({ length: 3 }, (_, i) => `<i class="${cls} ${i < n ? "full" : ""}"></i>`).join("");
  return `<button type="button" class="qhud-slot qhud-death" data-action="death-save" aria-label="${h.t("QHUD.DeathSave")}"
    data-tooltip="QHUD.DeathSaveHint">
    <i class="fa-solid fa-skull"></i>
    <span class="qhud-death-marks">${marks(d.success, "ok")}<br>${marks(d.failure, "ko")}</span>
  </button>`;
}

/** The initiative button, for a combatant without initiative. */
export function renderInitiativeButton(actor, h) {
  return `<button type="button" class="qhud-slot qhud-icon qhud-initiative" data-action="initiative"
    aria-label="${h.t("QHUD.Initiative")}" data-tooltip="QHUD.InitiativeHint"><i class="fa-solid fa-dice-d20"></i></button>`;
}

/**
 * The checks flyout: abilities (check and save), then skills in two columns.
 * @param {Actor} actor
 * @param {object} h  Core helpers.
 */
export function buildChecksFlyout(actor, h) {
  const { abilities, skills } = getCheckRows(actor);
  if ( !abilities.length ) return null;
  const abilityRows = abilities.map(a => `<div class="qhud-row qhud-check-row">
    <span class="qhud-row-name">${h.esc(a.label)}</span>
    <button type="button" class="qhud-roll" data-action="check" data-ability="${a.key}">${a.mod}</button>
    <button type="button" class="qhud-roll ${a.saveProf ? "prof" : ""}" data-action="save" data-ability="${a.key}">${a.save}</button>
  </div>`).join("");
  const skillRow = s => `<div class="qhud-row"><button type="button" class="qhud-row-main qhud-skill" data-action="skill" data-skill="${s.key}"
      data-tooltip="${h.esc(game.i18n.format("QHUD.Passive", { value: s.passive ?? "-" }))}">
    <span class="qhud-prof p${String(s.prof).replace(".", "")}"></span>
    <span class="qhud-row-name">${h.esc(s.label)}</span><small>${h.esc(s.abbr)}</small><b>${s.total}</b>
  </button></div>`;
  const half = Math.ceil(skills.length / 2);
  return `${h.header(h.t("QHUD.Checks"))}<div class="qhud-lvls qhud-scroll">
    <section class="qhud-lvl"><div class="qhud-lvl-head"><span>${h.t("QHUD.Abilities")}</span>
      <span class="qhud-check-cols"><span>${h.t("QHUD.Check")}</span><span>${h.t("QHUD.Save")}</span></span></div>${abilityRows}</section>
    <section class="qhud-lvl"><div class="qhud-lvl-head"><span>${h.t("QHUD.Skills")}</span></div>${skills.slice(0, half).map(skillRow).join("")}</section>
    <section class="qhud-lvl"><div class="qhud-lvl-head"><span>&nbsp;</span></div>${skills.slice(half).map(skillRow).join("")}</section>
  </div>`;
}
