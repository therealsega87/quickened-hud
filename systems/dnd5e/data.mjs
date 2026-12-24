import ctx from "./context.mjs";
import { isMidiActive } from "./midi.mjs";

/** Activation types with their own column and tracker. */
export const ECONOMY = ["action", "bonus", "reaction"];

/** Activity types that need no dnd5e dialog, unless there is something to choose. */
const SIMPLE_ACTIVITY_TYPES = new Set(["attack", "check", "damage", "heal", "save", "teleport", "utility"]);

const activitiesOf = item => item.system.activities?.contents ?? [];

const byName = (a, b) => a.name.localeCompare(b.name);

/* Actor summary */

const percent = (value, max) => max ? Math.min(100, Math.round((value / max) * 100)) : 0;

function getStats(actor, exploring) {
  const attr = actor.system.attributes;
  const walk = attr.movement?.walk ?? null;
  const perception = actor.system.skills?.prc?.passive;
  const legres = getResource(actor, "legres");
  return [
    Number.isFinite(attr.ac?.value) && { icon: "fa-solid fa-shield-halved", text: attr.ac.value, tooltip: "DND5E.ArmorClass" },
    (walk !== null) && { icon: "fa-solid fa-shoe-prints", text: `${walk} ${attr.movement.units ?? "ft"}` },
    exploring && Number.isFinite(perception) && { icon: "fa-solid fa-eye", text: perception, tooltip: "DND5E.PassivePerception" },
    (attr.exhaustion > 0) && {
      icon: "fa-solid fa-face-tired", text: attr.exhaustion, tooltip: game.i18n.format("DND5E.ExhaustionLevel", { n: attr.exhaustion })
    },
    legres && {
      icon: "fa-solid fa-shield-heart", text: `${legres.value}/${legres.max}`, action: "legres", tooltip: "QHUD.LegendaryResistance"
    }
  ].filter(Boolean);
}

function getConcentrationBadge(actor) {
  if ( !actor.statuses.has("concentrating") ) return null;
  const names = [...(actor.concentration?.items ?? [])].map(i => i.name).join(", ");
  const name = names || game.i18n.localize("DND5E.Concentration");
  return { text: "C", action: "end-concentration", tooltip: game.i18n.format("QHUD.ConcentrationHint", { name }) };
}

export function getVitals(actor, { exploring=false }={}) {
  const hp = actor.system.attributes?.hp ?? {};
  const max = Math.max(hp.effectiveMax ?? hp.max ?? 0, 0);
  const value = Math.max(hp.value ?? 0, 0);
  const temp = Math.max(hp.temp ?? 0, 0);
  return {
    // "Zanna (Gnome Wizard)" becomes "Zanna"
    name: actor.name.replace(/\s*\([^)]*\)\s*$/, "") || actor.name,
    img: actor.img,
    hp: { value, max, temp, pct: percent(value, max), tempPct: percent(temp, max) },
    stats: getStats(actor, exploring),
    badge: getConcentrationBadge(actor)
  };
}

/* Entries for the bar */

/** Is this the copy of a spell that dnd5e keeps on the actor for an item or feature that casts it? */
const isGranted = item => !!item.flags.dnd5e?.cachedFor;

function usesOf(item, activity) {
  let uses = activity?.uses?.max ? activity.uses : item.system.uses;
  const cast = isGranted(item) ? item.system.linkedActivity : null;
  if ( cast ) {
    const targets = cast.consumption?.targets ?? [];
    const itemUses = targets.find(target => target.type === "itemUses");
    if ( targets.some(target => target.type === "activityUses") ) uses = cast.uses;
    else if ( itemUses ) uses = (item.actor.items.get(itemUses.target) ?? cast.item).system.uses;
  }
  return uses?.max ? { value: uses.value ?? 0, max: Number(uses.max) } : null;
}

function toEntry(item, activity) {
  const { system } = item;
  const isActivityNamed = activity && (system.activities.size > 1);
  const quantity = (item.type === "consumable") ? system.quantity : null;
  return {
    uuid: item.uuid,
    itemId: item.id,
    activityId: activity?.id ?? null,
    activity: activity ?? activitiesOf(item)[0] ?? null,
    name: isActivityNamed ? `${item.name}: ${activity.name}` : item.name,
    img: activity?.img && !activity.img.includes("icons/svg") ? activity.img : item.img,
    level: item.type === "spell" ? system.level : null,
    uses: usesOf(item, activity),
    quantity: quantity > 1 ? quantity : null,
    unavailable: (quantity === 0) || ((item.type === "spell") && !isCastable(item))
  };
}

/** An item as one entry per column its activities belong to. Activities sharing a column stay one entry: dnd5e asks which. */
function* splitByColumn(item) {
  const usable = activitiesOf(item).filter(a => a.canUse);
  for ( const [type, group] of Map.groupBy(usable, a => a.activation?.type) ) {
    yield { type, activity: group.length === 1 ? group[0] : null };
  }
}

/**
 * Entries for the Action, Bonus, Reaction and Legendary columns. Characters: favorites from the dnd5e sheet, then
 * equipped weapons. NPCs, and characters with neither: every item that fits a column, spells excluded.
 * @param {Actor} actor
 * @param {{item: Item, activity?: Activity}[]} [first]  Reactions on offer right now: they go before the rest.
 */
export function getColumnEntries(actor, first=[]) {
  const columns = { action: [], bonus: [], reaction: [], legendary: [] };
  const seen = new Set();
  const push = (item, activity=null, column=null) => {
    if ( !item ) return;
    const activities = activitiesOf(item);
    // An item with a single activity is the same entry with or without it
    if ( activities.length === 1 ) activity ??= activities[0];
    column ??= (activity ?? activities[0])?.activation?.type;
    const key = `${item.id}.${activity?.id ?? column}`;
    if ( !(column in columns) || seen.has(key) ) return;
    seen.add(key);
    // The whole item stands for all its activities in this column
    if ( !activity ) for ( const a of activities ) if ( a.activation?.type === column ) seen.add(`${item.id}.${a.id}`);
    columns[column].push(toEntry(item, activity));
  };

  // Whatever their activation: some use "special"
  for ( const { item, activity } of first ) push(item, activity, "reaction");
  const offered = seen.size;

  for ( const { type, id } of actor.system.favorites ?? [] ) {
    if ( !["item", "activity"].includes(type) ) continue;
    const [, , itemId, , activityId] = String(id ?? "").split(".");
    const item = actor.items.get(itemId);
    push(item, activityId ? item?.system.activities?.get(activityId) : null);
  }
  const isNPC = actor.type === "npc";
  const pushAll = item => { for ( const { type, activity } of splitByColumn(item) ) push(item, activity, type); };
  for ( const item of actor.items ) {
    if ( (item.type === "weapon") && item.system.equipped ) isNPC ? pushAll(item) : push(item);
  }
  if ( isNPC || (seen.size === offered) ) {
    for ( const item of actor.items ) if ( item.type !== "spell" ) pushAll(item);
  }
  return columns;
}

/* Spells */

/** Slots the actor has, by level, pact slots after normal ones of the same level. */
export function getSlots(actor) {
  return Object.entries(actor.system.spells ?? {}).map(([key, slot]) => ({
    key, level: Number(slot.level ?? key.replace(/\D/g, "")), value: slot.value ?? 0, max: slot.max, pact: slot.type === "pact" || key === "pact"
  })).filter(slot => slot.level && (slot.max > 0))
    .sort((a, b) => (a.level - b.level) || (Number(a.pact) - Number(b.pact)));
}

function isCastable(spell) {
  if ( isGranted(spell) ) return !!spell.system.linkedActivity?.displayInSpellbook;
  const { level, canPrepare, prepared } = spell.system;
  return (level === 0) || !canPrepare || (prepared > 0);
}

/** Later effects of a spell (Call Lightning's next bolts) and forwarded activities spend no slot. */
const spendsSlot = activity => activity.requiresSpellSlot && activity.consumption.spellSlot && (activity.type !== "forward");

function usesSlots(spell) {
  if ( isGranted(spell) ) return false;
  const activities = activitiesOf(spell);
  return activities.length ? activities.some(spendsSlot) : spell.system.canScale;
}

/** The lowest slot left at or above the spell's level. Warlock spells take pact slots first. */
function pickSlot(actor, spell) {
  const candidates = getSlots(actor).filter(s => (s.level >= spell.system.level) && (s.value > 0));
  if ( spell.system.method === "pact" ) candidates.sort((a, b) => (Number(b.pact) - Number(a.pact)) || (a.level - b.level));
  return candidates[0] ?? null;
}

/** Slots a spell can be cast with other than the one a plain click takes. */
function upcastSlots(actor, spell, slots) {
  if ( !spell.system.canScale ) return [];
  const { level } = spell.system;
  const taken = pickSlot(actor, spell);
  return slots.filter(s => (s.value > 0) && ((s.level > level) || ((s.level === level) && (s.key !== taken.key))));
}

function toSpell(actor, spell, slots) {
  const activation = activitiesOf(spell)[0]?.activation?.type;
  const entry = toEntry(spell);
  const needsSlot = usesSlots(spell);
  const hasSlot = slots.some(s => (s.level >= spell.system.level) && (s.value > 0));
  const isFree = activitiesOf(spell).some(a => !spendsSlot(a));
  return {
    ...entry,
    needsSlot,
    isGranted: isGranted(spell),
    unavailable: entry.unavailable || (needsSlot && !hasSlot && !isFree),
    upcast: needsSlot ? upcastSlots(actor, spell, slots) : [],
    tags: {
      bonus: activation === "bonus",
      reaction: activation === "reaction",
      concentration: spell.system.properties.has("concentration"),
      ritual: spell.system.properties.has("ritual")
    }
  };
}

function toLevelColumn(level, spells, slots) {
  const own = slots.filter(s => s.level === level);
  const sum = (list, key) => list.reduce((n, s) => n + s[key], 0);
  return {
    label: level ? game.i18n.format("QHUD.Level", { level }) : game.i18n.localize("QHUD.Cantrips"),
    pips: own.flatMap(s => Array.from({ length: s.max }, (_, i) => ({ full: i < s.value, pact: s.pact }))),
    value: sum(own, "value"),
    max: sum(own, "max"),
    higher: sum(slots.filter(s => s.level > level), "value"),
    spells: spells.sort(byName)
  };
}

/** Columns of the spells menu: one per level, then spells that need no slot, then those granted by items and features. */
export function getSpellColumns(actor) {
  const slots = getSlots(actor);
  const spells = actor.items.filter(i => (i.type === "spell") && isCastable(i)).map(i => toSpell(actor, i, slots));
  const groupOf = spell => {
    if ( spell.isGranted ) return "granted";
    return (spell.level === 0) || spell.needsSlot ? spell.level : "free";
  };
  const groups = Map.groupBy(spells, groupOf);
  const levels = [...groups.keys()].filter(Number.isInteger).sort((a, b) => a - b);
  const columns = levels.map(level => toLevelColumn(level, groups.get(level), slots));
  for ( const [key, label] of [["free", "QHUD.WithoutSlots"], ["granted", "QHUD.FromItems"]] ) {
    if ( groups.has(key) ) columns.push({ label: game.i18n.localize(label), pips: [], spells: groups.get(key).sort(byName) });
  }
  return columns;
}

/** A wizard's rituals need not be prepared. */
export function getRituals(actor) {
  return actor.items.filter(i => (i.type === "spell") && !isGranted(i) && i.system.properties.has("ritual")
    && (isCastable(i) || (i.system.sourceItem === "class:wizard")))
    .map(i => ({ ...toEntry(i), unavailable: false })).sort(byName);
}

export function getSlotSummary(actor) {
  return [...Map.groupBy(getSlots(actor), s => s.level)].map(([level, slots]) => ({
    level, pips: slots.flatMap(s => Array.from({ length: s.max }, (_, i) => ({ full: i < s.value, pact: s.pact })))
  }));
}

export const hasSpells = actor => actor.items.some(i => (i.type === "spell") && isCastable(i));

/* Items, features, rests */

const toGroups = groups => groups.filter(g => g.entries.length).map(g => ({ ...g, entries: g.entries.sort(byName) }));

function itemGroupOf(item) {
  if ( ["weapon", "spell", "feat"].includes(item.type) ) return null;
  // Ammunition is spent by its weapon
  if ( item.system.type?.value === "ammo" ) return null;
  if ( item.type === "consumable" ) return "consumables";
  if ( item.type === "tool" ) return "tools";
  return item.system.activities?.size ? "other" : null;
}

export function getItemGroups(actor) {
  const groups = Map.groupBy(actor.items, itemGroupOf);
  return toGroups([["consumables", "QHUD.Consumables"], ["tools", "QHUD.Tools"], ["other", "QHUD.Other"]].map(([key, label]) => ({
    label: game.i18n.localize(label), entries: (groups.get(key) ?? []).map(item => toEntry(item))
  })));
}

/** Features with uses or something to activate, by origin. */
export function getFeatureGroups(actor) {
  const features = actor.items.filter(i => (i.type === "feat") && (i.system.activities?.size || i.system.uses?.max));
  const groups = Map.groupBy(features, i => i.system.type?.value || "");
  const types = CONFIG.DND5E.featureTypes;
  const order = ["class", "race", "feat"];
  const rank = type => (order.indexOf(type) + 1) || (type in types ? 10 : 20);
  return toGroups([...groups.keys()].sort((a, b) => rank(a) - rank(b)).map(type => ({
    label: game.i18n.localize(types[type]?.label ?? "QHUD.Other"), entries: groups.get(type).map(item => toEntry(item))
  })));
}

export function getRestInfo(actor) {
  const hd = actor.system.attributes?.hd;
  return {
    hitDice: hd?.max ? { value: hd.value, max: hd.max } : null,
    // A dnd5e world setting can leave rests to the GM
    allowed: game.user.isGM || game.settings.get("dnd5e", "allowRests")
  };
}

/* Using things */

/** Would the usage dialog ask something the player should answer: how much to spend, or which concentration to end? */
function hasChoice(actor, activity) {
  if ( !activity.isSpell && activity.consumption?.scaling?.allowed ) return true;
  if ( !activity.requiresConcentration || game.settings.get("dnd5e", "disableConcentration") ) return false;
  const limit = actor.system.attributes?.concentration?.limit ?? 0;
  return (limit > 0) && (actor.concentration.effects.size >= limit);
}

/** dnd5e reads Shift as "skip the roll dialog", the bar as "open it": pass on every key but Shift. */
function withoutShift(event) {
  const { clientX, clientY, altKey, ctrlKey, metaKey } = event;
  return new MouseEvent("click", { clientX, clientY, altKey, ctrlKey, metaKey });
}

const wantsAdvantage = event => event.altKey || event.ctrlKey || event.metaKey;

/** The dialog settings and event for a use from the bar. With Midi-QOL its own fast-forward settings decide the rolls. */
function dialogRules(actor, activity, event) {
  const isForced = !!event?.shiftKey;
  const isQuick = ctx.getSetting("skipDialog") && SIMPLE_ACTIVITY_TYPES.has(activity.type);
  const configure = isForced || !isQuick || hasChoice(actor, activity);
  if ( isForced ) event = withoutShift(event);
  else if ( event && isQuick && !isMidiActive() && !wantsAdvantage(event) ) {
    event = new MouseEvent("click", { clientX: event.clientX, clientY: event.clientY, shiftKey: true });
  }
  return { configure, event };
}

/** @returns {Promise<Activity|null>}  null when the player closes dnd5e's choice window. */
async function chooseActivity(item, activityId) {
  const chosen = activityId ? item.system.activities.get(activityId) : null;
  if ( chosen ) return chosen;
  const usable = activitiesOf(item).filter(a => a.canUse);
  return usable.length > 1 ? dnd5e.applications.activity.ActivityChoiceDialog.create(item) : (usable[0] ?? null);
}

function chooseSlot(actor, spell) {
  const { name, system } = spell;
  const slot = pickSlot(actor, spell);
  if ( !slot ) ui.notifications.warn(game.i18n.format("QHUD.NoSlots", { name }));
  else if ( (slot.level > system.level) && !((system.method === "pact") && slot.pact) ) {
    ui.notifications.info(game.i18n.format("QHUD.HigherSlot", { name, level: slot.level }));
  }
  return slot?.key ?? null;
}

/** Areas and summoned creatures are placed on the canvas: the bar gets out of the way until they are. */
async function useOnCanvas(activity, use) {
  const hasArea = activity.target?.template?.type && activity.target.prompt;
  if ( !hasArea && (activity.type !== "summon") ) return use();
  return ctx.whilePlacing(async done => {
    // Midi-QOL's use() goes on through saves and damage: the placement is over well before
    const hook = Hooks.on("dnd5e.postUseActivity", used => {
      if ( (used.id === activity.id) && (used.item.id === activity.item.id) ) done();
    });
    try { return await use(); }
    finally { Hooks.off("dnd5e.postUseActivity", hook); }
  });
}

/**
 * Use an item or one of its activities from the bar.
 * @param {Actor} actor
 * @param {object} options
 * @param {string} options.itemId
 * @param {string} [options.activityId]
 * @param {string} [options.slot]       Slot key, for spells ("spell2", "pact").
 * @param {boolean} [options.ritual]    Cast as a ritual: no slot is spent.
 * @param {Event} [options.event]
 */
export async function useEntry(actor, { itemId, activityId, slot, ritual=false, event }) {
  const item = actor.items.get(itemId);
  if ( !item ) return;
  if ( !activitiesOf(item).some(a => a.canUse) ) return item.use({ event, legacy: false });
  // The Cast activity makes its own choice among a granted spell's activities
  const activity = isGranted(item) ? activitiesOf(item)[0] : await chooseActivity(item, activityId);
  if ( !activity ) return;

  const { configure, event: rollEvent } = dialogRules(actor, activity, event);
  const usage = { event: rollEvent };
  if ( isGranted(item) ) {
    const cast = item.system.linkedActivity;
    // Shift, which makes the rolls quick, would also skip the choice among several activities
    if ( (activitiesOf(item).length > 1) && !event?.shiftKey ) usage.event = event;
    return useOnCanvas(activity, () => cast.use(usage, { configure }, {}));
  }
  if ( ritual ) usage.consume = { spellSlot: false };
  // A level picked by hand counts even when no slot is spent: it sets the damage of a spell's later effects
  else if ( slot || spendsSlot(activity) ) {
    const key = slot ?? chooseSlot(actor, item);
    if ( !key ) return;
    usage.spell = { slot: key };
  }
  return useOnCanvas(activity, () => activity.use(usage, { configure }, {}));
}

/** @returns {[object, object]}  [config, dialog] for a check, save or death save: same clicks as using an item. */
export function rollOptions(event) {
  if ( event.shiftKey ) return [{ event: withoutShift(event) }, { configure: true }];
  const isQuick = ctx.getSetting("skipDialog") && !isMidiActive() && !wantsAdvantage(event);
  return [{ event }, isQuick ? { configure: false } : {}];
}

/* Basic actions */

export const BASIC_ACTIONS = [
  { id: "dash", icon: "fa-solid fa-person-running" },
  { id: "disengage", icon: "fa-solid fa-person-walking-arrow-loop-left" },
  { id: "dodge", icon: "fa-solid fa-shield-halved", status: "dodging", untilNextTurn: true },
  { id: "help", icon: "fa-solid fa-handshake-angle" },
  { id: "hide", icon: "fa-solid fa-eye-slash", status: "hiding" },
  { id: "ready", icon: "fa-solid fa-hourglass-half" }
];

const UNTIL_NEXT_TURN = "untilNextTurn";

export async function useBasicAction(actor, id) {
  const def = BASIC_ACTIONS.find(b => b.id === id);
  if ( def.status && CONFIG.statusEffects[def.status] ) {
    await actor.toggleStatusEffect(def.status, { active: true });
    const effect = actor.effects.find(e => e.statuses.has(def.status));
    if ( def.untilNextTurn && ctx.getCombatant(actor) ) await effect?.setFlag(ctx.MODULE_ID, UNTIL_NEXT_TURN, true);
  }
  const action = game.i18n.localize(`QHUD.Basics.${id.capitalize()}`);
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: `<p><i class="${def.icon}"></i> ${ctx.esc(game.i18n.format("QHUD.TakesAction", { name: actor.name, action }))}</p>`,
    flags: { [ctx.MODULE_ID]: { basicAction: id } }
  });
}

/** Dodge ends at the start of the creature's next turn. */
export async function endTurnLongEffects(actor) {
  const ids = actor.effects.filter(e => e.flags[ctx.MODULE_ID]?.[UNTIL_NEXT_TURN]).map(e => e.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
}

/* Resources, death saves, checks */

/** A legendary resource, "legact" or "legres", or null when the actor has none. */
export function getResource(actor, key) {
  const res = actor.system.resources?.[key];
  return res?.max ? { max: res.max, spent: res.spent, value: Math.max(0, res.max - res.spent) } : null;
}

export function spendResource(actor, key, delta) {
  const { spent, max } = getResource(actor, key);
  return actor.update({ [`system.resources.${key}.spent`]: Math.clamp(spent + delta, 0, max) });
}

/** Null when the actor has no death save to roll. */
export function getDeathSaves(actor) {
  const { death, hp } = actor.system.attributes;
  if ( (actor.type !== "character") || !death || (hp.value > 0) ) return null;
  const { success=0, failure=0 } = death;
  return (success >= 3) || (failure >= 3) ? null : { success, failure };
}

const signed = n => `${n >= 0 ? "+" : ""}${n}`;

export function getCheckRows(actor) {
  const { abilities={}, skills={} } = actor.system;
  return {
    abilities: Object.entries(CONFIG.DND5E.abilities).filter(([key]) => abilities[key]).map(([key, { label }]) => {
      const { mod=0, save, proficient=0 } = abilities[key];
      return { key, label, mod: signed(mod), save: signed(save?.value ?? mod), saveProf: proficient > 0 };
    }),
    skills: Object.entries(CONFIG.DND5E.skills).filter(([key]) => skills[key]).map(([key, { label }]) => {
      const { total=0, value=0, ability, passive } = skills[key];
      return { key, label, total: signed(total), prof: value, abbr: CONFIG.DND5E.abilities[ability]?.abbreviation ?? ability, passive };
    }).sort((a, b) => a.label.localeCompare(b.label))
  };
}
