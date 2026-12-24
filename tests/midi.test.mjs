import { Collection } from "./foundry.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerReaction, declineReaction, getReactionPrompt, syncReactionDialogs, watchReactions } from "../systems/dnd5e/midi.mjs";

const hooks = {};
Hooks.on = (name, fn) => { hooks[name] = fn; };
document.createElement = () => ({ set innerHTML(html) { this.textContent = html.replace(/<[^>]+>/g, ""); } });

const activities = Collection.from([{ id: "one" }, { id: "two" }]);
const actor = { uuid: "Actor.a", items: Collection.from([{ id: "x", system: { activities } }]) };
watchReactions(() => {}, () => true);

class ReactionDialog {
  constructor(content) {
    this.element = { style: { display: "" } };
    this.countdown = { secondsLeft: 12 };
    this.data = {
      actor, content, timeout: 20, activities: [{ id: "one", item: { id: "x" } }, { id: "two", item: { id: "x" } }],
      buttons: { a: { key: "Actor.a.Item.x.Activity.one" }, b: { key: "Actor.a.Item.x.Activity.two" }, none: { decline: true } }
    };
    hooks.renderApplicationV2(this);
  }
  submit(button) { this.answer = button.key; this.close(); }
  close() { hooks.closeApplicationV2(this); }
}

test("two reactions for one character are answered in turn", () => {
  const first = new ReactionDialog("<p>First</p>");
  const second = new ReactionDialog("<p>Second</p>");
  const prompt = getReactionPrompt(actor);
  assert.deepEqual([prompt.text, prompt.secondsLeft(), prompt.entries.length], ["First", 12, 2]);
  assert.equal(answerReaction(actor, prompt.entries[1]), true);
  assert.match(first.answer, /two$/);
  assert.equal(getReactionPrompt(actor).text, "Second");
  syncReactionDialogs(() => false);
  assert.equal(second.element.style.display, "");
  declineReaction(actor);
  assert.equal(getReactionPrompt(actor), null);
});
