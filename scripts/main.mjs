import { MODULE_ID, getSetting, migrateHotbar, registerSettings, registerSystemSettings } from "./core/settings.mjs";
import { getCombatant, getEconomy, isActorsTurn, setEconomyAdapter, setSpent } from "./core/economy.mjs";
import { QuickenedHud } from "./core/hud.mjs";
import { findSystem } from "./core/systems.mjs";
import { descriptionClass, migrateAppearance, registerAppearance } from "./core/appearance.mjs";
import { offerReaction, setupOffers } from "./core/offers.mjs";
import {
  cancelPlacing, esc, flyoutHeader, keyHints, loadLanguage, loadStyles, reportError, t, whilePlacing
} from "./core/helpers.mjs";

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
      game.settings.set(MODULE_ID, "hidden", !getSetting("hidden")).then(rerender);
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

// Other modules register their systems during "init", and settings must exist before "ready"
Hooks.once("setup", () => {
  system = findSystem();
  if ( system ) registerSystemSettings(system, rerender);
});

Hooks.once("ready", async () => {
  if ( !system ) {
    console.log(`Quickened HUD | No adapter for the "${game.system.id}" system: the bar stays off.`);
    return;
  }
  try { await start(); }
  catch ( err ) { reportError("Could not start", err); }
});

async function start() {
  const { default: adapter } = await system.load();
  // Everything an adapter gets from the core: it never imports core files
  const context = {
    MODULE_ID, getSetting, rerender, reportError,
    isOnBar: actor => !!hud?.isShowing(actor),
    getCombatant, getEconomy, setSpent, isActorsTurn,
    whilePlacing: fn => whilePlacing(fn, rerender),
    loadStyles, loadLanguage,
    esc, t, keyHints, descriptionClass, header: flyoutHeader
  };
  await adapter.init?.(context);
  setEconomyAdapter(adapter);

  await migrateHotbar();
  await migrateAppearance();
  if ( (getSetting("show") === "manual") && !getSetting("hidden") ) await game.settings.set(MODULE_ID, "hidden", true);

  hud = new QuickenedHud(adapter);
  setupOffers({ isOnBar: context.isOnBar, rerender });
  const mod = game.modules.get(MODULE_ID);
  mod.api = { hud, adapter, offerReaction };
  hud.render();
  Hooks.callAll("quickened-hud.ready", mod.api);
}

/* What makes the bar redraw */

const redrawFor = actor => { if ( hud?.concerns(actor) ) rerender(); };

for ( const hook of [
  "controlToken", "canvasReady", "createToken", "deleteToken", "renderHotbar", "collapseSidebar", "renderPlayers",
  "combatStart", "combatTurnChange", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"
] ) Hooks.on(hook, rerender);

Hooks.on("canvasTearDown", () => cancelPlacing(rerender));
Hooks.on("updateUser", (user, changes) => { if ( user.isSelf && ("character" in changes) ) rerender(); });
Hooks.on("targetToken", user => { if ( user.isSelf ) rerender(); });

Hooks.on("updateToken", (token, changes) => {
  // Transformations give the token another actor
  const isOther = ["actorId", "actorLink", "name", "hidden"].some(key => key in changes);
  // Positions change the range shown on slots
  const isMoved = game.user.targets.size && (("x" in changes) || ("y" in changes));
  if ( isOther || isMoved ) rerender();
});

Hooks.on("updateActor", redrawFor);
for ( const action of ["create", "update", "delete"] ) {
  Hooks.on(`${action}Item`, item => redrawFor(item.parent));
  Hooks.on(`${action}ActiveEffect`, effect => {
    const { parent } = effect;
    redrawFor((parent?.documentName === "Item") ? parent.parent : parent);
  });
}

Hooks.on("clientSettingChanged", (key, value) => {
  if ( key === "core.uiConfig" ) rerender();
  if ( (key === `${MODULE_ID}.reactionsInBar`) && value ) announceReactionsInBar();
});

/** Said on screen, and in a chat message only this user sees, which stays there to read later. */
async function announceReactionsInBar() {
  const advice = hud?.adapter.reactionAdvice?.() ?? "";
  const text = [t("QHUD.Prompt.Notice"), advice].filter(Boolean).join(" ");
  ui.notifications.info(text, { permanent: !!advice });
  await ChatMessage.implementation.create({
    content: `<p><i class="fa-solid fa-bolt"></i> ${esc(text)}</p>`,
    whisper: [game.user.id],
    speaker: { alias: "Quickened HUD" }
  });
}
