/**
 * dnd5e manifest: read at startup on every world, so it stays tiny.
 * The adapter itself is loaded only on dnd5e worlds.
 */
export default {
  id: "dnd5e",

  /**
   * Settings that only make sense on dnd5e.
   * @param {Function} register  (key, data) => void, the core's setting helper.
   */
  registerSettings(register) {
    register("skipDialog", { label: "SkipDialog", type: Boolean, default: true });
  },

  load: () => import("./adapter.mjs")
};
