import { esc, flyoutHeader, reportError, t } from "./helpers.mjs";
import { MODULE_ID } from "./settings.mjs";

/**
 * @typedef {object} Creature
 * @property {TokenDocument} token
 * @property {Actor} actor
 * @property {Combatant} [combatant]
 * @property {string} name          With a number when several share it.
 */

/** Numbers given on this client, until the GM's client has stored them on the tokens. */
const given = new Map();

/** Creatures sharing a name keep their number for good, even when others are added or removed. */
function numberCreatures(creatures) {
  const updates = [];
  for ( const group of Map.groupBy(creatures, c => `${c.token.parent.id}.${c.token.name}`).values() ) {
    const taken = new Set();
    const waiting = [];
    for ( const creature of group ) {
      // A copied token brings its original's number along
      const number = [creature.token.flags[MODULE_ID]?.number, given.get(creature.token.uuid)].find(n => n && !taken.has(n));
      if ( !number ) waiting.push(creature);
      else {
        taken.add(number);
        creature.number = number;
      }
    }
    if ( (group.length > 1) || taken.size ) {
      for ( const creature of waiting ) {
        creature.number = Math.max(0, ...taken) + 1;
        taken.add(creature.number);
        given.set(creature.token.uuid, creature.number);
        updates.push(creature);
      }
    }
    for ( const c of group ) c.name = c.number ? `${c.token.name} #${c.number}` : c.token.name;
  }
  if ( updates.length && game.users.activeGM?.isSelf ) storeNumbers(updates);
}

function storeNumbers(creatures) {
  for ( const [scene, group] of Map.groupBy(creatures, c => c.token.parent) ) {
    const changes = group.map(c => ({ _id: c.token.id, [`flags.${MODULE_ID}.number`]: c.number }));
    scene.updateEmbeddedDocuments("Token", changes).catch(err => {
      // Forgotten here too, so the next redraw tries again
      for ( const c of group ) given.delete(c.token.uuid);
      reportError("Could not number creatures", err);
    });
  }
}

/**
 * The creatures this user plays: during combat in turn order, otherwise the scene's tokens by name.
 * For the GM, those no player owns; for a player, all of theirs.
 * @param {object} adapter
 * @returns {Creature[]}
 */
export function getCreatures(adapter) {
  const mine = actor => actor?.isOwner && adapter.isSupportedActor(actor) && (!game.user.isGM || !actor.hasPlayerOwner);
  const turns = game.combat?.started ? game.combat.turns.filter(c => c.token) : [];
  const tokensHere = canvas.scene?.tokens.contents ?? [];
  // The fight can be on another scene
  const creatures = [...new Set([...tokensHere, ...turns.map(c => c.token)])].filter(token => mine(token.actor))
    .map(token => ({ token, actor: token.actor }));
  numberCreatures(creatures);
  const inScene = creatures.filter(c => c.token.parent === canvas.scene);
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
  if ( !turns.length ) return inScene.sort(byName);

  const known = new Map(creatures.map(c => [c.token, c]));
  const fighting = turns.filter(c => known.has(c.token)).map(combatant => ({ ...known.get(combatant.token), combatant }));
  if ( game.user.isGM ) return fighting;
  // A companion that is not in the combat can still be picked by its player
  const tokens = new Set(fighting.map(c => c.token));
  return [...fighting, ...inScene.filter(c => !tokens.has(c.token)).sort(byName)];
}

export function buildCreatureFlyout(creatures, adapter, shown) {
  const current = game.combat?.started ? game.combat.combatant?.id : null;
  const rows = creatures.map(({ token, actor, combatant, name }) => {
    const hp = adapter.getVitals(actor)?.hp;
    const classes = [
      combatant && (combatant.id === current) ? "acting" : "", actor === shown ? "shown" : "",
      combatant?.isDefeated || (hp && (hp.value <= 0)) ? "dim" : ""
    ].join(" ");
    const hpBar = hp ? `<span class="qhud-mini-hp"><i style="width:${hp.pct}%"></i></span>
      <span class="qhud-count">${hp.value}/${hp.max}</span>` : "";
    return `<div class="qhud-row qhud-creature ${classes}" data-token="${token.id}">
      <button type="button" class="qhud-row-main" data-action="pick" data-token="${token.id}">
        <img src="${esc(token.texture.src ?? actor.img)}" alt=""><span class="qhud-row-name">${esc(name)}</span>${hpBar}
      </button></div>`;
  }).join("");
  return `${flyoutHeader(t("QHUD.Creatures"))}<div class="qhud-list qhud-creatures qhud-scroll">${rows}</div>`;
}

/** Outline a token on the map, as hovering it does. */
export function highlightToken(token, on, event) {
  const object = token?.object;
  if ( !object ) return;
  if ( !on ) object._onHoverOut?.(event);
  else if ( object.isVisible && !object.controlled ) object._onHoverIn?.(event, { hoverOutOthers: true });
}
