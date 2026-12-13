/**
 * Turn economy: which economy columns (in dnd5e Action, Bonus, Reaction) the combatant has already spent.
 *
 * Each use is stored on the combatant as the round and turn index when it happened.
 * A spent column comes back when combat next reaches that combatant's turn,
 * so nothing needs resetting: availability is worked out from the combat's position.
 *
 * The adapter says which columns are tracked. It can also hand the record of some columns to another
 * module (dnd5e hands to Midi-QOL the ones Midi-QOL tracks), so the two never disagree.
 */
import { MODULE_ID } from "./settings.mjs";

const FLAG = "economy";

let adapter = null;

export function setEconomyAdapter(a) {
  adapter = a;
}

function trackedTypes() {
  return (adapter?.columns ?? []).filter(c => c.economy).map(c => c.id);
}

/**
 * The adapter's own record for this column, when it has one that tracks it now.
 * @param {Actor} actor
 * @param {string} type
 */
function externalStore(actor, type) {
  const store = adapter?.economyStore;
  if ( !store || !(store.active?.() ?? true) ) return null;
  return (store.handles?.(actor, type) ?? true) ? store : null;
}

/** The actor's combatant in the active combat. Token actors match by token, linked actors by actor id. */
export function getCombatant(actor) {
  const combat = game.combat;
  if ( !combat?.started || !actor ) return null;
  return combat.combatants.find(c => (c.actor === actor)
    || (actor.token && (c.tokenId === actor.token.id))
    || (!actor.token && (c.actorId === actor.id) && c.token?.actorLink)) ?? null;
}

function turnIndexOf(combatant) {
  return combatant.combat.turns.findIndex(c => c.id === combatant.id);
}

/**
 * Is the use still spent, not yet refreshed by the combatant's next turn?
 * @param {Combatant} combatant
 * @param {{round: number, turn: number}} [used]
 */
function isSpent(combatant, used) {
  if ( !used ) return false;
  const combat = combatant.combat;
  const own = turnIndexOf(combatant);
  if ( own < 0 ) return false;
  // The next time combat reaches this combatant's turn after the use
  const nextRound = (used.turn < own) ? used.round : used.round + 1;
  const now = [combat.round, combat.turn ?? 0];
  const refresh = [nextRound, own];
  const reached = (now[0] > refresh[0]) || ((now[0] === refresh[0]) && (now[1] >= refresh[1]));
  return !reached;
}

/**
 * Availability of each tracked column for an actor.
 * @param {Actor} actor
 * @returns {Object<string, boolean>|null}  true = still available; null outside combat.
 */
export function getEconomy(actor) {
  const combatant = getCombatant(actor);
  if ( !combatant ) return null;
  const used = foundry.utils.getProperty(combatant.flags, `${MODULE_ID}.${FLAG}`) ?? {};
  return Object.fromEntries(trackedTypes().map(type => {
    const store = externalStore(actor, type);
    return [type, store ? store.get(actor, type) : !isSpent(combatant, used[type])];
  }));
}

/**
 * Mark a column as spent now, or clear it.
 * @param {Actor} actor
 * @param {string} type     A tracked column id.
 * @param {boolean} spent
 */
export async function setSpent(actor, type, spent) {
  if ( !trackedTypes().includes(type) ) return;
  const combatant = getCombatant(actor);
  if ( !combatant?.isOwner ) return;
  const store = externalStore(actor, type);
  if ( store ) return store.set(actor, type, spent);
  const combat = combatant.combat;
  const key = `flags.${MODULE_ID}.${FLAG}.${type}`;
  // Cleared entries are set to null rather than deleted: null reads as "available"
  await combatant.update({ [key]: spent ? { round: combat.round, turn: combat.turn ?? 0 } : null });
}

export async function toggleSpent(actor, type) {
  const economy = getEconomy(actor);
  if ( !economy ) return;
  return setSpent(actor, type, economy[type]);
}

export function isActorsTurn(actor) {
  const combatant = getCombatant(actor);
  return !!combatant && (combatant.combat.combatant?.id === combatant.id);
}
