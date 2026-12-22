/**
 * dnd5e data: everything that reads or uses dnd5e documents lives here.
 * The core only sees the plain objects these functions return.
 */
import ctx from "./context.mjs";
import { isMidiActive } from "./midi.mjs";

/** Activation types that have their own column on the bar. */
export const ECONOMY = ["action", "bonus", "reaction"];

/** Activity types that can be used without the dnd5e dialog when nothing needs choosing. */
const SIMPLE_ACTIVITY_TYPES = new Set(["attack", "check", "damage", "heal", "save", "teleport", "utility"]);

/* -------------------------------------------- */
/*  Actor summary                               */
/* -------------------------------------------- */

/**
 * Build the data shown in the portrait and vitals zone.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.exploring]  On the exploration bar: adds passive Perception.
 */
export function getVitals(actor, { exploring=false }={}) {
  const attr = actor.system.attributes ?? {};
  const hp = attr.hp ?? {};
  const max = Math.max(hp.effectiveMax ?? hp.max ?? 0, 0);
  const value = Math.max(hp.value ?? 0, 0);
  const temp = Math.max(hp.temp ?? 0, 0);
  const movement = attr.movement ?? {};
  const ac = attr.ac?.value ?? null;
  const speed = movement.walk ?? null;
  const stats = [];
  if ( ac !== null ) stats.push({ icon: "fa-solid fa-shield-halved", text: String(ac), tooltip: "DND5E.ArmorClass" });
  if ( speed !== null ) stats.push({ icon: "fa-solid fa-shoe-prints", text: `${speed} ${movement.units ?? "ft"}` });
  const perception = actor.system.skills?.prc?.passive;
  if ( exploring && Number.isFinite(perception) ) stats.push({
    icon: "fa-solid fa-eye", text: String(perception), tooltip: "DND5E.PassivePerception"
  });
  if ( attr.exhaustion > 0 ) stats.push({
    icon: "fa-solid fa-face-tired", text: String(attr.exhaustion),
    tooltip: game.i18n.format("DND5E.ExhaustionLevel", { n: attr.exhaustion })
  });
  const concentrating = actor.statuses?.has("concentrating") ?? false;
  const concentrationOn = [...(actor.concentration?.items ?? [])].map(i => i.name).join(", ");
  const legres = getResource(actor, "legres");
  if ( legres ) stats.push({
    icon: "fa-solid fa-shield-heart", text: `${legres.value}/${legres.max}`, action: "legres",
    tooltip: game.i18n.localize("QHUD.LegendaryResistance")
  });
  return {
    // Only the name: "Zanna (Gnome Wizard)" becomes "Zanna"
    name: actor.name.replace(/\s*\([^)]*\)\s*$/, "") || actor.name,
    img: actor.img,
    hp: { value, max, temp, pct: max ? Math.min(100, Math.round((value / max) * 100)) : 0,
      tempPct: max ? Math.min(100, Math.round((temp / max) * 100)) : 0 },
    stats,
    badge: concentrating ? {
      text: "C", action: "end-concentration",
      tooltip: game.i18n.format("QHUD.ConcentrationHint", { name: concentrationOn || game.i18n.localize("DND5E.Concentration") })
    } : null
  };
}

/* -------------------------------------------- */
/*  Entries for the bar                         */
/* -------------------------------------------- */

/**
 * Activation type ("action", "bonus", "reaction"...) of an activity, or of the item's first activity.
 * @param {Item} item
 * @param {Activity} [activity]
 * @returns {string|null}
 */
function activationOf(item, activity) {
  const act = activity ?? item.system.activities?.contents?.[0];
  return act?.activation?.type ?? null;
}

/**
 * Turn an item (or one of its activities) into a bar entry.
 * @param {Item} item
 * @param {Activity} [activity]
 */
function toEntry(item, activity) {
  const sys = item.system;
  const uses = activity?.uses?.max ? activity.uses : (sys.uses?.max ? sys.uses : null);
  return {
    uuid: item.uuid,
    itemId: item.id,
    activityId: activity?.id ?? null,
    activity: activity ?? item.system.activities?.contents?.[0] ?? null,
    name: activity && (item.system.activities?.size > 1) ? `${item.name}: ${activity.name}` : item.name,
    img: activity?.img && !activity.img.includes("icons/svg") ? activity.img : item.img,
    activation: activationOf(item, activity),
    level: item.type === "spell" ? sys.level : null,
    uses: uses ? { value: uses.value ?? 0, max: uses.max } : null,
    quantity: (item.type === "consumable" && sys.quantity > 1) ? sys.quantity : null,
    unavailable: (item.type === "spell") && !isCastable(item)
  };
}

/**
 * Collect the entries for the Action, Bonus and Reaction columns.
 * Characters: dnd5e favorites first, then equipped weapons.
 * NPCs and characters without favorites: every item with an action-economy activity, spells excluded.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {{item: Item, activity?: Activity}[]} [options.first]  Entries placed before the favorites.
 * @returns {{action: object[], bonus: object[], reaction: object[], legendary: object[]}}
 */
export function getColumnEntries(actor, { first=[] }={}) {
  const columns = { action: [], bonus: [], reaction: [], legendary: [] };
  const seen = new Set();
  const push = (item, activity, column=null) => {
    if ( !item ) return;
    // An item with a single activity is the same entry with or without it
    if ( !activity && (item.system.activities?.size === 1) ) activity = item.system.activities.contents[0];
    const key = `${item.id}.${activity?.id ?? ""}`;
    if ( seen.has(key) ) return;
    const entry = toEntry(item, activity);
    column ??= entry.activation;
    if ( !(column in columns) ) return;
    seen.add(key);
    columns[column].push(entry);
  };

  // 0. Reactions on offer right now, whatever their activation (some use "special")
  for ( const { item, activity } of first ) push(item, activity, "reaction");
  const fromFirst = seen.size;

  // 1. Favorites from the dnd5e sheet
  for ( const fav of actor.system.favorites ?? [] ) {
    if ( !["item", "activity"].includes(fav.type) ) continue;
    const parts = String(fav.id ?? "").split(".");
    const item = actor.items.get(parts[2]);
    const activity = (fav.type === "activity") ? item?.system.activities?.get(parts[4]) : null;
    push(item, activity);
  }

  // 2. Equipped weapons
  for ( const item of actor.items ) {
    if ( (item.type === "weapon") && item.system.equipped ) push(item);
  }

  // 3. NPCs, or characters with no favorite or weapon: every non-spell item with an economy activity
  const isEmpty = seen.size === fromFirst;
  if ( (actor.type === "npc") || isEmpty ) {
    for ( const item of actor.items ) {
      if ( item.type === "spell" ) continue;
      const activities = item.system.activities?.contents ?? [];
      if ( activities.length ) push(item, activities.length > 1 ? null : activities[0]);
    }
  }
  return columns;
}

/* -------------------------------------------- */
/*  Spells                                      */
/* -------------------------------------------- */

/**
 * Spell slots the actor has, sorted by level, pact slots after normal slots of the same level.
 * @param {Actor} actor
 * @returns {{key: string, level: number, value: number, max: number, pact: boolean}[]}
 */
export function getSlots(actor) {
  const slots = [];
  for ( const [key, slot] of Object.entries(actor.system.spells ?? {}) ) {
    if ( !slot || !(slot.max > 0) ) continue;
    const level = Number(slot.level ?? key.replace(/\D/g, ""));
    if ( !level ) continue;
    slots.push({ key, level, value: slot.value ?? 0, max: slot.max, pact: key === "pact" || slot.type === "pact" });
  }
  return slots.sort((a, b) => (a.level - b.level) || (Number(a.pact) - Number(b.pact)));
}

/** Can the spell be cast right now (prepared, always prepared, or no preparation needed)? */
function isCastable(spell) {
  const sys = spell.system;
  if ( sys.level === 0 ) return true;
  if ( sys.canPrepare ) return (sys.prepared ?? 0) > 0;
  return true;
}

/** Does this spell use spell slots? */
function usesSlots(spell) {
  const activity = spell.system.activities?.contents?.[0];
  if ( activity && ("requiresSpellSlot" in activity) ) return activity.requiresSpellSlot;
  return (spell.system.level > 0) && !["innate", "atwill"].includes(spell.system.method);
}

/**
 * Spells grouped for the flyout: cantrips, one column per slot level, then spells without slots.
 * Each spell carries the slot levels it can be upcast to right now.
 * @param {Actor} actor
 */
export function getSpellColumns(actor) {
  const slots = getSlots(actor);
  const byLevel = new Map();
  const free = [];

  for ( const spell of actor.items ) {
    if ( (spell.type !== "spell") || !isCastable(spell) ) continue;
    const sys = spell.system;
    const props = sys.properties ?? new Set();
    const activation = activationOf(spell);
    const entry = {
      uuid: spell.uuid,
      itemId: spell.id,
      activity: spell.system.activities?.contents?.[0] ?? null,
      name: spell.name,
      img: spell.img,
      level: sys.level,
      tags: {
        bonus: activation === "bonus",
        reaction: activation === "reaction",
        concentration: props.has?.("concentration") ?? false,
        ritual: props.has?.("ritual") ?? false
      },
      upcast: [],
      usesSlots: usesSlots(spell)
    };

    if ( entry.usesSlots ) {
      // Upcast options: each higher level with a slot left, one button per level
      const seenLevels = new Set();
      for ( const slot of slots ) {
        if ( (slot.level <= sys.level) || (slot.value <= 0) || seenLevels.has(slot.level) ) continue;
        if ( !spell.system.canScale ) continue;
        seenLevels.add(slot.level);
        entry.upcast.push({ level: slot.level, key: slot.key, pact: slot.pact });
      }
      entry.available = slots.some(s => (s.level >= sys.level) && (s.value > 0));
    } else entry.available = true;

    if ( (sys.level === 0) || !entry.usesSlots ) {
      if ( sys.level === 0 ) {
        if ( !byLevel.has(0) ) byLevel.set(0, []);
        byLevel.get(0).push(entry);
      } else free.push(entry);
    } else {
      if ( !byLevel.has(sys.level) ) byLevel.set(sys.level, []);
      byLevel.get(sys.level).push(entry);
    }
  }

  const sortByName = (a, b) => a.name.localeCompare(b.name);
  const columns = [...byLevel.keys()].sort((a, b) => a - b).map(level => {
    const levelSlots = slots.filter(s => s.level === level);
    const higher = slots.filter(s => (s.level > level) && (s.value > 0)).reduce((n, s) => n + s.value, 0);
    return {
      level,
      label: level === 0
        ? game.i18n.localize("QHUD.Cantrips")
        : game.i18n.format("QHUD.Level", { level }),
      slots: levelSlots.map(s => ({ ...s, pips: Array.from({ length: s.max }, (_, i) => i < s.value) })),
      value: levelSlots.reduce((n, s) => n + s.value, 0),
      max: levelSlots.reduce((n, s) => n + s.max, 0),
      higher,
      spells: byLevel.get(level).sort(sortByName)
    };
  });
  if ( free.length ) columns.push({
    level: null, label: game.i18n.localize("QHUD.AtWill"), slots: [], value: 0, max: 0, higher: 0,
    spells: free.sort(sortByName)
  });
  return columns;
}

/**
 * Spells the actor can cast as rituals, without a slot. A wizard's need not be prepared.
 * @param {Actor} actor
 */
export function getRituals(actor) {
  return actor.items.filter(i => (i.type === "spell") && i.system.properties?.has("ritual")
    && (isCastable(i) || (i.system.sourceItem === "class:wizard")))
    .map(i => toEntry(i)).sort((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------------------- */
/*  Exploration: items, features, rests         */
/* -------------------------------------------- */

/** Groups with their entries sorted by name, empty groups left out. */
function toGroups(groups) {
  return groups.filter(g => g.entries.length)
    .map(g => ({ ...g, entries: g.entries.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/**
 * Usable gear for the Items flyout: consumables, tools, then anything else with something to activate.
 * Weapons are left to the full bar.
 * @param {Actor} actor
 * @returns {{label: string, entries: object[]}[]}
 */
export function getItemGroups(actor) {
  const consumables = [];
  const tools = [];
  const other = [];
  for ( const item of actor.items ) {
    // Ammunition is spent by its weapon
    if ( item.system.type?.value === "ammo" ) continue;
    if ( item.type === "consumable" ) consumables.push(toEntry(item));
    else if ( item.type === "tool" ) tools.push(toEntry(item));
    else if ( !["weapon", "spell", "feat"].includes(item.type) && item.system.activities?.size ) other.push(toEntry(item));
  }
  for ( const e of consumables ) if ( actor.items.get(e.itemId).system.quantity === 0 ) e.unavailable = true;
  return toGroups([
    { label: game.i18n.localize("QHUD.Consumables"), entries: consumables },
    { label: game.i18n.localize("QHUD.Tools"), entries: tools },
    { label: game.i18n.localize("QHUD.Other"), entries: other }
  ]);
}

/**
 * Features with uses or something to activate, by origin (class, species, feat...).
 * @param {Actor} actor
 * @returns {{label: string, entries: object[]}[]}
 */
export function getFeatureGroups(actor) {
  const byType = new Map();
  for ( const item of actor.items ) {
    if ( (item.type !== "feat") || !(item.system.activities?.size || item.system.uses?.max) ) continue;
    const type = item.system.type?.value || "";
    if ( !byType.has(type) ) byType.set(type, []);
    byType.get(type).push(toEntry(item));
  }
  const types = CONFIG.DND5E.featureTypes;
  const order = ["class", "race", "feat"];
  const rank = type => (order.indexOf(type) + 1) || (type in types ? 10 : 20);
  return toGroups([...byType.keys()].sort((a, b) => rank(a) - rank(b)).map(type => ({
    label: game.i18n.localize(types[type]?.label ?? "QHUD.Other"), entries: byType.get(type)
  })));
}

/**
 * Hit dice left, and whether this user can start a rest (a dnd5e world setting can leave it to the GM).
 * @param {Actor} actor
 */
export function getRestInfo(actor) {
  const hd = actor.system.attributes?.hd;
  return {
    hitDice: hd?.max ? { value: hd.value, max: hd.max } : null,
    allowed: game.user.isGM || game.settings.get("dnd5e", "allowRests")
  };
}

/** Compact slot summary for the Spells button: one row per level with pips. */
export function getSlotSummary(actor) {
  const rows = new Map();
  for ( const s of getSlots(actor) ) {
    const row = rows.get(s.level) ?? { level: s.level, pips: [] };
    for ( let i = 0; i < s.max; i++ ) row.pips.push({ full: i < s.value, pact: s.pact });
    rows.set(s.level, row);
  }
  return [...rows.values()];
}

/** Does the actor have any castable spell? */
export function hasSpells(actor) {
  return actor.items.some(i => (i.type === "spell") && isCastable(i));
}

/* -------------------------------------------- */
/*  Using things                                */
/* -------------------------------------------- */

/**
 * Pick the slot for a spell: the lowest level with a slot left, at or above the spell's level.
 * @param {Actor} actor
 * @param {Item} spell
 * @returns {string|null}  The slot key, or null when the spell needs no slot or none is left.
 */
function pickSlot(actor, spell) {
  const level = spell.system.level;
  const preferPact = spell.system.method === "pact";
  const candidates = getSlots(actor).filter(s => (s.level >= level) && (s.value > 0));
  if ( preferPact ) candidates.sort((a, b) => Number(b.pact) - Number(a.pact) || a.level - b.level);
  return candidates[0]?.key ?? null;
}

/**
 * Should the dnd5e usage dialog be skipped for this activity?
 * @param {Activity} activity
 * @param {Event} [event]
 */
function canSkipDialog(activity) {
  if ( !ctx.getSetting("skipDialog") ) return false;
  return SIMPLE_ACTIVITY_TYPES.has(activity.type);
}

/**
 * Hide the bar while dnd5e places an area template, then bring it back.
 * @param {Activity} activity
 * @param {Function} fn
 */
async function withTemplateHidden(activity, fn) {
  // Areas, teleport destinations and summoned creatures are all placed on the canvas
  const hasTemplate = !!activity?.target?.template?.type || ["teleport", "summon"].includes(activity?.type);
  return hasTemplate ? ctx.whilePlacing(fn) : fn();
}

/**
 * Use an item or one of its activities from the bar.
 * @param {Actor} actor
 * @param {object} options
 * @param {string} options.itemId
 * @param {string} [options.activityId]
 * @param {string} [options.slot]       Spell slot key, for spells (e.g. "spell2" or "pact").
 * @param {boolean} [options.ritual]    Cast the spell as a ritual: no slot is spent.
 * @param {Event} [options.event]
 */
export async function useEntry(actor, { itemId, activityId, slot, ritual=false, event }) {
  const item = actor.items.get(itemId);
  if ( !item ) return;
  const activities = item.system.activities;
  let activity = activityId ? activities?.get(activityId) : null;
  if ( !activity && (activities?.size === 1) ) activity = activities.contents[0];

  // Several activities and no choice made: dnd5e asks which one, then it is used like any other
  if ( !activity ) {
    const usable = activities?.filter(a => a.canUse) ?? [];
    const chooser = globalThis.dnd5e?.applications?.activity?.ActivityChoiceDialog;
    if ( !usable.length || !chooser ) return item.use({ event, legacy: false });
    activity = usable.length > 1 ? await chooser.create(item) : usable[0];
    if ( !activity ) return;
  }

  // dnd5e reads the event's modifier keys: Shift fast-forwards the rolls, Alt and Ctrl give
  // advantage and disadvantage. The bar uses Shift for the opposite (open the usage dialog),
  // so the event dnd5e receives is rebuilt accordingly.
  const forced = !!event?.shiftKey;
  const configure = forced || !canSkipDialog(activity);
  const at = event ? { clientX: event.clientX, clientY: event.clientY } : {};
  let rollEvent = event;
  // Dialog asked for: the rolls after it must not be fast-forwarded either
  if ( forced ) rollEvent = new MouseEvent("click", { ...at, altKey: event.altKey, ctrlKey: event.ctrlKey });
  // Dialog skipped: fast-forward the rolls too, unless the player asks for advantage or disadvantage.
  // With Midi-QOL its own fast-forward settings decide, so the event goes through unchanged.
  else if ( !configure && !isMidiActive() && event && !event.altKey && !event.ctrlKey && !event.metaKey ) {
    rollEvent = new MouseEvent("click", { ...at, shiftKey: true });
  }
  const usage = { event: rollEvent };
  if ( ritual ) usage.consume = { spellSlot: false };
  else if ( (item.type === "spell") && activity.requiresSpellSlot ) {
    const key = slot ?? pickSlot(actor, item);
    if ( !key ) {
      ui.notifications.warn(game.i18n.format("QHUD.NoSlots", { name: item.name }));
      return;
    }
    usage.spell = { slot: key };
  }
  return withTemplateHidden(activity, () => activity.use(usage, { configure }, {}));
}

/** Open an item's sheet. */
export function openSheet(actor, itemId) {
  actor.items.get(itemId)?.sheet?.render(true);
}

/* -------------------------------------------- */
/*  Basic actions                               */
/* -------------------------------------------- */

export const BASIC_ACTIONS = [
  { id: "dash", icon: "fa-solid fa-person-running", status: null },
  { id: "disengage", icon: "fa-solid fa-person-walking-arrow-loop-left", status: null },
  { id: "dodge", icon: "fa-solid fa-shield-halved", status: "dodging" },
  { id: "help", icon: "fa-solid fa-handshake-angle", status: null },
  { id: "hide", icon: "fa-solid fa-eye-slash", status: "hiding" },
  { id: "ready", icon: "fa-solid fa-hourglass-half", status: null }
];

/**
 * Take a basic action: post a short chat line and apply its condition when it has one.
 * @param {Actor} actor
 * @param {string} id
 */
export async function useBasicAction(actor, id) {
  const def = BASIC_ACTIONS.find(b => b.id === id);
  if ( !def ) return;
  const label = game.i18n.localize(`QHUD.Basics.${id.capitalize()}`);
  if ( def.status && CONFIG.statusEffects.some(s => s.id === def.status) ) {
    await actor.toggleStatusEffect(def.status, { active: true });
  }
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: `<p><i class="${def.icon}"></i> ${game.i18n.format("QHUD.TakesAction", { name: actor.name, action: label })}</p>`,
    flags: { [ctx.MODULE_ID]: { basicAction: id } }
  });
}

/* -------------------------------------------- */
/*  Rolls, resources, combat                    */
/* -------------------------------------------- */

/**
 * Config and dialog options for a check, save or death save rolled from the bar.
 * Same rules as using an item: one click rolls at once (when "Skip the dialog" is on),
 * Shift+click opens the roll dialog, Alt/Ctrl roll with advantage/disadvantage (read by dnd5e).
 * With Midi-QOL its own fast-forward settings decide.
 * @param {Event} [event]
 * @returns {[object, object]}  [config, dialog]
 */
export function rollOptions(event) {
  if ( event?.shiftKey ) {
    return [{ event: new MouseEvent("click", { clientX: event.clientX, clientY: event.clientY }) }, { configure: true }];
  }
  const modified = event?.altKey || event?.ctrlKey || event?.metaKey;
  if ( ctx.getSetting("skipDialog") && !isMidiActive() && !modified ) return [{ event }, { configure: false }];
  return [{ event }, {}];
}

/**
 * A legendary resource (legact, legres) as { value, max, spent }, or null when the actor has none.
 * @param {Actor} actor
 * @param {"legact"|"legres"} key
 */
export function getResource(actor, key) {
  const res = actor.system.resources?.[key];
  if ( !res?.max ) return null;
  const spent = res.spent ?? (res.max - (res.value ?? res.max));
  return { max: res.max, spent, value: Math.max(0, res.max - spent) };
}

/**
 * Spend (delta 1) or restore (delta -1) one use of a legendary resource.
 * @param {Actor} actor
 * @param {"legact"|"legres"} key
 * @param {number} delta
 */
export function spendResource(actor, key, delta) {
  const res = getResource(actor, key);
  if ( !res ) return;
  const spent = Math.clamp(res.spent + delta, 0, res.max);
  return actor.update({ [`system.resources.${key}.spent`]: spent });
}

/**
 * Death saves of a character at 0 HP, or null when it has none to roll.
 * @param {Actor} actor
 * @returns {{success: number, failure: number}|null}
 */
export function getDeathSaves(actor) {
  const death = actor.system.attributes?.death;
  if ( (actor.type !== "character") || !death || ((actor.system.attributes.hp?.value ?? 1) > 0) ) return null;
  if ( (death.success >= 3) || (death.failure >= 3) ) return null;
  return { success: death.success ?? 0, failure: death.failure ?? 0 };
}

/**
 * The actor's combatant in the current combat, started or not (initiative is rolled before the start).
 * @param {Actor} actor
 */
export function findCombatant(actor) {
  return game.combat?.combatants.find(c => (c.actor === actor)
    || (actor.token && (c.tokenId === actor.token.id))
    || (!actor.token && (c.actorId === actor.id) && c.token?.actorLink)) ?? null;
}

/** Signed modifier text: +3, -1, +0. */
const signed = n => `${n >= 0 ? "+" : ""}${n}`;

/**
 * Rows for the checks flyout: the six abilities with check and save, then the skills.
 * @param {Actor} actor
 */
export function getCheckRows(actor) {
  const abilities = Object.entries(CONFIG.DND5E.abilities).map(([key, cfg]) => {
    const a = actor.system.abilities?.[key];
    if ( !a ) return null;
    const save = (typeof a.save === "object") ? a.save?.value : a.save;
    return {
      key, label: cfg.label, mod: signed(a.mod ?? 0), save: signed(save ?? a.mod ?? 0), saveProf: (a.proficient ?? 0) > 0
    };
  }).filter(Boolean);
  const skills = Object.entries(CONFIG.DND5E.skills).map(([key, cfg]) => {
    const s = actor.system.skills?.[key];
    if ( !s ) return null;
    return {
      key, label: cfg.label, total: signed(s.total ?? s.mod ?? 0), prof: s.value ?? 0,
      abbr: CONFIG.DND5E.abilities[s.ability]?.abbreviation ?? s.ability, passive: s.passive
    };
  }).filter(Boolean).sort((a, b) => a.label.localeCompare(b.label));
  return { abilities, skills };
}

/**
 * Give a legendary creature back all its legendary actions.
 * @param {Actor} actor
 */
export function recoverLegendaryActions(actor) {
  if ( getResource(actor, "legact")?.spent ) return actor.update({ "system.resources.legact.spent": 0 });
}
