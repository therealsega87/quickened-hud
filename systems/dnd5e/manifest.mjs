/** Read at startup on every world, so it stays tiny: the adapter itself is loaded only on dnd5e worlds. */
export default {
  id: "dnd5e",
  registerSettings(register) {
    register("skipDialog", { label: "SkipDialog", type: Boolean, default: true });
  },
  load: () => import("./adapter.mjs")
};
