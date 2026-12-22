/**
 * The creature picker: the creatures this user plays, to switch between them without looking for tokens.
 * For the GM, every creature no player owns; for a player with a familiar or companion, all of theirs.
 */
import { esc, flyoutHeader, t } from "./helpers.mjs";

/**
 * @typedef {object} Creature
 * @property {TokenDocument} token
 * @property {Actor} actor
 * @property {Combatant} [combatant]
 * @property {string} name          With a number when several share it.
 */

/**
 * Creatures to pick from: during combat its combatants in turn order, otherwise the scene's tokens by name.
 * @param {object} adapter
 * @returns {Creature[]}
 */
export function getCreatures(adapter) {
  const mine = actor => actor?.isOwner && adapter.isSupportedActor(actor) && (!game.user.isGM || !actor.hasPlayerOwner);
  const combat = game.combat?.started ? game.combat : null;
  let list = [];
  if ( combat ) list = combat.turns.filter(c => c.token && mine(c.actor)).map(c => ({ token: c.token, actor: c.actor, combatant: c }));
  // A companion that is not in the combat can still be picked by its player
  if ( !combat || !game.user.isGM ) {
    const seen = new Set(list.map(c => c.token.id));
    const others = (canvas.scene?.tokens.contents ?? []).filter(d => !seen.has(d.id) && mine(d.actor));
    list.push(...others.map(token => ({ token, actor: token.actor })).sort((a, b) => a.token.name.localeCompare(b.token.name)));
  }
  // Number creatures with the same name in the order their tokens were placed
  const order = canvas.scene?.tokens.contents.map(d => d.id) ?? [];
  const byName = Map.groupBy(list, c => c.token.name);
  for ( const [name, group] of byName ) {
    const sorted = [...group].sort((a, b) => order.indexOf(a.token.id) - order.indexOf(b.token.id));
    sorted.forEach((c, i) => c.name = group.length > 1 ? `${name} #${i + 1}` : name);
  }
  return list;
}

/** The picker's flyout: portrait, name and hit points; the creature acting now is marked. */
export function buildCreatureFlyout(creatures, adapter, shown) {
  const current = game.combat?.started ? game.combat.combatant?.id : null;
  const rows = creatures.map(({ token, actor, combatant, name }) => {
    const hp = adapter.getVitals(actor)?.hp;
    const classes = [
      combatant && (combatant.id === current) ? "acting" : "", actor === shown ? "shown" : "",
      combatant?.isDefeated || (hp && (hp.value <= 0)) ? "dim" : ""
    ].join(" ");
    return `<div class="qhud-row qhud-creature ${classes}" data-token="${token.id}">
      <button type="button" class="qhud-row-main" data-action="pick" data-token="${token.id}">
        <img src="${esc(token.texture.src ?? actor.img)}" alt=""><span class="qhud-row-name">${esc(name)}</span>
        ${hp ? `<span class="qhud-mini-hp"><i style="width:${hp.pct}%"></i></span><span class="qhud-count">${hp.value}/${hp.max}</span>` : ""}
      </button></div>`;
  }).join("");
  return `${flyoutHeader(t("QHUD.Creatures"))}<div class="qhud-list qhud-creatures qhud-scroll">${rows}</div>`;
}

/** Outline a token on the map, as hovering it does. */
export function highlightToken(token, on, event) {
  const object = token?.object;
  if ( !object?.isVisible || object.controlled ) return;
  if ( on ) object._onHoverIn(event, { hoverOutOthers: true });
  else object._onHoverOut(event);
}
