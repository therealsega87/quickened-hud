/**
 * dnd5e adapter: tells the core what the bar holds on a dnd5e world.
 * The contract it fulfils is described in ADAPTERS.md at the root of the module.
 */
import ctx, { setContext } from "./context.mjs";
import {
  ECONOMY, findCombatant, getColumnEntries, getDeathSaves, getFeatureGroups, getItemGroups, getResource, getVitals, hasSpells, openSheet,
  recoverLegendaryActions, rollOptions,
  spendResource, useBasicAction, useEntry
} from "./data.mjs";
import {
  answerReaction, declineReaction, getMidiEconomy, getRange, getReactionPrompt, getReactionTimeout, getWaits,
  isIncapacitated, isMidiActive, midiTracks, setMidiSpent, syncReactionDialogs, watchMidi, watchReactions
} from "./midi.mjs";
import {
  buildBasicFlyout, buildChecksFlyout, buildFeaturesFlyout, buildItemsFlyout, buildRestFlyout, buildSpellsFlyout, renderDeathButton, renderInitiativeButton, renderSpellsButton
} from "./views.mjs";

/** How long Midi-QOL gets to cancel a use, or to record it itself, before the bar marks it. */
const MIDI_SETTLE_MS = 500;

/** Mouse and key hints shown in item tooltips. */
const KEY_HINTS = ["QHUD.Keys.Use", "QHUD.Keys.Dialog", "QHUD.Keys.AdvDis", "QHUD.Keys.Sheet"];

/** Seconds below which the reaction timeout is too short to answer from the bar. */
const MIN_REACTION_SECONDS = 10;

/**
 * Should Midi-QOL's reaction window for this actor be hidden, the bar answering instead?
 * Only with "Reactions in the bar" on and the bar showing that actor: otherwise the window is the safety net.
 * @param {Actor|null} actor
 */
function answeredInBar(actor) {
  return !!actor && ctx.getSetting("reactionsInBar") && ctx.isOnBar(actor);
}

/** Statuses that take away actions. dnd5e adds "incapacitated" for most, but not when toggled by other modules. */
const INCAPACITATING = ["incapacitated", "stunned", "paralyzed", "petrified", "unconscious", "dead"];

/** Can the actor not act? Read from its statuses and HP, plus Midi-QOL's own check when active. */
function cannotAct(actor) {
  if ( INCAPACITATING.some(s => actor.statuses?.has(s)) ) return true;
  const hp = actor.system.attributes?.hp;
  if ( hp?.max && (hp.value <= 0) ) return true;
  return isMidiActive() && isIncapacitated(actor);
}

/** Range checker for the actor's token against the user's targets, through Midi-QOL. */
function rangeChecker(actor) {
  const token = actor.token?.object ?? canvas.tokens?.controlled.find(t => t.actor === actor)
    ?? actor.getActiveTokens?.()[0];
  const targets = [...game.user.targets];
  if ( !token || !targets.length ) return null;
  const cache = new Map();
  return activity => {
    if ( !activity ) return null;
    // Not by id: dnd5e gives most items' first activity the same one
    if ( !cache.has(activity.uuid) ) cache.set(activity.uuid, getRange(activity, token, targets));
    return cache.get(activity.uuid);
  };
}

export default {
  id: "dnd5e",

  /** The bar's columns. Economy columns get a diamond tracker; resting ones stay outside your turn. */
  columns: [
    { id: "action", label: "QHUD.Action", economy: true, visible: 4 },
    { id: "bonus", label: "QHUD.Bonus", economy: true, visible: 2 },
    { id: "reaction", label: "QHUD.Reaction", economy: true, visible: 2, resting: true },
    // Used at the end of other creatures' turns, so it stays on the resting bar
    { id: "legendary", label: "QHUD.Legendary", visible: 3, resting: true, counter: actor => getResource(actor, "legact") }
  ],

  /** Order on the bar. The core adds Macros and End turn after it. */
  layout: [
    "btn:death", "btn:initiative", "col:action", "btn:spells", "|", "col:bonus", "col:reaction", "col:legendary", "|",
    "btn:basic", "btn:checks"
  ],

  /** Out of combat characters get this shorter bar. The core adds the button to the full one. */
  explorationLayout: [
    "btn:death", "btn:initiative", "btn:checks", "btn:spells", "btn:items", "btn:features", "btn:rest", "|"
  ],

  /** NPCs keep the full bar: the GM selects them to see what they can do in a fight. */
  canExplore: actor => actor.type === "character",

  /** The column where offered reactions appear. */
  promptColumn: "reaction",

  /** Buttons that open a flyout. */
  buttons: [
    {
      id: "spells",
      label: "QHUD.Spells",
      visible: actor => hasSpells(actor),
      render: (actor, h) => renderSpellsButton(actor, h),
      flyout: (actor, h) => buildSpellsFlyout(actor, h)
    },
    {
      id: "basic",
      label: "QHUD.Basic",
      icon: "fa-solid fa-person-running",
      flyout: (actor, h) => buildBasicFlyout(actor, h)
    },
    {
      id: "checks",
      label: "QHUD.Checks",
      icon: "fa-solid fa-dice-d20",
      // Saving throws are how most conditions end
      keepWhenIncapacitated: true,
      flyout: (actor, h) => buildChecksFlyout(actor, h)
    },
    {
      id: "items",
      label: "QHUD.Items",
      icon: "fa-solid fa-flask",
      visible: actor => getItemGroups(actor).length > 0,
      flyout: (actor, h) => buildItemsFlyout(actor, h)
    },
    {
      id: "features",
      label: "QHUD.Features",
      icon: "fa-solid fa-star",
      visible: actor => getFeatureGroups(actor).length > 0,
      flyout: (actor, h) => buildFeaturesFlyout(actor, h)
    },
    {
      id: "rest",
      label: "QHUD.Rest",
      icon: "fa-solid fa-campground",
      flyout: (actor, h) => buildRestFlyout(actor, h)
    },
    {
      id: "death",
      label: "QHUD.DeathSave",
      keepWhenIncapacitated: true,
      visible: actor => !!getDeathSaves(actor),
      render: (actor, h) => renderDeathButton(actor, h)
    },
    {
      id: "initiative",
      label: "QHUD.Initiative",
      visible: actor => {
        const c = findCombatant(actor);
        return !!c && (c.initiative === null) && c.isOwner;
      },
      render: (actor, h) => renderInitiativeButton(actor, h)
    }
  ],

  /**
   * Start-up: keep the core's context, load the dnd5e styles and strings, follow Midi-QOL and dnd5e's uses.
   * @param {object} context
   */
  async init(context) {
    setContext(context);
    context.loadStyles(new URL("./dnd5e.css", import.meta.url).href);
    await context.loadLanguage(new URL("./lang/en.json", import.meta.url).href);

    if ( isMidiActive() ) {
      watchMidi(context.rerender);
      watchReactions(context.rerender, answeredInBar);
      Hooks.on("updateSetting", setting => { if ( setting.key?.startsWith("midi-qol.") ) context.rerender(); });
    }

    // A legendary creature regains its legendary actions at the start of its turn. dnd5e 6.1 does not
    // do it on its own; the active GM writes it, so it happens once.
    Hooks.on("updateCombat", (combat, changes) => {
      if ( !(("turn" in changes) || ("round" in changes)) || !game.users.activeGM?.isSelf ) return;
      const actor = combat.combatant?.actor;
      if ( actor ) recoverLegendaryActions(actor);
    });

    /**
     * Mark Action, Bonus or Reaction as spent when an activity of that type is used, from the bar or not.
     * Only the client that used the activity writes, so nothing is written twice.
     */
    Hooks.on("dnd5e.postUseActivity", (activity, usage, results) => {
      const type = activity?.activation?.type;
      const actor = activity?.actor;
      if ( !ECONOMY.includes(type) || !actor || !ctx.getCombatant(actor) ) return;
      if ( !isMidiActive() ) return ctx.setSpent(actor, type, true);

      // This hook also fires for uses Midi-QOL cancels (no target, out of range...): their chat card is gone
      // shortly after. For the others Midi-QOL records an action only once damage is rolled, and some
      // activities (teleport, utility...) never, so the bar marks whatever is still available.
      const cardId = results?.message?.id;
      setTimeout(() => {
        if ( cardId && !game.messages.has(cardId) ) return;
        if ( ctx.getEconomy(actor)?.[type] ) ctx.setSpent(actor, type, true);
      }, MIDI_SETTLE_MS);
    });
  },

  /** With Midi-QOL active, its record is the only one for the types it tracks. */
  economyStore: {
    active: () => isMidiActive(),
    handles: (actor, type) => midiTracks(actor, type),
    get: (actor, type) => getMidiEconomy(actor, type),
    set: (actor, type, spent) => setMidiSpent(actor, type, spent)
  },

  /** Characters and NPCs get a bar; vehicles and groups do not. */
  isSupportedActor: actor => ["character", "npc"].includes(actor.type),

  getVitals,

  /**
   * What the automation reports about the actor right now.
   * @param {Actor} actor
   */
  getState(actor) {
    const incapacitated = cannotAct(actor);
    if ( !isMidiActive() ) return { incapacitated };
    const range = rangeChecker(actor);
    const prompt = getReactionPrompt(actor);
    return {
      incapacitated,
      waits: getWaits().map(w => ({ name: w.actorName })),
      prompt: prompt ? {
        column: "reaction", itemIds: prompt.itemIds, entries: prompt.entries, text: prompt.text, deadline: prompt.deadline
      } : null,
      slotClass: entry => {
        const r = range?.(entry?.activity);
        return r === "fail" ? "out-of-range" : r === "dis" ? "long-range" : "";
      }
    };
  },

  /**
   * Entries for each column. Reactions the automation is offering go first, even when not favorites.
   * @param {Actor} actor
   * @param {object} state  From getState.
   */
  getEntries(actor, state) {
    return getColumnEntries(actor, { first: state.prompt?.entries ?? [] });
  },

  /**
   * dnd5e's rich item tooltip, loaded on hover by the system itself, with the key hints as its extras.
   * @param {object} entry
   * @param {string} direction
   */
  tooltip(entry, direction="UP") {
    const esc = ctx.esc;
    const html = `<section class="loading" data-uuid="${entry.uuid}"><i class="fas fa-spinner fa-spin-pulse" inert></i></section>`;
    // dnd5e replaces the whole tooltip once loaded, but shows its "extras" HTML inside it
    const extras = ctx.getSetting("keyHints")
      ? ` data-tooltip-extras="${esc(`<div class="qhud-tip-keys">${ctx.keyHints(KEY_HINTS)}</div>`)}"` : "";
    return `data-tooltip-html="${esc(html)}"${extras} data-tooltip-class="dnd5e2 dnd5e-tooltip item-tooltip document-tooltip ${ctx.descriptionClass()}" data-tooltip-direction="${direction}"`;
  },

  /**
   * Use an entry clicked on the bar or in a flyout.
   * @param {Actor} actor
   * @param {object} data   The clicked element's dataset: itemId, activityId, slot, ritual.
   * @param {Event} event
   */
  use(actor, data, event) {
    return useEntry(actor, {
      itemId: data.itemId,
      activityId: data.activityId || null,
      slot: data.slot || null,
      ritual: !!data.ritual,
      event
    });
  },

  openSheet: (actor, data) => openSheet(actor, data.itemId),

  /**
   * Actions of the dnd5e flyouts other than using an item.
   * @param {string} action
   * @param {object} data
   * @param {Event} event
   * @param {Actor} actor
   */
  async onAction(action, data, event, actor) {
    const [config, dialog] = rollOptions(event);
    switch ( action ) {
      case "basic":
        await useBasicAction(actor, data.basic);
        if ( ctx.getCombatant(actor) ) await ctx.setSpent(actor, "action", true);
        return;
      case "check": return actor.rollAbilityCheck({ ...config, ability: data.ability }, dialog);
      case "save": return actor.rollSavingThrow({ ...config, ability: data.ability }, dialog);
      case "skill": return actor.rollSkill({ ...config, skill: data.skill }, dialog);
      case "rest": return (data.rest === "long") ? actor.longRest() : actor.shortRest();
      case "death-save": return actor.rollDeathSave(config, dialog);
      case "initiative": return actor.rollInitiative({ createCombatants: false, rerollInitiative: false });
      case "counter": return spendResource(actor, "legact", event?.shiftKey ? -1 : 1);
      case "legres": return spendResource(actor, "legres", event?.shiftKey ? -1 : 1);
      case "end-concentration": {
        const ok = await foundry.applications.api.DialogV2.confirm({
          window: { title: game.i18n.localize("DND5E.Concentration") },
          content: `<p>${ctx.esc(game.i18n.localize("QHUD.EndConcentration"))}</p>`
        });
        if ( ok ) return actor.endConcentration();
      }
    }
  },

  /** Answer the reaction prompt Midi-QOL has open with this item. */
  answerPrompt: (actor, itemId) => answerReaction(actor, itemId),

  /** "No reaction" on the bar's prompt strip. */
  declinePrompt: actor => declineReaction(actor),

  /** After each redraw: hide Midi-QOL's reaction windows the bar now answers, bring back the others. */
  afterRender() {
    if ( isMidiActive() ) syncReactionDialogs(answeredInBar);
  },

  /**
   * Advice added to the notice shown when "Reactions in the bar" is turned on.
   * @returns {string}
   */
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
