import dnd5e from "../../systems/dnd5e/manifest.mjs";

const BUILT_IN = [dnd5e];

/**
 * @typedef {object} SystemManifest
 * @property {string} id                         The game system id, as in game.system.id.
 * @property {Function} [registerSettings]       (register) => void: adds the system's own settings.
 * @property {Function} load                     () => Promise<{default: SystemAdapter}>: loads the adapter.
 */

/**
 * The manifest for the world's game system, or null. A module can add or replace one: see ADAPTERS.md.
 * @returns {SystemManifest|null}
 */
export function findSystem() {
  const manifests = new Map(BUILT_IN.map(m => [m.id, m]));
  Hooks.callAll("quickened-hud.registerSystems", manifest => {
    if ( !manifest?.id || (typeof manifest.load !== "function") ) {
      console.warn("Quickened HUD | Ignored a system manifest without id or load()", manifest);
      return;
    }
    manifests.set(manifest.id, manifest);
  });
  return manifests.get(game.system.id) ?? null;
}
