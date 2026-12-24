/*
 * Midi-QOL integration, checked against 14.7.4. Beyond its public API it relies on two internals, the first to check
 * after a Midi-QOL update: the marker effects midiBonusActionEffect and midiReactionEffect, and the ReactionDialog
 * application (data, buttons, countdown, submit() and close()).
 */

export function isMidiActive() {
  return !!game.modules.get("midi-qol")?.active && (typeof globalThis.MidiQOL?.hasUsedReaction === "function");
}

const READ = { action: "hasUsedAction", bonus: "hasUsedBonusAction", reaction: "hasUsedReaction" };
const SET = { action: "setActionUsed", bonus: "setBonusActionUsed", reaction: "setReactionUsed" };
const REMOVE = { action: "removeActionUsed", bonus: "removeBonusActionUsed", reaction: "removeReactionUsed" };

const failed = new Set();

/** Ask Midi-QOL something, or fall back. A broken call is reported once: it means its API has changed. */
function ask(what, fn, fallback) {
  try { return fn(); }
  catch ( err ) {
    if ( !failed.has(what) ) console.warn(`Quickened HUD | Midi-QOL: ${what} failed`, err);
    failed.add(what);
    return fallback;
  }
}

/**
 * Does Midi-QOL keep a record of this economy type for this actor? Of actions, always. Of bonus actions and
 * reactions, only when its "enforce" setting covers the actor and the marker effect exists: Midi-QOL creates it when
 * the world starts, so turning the setting on mid-session takes a reload.
 */
export function midiTracks(actor, type) {
  if ( type === "action" ) return true;
  const config = game.settings.get("midi-qol", "ConfigSettings") ?? {};
  const [mode, marker] = (type === "bonus")
    ? [config.enforceBonusActions, MidiQOL.midiBonusActionEffect] : [config.enforceReactions, MidiQOL.midiReactionEffect];
  return !!marker && ["all", "displayOnly", actor.type].includes(mode);
}

/** @returns {boolean}  true = still available. */
export function getMidiEconomy(actor, type) {
  return ask(READ[type], () => !MidiQOL[READ[type]](actor), true);
}

export async function setMidiSpent(actor, type, spent) {
  if ( spent ) return MidiQOL[SET[type]](actor);
  // Without the second argument Midi-QOL leaves its marker effect behind
  return MidiQOL[REMOVE[type]](actor, true);
}

export function isIncapacitated(actor) {
  return ask("checkIncapacitated", () => !!MidiQOL.checkIncapacitated(actor, false, false), false);
}

/** @returns {"normal"|"dis"|"fail"|null}  null when Midi-QOL does not check this activity's range. */
export function getRange(activity, token, targets) {
  return ask("checkActivityRange", () => {
    if ( !MidiQOL.isRangeCheckable(activity) ) return null;
    return MidiQOL.checkActivityRange(activity, token, targets, false)?.result ?? null;
  }, null);
}

let waits = [];

/** Rolls Midi-QOL is waiting for, except this user's own: those already have a window open. */
export function getWaits() {
  return waits.filter(w => w.userId !== game.user.id);
}

export function watchMidi(onChange) {
  Hooks.on("midi-qol.playerWaitsChanged", list => {
    waits = Array.isArray(list) ? list : [];
    onChange();
  });
  // A finished workflow can change slots, uses and economy
  Hooks.on("midi-qol.RollComplete", () => onChange());
}

/**
 * Reaction dialogs open on this client, by actor uuid, oldest first.
 * @type {Map<string, Application[]>}
 */
const dialogs = new Map();

const currentDialog = actor => dialogs.get(actor?.uuid)?.[0] ?? null;

function isReactionDialog(app) {
  const data = app?.data;
  if ( !data?.actor || !Array.isArray(data.activities) ) return false;
  return (app.constructor.name === "ReactionDialog") || !!app.element?.querySelector?.(".midi-qol.reaction");
}

/**
 * The reaction Midi-QOL is offering this actor right now, if any.
 * @returns {{entries: {item: Item, activity: Activity|null}[], text: string, secondsLeft: Function|null}|null}
 */
export function getReactionPrompt(actor) {
  const app = currentDialog(actor);
  if ( !app ) return null;
  const entries = app.data.activities.map(({ id, item }) => {
    const own = actor.items.get(item?.id);
    return own && { item: own, activity: own.system.activities?.get(id) ?? null };
  }).filter(Boolean);
  const div = document.createElement("div");
  div.innerHTML = app.data.content ?? "";
  const text = div.textContent.replace(/\s+/g, " ").trim();
  // Read from the dialog's own countdown: the GM can pause it
  const secondsLeft = (Number(app.data.timeout) > 0) && app.countdown ? () => app.countdown.secondsLeft : null;
  return { entries, text, secondsLeft };
}

/** @returns {boolean}  false when the dialog does not offer it, so the caller uses it normally. */
export function answerReaction(actor, { item, activity }) {
  const app = currentDialog(actor);
  if ( typeof app?.submit !== "function" ) return false;
  const key = `.Item.${item.id}.Activity.${activity?.id ?? ""}`;
  const button = Object.values(app.data.buttons ?? {}).find(b => !b.decline && String(b.key ?? "").includes(key));
  if ( !button ) return false;
  app.submit(button);
  return true;
}

export function declineReaction(actor) {
  currentDialog(actor)?.close();
}

/** A hidden dialog stays open, so Midi-QOL's countdown and answer keep working: only the bar shows the choice. */
export function syncReactionDialogs(hideFor) {
  for ( const app of [...dialogs.values()].flat() ) {
    if ( app.element ) app.element.style.display = hideFor(app.data.actor) ? "none" : "";
  }
}

export function watchReactions(onChange, hideFor) {
  Hooks.on("renderApplicationV2", app => {
    if ( !isReactionDialog(app) ) return;
    const { actor } = app.data;
    const open = dialogs.get(actor.uuid) ?? [];
    if ( open.includes(app) ) return;
    dialogs.set(actor.uuid, [...open, app]);
    // At once, or the window would flash before the bar redraws
    if ( hideFor(actor) ) app.element.style.display = "none";
    onChange();
  });
  Hooks.on("closeApplicationV2", app => {
    if ( !isReactionDialog(app) ) return;
    const { uuid } = app.data.actor;
    const open = (dialogs.get(uuid) ?? []).filter(a => a !== app);
    if ( open.length ) dialogs.set(uuid, open);
    else dialogs.delete(uuid);
    onChange();
  });
}

export function getReactionTimeout() {
  const seconds = Number(game.settings.get("midi-qol", "ConfigSettings")?.reactionTimeout);
  return Number.isFinite(seconds) ? seconds : null;
}
