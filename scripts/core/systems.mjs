/**
 * Game systems Quickened HUD can run on.
 *
 * Each system has a small manifest, read at startup, and an adapter, loaded only when the world
 * runs that system. A world on dnd5e never loads another system's adapter, and the reverse.
 *
 * Another module can add a system: listen to the "quickened-hud.registerSystems" hook (at load time
 * or in its own "init"; the hook is called at "setup") and call the function it receives with a manifest.
 * See ADAPTERS.md.
 */
import dnd5e from "../../systems/dnd5e/manifest.mjs";

/** Manifests shipped with the module, by system id. */
const BUILT_IN = [dnd5e];

/**
 * @typedef {object} SystemManifest
 * @property {string} id                         The game system id, as in game.system.id.
 * @property {Function} [registerSettings]       (register) => void: adds the system's own settings.
 * @property {Function} load                     () => Promise<{default: SystemAdapter}>: loads the adapter.
 */

/**
 * The manifest for the world's game system, if Quickened HUD supports it.
 * Built-in manifests can be replaced by a module that registers one with the same id.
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
  return manifests.get(game.system?.id) ?? null;
}
