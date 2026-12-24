import { Collection, notices, settings } from "./foundry.mjs";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { setContext } from "../systems/dnd5e/context.mjs";
import { getColumnEntries, getSpellColumns, useEntry } from "../systems/dnd5e/data.mjs";

setContext({ getSetting: key => settings[key], whilePlacing: fn => fn(() => {}), esc: String });

let used = [];
beforeEach(() => {
  used = [];
  notices.length = 0;
  Object.assign(settings, { skipDialog: true, disableConcentration: false });
});

const click = keys => ({ clientX: 0, clientY: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...keys });

function activity(id, type="utility", extra={}) {
  return {
    id, type, name: id, canUse: true, activation: { type: "action" }, consumption: { spellSlot: true, targets: [] },
    async use(usage, dialog) { used.push({ id, usage, dialog }); }, ...extra
  };
}

function item(id, type, activities, system={}, flags={}) {
  const made = { id, uuid: `Item.${id}`, name: id, img: "", type, flags };
  for ( const a of activities ) Object.assign(a, { item: made, isSpell: type === "spell", requiresSpellSlot: (type === "spell") && (system.level > 0) });
  made.system = { activities: Object.assign(Collection.from(activities), {}), properties: new Set(), ...system };
  return made;
}

const spell = (id, level, activities=[activity(`${id}-use`)], system={}, flags={}) => item(id, "spell", activities, {
  level, method: "spell", canPrepare: true, canScale: level > 0, prepared: 1, ...system
}, flags);

function caster(items, spells={}, type="character") {
  const actor = {
    type, statuses: new Set(), concentration: { effects: new Set() },
    system: { spells, attributes: { concentration: { limit: 1 } }, favorites: [] }, items: Collection.from(items)
  };
  for ( const i of items ) i.actor = actor;
  return actor;
}

const slot = (level, value, extra={}) => ({ level, value, max: Math.max(value, 1), ...extra });

test("a click takes the lowest slot left, and says so when it is a higher one", async () => {
  const actor = caster([spell("shield", 1)], { spell1: slot(1, 0), spell2: slot(2, 1), spell3: slot(3, 1) });
  await useEntry(actor, { itemId: "shield", event: click() });
  assert.equal(used[0].usage.spell.slot, "spell2");
  assert.equal(notices.length, 1);
});

test("a chosen level wins, and with no slot left nothing is cast", async () => {
  const actor = caster([spell("shield", 1)], { spell1: slot(1, 1), spell3: slot(3, 1) });
  await useEntry(actor, { itemId: "shield", slot: "spell3", event: click() });
  assert.equal(used[0].usage.spell.slot, "spell3");
  actor.system.spells = { spell1: slot(1, 0) };
  await useEntry(actor, { itemId: "shield", event: click() });
  assert.equal(used.length, 1);
});

test("an effect that spends no slot works with none left", async () => {
  const bolt = activity("bolt", "save", { consumption: { spellSlot: false, targets: [] } });
  const actor = caster([spell("storm", 3, [activity("cast"), bolt])], { spell3: slot(3, 0) });
  await useEntry(actor, { itemId: "storm", activityId: "bolt", event: click() });
  assert.equal(used[0].id, "bolt");
  assert.equal(used[0].usage.spell, undefined);
});

test("a level picked by hand reaches an effect that spends no slot", async () => {
  const bolt = activity("bolt", "save", { consumption: { spellSlot: false, targets: [] } });
  const actor = caster([spell("storm", 3, [bolt])], { spell3: slot(3, 0), spell5: slot(5, 1) });
  await useEntry(actor, { itemId: "storm", slot: "spell5", event: click() });
  assert.deepEqual(used[0].usage.spell, { slot: "spell5" });
});

test("a granted spell with several activities still asks which", async () => {
  const cast = activity("cast");
  const one = spell("wand", 3, [activity("first")], { linkedActivity: cast }, { dnd5e: { cachedFor: "x" } });
  const many = spell("staff", 3, [activity("first"), activity("second")], { linkedActivity: cast }, { dnd5e: { cachedFor: "x" } });
  const actor = caster([one, many]);
  await useEntry(actor, { itemId: "wand", event: click() });
  await useEntry(actor, { itemId: "staff", event: click() });
  assert.deepEqual(used.map(u => [u.id, u.usage.event.shiftKey]), [["cast", true], ["cast", false]]);
});

test("rituals spend no slot, warlock spells take pact slots first", async () => {
  const actor = caster([spell("alarm", 1), spell("hex", 1, undefined, { method: "pact" })], { spell1: slot(1, 1), pact: slot(2, 1, { type: "pact" }) });
  await useEntry(actor, { itemId: "alarm", ritual: true, event: click() });
  assert.deepEqual(used[0].usage.consume, { spellSlot: false });
  await useEntry(actor, { itemId: "hex", event: click() });
  assert.equal(used[1].usage.spell.slot, "pact");
  assert.equal(notices.length, 0);
});

test("the dialog opens only when there is something to choose", async () => {
  const pool = activity("pool", "heal", { consumption: { scaling: { allowed: true }, targets: [] } });
  const focus = activity("focus", "utility", { requiresConcentration: true });
  const actor = caster([item("hands", "feat", [pool]), item("jab", "feat", [activity("jab-use")]), spell("bless", 0, [focus])]);
  const configured = async (itemId, keys) => {
    await useEntry(actor, { itemId, event: click(keys) });
    return used.at(-1).dialog.configure;
  };
  assert.equal(await configured("hands"), true);
  assert.equal(await configured("jab"), false);
  assert.equal(await configured("jab", { shiftKey: true }), true);
  assert.equal(await configured("bless"), false);
  actor.concentration.effects.add({});
  assert.equal(await configured("bless"), true);
  settings.skipDialog = false;
  assert.equal(await configured("jab"), true);
});

test("Shift opens the dialog without fast-forwarding, and keeps advantage", async () => {
  const actor = caster([item("jab", "feat", [activity("jab-use")])]);
  await useEntry(actor, { itemId: "jab", event: click({ shiftKey: true, altKey: true }) });
  const { event } = used[0].usage;
  assert.deepEqual([event.shiftKey, event.altKey], [false, true]);
});

test("the spells menu: normal and pact slots, limited uses, spells from items", () => {
  const cast = { displayInSpellbook: true, uses: { value: 2, max: 3 }, consumption: { targets: [{ type: "activityUses" }] } };
  const actor = caster([
    spell("shield", 1), spell("gift", 2, undefined, { method: "innate", canPrepare: false, canScale: false, uses: { value: 0, max: "1" } }),
    spell("wand", 3, undefined, { prepared: 0, linkedActivity: cast }, { dnd5e: { cachedFor: "x" } })
  ], { spell1: slot(1, 1), spell2: slot(2, 1), pact: slot(2, 1, { type: "pact" }) });
  for ( const i of actor.items ) for ( const a of i.system.activities ) a.requiresSpellSlot = i.system.canScale;
  const [level1, free, granted] = getSpellColumns(actor);
  assert.deepEqual(level1.spells[0].upcast.map(s => s.key), ["spell2", "pact"]);
  assert.deepEqual(free.spells[0].uses, { value: 0, max: 1 });
  assert.equal(granted.spells[0].name, "wand");
  assert.deepEqual(granted.spells[0].uses, { value: 2, max: 3 });
});

test("a monster's ability shows in the column of each of its activities", () => {
  const claw = activity("claw");
  const leap = activity("leap", "utility", { activation: { type: "bonus" } });
  const parry = item("parry", "feat", [activity("note", "utility", { activation: { type: "special" } }), activity("parry-use", "utility", { activation: { type: "reaction" } })]);
  const columns = getColumnEntries(caster([item("pounce", "feat", [claw, leap]), parry], {}, "npc"));
  assert.deepEqual(Object.fromEntries(Object.entries(columns).map(([k, list]) => [k, list.map(e => e.activityId)])),
    { action: ["claw"], bonus: ["leap"], reaction: ["parry-use"], legendary: [] });
});

test("favorites come first, and nothing shows twice", () => {
  const actor = caster([item("sword", "weapon", [activity("swing", "attack")], { equipped: true }), item("dash", "feat", [activity("dash-use")])]);
  actor.system.favorites = [{ type: "item", id: ".Item.dash" }, { type: "activity", id: ".Item.sword.Activity.swing" }];
  assert.deepEqual(getColumnEntries(actor).action.map(e => e.itemId), ["dash", "sword"]);
});

test("a whole item offered as a reaction shows once", () => {
  const parry = item("parry", "feat", [activity("note", "utility", { activation: { type: "special" } }), activity("parry-use", "utility", { activation: { type: "reaction" } })]);
  assert.equal(getColumnEntries(caster([parry], {}, "npc"), [{ item: parry, activity: null }]).reaction.length, 1);
});
