import { actorOf, startCombat } from "./foundry.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { getCombatant, getEconomy, setEconomyAdapter, setSpent } from "../scripts/core/economy.mjs";

setEconomyAdapter({ columns: [{ id: "action", economy: true }, { id: "reaction", economy: true }, { id: "legendary" }] });

test("an action comes back on the next own turn, not before", async () => {
  const combat = startCombat(["a", "b", "c"], { turn: 1 });
  await setSpent(actorOf("b"), "action", true);
  assert.equal(getEconomy(actorOf("b")).action, false);
  Object.assign(combat, { round: 2, turn: 0 });
  assert.equal(getEconomy(actorOf("b")).action, false);
  combat.turn = 1;
  assert.equal(getEconomy(actorOf("b")).action, true);
});

test("a reaction before the own turn comes back that same round", async () => {
  const combat = startCombat(["a", "b", "c"], { turn: 0 });
  await setSpent(actorOf("c"), "reaction", true);
  combat.turn = 1;
  assert.equal(getEconomy(actorOf("c")).reaction, false);
  combat.turn = 2;
  assert.equal(getEconomy(actorOf("c")).reaction, true);
});

test("a reinforcement ahead in the order does not give an action back", async () => {
  const combat = startCombat(["a", "b", "c"], { turn: 1 });
  await setSpent(actorOf("b"), "action", true);
  combat.order(["a", "new", "b", "c"]);
  combat.turn = 2;
  assert.equal(getEconomy(actorOf("b")).action, false);
});

test("a reaction comes back on the own turn after earlier combatants are removed", async () => {
  const combat = startCombat(["a", "b", "c", "d"], { turn: 2 });
  await setSpent(actorOf("d"), "reaction", true);
  combat.order(["c", "d"]);
  combat.turn = 0;
  assert.equal(getEconomy(actorOf("d")).reaction, false);
  combat.turn = 1;
  assert.equal(getEconomy(actorOf("d")).reaction, true);
});

test("a use recorded by 0.9.0 is still understood", () => {
  const combat = startCombat(["a", "b"], { turn: 1 });
  combat.turns[1].flags["quickened-hud"] = { economy: { action: { round: 1, turn: 1 } } };
  assert.equal(getEconomy(actorOf("b")).action, false);
  Object.assign(combat, { round: 2, turn: 1 });
  assert.equal(getEconomy(actorOf("b")).action, true);
});

test("clearing by hand, untracked columns, no combat", async () => {
  startCombat(["a"]);
  await setSpent(actorOf("a"), "action", true);
  await setSpent(actorOf("a"), "action", false);
  assert.deepEqual(getEconomy(actorOf("a")), { action: true, reaction: true });
  game.combat = null;
  game.combats.clear();
  assert.equal(getEconomy(actorOf("a")), null);
});

test("a fight that is not on screen counts too", () => {
  const other = startCombat(["a"]);
  game.combat = null;
  assert.equal(getCombatant(actorOf("a")).combat, other);
});
