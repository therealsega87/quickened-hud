import { MODULE_ID } from "./settings.mjs";

const FLAG = "economy";

let adapter = null;

export function setEconomyAdapter(a) {
  adapter = a;
}

const trackedTypes = () => (adapter?.columns ?? []).filter(c => c.economy).map(c => c.id);

/** The adapter can hand the record of some columns to another module (dnd5e: Midi-QOL). */
function externalStore(actor, type) {
  const store = adapter?.economyStore;
  if ( !store || !(store.active?.() ?? true) ) return null;
  return (store.handles?.(actor, type) ?? true) ? store : null;
}

// Unlinked tokens share their base actor's id: they match by token
const isCombatantOf = (combatant, actor) => (combatant.actor === actor)
  || (actor.token && (combatant.tokenId === actor.token.id))
  || (!actor.token && (combatant.actorId === actor.id) && combatant.token?.actorLink);

/**
 * The actor's combatant: in the combat on screen first, then in any other combat under way.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.started]  Only in combats already started.
 */
export function getCombatant(actor, { started=true }={}) {
  if ( !actor ) return null;
  const others = game.combats.filter(c => (c !== game.combat) && c.started);
  for ( const combat of [game.combat, ...others] ) {
    if ( !combat || (started && !combat.started) ) continue;
    const combatant = combat.combatants.find(c => isCombatantOf(c, actor));
    if ( combatant ) return combatant;
  }
  return null;
}

const turnIndexOf = combatant => combatant.combat.turns.findIndex(c => c.id === combatant.id);

/**
 * What to remember about a use made now. Not the turn's index: it changes when combatants come and go.
 * @returns {{round: number, acted: boolean}}  acted: this round, had the combatant's own turn already begun?
 */
export function stampUse(combatant) {
  const { round, turn } = combatant.combat;
  return { round, acted: (turn ?? 0) >= turnIndexOf(combatant) };
}

/** Spent until combat next reaches the combatant's own turn. */
export function isSpent(combatant, used) {
  if ( !used ) return false;
  const own = turnIndexOf(combatant);
  if ( own < 0 ) return false;
  const { round, turn } = combatant.combat;
  // Up to 0.9.0 the flag held the turn's index
  const acted = used.acted ?? (used.turn >= own);
  const refreshRound = acted ? used.round + 1 : used.round;
  return (round < refreshRound) || ((round === refreshRound) && ((turn ?? 0) < own));
}

/** @returns {Object<string, boolean>|null}  Per tracked column, true = available. Null outside combat. */
export function getEconomy(actor) {
  const combatant = getCombatant(actor);
  if ( !combatant ) return null;
  const used = combatant.flags[MODULE_ID]?.[FLAG] ?? {};
  return Object.fromEntries(trackedTypes().map(type => {
    const store = externalStore(actor, type);
    return [type, store ? store.get(actor, type) : !isSpent(combatant, used[type])];
  }));
}

export async function setSpent(actor, type, spent) {
  if ( !trackedTypes().includes(type) ) return;
  const combatant = getCombatant(actor);
  if ( !combatant?.isOwner ) return;
  const store = externalStore(actor, type);
  if ( store ) return store.set(actor, type, spent);
  await combatant.update({ [`flags.${MODULE_ID}.${FLAG}.${type}`]: spent ? stampUse(combatant) : null });
}

export async function toggleSpent(actor, type) {
  const economy = getEconomy(actor);
  if ( economy ) return setSpent(actor, type, economy[type]);
}

export function isActorsTurn(actor) {
  const combatant = getCombatant(actor);
  return !!combatant && (combatant.combat.combatant?.id === combatant.id);
}
