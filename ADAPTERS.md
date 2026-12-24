# Writing a system adapter

Quickened HUD has two parts:

- **The core** (`scripts/`) draws the bar and its flyouts, places it on screen, follows the light or dark interface, shows the macros, tracks the turn economy in combat and handles every click. It knows nothing about any game system.
- **An adapter** (`systems/<system id>/`) tells the core what a game system puts on the bar: which columns there are, what fills them, what the buttons open and how an item is used.

When a world starts, the core reads every adapter's small manifest, picks the one whose id matches `game.system.id`, and loads that adapter only.

The dnd5e adapter in `systems/dnd5e/` is the reference: read it alongside this page.

## Files of an adapter

| File | Read when | Holds |
| --- | --- | --- |
| `manifest.mjs` | Every world, at `setup` | The system id, the system's own settings, and `load()` |
| `adapter.mjs` | Only on that system's worlds, at `ready` | The adapter object described below |
| Anything else | Imported by `adapter.mjs` | Data reading, flyout HTML, integrations, styles, strings |

An adapter never imports core files. Everything it needs from the core comes in the `context` given to `init()`, so an adapter can live in its own module without changes.

## The manifest

```js
export default {
  id: "dnd5e",                                    // game.system.id
  registerSettings(register) {                     // optional
    register("skipDialog", { label: "SkipDialog", type: Boolean, default: true });
  },
  load: () => import("./adapter.mjs")
};
```

`register(key, data)` registers a client setting in the `quickened-hud` namespace, shown in the module's settings. Its name and hint are read from `QHUD.Settings.<label>.Name` and `.Hint`. Built-in manifests are listed in `scripts/core/systems.mjs`.

### An adapter in another module

A separate module can add a system, or replace a built-in one, by registering its manifest. Quickened HUD calls the hook at `setup`, so listen to it at load time or in your module's `init`:

```js
Hooks.on("quickened-hud.registerSystems", register => {
  register({ id: "pf2e", load: () => import("./quickened-pf2e.mjs") });
});
```

Foundry only offers Quickened HUD on the systems listed in `relationships.systems` of its `module.json`. A module adding a new system therefore also needs that system added there, through a pull request. Replacing a listed system's adapter needs nothing more.

## The adapter object

| Member | Required | What the core does with it |
| --- | --- | --- |
| `id` | yes | Matches the manifest id |
| `columns` | yes | The bar's columns: `{ id, label, economy?, visible?, resting?, counter?(actor) }` |
| `layout` | yes | Order on the bar: `"col:<id>"`, `"btn:<id>"` and `"|"` for a separator. Macros and End turn follow it |
| `explorationLayout` | no | Same as `layout`, for the shorter bar shown out of combat. The core adds the button that switches to the full bar, and an offered reaction's column |
| `canExplore(actor)` | no | Which actors get the exploration bar. Default: all. dnd5e: characters only |
| `buttons` | no | Buttons that open a flyout: `{ id, label, icon?, visible?(actor), render?(actor, h), flyout?(actor, h), keepWhenIncapacitated?, resting? }` |
| `isSupportedActor(actor)` | yes | Which actors get a bar |
| `getVitals(actor, { exploring })` | yes | Portrait zone: `{ name, img, hp?, stats?, badge? }` |
| `getEntries(actor, state)` | yes | The entries of each column: `{ [columnId]: Entry[] }` |
| `use(actor, data, event)` | yes | Uses an entry. `data` is the clicked element's dataset (`itemId`, `activityId`, `slot`...) |
| `currentForm(character)` | no | The actor that stands in for a player's character now (dnd5e: its transformed form), or `null` |
| `openSheet(actor, data)` | no | Right-click on an entry. Default: the item's sheet |
| `onAction(action, data, event, actor)` | no | Any `data-action` other than `use`: in the adapter's own HTML, on stats and the badge from `getVitals`, and `counter` on a column's counter |
| `tooltip(entry, direction, h)` | no | Tooltip attributes for an entry. Default: its name |
| `promptColumn` | no | Id of the column where reactions offered by other modules (`offerReaction()`) appear. Without it players can only decline them |
| `getState(actor)` | no | What automation reports now (see below) |
| `economyStore` | no | `{ active(), handles?(actor, type), get(actor, type), set(actor, type, spent) }`: hands the record of some economy columns to another module. Columns it does not handle stay with the core |
| `answerPrompt(actor, entry, data)` | no | Answers an open reaction prompt with this one of its `entries`; returns `false` if it could not. `data` is the clicked element's dataset |
| `declinePrompt(actor)` | no | "No reaction" on the prompt strip |
| `afterRender(actor)` | no | Runs after each redraw (`actor` is `null` when the bar is hidden). dnd5e uses it to hide or bring back Midi-QOL's reaction window |
| `reactionAdvice()` | no | Text added to the notice shown when "Reactions in the bar" is turned on |
| `init(context)` | no | Runs once at `ready`, before the bar is created |

### Columns

- `economy: true` gives the column a diamond on its label that tracks whether it was spent this turn. The core stores the record on the combatant and refreshes it when combat reaches that combatant's next turn. dnd5e tracks Action, Bonus and Reaction; a system with three actions per turn would declare its own columns.
- `visible` is how many entries fit on the bar before a "+N" button opens the rest (default 2).
- `resting: true` keeps the column outside the actor's own turn, when the bar shrinks. dnd5e keeps Reaction and Legendary. Buttons take it too.
- `counter(actor)` returns `{ value, max }` or `null`: a row of dots on the label, for a column that spends points of its own. Clicks reach `onAction` as `counter`.
- A column with no entries and no economy tracker is not drawn.

### Entries

An entry is a plain object:

```js
{
  itemId, activityId?, uuid,      // what the slot uses
  name, img,
  level?,                         // small number top-left (spell level)
  uses?: { value, max },          // bottom-right badge; dimmed at 0
  quantity?,                      // bottom-right badge when there are no uses
  unavailable?                    // dimmed (unprepared spell...)
  // anything else the adapter needs later, such as dnd5e's activity
}
```

The core puts `data-action="use"`, `data-item-id` and `data-activity-id` on each slot. Flyout HTML from the adapter can use `data-action="use"` with any other data attributes: they reach `use()` in `data`.

### State

`getState(actor)` returns what automation reports right now. Every field is optional:

| Field | Effect |
| --- | --- |
| `incapacitated` | The bar greys out and its columns stop taking clicks, except buttons with `keepWhenIncapacitated`, macros, End turn and an offered reaction |
| `waits: [{ name }]` | A "Waiting: N" badge on the bar's top edge, names in its tooltip |
| `prompt: { column, entries, text?, deadline?, secondsLeft? }` | A reaction is offered: that column lights up and the slots of its `entries`, each `{ item, activity }`, pulse. Clicking one calls `answerPrompt()`. With "Reactions in the bar" on, a strip above the bar shows `text` (what triggered it), the seconds left (`secondsLeft()`, or until `deadline`, a timestamp in ms) and a "No reaction" button |
| `slotClass(entry)` | Extra classes for a slot or row: `out-of-range` (red), `long-range` (amber) |

The state is passed back to `getEntries(actor, state)`, so offered items can be put first in their column.

### Helpers given to HTML builders (`h`)

`esc(text)`, `t(key)`, `header(titleHtml)` (the flyout header with its pin hints), `keyHints(keys)`, `tooltip(entry, direction)`, `slotClass(entry)`, `isEmpty(entry)` (nothing left to use), `rowCount(entry)` (its uses and quantity, as HTML), `state`, `exploring` (is the exploration bar showing?).

### Context given to `init()`

`MODULE_ID`, `getSetting(key)`, `rerender()`, `reportError(where, error)`, `isOnBar(actor)`, `getCombatant(actor, { started })` (`started: false` finds it before the fight starts too), `getEconomy(actor)`, `setSpent(actor, type, spent)`, `isActorsTurn(actor)`, `whilePlacing(fn)` (hides the bar while something is placed on the canvas, until `fn` settles or calls the `done()` it receives), `loadStyles(url)`, `loadLanguage(url)`, `esc`, `t`, `keyHints`, `header`, `descriptionClass()` (class to add to a rich tooltip so it follows the "Item descriptions" setting).

An adapter loads its own styles and strings in `init()`: `context.loadStyles(new URL("./x.css", import.meta.url).href)`. Strings already translated by Foundry are kept, so a translation module wins over the English shipped with the adapter.

## Reactions in the bar

The core setting "Reactions in the bar" is off by default. When it is on, the adapter should hide its automation's reaction window for the actor on the bar, keeping it open so its timer and answer still work, and show it again in every other case (`isOnBar(actor)` is false, the setting is off). The dnd5e adapter does this for Midi-QOL. Other modules do not need an adapter: they call `offerReaction()`, described in the README. For those offers the core fills `state.prompt` itself; `getEntries()` should put them in the `promptColumn`.

## Styling

The core's classes (`qhud-slot`, `qhud-row`, `qhud-row-main`, `qhud-list`, `qhud-scroll`, `qhud-count`, `qhud-icon`, `qhud-key`...) give an adapter's flyouts the same look without extra CSS. Both the bar and the flyout carry `data-system="<id>"` for rules that must not leak to other systems. Colors come from Foundry's theme variables, so the light interface works if the adapter uses `--qhud-*` variables rather than fixed colors.

## Checklist for a new system

1. Copy `systems/dnd5e/manifest.mjs`, change the id and the settings.
2. Write `columns` and `layout` from the system's turn structure, not from dnd5e's.
3. `getVitals`, `getEntries`, `use`: the bar works.
4. Buttons and flyouts for the system's own lists (spells, focus spells, basic actions...).
5. Add the manifest to `scripts/core/systems.mjs` and the system to `relationships.systems` in `module.json`.

## Tests

`node --test` (Node 22) runs the tests in `tests/`: no install, no Foundry. They cover the turn economy, spells and dialogs, offers, creature numbers and the bar's place. GitHub runs them on every push.
