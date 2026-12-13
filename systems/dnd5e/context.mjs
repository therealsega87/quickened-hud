/**
 * What the core lends the dnd5e adapter at startup (settings, economy, helpers).
 * The adapter never imports core files: it reads them from here, so it could live in its own module.
 */
const context = {};

/** Store the core's context. Called once by the adapter's init. */
export function setContext(ctx) {
  Object.assign(context, ctx);
}

export default context;
