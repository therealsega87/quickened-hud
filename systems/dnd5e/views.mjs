import {
  BASIC_ACTIONS, getCheckRows, getDeathSaves, getFeatureGroups, getItemGroups, getRestInfo, getRituals, getSlotSummary, getSpellColumns
} from "./data.mjs";

/** Slot levels the Spells button shows as dots; with more, it counts the slots left at each. */
const MAX_DOT_ROWS = 3;

const pip = ({ full, pact }) => `<i class="${full ? "full" : ""} ${pact ? "pact" : ""}"></i>`;

const iconRow = (attributes, icon, label) => `<div class="qhud-row"><button type="button" class="qhud-row-main" ${attributes}>
    <i class="${icon} qhud-row-icon"></i><span class="qhud-row-name">${label}</span></button></div>`;

const section = (head, rows) => `<section class="qhud-lvl"><div class="qhud-lvl-head">${head}</div><div>${rows}</div></section>`;

export function renderSpellsButton(actor, h) {
  const levels = getSlotSummary(actor);
  if ( !levels.length ) return `<button type="button" class="qhud-slot qhud-icon" data-flyout="spells" aria-label="${h.t("QHUD.Spells")}">
    <i class="fa-solid fa-book-sparkles"></i></button>`;
  const slots = levels.length > MAX_DOT_ROWS
    ? `<div class="qhud-slot-grid">${levels.map(({ level, pips }) => {
      const left = pips.filter(p => p.full).length;
      return `<span class="${left ? "" : "none"}"><b>${level}</b>${left}</span>`;
    }).join("")}</div>`
    : `<div class="qhud-dots">${levels.map(({ level, pips }) =>
      `<div class="qhud-dotrow"><b>${level}</b>${pips.map(pip).join("")}</div>`).join("")}</div>`;
  return `<button type="button" class="qhud-slot qhud-spells" data-flyout="spells" aria-label="${h.t("QHUD.Spells")}">
    <i class="fa-solid fa-book-sparkles"></i>${slots}
  </button>`;
}

function entryRow(entry, h, { ritual=false }={}) {
  return `<div class="qhud-row ${h.isEmpty(entry) ? "dim" : ""} ${h.slotClass(entry)}">
    <button type="button" class="qhud-row-main" data-action="use" data-item-id="${entry.itemId}"${
      ritual ? ` data-ritual="1"` : ""} ${h.tooltip(entry, "LEFT")}>
      <img src="${h.esc(entry.img)}" alt=""><span class="qhud-row-name">${h.esc(entry.name)}</span>${h.rowCount(entry)}
    </button></div>`;
}

function spellRow(spell, h) {
  const tag = (on, key, cls="") => on ? `<span class="qhud-tag ${cls}">${h.t(`QHUD.Tag.${key}`)}</span>` : "";
  const { tags } = spell;
  const upcast = spell.upcast.map(({ key, level, pact }) => `<button type="button" class="qhud-up ${pact ? "pact" : ""}" data-action="use"
      data-item-id="${spell.itemId}" data-slot="${key}" data-tooltip-text="${
      h.esc(game.i18n.format(pact ? "QHUD.CastAtPact" : "QHUD.CastAt", { level }))}">${level}</button>`).join("");
  return `<div class="qhud-row ${h.isEmpty(spell) ? "dim" : ""} ${h.slotClass(spell)}">
      <button type="button" class="qhud-row-main" data-action="use" data-item-id="${spell.itemId}" ${h.tooltip(spell, "LEFT")}>
        <img src="${h.esc(spell.img)}" alt=""><span class="qhud-row-name">${h.esc(spell.name)}</span>${h.rowCount(spell)}
        ${tag(tags.bonus, "Bonus", "bonus")}${tag(tags.reaction, "Reaction", "reaction")}
        ${tag(tags.concentration, "Concentration")}${tag(tags.ritual, "Ritual")}
      </button>
      <span class="qhud-ups">${upcast}</span>
    </div>`;
}

export function buildSpellsFlyout(actor, h) {
  const columns = getSpellColumns(actor);
  const rituals = h.exploring ? getRituals(actor) : [];
  if ( !columns.length && !rituals.length ) return null;
  const ritualColumn = rituals.length ? section(`<span data-tooltip="QHUD.RitualsHint">${h.t("QHUD.Rituals")}</span>
      <span class="qhud-count qhud-end-note">${h.t("QHUD.NoSlot")}</span>`,
  rituals.map(e => entryRow(e, h, { ritual: true })).join("")) : "";
  const levels = columns.map(({ label, pips, value, max, higher, spells }) => {
    const count = max ? `<span class="qhud-count">${value}/${max}${higher ? ` <em>+${higher}</em>` : ""}</span>` : "";
    const head = `<span>${h.esc(label)}</span><span class="qhud-pips">${pips.map(pip).join("")}</span>${count}`;
    return section(head, spells.map(s => spellRow(s, h)).join(""));
  });
  return `${h.header(h.t("QHUD.Spells"))}<div class="qhud-lvls qhud-scroll">${ritualColumn}${levels.join("")}</div>`;
}

function groupsFlyout(title, groups, h) {
  if ( !groups.length ) return null;
  const columns = groups.map(g => section(`<span>${h.esc(g.label)}</span>`, g.entries.map(e => entryRow(e, h)).join("")));
  return `${h.header(h.t(title))}<div class="qhud-lvls qhud-scroll">${columns.join("")}</div>`;
}

export const buildItemsFlyout = (actor, h) => groupsFlyout("QHUD.Items", getItemGroups(actor), h);

export const buildFeaturesFlyout = (actor, h) => groupsFlyout("QHUD.Features", getFeatureGroups(actor), h);

export function buildRestFlyout(actor, h) {
  const { hitDice, allowed } = getRestInfo(actor);
  const rows = allowed
    ? iconRow(`data-action="rest" data-rest="short"`, "fa-solid fa-utensils", h.t("QHUD.ShortRest"))
      + iconRow(`data-action="rest" data-rest="long"`, "fa-solid fa-campground", h.t("QHUD.LongRest"))
    : `<p class="qhud-note">${h.t("QHUD.RestByGM")}</p>`;
  const dice = hitDice ? `<p class="qhud-note">${h.esc(game.i18n.format("QHUD.HitDice", hitDice))}</p>` : "";
  return `${h.header(h.t("QHUD.Rest"))}<div class="qhud-list">${rows}</div>${dice}`;
}

export function buildBasicFlyout(actor, h) {
  const rows = BASIC_ACTIONS.map(({ id, icon }) =>
    iconRow(`data-action="basic" data-basic="${id}"`, icon, h.t(`QHUD.Basics.${id.capitalize()}`)));
  return `${h.header(h.t("QHUD.Basic"))}<div class="qhud-list">${rows.join("")}</div>`;
}

export function renderDeathButton(actor, h) {
  const { success, failure } = getDeathSaves(actor);
  const marks = (n, cls) => Array.from({ length: 3 }, (_, i) => `<i class="${cls} ${i < n ? "full" : ""}"></i>`).join("");
  return `<button type="button" class="qhud-slot qhud-death" data-action="death-save" aria-label="${h.t("QHUD.DeathSave")}"
    data-tooltip="QHUD.DeathSaveHint">
    <i class="fa-solid fa-skull"></i>
    <span class="qhud-death-marks">${marks(success, "ok")}<br>${marks(failure, "ko")}</span>
  </button>`;
}

export function renderInitiativeButton(actor, h) {
  return `<button type="button" class="qhud-slot qhud-icon qhud-initiative" data-action="initiative"
    aria-label="${h.t("QHUD.Initiative")}" data-tooltip="QHUD.InitiativeHint"><i class="fa-solid fa-dice-d20"></i></button>`;
}

export function buildChecksFlyout(actor, h) {
  const { abilities, skills } = getCheckRows(actor);
  if ( !abilities.length ) return null;
  const abilityRows = abilities.map(a => `<div class="qhud-row qhud-check-row">
    <span class="qhud-row-name">${h.esc(a.label)}</span>
    <button type="button" class="qhud-roll" data-action="check" data-ability="${a.key}">${a.mod}</button>
    <button type="button" class="qhud-roll ${a.saveProf ? "prof" : ""}" data-action="save" data-ability="${a.key}">${a.save}</button>
  </div>`).join("");
  const skillRow = s => `<div class="qhud-row"><button type="button" class="qhud-row-main qhud-skill" data-action="skill" data-skill="${s.key}"
      data-tooltip-text="${h.esc(game.i18n.format("QHUD.Passive", { value: s.passive ?? "-" }))}">
    <span class="qhud-prof p${String(s.prof).replace(".", "")}"></span>
    <span class="qhud-row-name">${h.esc(s.label)}</span><small>${h.esc(s.abbr)}</small><b>${s.total}</b>
  </button></div>`;
  const half = Math.ceil(skills.length / 2);
  const checkHead = `<span>${h.t("QHUD.Abilities")}</span>
      <span class="qhud-check-cols"><span>${h.t("QHUD.Check")}</span><span>${h.t("QHUD.Save")}</span></span>`;
  return `${h.header(h.t("QHUD.Checks"))}<div class="qhud-lvls qhud-scroll">
    ${section(checkHead, abilityRows)}
    ${section(`<span>${h.t("QHUD.Skills")}</span>`, skills.slice(0, half).map(skillRow).join(""))}
    ${section("<span>&nbsp;</span>", skills.slice(half).map(skillRow).join(""))}
  </div>`;
}
