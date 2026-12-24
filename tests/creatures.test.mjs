import { Collection } from "./foundry.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { getCreatures } from "../scripts/core/creatures.mjs";

const adapter = { isSupportedActor: () => true };
let made = 0;

function setScene(tokens) {
  game.combat = null;
  canvas.scene = {
    id: `s${++made}`,
    tokens: Collection.from(tokens),
    async updateEmbeddedDocuments(type, updates) {
      for ( const u of updates ) this.tokens.get(u._id).flags["quickened-hud"] = { number: u["flags.quickened-hud.number"] };
    }
  };
  for ( const token of tokens ) token.parent = canvas.scene;
}

const goblin = (name="Goblin", flags={}) => {
  const id = `t${++made}`;
  return { id, uuid: `Token.${id}`, name, flags, actor: { id, isOwner: true, hasPlayerOwner: false } };
};
const names = () => getCreatures(adapter).map(c => c.name);

game.user = { id: "gm", isGM: true };
game.users = { activeGM: { isSelf: true } };

test("creatures with the same name are numbered, a single one is not", () => {
  setScene([goblin(), goblin(), goblin("Ogre")]);
  assert.deepEqual(names(), ["Goblin #1", "Goblin #2", "Ogre"]);
});

test("numbers survive a removal, and a newcomer takes the next one", () => {
  const tokens = [goblin(), goblin(), goblin()];
  setScene(tokens);
  names();
  canvas.scene.tokens.delete(tokens[0].id);
  assert.deepEqual(names(), ["Goblin #2", "Goblin #3"]);
  const extra = goblin();
  extra.parent = canvas.scene;
  canvas.scene.tokens.set(extra.id, extra);
  assert.deepEqual(names(), ["Goblin #2", "Goblin #3", "Goblin #4"]);
});

test("a copied token gets a number of its own", () => {
  setScene([goblin("Goblin", { "quickened-hud": { number: 1 } }), goblin("Goblin", { "quickened-hud": { number: 1 } })]);
  assert.deepEqual(names(), ["Goblin #1", "Goblin #2"]);
});

test("in combat the list follows the turn order and keeps the numbers", () => {
  const tokens = [goblin(), goblin(), goblin()];
  setScene(tokens);
  names();
  game.combat = { started: true, turns: [tokens[2], tokens[0]].map(token => ({ id: token.id, token, actor: token.actor })) };
  assert.deepEqual(names(), ["Goblin #3", "Goblin #1"]);
});

test("a fight on another scene keeps its numbers", () => {
  const tokens = [goblin("Goblin", { "quickened-hud": { number: 2 } }), goblin("Goblin", { "quickened-hud": { number: 5 } })];
  setScene(tokens);
  const turns = tokens.map(token => ({ id: token.id, token, actor: token.actor }));
  setScene([goblin()]);
  game.combat = { started: true, turns };
  assert.deepEqual(names(), ["Goblin #2", "Goblin #5"]);
});
