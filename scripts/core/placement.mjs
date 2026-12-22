/**
 * Where the bar goes: centered at the bottom or top of the window, clear of Foundry's own interface.
 */

/** Gap kept from the window's edges and from other elements. */
const GAP = 8;

/** Smallest size the bar shrinks to before it moves above the players list and the chat box. */
const MIN_FIT = 0.85;

const rectOf = selector => {
  const r = document.querySelector(selector)?.getBoundingClientRect();
  return r?.width && r.height ? r : null;
};

/**
 * @param {"bottom"|"top"} mode
 * @param {{width: number, height: number}} size  The bar's size at the user's scale.
 * @returns {{left: number, top?: number, bottom?: number, fit: number}}  fit: extra scale to fit the window.
 */
export function placeBar(mode, { width }) {
  const { innerWidth, innerHeight } = window;
  const right = Math.min(rectOf("#sidebar")?.left ?? innerWidth, innerWidth) - GAP;
  const left = (rectOf("#scene-controls")?.right ?? 0) + GAP;
  /** Center the bar in the window, or as close to it as these limits allow. */
  const center = (fit, min, max) => {
    const w = width * fit;
    return Math.max(min, Math.min((innerWidth - w) / 2, max - w));
  };
  const wide = Math.min(1, (right - left) / width);

  if ( mode === "top" ) {
    // #ui-top itself fills half the screen: measure what it holds, such as dnd5e's calendar
    const held = [...document.querySelectorAll("#ui-top > :not(#loading, #notifications)")]
      .map(e => e.getBoundingClientRect()).filter(r => r.height);
    // Room for the column labels, which stick out above the bar
    return { left: center(wide, left, right), top: Math.max(0, ...held.map(r => r.bottom)) + 20, fit: wide };
  }

  const hotbar = document.getElementById("hotbar");
  if ( hotbar && (hotbar.offsetParent !== null) ) {
    return { left: center(wide, left, right), bottom: innerHeight - hotbar.getBoundingClientRect().top + GAP, fit: wide };
  }

  // Without Foundry's hotbar the bar takes its place, between the players list and the chat box
  const players = rectOf("#players-active") ?? rectOf("#players");
  const chat = rectOf("#chat-message");
  const min = (players?.right ?? 0) + GAP;
  const max = Math.min(chat?.left ?? right, right) - GAP;
  const fit = Math.min(1, (max - min) / width);
  if ( fit >= MIN_FIT ) return { left: center(fit, min, max), bottom: GAP, fit };
  // Not enough room there: above both
  const tops = [players, chat].filter(r => r && (r.bottom > innerHeight - 200)).map(r => r.top);
  return { left: center(wide, left, right), bottom: innerHeight - Math.min(innerHeight, ...tops) + GAP, fit: wide };
}
