# Quickened HUD

Your whole turn in one bar, for **dnd5e** on **Foundry VTT v14**. The bar floats over the canvas and never moves or hides Foundry's own interface.

**Upcast in one click.** Open the spell flyout, click the level number next to a spell, and it is cast with that slot. No dialog when nothing needs choosing.

## Installation

In Foundry, go to **Add-on Modules → Install Module** and paste this manifest URL:

```
https://github.com/therealsega87/quickened-hud/releases/latest/download/module.json
```

Then enable **Quickened HUD** in your world's module settings.

## What's in v0.2.0

- **Combat bar:** portrait, HP (with temporary HP), AC, speed, concentration.
- **Action, Bonus and Reaction columns** filled from the favorites of your dnd5e sheet, then your equipped weapons. NPCs get every action without setup.
- **Turn economy:** a diamond on each column label shows what you have left this turn. It is marked when you use something of that type and comes back at the start of your next turn. Click a diamond to fix it by hand.
- **Spells flyout:** one column per spell level with your slots, a tag for bonus action (B), reaction (R), concentration (C) and ritual (Rit), and a number button for each higher level you can still cast at.
- **Basic actions:** Dash, Disengage, Dodge, Help, Hide, Ready.
- **Checks:** a flyout with the six abilities (check and save, proficient saves highlighted) and every skill with its modifier and proficiency; one click rolls.
- **Death saves:** at 0 HP a character gets a death save button showing successes and failures, still usable while the rest of the bar is greyed out.
- **Initiative:** a button appears when your combatant has no initiative yet.
- **Concentration:** click the C badge on the portrait to end concentration (with confirmation).
- **Legendary creatures:** a Legendary column with the creature's legendary actions and a counter of uses left (click to spend, Shift+click to restore), kept on the bar outside its turn; legendary resistances shown next to AC, clickable the same way.
- **Resting bar:** outside your turn in combat the bar shrinks to portrait, HP and reactions.
- **End turn** button on your turn.
- **Macros button:** opens the macros of the current hotbar page, with arrows to change page. Only filled slots are listed, plus one empty row to drop a macro, item or spell on. A setting hides Foundry's hotbar to free the bottom of the screen; the 1-0 keys keep running your macros.
- The bar disappears while you place a spell's area and comes back afterwards.
- **GM follows the turn:** with no token selected, the GM's bar shows the creature acting now, unless a player owns it.
- **Appearance window:** theme (follow Foundry, dark or light), accent color, size and background opacity, with a live preview on the bar.
- **Item descriptions in a corner:** open them at the top left or top right of the screen instead of next to the item, so they never cover the map or the flyouts.
- **Incapacitated characters:** the bar greys out while the character is incapacitated, stunned, paralyzed, petrified, unconscious, dead or at 0 HP. Checks, death saves, macros and End turn stay usable.
- **Key hints:** one line in item and spell tooltips reminds you of the click, Shift, Alt/Ctrl and right-click gestures. A setting turns it off.

## Using it

| Gesture | What it does |
| --- | --- |
| Rest the pointer on Spells, Basic or +N | Opens the flyout |
| Click the button | Keeps the flyout open while the pointer moves away; it closes after you use something in it |
| Middle-click or Shift+click the button | Pins the flyout (colored border and lock): it stays open after a use too |
| Right-click the flyout, Esc, or click its button again | Closes it |
| Click a spell's name | Casts it with the lowest slot available |
| Click a number next to a spell | Casts it at that level |
| Shift+click a slot or spell | Opens the usage dialog, when the item has something to choose |
| Alt / Ctrl+click | Rolls with advantage / disadvantage |
| Right-click a slot on the bar | Opens the item's sheet |
| Shift+Q | Shows or hides the bar |
| Drag the grip on the left | Moves the bar (position becomes Free) |

## Settings

Position, when to show the bar, skip the dnd5e dialog when nothing needs choosing, flyout delay, key hints, reactions in the bar, Macros button, hide Foundry's hotbar. Theme, colors, size, opacity and item descriptions are in the **Appearance** window, opened from the same page. Every setting belongs to the user, not to the world.

## Carolingian UI

With Carolingian UI active, the bar follows its theme: fonts, backgrounds and accent color. Choose a custom accent or a fixed theme in the Appearance window to override it.

## Midi-QOL (optional)

Midi-QOL is never required. When it is active:

- the turn economy is read from and written to Midi-QOL for the types Midi-QOL tracks (actions always; bonus actions and reactions when its "enforce" setting for them was on when the world loaded), so both modules show the same count. The other types are tracked by Quickened HUD;
- roll fast-forwarding is left to Midi-QOL's own settings;
- with a target selected, ranged and thrown attacks out of range get a red border and long-range ones an amber border. Midi-QOL does not check the reach of melee attacks;
- when Midi-QOL offers a reaction, the Reaction column lights up and shows the offered items first; clicking one answers Midi-QOL's dialog;
- with **Reactions in the bar** on (off by default), Midi-QOL's reaction window is hidden while the bar shows that character: a strip above the bar shows what triggered the reaction, the seconds left and a "No reaction" button. If the bar is hidden or shows someone else, the window appears as usual. Turning the setting on posts a notice on screen and in chat, with advice when Midi-QOL's reaction timeout is under 10 seconds;
- a "Waiting" badge appears while Midi-QOL waits for players' rolls;
- the bar also greys out when Midi-QOL's own check says the character is incapacitated.

## For module authors

Another module can offer a reaction in the bar instead of opening its own window. Call this on the client of the player who must choose:

```js
const hud = game.modules.get("quickened-hud")?.api;
const answer = await hud?.offerReaction?.({
  actor,                                  // Actor, Token or uuid
  items: [shield, counterspell],          // its own items or activities: documents, uuids or item ids
  text: "The goblin hits you (17)",       // plain text shown above the bar
  timeout: 15,                            // seconds; leave out for no limit
  signal: controller.signal               // optional AbortSignal, to withdraw the offer
}) ?? { status: "unavailable" };

switch ( answer.status ) {
  case "chosen": await useReaction(answer.item, answer.activity); break;
  case "unavailable": openYourOwnWindow(); break;
  // "declined", "timeout", "cancelled": no reaction
}
```

The bar only shows the choice: it does not use the item, spend a slot or mark the reaction. `unavailable` means the bar cannot show the offer (the user has not turned on "Reactions in the bar", the bar is hidden or shows another character, none of the items belong to the actor) or stopped being able to while it was open: always handle it. Several offers for the same actor queue up, after any reaction Midi-QOL is offering. The `quickened-hud.ready` hook passes the API once the bar exists.

## Game systems

The bar itself (layout, flyouts, position, theme, macros, turn tracking) does not depend on any game system. What fills it comes from an adapter, one per system, loaded only on worlds of that system. v0.2.0 ships the dnd5e adapter. [ADAPTERS.md](ADAPTERS.md) explains how to write one for another system.

## Compatibility

Foundry v14, dnd5e 6.0.0 or later. Items are used through dnd5e's normal activity workflow, so automation modules such as Midi-QOL see them as if used from the sheet.

## License

MIT.
