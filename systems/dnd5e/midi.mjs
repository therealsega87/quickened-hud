/**
 * Midi-QOL integration. Optional: nothing here runs when Midi-QOL is not active.
 *
 * Most of it uses Midi-QOL's public API (globalThis.MidiQOL) and its hooks. Two parts rely on
 * internals, checked against Midi-QOL 14.7.2, and are the first to check after a Midi-QOL update:
 * - midiTracks: the marker effects MidiQOL.midiBonusActionEffect / midiReactionEffect;
 * - reaction prompts: the ReactionDialog application (its data, buttons and submit()).
 */

/** Is Midi-QOL active with the API this module needs? */
export function isMidiActive() {
  return !!game.modules.get("midi-qol")?.active && (typeof globalThis.MidiQOL?.hasUsedReaction === "function");
}

const READ = { action: "hasUsedAction", bonus: "hasUsedBonusAction", reaction: "hasUsedReaction" };
const SET = { action: "setActionUsed", bonus: "setBonusActionUsed", reaction: "setReactionUsed" };
const REMOVE = { action: "removeActionUsed", bonus: "removeBonusActionUsed", reaction: "removeReactionUsed" };

/**
 * Does Midi-QOL keep a record of this economy type for this actor?
 * It always records actions. Bonus actions and reactions it records only when:
 * - its "enforce" setting for them is "all", "displayOnly" or this actor's type, and
 * - the marker effect it uses for them exists. Midi-QOL creates it when the world starts with
 *   "enforce" on, so turning the setting on mid-session only takes effect after a reload.
 * Otherwise Quickened HUD keeps its own record.
 * @param {Actor} actor
 * @param {string} type
 */
export function midiTracks(actor, type) {
  if ( type === "action" ) return true;
  const config = game.settings.get("midi-qol", "ConfigSettings") ?? {};
  const mode = (type === "bonus") ? config.enforceBonusActions : (type === "reaction") ? config.enforceReactions : null;
  const enforced = ["all", "displayOnly"].includes(mode) || (mode === actor?.type);
  const marker = (type === "bonus") ? globalThis.MidiQOL?.midiBonusActionEffect : globalThis.MidiQOL?.midiReactionEffect;
  return enforced && !!marker;
}

/**
 * One economy type as Midi-QOL records it.
 * @param {Actor} actor
 * @param {string} type
 * @returns {boolean}  true = still available.
 */
export function getMidiEconomy(actor, type) {
  try { return !globalThis.MidiQOL[READ[type]](actor); }
  catch { return true; }
}

/**
 * Mark or clear an economy type through Midi-QOL, so both modules agree.
 * @param {Actor} actor
 * @param {string} type
 * @param {boolean} spent
 */
export async function setMidiSpent(actor, type, spent) {
  const fn = spent ? SET[type] : REMOVE[type];
  if ( !fn ) return;
  // Clearing by hand is deliberate: force it even where Midi-QOL would refuse
  return spent ? globalThis.MidiQOL[fn](actor) : globalThis.MidiQOL[fn](actor, true);
}

/**
 * Is the actor unable to act (incapacitated, unconscious...)?
 * @param {Actor} actor
 * @returns {boolean}
 */
export function isIncapacitated(actor) {
  try { return !!globalThis.MidiQOL.checkIncapacitated(actor, false, false); }
  catch { return false; }
}

/**
 * Range of an activity against the current targets, as Midi-QOL checks it.
 * @param {Activity} activity
 * @param {Token} token        The acting token.
 * @param {Token[]} targets
 * @returns {"normal"|"dis"|"fail"|null}  null when it cannot be checked.
 */
export function getRange(activity, token, targets) {
  if ( !activity || !token || !targets.length ) return null;
  try {
    if ( !globalThis.MidiQOL.isRangeCheckable(activity) ) return null;
    return globalThis.MidiQOL.checkActivityRange(activity, token, targets, false)?.result ?? null;
  } catch { return null; }
}

/* -------------------------------------------- */
/*  Player waits                                */
/* -------------------------------------------- */

/** Rolls Midi-QOL is waiting for (saves, checks), as last announced. */
let waits = [];

/**
 * The waits to show this user: not the rolls they have to make themselves, which already have a window open.
 * @returns {object[]}
 */
export function getWaits() {
  return waits.filter(w => w.userId !== game.user.id);
}

/**
 * Listen to Midi-QOL's player waits and call back when they change.
 * @param {Function} onChange
 */
export function watchMidi(onChange) {
  Hooks.on("midi-qol.playerWaitsChanged", list => {
    waits = Array.isArray(list) ? list : [];
    onChange();
  });
  // A finished workflow can change slots, uses and economy
  Hooks.on("midi-qol.RollComplete", () => onChange());
}

/* -------------------------------------------- */
/*  Reaction prompts                            */
/* -------------------------------------------- */

/**
 * Reaction dialogs Midi-QOL has open on this client, by actor uuid.
 * @type {Map<string, Application>}
 */
const prompts = new Map();

/** Is this application one of Midi-QOL's reaction dialogs? */
function isReactionDialog(app) {
  const data = app?.data;
  if ( !data?.actor || !Array.isArray(data.activities) ) return false;
  return (app.constructor?.name === "ReactionDialog") || !!app.element?.querySelector?.(".midi-qol.reaction");
}

/**
 * The reaction Midi-QOL is offering this actor right now, if any.
 * @param {Actor} actor
 * @returns {{itemIds: Set<string>, entries: {item: Item, activity: Activity|null}[], text: string, deadline: number|null}|null}
 */
export function getReactionPrompt(actor) {
  const app = actor && prompts.get(actor.uuid);
  if ( !app ) return null;
  // The bar's own items, so the offered reactions can be shown even when they are not favorites
  const entries = [];
  for ( const a of app.data.activities ) {
    const item = actor.items.get(a.item?.id);
    if ( item ) entries.push({ item, activity: item.system.activities?.get(a.id) ?? null });
  }
  // What triggered it ("Rend - Attack roll 23") and when Midi-QOL stops waiting
  const div = document.createElement("div");
  div.innerHTML = app.data.content ?? "";
  const text = div.textContent.replace(/\s+/g, " ").trim();
  const seconds = Number(app.data.timeout);
  const deadline = (Number.isFinite(seconds) && (seconds > 0)) ? (app.startTime ?? Date.now()) + (seconds * 1000) : null;
  return { itemIds: new Set(entries.map(e => e.item.id)), entries, text, deadline };
}

/**
 * Answer the open reaction dialog with an item of the bar, as if its button were clicked.
 * @param {Actor} actor
 * @param {string} itemId
 * @returns {boolean}  false when no dialog offers that item, so the caller uses it normally.
 */
export function answerReaction(actor, itemId) {
  const app = actor && prompts.get(actor.uuid);
  const buttons = app?.data?.buttons;
  if ( !buttons || (typeof app.submit !== "function") ) return false;
  const button = Object.values(buttons).find(b => !b.decline && String(b.key ?? "").includes(`.Item.${itemId}.`));
  if ( !button ) return false;
  app.submit(button);
  return true;
}

/**
 * Decline the open reaction, as the dialog's "No reaction" button does.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function declineReaction(actor) {
  const app = actor && prompts.get(actor.uuid);
  if ( !app ) return false;
  app.close();
  return true;
}

/**
 * Hide or show each open reaction dialog. A hidden dialog stays open, so Midi-QOL's countdown
 * and answer keep working: only the bar shows the choice.
 * @param {Function} hideFor  (actor) => boolean: hide the dialog for this actor?
 */
export function syncReactionDialogs(hideFor) {
  for ( const app of prompts.values() ) {
    if ( !app.element ) continue;
    const hide = !!hideFor(app.data.actor);
    app.element.style.display = hide ? "none" : "";
  }
}

/**
 * Follow Midi-QOL's reaction dialogs and call back when one opens or closes.
 * @param {Function} onChange
 * @param {Function} [hideFor]  (actor) => boolean: hide a new dialog at once, before the bar redraws.
 */
export function watchReactions(onChange, hideFor=null) {
  Hooks.on("renderApplicationV2", app => {
    if ( !isReactionDialog(app) || (prompts.get(app.data.actor.uuid) === app) ) return;
    prompts.set(app.data.actor.uuid, app);
    if ( hideFor?.(app.data.actor) && app.element ) app.element.style.display = "none";
    onChange();
  });
  Hooks.on("closeApplicationV2", app => {
    if ( !isReactionDialog(app) || (prompts.get(app.data.actor.uuid) !== app) ) return;
    prompts.delete(app.data.actor.uuid);
    onChange();
  });
}

/** Seconds Midi-QOL gives a player to choose a reaction (world setting). */
export function getReactionTimeout() {
  const seconds = Number(game.settings.get("midi-qol", "ConfigSettings")?.reactionTimeout);
  return Number.isFinite(seconds) ? seconds : null;
}
