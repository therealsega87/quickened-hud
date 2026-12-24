import { Collection, settings } from "./foundry.mjs";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chooseOffer, currentOffer, findOffered, offerReaction, releaseHiddenOffers, setupOffers } from "../scripts/core/offers.mjs";

const item = id => ({ id, documentName: "Item", system: {} });
const actor = { documentName: "Actor", uuid: "Actor.a", items: Collection.from([item("shield"), item("parry")]) };
let isOnBar = true;
setupOffers({ isOnBar: () => isOnBar, rerender() {} });

beforeEach(() => {
  isOnBar = true;
  settings.reactionsInBar = true;
});

test("choosing answers with the item and the slot", async () => {
  const answer = offerReaction({ actor, items: ["shield", "parry"] });
  const offer = currentOffer(actor);
  chooseOffer(offer, findOffered(offer.entries, { itemId: "parry" }), { slot: "spell2" });
  const { status, item: chosen, slot } = await answer;
  assert.deepEqual([status, chosen.id, slot], ["chosen", "parry", "spell2"]);
});

test("each activity of an item is an offer of its own", () => {
  const entries = [{ item: item("x"), activity: { id: "one" } }, { item: item("x"), activity: { id: "two" } }];
  assert.equal(findOffered(entries, { itemId: "x", activityId: "two" }), entries[1]);
  assert.equal(findOffered(entries, { itemId: "x", activityId: "three" }), null);
  assert.equal(findOffered(entries, { itemId: "x" }), entries[0]);
});

test("unavailable when the bar cannot show it, or stops showing it", async () => {
  settings.reactionsInBar = false;
  assert.equal((await offerReaction({ actor, items: ["shield"] })).status, "unavailable");
  settings.reactionsInBar = true;
  assert.equal((await offerReaction({ actor, items: ["other"] })).status, "unavailable");
  const answer = offerReaction({ actor, items: ["shield"] });
  isOnBar = false;
  releaseHiddenOffers();
  assert.equal((await answer).status, "unavailable");
});

test("timeouts and withdrawals", async () => {
  assert.equal((await offerReaction({ actor, items: ["shield"], timeout: 0.01 })).status, "timeout");
  const controller = new AbortController();
  const answer = offerReaction({ actor, items: ["shield"], signal: controller.signal, timeout: Infinity });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(currentOffer(actor));
  controller.abort();
  assert.equal((await answer).status, "cancelled");
});
