/**
 * Quickened HUD: entry point.
 *
 * "init": core settings and keybindings.
 * "setup": finds the world's game system (other modules can register theirs during their own "init")
 *          and registers that system's settings.
 * "ready": loads that system's adapter, and only that one, then creates the bar.
 * A world whose system has no adapter gets no bar and no error.
 */
import { MODULE_ID, getSetting, migrateHotbar, registerSettings, registerSystemSettings } from "./core/settings.mjs";
import { getCombatant, getEconomy, isActorsTurn, setEconomyAdapter, setSpent } from "./core/economy.mjs";
import { QuickenedHud } from "./core/hud.mjs";
import { findSystem } from "./core/systems.mjs";
import { descriptionClass, migrateAppearance, registerAppearance } from "./core/appearance.mjs";
import { offerReaction, setupOffers } from "./core/offers.mjs";
import { esc, flyoutHeader, keyHints, loadLanguage, loadStyles, t, whilePlacing } from "./core/helpers.mjs";

/** @type {QuickenedHud|null} */
let hud = null;
/** @type {import("./core/systems.mjs").SystemManifest|null} */
let system = null;
const rerender = () => hud?.render();

Hooks.once("init", () => {
  registerAppearance(rerender);
  registerSettings(rerender);

  game.keybindings.register(MODULE_ID, "toggle", {
    name: "QHUD.Keybinding.Toggle",
    editable: [{ key: "KeyQ", modifiers: ["Shift"] }],
    onDown: () => {
      game.settings.set(MODULE_ID, "hidden", !game.settings.get(MODULE_ID, "hidden")).then(rerender);
      return true;
    }
  });

  game.keybindings.register(MODULE_ID, "lock", {
    name: "QHUD.Keybinding.Lock",
    editable: [],
    onDown: () => {
      if ( !hud?.flyout.isOpen ) return false;
      hud.flyout.togglePin();
      return true;
    }
  });
});

Hooks.once("setup", () => {
  system = findSystem();
  if ( system ) registerSystemSettings(system, rerender);
});

Hooks.once("ready", async () => {
  if ( !system ) {
    console.log(`Quickened HUD | No adapter for the "${game.system.id}" system: the bar stays off.`);
    return;
  }
  let adapter;
  try {
    adapter = (await system.load()).default;
  } catch ( err ) {
    console.error(`Quickened HUD | Could not load the ${system.id} adapter`, err);
    return;
  }

  // What the core lends the adapter: it never imports core files itself
  const context = {
    MODULE_ID, getSetting, rerender,
    isOnBar: actor => !!hud?.isShowing(actor),
    getCombatant, getEconomy, setSpent, isActorsTurn,
    whilePlacing, loadStyles, loadLanguage,
    esc, t, keyHints, descriptionClass, header: flyoutHeader
  };
  await adapter.init?.(context);
  setEconomyAdapter(adapter);

  await migrateHotbar();
  await migrateAppearance();
  hud = new QuickenedHud(adapter);
  setupOffers({ isOnBar: context.isOnBar, rerender });
  const mod = game.modules.get(MODULE_ID);
  if ( mod ) mod.api = { hud, adapter, offerReaction };

  // "Only with the shortcut": start hidden
  if ( (getSetting("show") === "manual") && !game.settings.get(MODULE_ID, "hidden") ) {
    game.settings.set(MODULE_ID, "hidden", true);
  }
  hud.render();
  Hooks.callAll("quickened-hud.ready", mod?.api);
});

/* -------------------------------------------- */
/*  What makes the bar redraw                   */
/* -------------------------------------------- */

/** Redraw only when the change concerns the actor on the bar. */
function touchesBar(actor) {
  return !!hud?.actor && (actor === hud.actor || actor?.id === hud.actor.id);
}

Hooks.on("controlToken", rerender);
Hooks.on("canvasReady", rerender);
Hooks.on("updateUser", (user, changes) => { if ( user.isSelf && ("character" in changes) ) rerender(); });

// Targets and token positions change the range shown on slots; the UI theme changes the bar's colors
Hooks.on("targetToken", (user) => { if ( user.isSelf ) rerender(); });
Hooks.on("updateToken", (token, changes) => {
  if ( game.user.targets.size && (("x" in changes) || ("y" in changes)) ) rerender();
});
Hooks.on("clientSettingChanged", (key, value) => {
  if ( key === "core.uiConfig" ) rerender();
  if ( (key === `${MODULE_ID}.reactionsInBar`) && value ) announceReactionsInBar();
});

/**
 * Turning on "Reactions in the bar": say so on screen and in a chat message only this user sees,
 * which stays there to read later. The adapter adds its advice (dnd5e: Midi-QOL's reaction timeout).
 */
async function announceReactionsInBar() {
  const advice = hud?.adapter.reactionAdvice?.() ?? "";
  const text = [game.i18n.localize("QHUD.Prompt.Notice"), advice].filter(Boolean).join(" ");
  ui.notifications.info(text, { permanent: !!advice });
  await ChatMessage.implementation.create({
    content: `<p><i class="fa-solid fa-bolt"></i> ${foundry.utils.escapeHTML(text)}</p>`,
    whisper: [game.user.id],
    speaker: { alias: "Quickened HUD" }
  });
}

Hooks.on("updateActor", actor => { if ( touchesBar(actor) ) rerender(); });
for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
  Hooks.on(hook, item => { if ( touchesBar(item.parent) ) rerender(); });
}
for ( const hook of ["createActiveEffect", "deleteActiveEffect"] ) {
  Hooks.on(hook, effect => { if ( touchesBar(effect.target ?? effect.parent) ) rerender(); });
}

for ( const hook of ["combatStart", "updateCombat", "deleteCombat", "createCombatant", "deleteCombatant", "updateCombatant", "combatTurnChange"] ) {
  Hooks.on(hook, rerender);
}

// The hotbar can collapse or move: keep the bar above it
Hooks.on("renderHotbar", () => hud?.render());
Hooks.on("collapseSidebar", rerender);
Hooks.on("renderPlayers", rerender);
