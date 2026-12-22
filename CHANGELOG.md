# Changelog

## 0.9.0

- New: your macros are in a row inside the bar, in place of Foundry's hotbar: pages, lock, volume, menu, drag and drop, right-click menu and the 1-0 keys work as before. Foundry's hotbar comes back whenever the bar is hidden. The Macros setting can put them behind a button or leave them in Foundry's hotbar, and choices made in earlier versions are kept.
- New: a creature list on the portrait, for the GM and for players with companions: turn order, hit points, numbers for creatures with the same name.
- New: while a player acts, the GM's bar rests on the last creature, with its reactions and legendary actions.
- New: the bar keeps clear of the players list and the chat box, and adapts to small windows.
- Changed: attacks with several variants, as most 2024 monsters have, roll at once after you pick one.
- Changed: spell lists too wide for the window wrap onto more rows, and columns widen so spell names stay readable next to many upcast buttons.
- Changed: with more than three slot levels, the Spells button shows the slots left at every level.

## 0.3.0

- New: an exploration bar for characters out of combat, with Checks, Spells, Items, Features and Rest. It switches to the full bar and back when combat starts and ends; the Combat button switches by hand. A setting turns it off.
- New: rituals have their own column when exploring and are cast without spending a slot.
- New: passive Perception when exploring, and the exhaustion level whenever there is one.
- Changed: single-use items in several copies (potions, rations) show how many are left instead of "1/1".
- Changed: the bar hides while a summoned creature is placed on the map.

## 0.2.1

- Fixed: with more than one scene in the scene list, item descriptions in a top corner opened too low and could cover the bar.
- Fixed: with Midi-QOL, players no longer see the "Waiting" badge for rolls they have to make themselves.

## 0.2.0

- New: Appearance window with theme, accent color, size and background opacity, previewed live on the bar. An accent color chosen in 0.1.x is kept.
- New: item descriptions can open in the top left or top right corner of the screen.
- New: `offerReaction()` lets other modules offer a reaction in the bar (see the README).
- Changed: a flyout opened with a click closes after you use something in it. Middle-click or Shift+click pins it open.
- Changed: the bar greys out for incapacitated characters without Midi-QOL too. Checks, macros and End turn stay usable.
- Changed: while reactions are offered, all of them are shown on the bar.
- Changed: with Carolingian UI, a custom accent color now overrides its theme color.
- Fixed: the "Top center" position placed the bar in the middle of the screen.

## 0.1.9

- Fixed: with Midi-QOL's default settings, the Action diamond stayed lit until damage was rolled.
- Fixed: an item tooltip could stay on screen after the bar redrew, covering the usage dialog.

## 0.1.8

First version.

- Floating action bar for dnd5e: favorites and equipped weapons in Action, Bonus and Reaction columns, filled automatically for NPCs.
- Spells flyout with slot dots and one-click upcasting; hover to open, click or middle-click to lock.
- Turn economy diamonds that reset on the combatant's next turn; a compact resting bar outside your turn.
- Basic actions, checks (abilities, saves, skills), death saves at 0 HP, initiative button, end concentration from the portrait.
- Legendary creatures: Legendary column with a use counter (recovered at the start of the creature's turn) and legendary resistances.
- Macros flyout for the current hotbar page, with drag and drop; option to hide Foundry's hotbar.
- GM mode: with no token selected, the bar follows the creature whose turn it is.
- Light and dark interface; follows Carolingian UI's theme when it is active.
- Optional Midi-QOL integration: shared turn economy, range warnings, waiting badge, incapacitated state, reactions offered in the bar.
- Core and system adapter are separate; see ADAPTERS.md to add another game system.
