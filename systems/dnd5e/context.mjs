/** What the core lends the adapter at startup. The adapter never imports core files, so it could live in its own module. */
const context = {};

export function setContext(ctx) {
  Object.assign(context, ctx);
}

export default context;
