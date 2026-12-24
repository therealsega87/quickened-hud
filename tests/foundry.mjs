/* The small part of Foundry and dnd5e the tested code touches. Import it before anything from the module. */

export class Collection extends Map {
  static from(docs) { return new Collection(docs.map(d => [d.id, d])); }
  [Symbol.iterator]() { return this.values(); }
  get contents() { return [...this.values()]; }
  filter(fn) { return this.contents.filter(fn); }
  find(fn) { return this.contents.find(fn); }
  some(fn) { return this.contents.some(fn); }
  map(fn) { return this.contents.map(fn); }
}

export const settings = {};
export const notices = [];
const notify = message => { notices.push(message); };

Math.clamp ??= (n, min, max) => Math.min(Math.max(n, min), max);

globalThis.MouseEvent ??= class {
  constructor(type, options) { Object.assign(this, { type, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, options); }
};
globalThis.foundry = { utils: { escapeHTML: String, debounce: fn => fn } };
globalThis.Hooks = { on: () => 1, once: () => 1, off() {}, call: () => true, callAll() {} };
globalThis.CONFIG = { DND5E: { featureTypes: {} }, statusEffects: {} };
globalThis.ui = { notifications: { warn: notify, info: notify, error: notify } };
globalThis.canvas = { scene: null, tokens: null };
globalThis.fromUuidSync = () => null;
globalThis.document = { body: { classList: { contains: () => false, toggle() {} } } };
globalThis.game = {
  combat: null,
  combats: Collection.from([]),
  modules: new Map(),
  user: { id: "me", isGM: false },
  users: { activeGM: null },
  settings: { get: (scope, key) => settings[key] },
  i18n: { localize: key => key, format: (key, data) => `${key} ${JSON.stringify(data)}` }
};

/** A started combat, combatants in turn order. */
export function startCombat(ids, { round=1, turn=0 }={}) {
  const combat = { id: "combat", started: true, round, turn };
  combat.order = order => {
    combat.turns = order.map(id => combat.turns?.find(c => c.id === id) ?? {
      id, tokenId: id, actorId: id, isOwner: true, flags: {}, combat,
      async update(changes) {
        for ( const [path, value] of Object.entries(changes) ) {
          const keys = path.split(".");
          const last = keys.pop();
          keys.reduce((o, k) => o[k] ??= {}, this)[last] = value;
        }
      }
    });
    combat.combatants = Collection.from(combat.turns);
  };
  combat.order(ids);
  game.combat = combat;
  game.combats = Collection.from([combat]);
  return combat;
}

export const actorOf = id => ({ id, uuid: `Actor.${id}`, token: { id } });
