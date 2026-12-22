/**
 * Reactions offered by other modules, through game.modules.get("quickened-hud").api.offerReaction().
 *
 * The bar only shows the choice: the calling module uses the chosen item itself. Whenever the bar cannot
 * show an offer, or stops being able to, the answer is "unavailable" and the module opens its own window.
 */
import { getSetting } from "./settings.mjs";

/**
 * @typedef {object} ReactionAnswer
 * @property {"chosen"|"declined"|"timeout"|"cancelled"|"unavailable"} status
 * @property {Item} [item]          With "chosen".
 * @property {Activity} [activity]  With "chosen", when the system has activities.
 */

/** Open offers, oldest first. The bar shows an actor's oldest one. */
const offers = [];

let isOnBar = () => false;
let rerender = () => {};

/** Called once by the entry point. */
export function setupOffers(options) {
  ({ isOnBar, rerender } = options);
}

/** An Item or Activity, given as document, uuid or item id, as {item, activity} of this actor. */
function resolveEntry(actor, ref) {
  const doc = (typeof ref === "string") ? (actor.items.get(ref) ?? fromUuidSync(ref, { strict: false })) : ref;
  const isItem = doc?.documentName === "Item";
  const item = actor.items.get(isItem ? doc.id : doc?.item?.id);
  return item ? { item, activity: isItem ? null : doc } : null;
}

/**
 * Offer a character a reaction in the bar, on the client of the player who must choose.
 * @param {object} options
 * @param {Actor|Token|TokenDocument|string} options.actor  Who reacts (a string is a uuid).
 * @param {(Item|Activity|string)[]} options.items          What it can use, from its own items.
 * @param {string} [options.text]                           What triggered it, shown on the strip.
 * @param {number} [options.timeout]                        Seconds to answer. Default: no limit.
 * @param {AbortSignal} [options.signal]                    Withdraws the offer: the answer is "cancelled".
 * @returns {Promise<ReactionAnswer>}
 */
export function offerReaction({ actor, items, text="", timeout=null, signal=null }={}) {
  if ( typeof actor === "string" ) actor = fromUuidSync(actor, { strict: false });
  actor = actor?.actor ?? actor;
  if ( signal?.aborted ) return Promise.resolve({ status: "cancelled" });
  const entries = (actor?.documentName === "Actor") ? (items ?? []).map(i => resolveEntry(actor, i)).filter(Boolean) : [];
  if ( !entries.length || !getSetting("reactionsInBar") || !isOnBar(actor) ) return Promise.resolve({ status: "unavailable" });

  return new Promise(resolve => {
    const seconds = Number(timeout) > 0 ? Number(timeout) : null;
    const offer = {
      actor, entries, text: String(text ?? ""),
      itemIds: new Set(entries.map(e => e.item.id)),
      deadline: seconds ? Date.now() + (seconds * 1000) : null,
      settle(answer) {
        const i = offers.indexOf(offer);
        if ( i < 0 ) return;
        offers.splice(i, 1);
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        resolve(answer);
        rerender();
      }
    };
    const onAbort = () => offer.settle({ status: "cancelled" });
    const timer = seconds ? setTimeout(() => offer.settle({ status: "timeout" }), seconds * 1000) : null;
    signal?.addEventListener("abort", onAbort);
    offers.push(offer);
    rerender();
  });
}

/** The offer to show for this actor, if any. */
export function currentOffer(actor) {
  return offers.find(o => o.actor.uuid === actor.uuid) ?? null;
}

/** Answer an offer with one of its items. */
export function chooseOffer(offer, itemId, activityId) {
  const entry = offer.entries.find(e => (e.item.id === itemId) && (!e.activity || (e.activity.id === activityId)))
    ?? offer.entries.find(e => e.item.id === itemId);
  offer.settle({ status: "chosen", item: entry.item, activity: entry.activity ?? entry.item.system.activities?.get(activityId) ?? null });
}

/** After each redraw: hand back to their modules the offers the bar no longer shows. */
export function releaseHiddenOffers() {
  for ( const offer of [...offers] ) {
    if ( !getSetting("reactionsInBar") || !isOnBar(offer.actor) ) offer.settle({ status: "unavailable" });
  }
}
