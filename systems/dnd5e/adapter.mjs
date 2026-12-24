import ctx, { setContext } from "./context.mjs";
import {
  ECONOMY, endTurnLongEffects, getColumnEntries, getDeathSaves, getFeatureGroups, getItemGroups, getResource, getVitals, hasSpells,
  rollOptions, spendResource, useBasicAction, useEntry
} from "./data.mjs";
import {
  answerReaction, declineReaction, getMidiEconomy, getRange, getReactionPrompt, getReactionTimeout, getWaits,
  isIncapacitated, isMidiActive, midiTracks, setMidiSpent, syncReactionDialogs, watchMidi, watchReactions
} from "./midi.mjs";
import {
  buildBasicFlyout, buildChecksFlyout, buildFeaturesFlyout, buildItemsFlyout, buildRestFlyout, buildSpellsFlyout, renderDeathButton,
  renderInitiativeButton, renderSpellsButton
} from "./views.mjs";

/** How long Midi-QOL gets to cancel a use, or to record it itself, before the bar marks it. */
const MIDI_SETTLE_MS = 500;

/** A use Midi-QOL cancels later than that, within this time, is taken back. */
const MIDI_CANCEL_MS = 5000;

const KEY_HINTS = ["QHUD.Keys.Use", "QHUD.Keys.Dialog", "QHUD.Keys.AdvDis", "QHUD.Keys.Sheet"];

/** Below this, Midi-QOL's reaction timeout is too short to answer from the bar. */
const MIN_REACTION_SECONDS = 10;

/** dnd5e adds "incapacitated" for most of these, but "dead" does not imply it. */
const INCAPACITATING = ["incapacitated", "stunned", "paralyzed", "petrified", "unconscious", "dead"];

const RANGE_CLASS = { fail: "out-of-range", dis: "long-range" };

/** Midi-QOL's own reaction window is the safety net: hidden only while the bar shows that actor. */
const isAnsweredInBar = actor => ctx.getSetting("reactionsInBar") && ctx.isOnBar(actor);

function cannotAct(actor) {
  if ( INCAPACITATING.some(s => actor.statuses.has(s)) ) return true;
  const hp = actor.system.attributes?.hp;
  if ( hp?.max && (hp.value <= 0) ) return true;
  return isMidiActive() && isIncapacitated(actor);
}

/** Checks activities against the user's targets, from the actor's token. */
function rangeChecker(actor) {
  const token = actor.token?.object ?? canvas.tokens?.controlled.find(t => t.actor === actor) ?? actor.getActiveTokens()[0];
  const targets = [...game.user.targets];
  if ( !token || !targets.length ) return () => null;
  const cache = new Map();
  return activity => {
    if ( !activity ) return null;
    // Not by id: dnd5e gives most items' first activity the same one
    if ( !cache.has(activity.uuid) ) cache.set(activity.uuid, getRange(activity, token, targets));
    return cache.get(activity.uuid);
  };
}

/** This hook fires only on the client that used the activity, so nothing is written twice. */
function trackUse(activity, usage, results) {
  const { actor, activation } = activity;
  const type = activation?.type;
  if ( !ECONOMY.includes(type) || !actor || !ctx.getCombatant(actor) ) return;
  if ( !isMidiActive() ) {
    // Off-turn an attack or a readied action takes the reaction
    const spent = (type === "action") && !ctx.isActorsTurn(actor) ? "reaction" : type;
    return markSpent(actor, spent, true);
  }

  // Midi-QOL may still cancel the use (no target, out of range...) and delete its chat card. Otherwise it records
  // actions on its own, but not every one, so the bar marks what is still available
  const cardId = results?.message?.id;
  setTimeout(() => {
    if ( (cardId && !game.messages.has(cardId)) || !ctx.getEconomy(actor)?.[type] ) return;
    markSpent(actor, type, true);
    if ( cardId ) takeBackIfCancelled(actor, type, cardId);
  }, MIDI_SETTLE_MS);
}

const markSpent = (actor, type, spent) => ctx.setSpent(actor, type, spent).catch(err => ctx.reportError("Could not mark a use", err));

function takeBackIfCancelled(actor, type, cardId) {
  const hook = Hooks.on("deleteChatMessage", message => { if ( message.id === cardId ) markSpent(actor, type, false); });
  setTimeout(() => Hooks.off("deleteChatMessage", hook), MIDI_CANCEL_MS);
}

const PLANNING_CHECK_MS = 300;

/** No hook tells when a teleport is cancelled: watch Foundry's movement planning instead. */
async function movementPlanned() {
  do await new Promise(resolve => setTimeout(resolve, PLANNING_CHECK_MS));
  while ( canvas.tokens?._movementPlanningContext );
}

async function confirmEndConcentration(actor) {
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: game.i18n.localize("DND5E.Concentration") },
    content: `<p>${ctx.esc(game.i18n.localize("QHUD.EndConcentration"))}</p>`
  });
  if ( ok ) return actor.endConcentration();
}

const isCharacter = actor => actor.type === "character";

/** The contract this object fulfils is described in ADAPTERS.md. */
export default {
  id: "dnd5e",

  columns: [
    { id: "action", label: "QHUD.Action", economy: true, visible: 4 },
    { id: "bonus", label: "QHUD.Bonus", economy: true, visible: 2 },
    { id: "reaction", label: "QHUD.Reaction", economy: true, visible: 2, resting: true },
    // Used at the end of other creatures' turns, so it stays on the resting bar
    { id: "legendary", label: "QHUD.Legendary", visible: 3, resting: true, counter: actor => getResource(actor, "legact") }
  ],

  layout: [
    "btn:death", "btn:initiative", "col:action", "btn:spells", "|", "col:bonus", "col:reaction", "col:legendary", "|",
    "btn:basic", "btn:checks", "btn:items", "btn:features"
  ],

  explorationLayout: [
    "btn:death", "btn:initiative", "btn:checks", "btn:spells", "btn:items", "btn:features", "btn:rest", "|"
  ],

  /** The GM selects NPCs to see what they can do in a fight: they keep the full bar. */
  canExplore: isCharacter,

  promptColumn: "reaction",

  buttons: [
    { id: "spells", label: "QHUD.Spells", visible: hasSpells, render: renderSpellsButton, flyout: buildSpellsFlyout },
    { id: "basic", label: "QHUD.Basic", icon: "fa-solid fa-person-running", flyout: buildBasicFlyout },
    // Saving throws are how most conditions end
    { id: "checks", label: "QHUD.Checks", icon: "fa-solid fa-dice-d20", keepWhenIncapacitated: true, flyout: buildChecksFlyout },
    {
      id: "items", label: "QHUD.Items", icon: "fa-solid fa-flask", flyout: buildItemsFlyout,
      visible: actor => isCharacter(actor) && (getItemGroups(actor).length > 0)
    },
    {
      id: "features", label: "QHUD.Features", icon: "fa-solid fa-star", flyout: buildFeaturesFlyout,
      visible: actor => isCharacter(actor) && (getFeatureGroups(actor).length > 0)
    },
    { id: "rest", label: "QHUD.Rest", icon: "fa-solid fa-campground", keepWhenIncapacitated: true, flyout: buildRestFlyout },
    { id: "death", label: "QHUD.DeathSave", keepWhenIncapacitated: true, visible: actor => !!getDeathSaves(actor), render: renderDeathButton },
    {
      id: "initiative", label: "QHUD.Initiative", resting: true, render: renderInitiativeButton,
      visible: actor => {
        const combatant = ctx.getCombatant(actor, { started: false });
        return !!combatant?.isOwner && (combatant.initiative === null);
      }
    }
  ],

  async init(context) {
    setContext(context);
    context.loadStyles(new URL("./dnd5e.css", import.meta.url).href);
    await context.loadLanguage(new URL("./lang/en.json", import.meta.url).href);

    if ( isMidiActive() ) {
      watchMidi(context.rerender);
      watchReactions(context.rerender, isAnsweredInBar);
      Hooks.on("updateSetting", setting => { if ( setting.key?.startsWith("midi-qol.") ) context.rerender(); });
    }

    Hooks.on("updateCombat", (combat, changes, options) => {
      if ( !(("turn" in changes) || ("round" in changes)) || (options.direction < 0) || !game.users.activeGM?.isSelf ) return;
      const actor = combat.combatant?.actor;
      if ( actor ) endTurnLongEffects(actor).catch(err => context.reportError("Could not end Dodge", err));
    });
    Hooks.on("dnd5e.postUseActivity", trackUse);
    // A teleport starts from its chat card, after the use is over
    Hooks.on("dnd5e.preTeleport", () => { context.whilePlacing(movementPlanned); });
  },

  /** With Midi-QOL active, its record is the only one for the types it tracks. */
  economyStore: { active: isMidiActive, handles: midiTracks, get: getMidiEconomy, set: setMidiSpent },

  isSupportedActor: actor => ["character", "npc"].includes(actor.type),

  /** Transforming gives a character's token another actor, while the player's character stays the original. */
  currentForm(character) {
    return game.actors.find(a => a.isOwner && a.flags.dnd5e?.isPolymorphed
      && (a.flags.dnd5e.originalActor === character.id) && a.getActiveTokens().length) ?? null;
  },

  getVitals,

  getState(actor) {
    const incapacitated = cannotAct(actor);
    if ( !isMidiActive() ) return { incapacitated };
    const range = rangeChecker(actor);
    const prompt = getReactionPrompt(actor);
    return {
      incapacitated,
      waits: getWaits().map(w => ({ name: w.actorName })),
      prompt: prompt && { column: "reaction", ...prompt },
      slotClass: entry => RANGE_CLASS[range(entry.activity)] ?? ""
    };
  },

  getEntries: (actor, state) => getColumnEntries(actor, state.prompt?.entries),

  /** dnd5e loads its rich item tooltip on hover, and shows the "extras" inside it. */
  tooltip(entry, direction="UP") {
    const { esc } = ctx;
    const html = `<section class="loading" data-uuid="${entry.uuid}"><i class="fas fa-spinner fa-spin-pulse" inert></i></section>`;
    const extras = ctx.getSetting("keyHints")
      ? ` data-tooltip-extras="${esc(`<div class="qhud-tip-keys">${ctx.keyHints(KEY_HINTS)}</div>`)}"` : "";
    return `data-tooltip-html="${esc(html)}"${extras} data-tooltip-class="dnd5e2 dnd5e-tooltip item-tooltip document-tooltip ${ctx.descriptionClass()}" data-tooltip-direction="${direction}"`;
  },

  use: (actor, { itemId, activityId, slot, ritual }, event) => useEntry(actor, { itemId, activityId, slot, ritual: !!ritual, event }),

  async onAction(action, data, event, actor) {
    const [config, dialog] = rollOptions(event);
    const delta = event.shiftKey ? -1 : 1;
    switch ( action ) {
      case "basic":
        await useBasicAction(actor, data.basic);
        return ctx.setSpent(actor, "action", true);
      case "check": return actor.rollAbilityCheck({ ...config, ability: data.ability }, dialog);
      case "save": return actor.rollSavingThrow({ ...config, ability: data.ability }, dialog);
      case "skill": return actor.rollSkill({ ...config, skill: data.skill }, dialog);
      case "rest": return (data.rest === "long") ? actor.longRest() : actor.shortRest();
      case "death-save": return actor.rollDeathSave(config, dialog);
      case "initiative": return actor.rollInitiative({ createCombatants: false, rerollInitiative: false });
      case "counter": return spendResource(actor, "legact", delta);
      case "legres": return spendResource(actor, "legres", delta);
      case "end-concentration": return confirmEndConcentration(actor);
    }
  },

  answerPrompt(actor, entry, { slot }) {
    const isAnswered = answerReaction(actor, entry);
    if ( isAnswered && slot ) ui.notifications.info("QHUD.ReactionBaseLevel", { localize: true });
    return isAnswered;
  },

  declinePrompt: declineReaction,

  afterRender() {
    if ( isMidiActive() ) syncReactionDialogs(isAnsweredInBar);
  },

  reactionAdvice() {
    if ( !isMidiActive() ) return "";
    const seconds = getReactionTimeout();
    if ( (seconds === null) || (seconds >= MIN_REACTION_SECONDS) ) return "";
    return game.i18n.format("QHUD.MidiTimeoutLow", {
      seconds,
      who: game.i18n.localize(game.user.isGM ? "QHUD.MidiTimeoutWhoGM" : "QHUD.MidiTimeoutWhoPlayer")
    });
  }
};
