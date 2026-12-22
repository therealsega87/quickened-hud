<p align="center">
  <a href="https://github.com/therealsega87/quickened-hud/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/therealsega87/quickened-hud/total?style=flat-square&label=downloads"></a>
  <a href="https://github.com/therealsega87/quickened-hud/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/therealsega87/quickened-hud?style=flat-square&label=release"></a>
  <img alt="Foundry VTT 14" src="https://img.shields.io/badge/Foundry%20VTT-14-orange?style=flat-square">
  <img alt="dnd5e 6" src="https://img.shields.io/badge/dnd5e-6-red?style=flat-square">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square"></a>
  <br>
  <a href="https://ko-fi.com/therealsega"><img alt="Support me on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support%20me-FF5E5B?style=flat-square&logo=ko-fi&logoColor=white"></a>
  <a href="https://discord.com/users/688483231531532323"><img alt="Discord: therealsega87" src="https://img.shields.io/badge/Discord-therealsega87-5865F2?style=flat-square&logo=discord&logoColor=white"></a>
</p>

# ⚡ Quickened HUD

> [!NOTE]
> **Early version.** It has been tested in small test worlds, not yet in long sessions with a full table. Back up your world, try it in one fight first, and [tell me what breaks](#-bugs-and-ideas).

> Your whole turn in one bar: what you can do, what you have already spent, and any spell at any level in one click.

Quickened HUD is a floating action bar for D&D 5e on Foundry VTT 14. It sits over the map with your macros inside, takes the place of Foundry's hotbar and leaves the rest of the interface where it is. No other module is required.

<p align="center">
  <img alt="The bar at the bottom of the screen during a wizard's turn, with the macros in a row under the actions" src="docs/images/overview.jpg" width="860">
</p>

---

## 🎬 See it in action

Open the spells, click the **3** next to *Magic Missile*, and it is cast with a 3rd-level slot. The slot is gone, the Action diamond is empty, and the menu gets out of the way.

<p align="center">
  <img alt="Opening the spells flyout and casting Magic Missile at level 3 with one click" src="docs/images/upcast.gif" width="760">
</p>

| Every check and save | Your bar, your colors |
|:---:|:---:|
| <img alt="The Checks flyout with abilities, saving throws and skills" src="docs/images/checks.jpg" width="400"> | <img alt="The Appearance window changing the bar to a light theme with a green accent" src="docs/images/appearance.jpg" width="400"> |
| **Outside your turn, only what matters** | **Reactions in the bar** |
| <img alt="The small resting bar with portrait, hit points and reactions" src="docs/images/resting.jpg" width="340"> | <img alt="A strip above the bar offering Shield, with the seconds left" src="docs/images/reaction.jpg" width="340"> |

## ✨ Features

### ⚔️ Your turn

- **Action**, **Bonus** and **Reaction** columns fill up from the favorites on your dnd5e sheet, then from your equipped weapons.
- A diamond on each column shows what you have left. It empties when you use something and comes back on your next turn. Click it to fix it by hand.
- Dash, Disengage, Dodge, Help, Hide and Ready are one click away, and so is **End turn**.
- When someone else is acting, the bar shrinks to your portrait, hit points and reactions.
- Stunned, paralyzed or at 0 hit points, the bar greys out. Checks, death saves, macros and End turn keep working.

### 🔮 Spells

- One column per spell level, with the slots you have left.
- Click a spell to cast it with the lowest slot available, or a number to cast it at that level. A window opens only when there is something to choose.
- Tags mark bonus actions, reactions, concentration and rituals.
- The bar hides while you place an area on the map, then comes back.
- The **C** on your portrait shows you are concentrating. Click it to stop.

### 🧭 Exploration

<p align="center">
  <img alt="The exploration bar with the Items flyout open, showing how many rations and torches are left" src="docs/images/exploration.jpg" width="560">
</p>

- Out of combat, characters get a shorter bar with **Checks**, **Spells**, **Items**, **Features** and **Rest**. The full bar comes back when their combat starts, and leaves when it ends.
- Need to hit a door? The **Combat** button shows the full bar at any time.
- Passive Perception sits next to your Armor Class and speed.
- Rituals have a column of their own and never spend a slot. Wizards don't need to prepare them.
- Consumables show how many you have left, tools roll their check, and features are grouped by class, species and feat.
- Short and long rests open the dnd5e window you know, with your Hit Dice in view.

### 🎲 Rolls

- The six abilities, their saving throws and every skill, with modifiers and proficiencies. One click rolls.
- Buttons for initiative and death saves appear when you need them.

### 🐉 For the GM

<p align="center">
  <img alt="The bar of an adult red dragon, with a Legendary column and three legendary actions left" src="docs/images/legendary.jpg" width="760">
</p>

- Monsters need no setup: their attacks and abilities are already in the right columns.
- With no token selected, the bar follows the creature whose turn it is. While a player acts, it rests on your last creature, with its reactions and legendary actions at hand.
- The small button on the portrait lists every creature you play, in turn order and with their hit points. Creatures with the same name get a number, and resting on one outlines its token on the map. Pick one and the bar goes back to following the turn by itself.

<p align="center">
  <img alt="The creature list open over a goblin's bar, showing three numbered goblins and their hit points" src="docs/images/creatures.jpg" width="640">
</p>

- Legendary creatures get a **Legendary** column with a counter that refills on their turn. Legendary resistances sit next to the Armor Class.

### 🎨 Your bar

- The **Appearance** window sets theme, accent color, size and opacity, and shows every change on the bar as you make it.
- Put the bar at the bottom, at the top or anywhere you drag it. Show it whenever a token is selected, only in combat or only with a shortcut.
- Prefer one bar for everything? Turn the exploration bar off in the settings.
- Item descriptions open next to the item or in a top corner of the screen.
- Your macros sit in a row inside the bar, with pages, lock, volume and the game menu, and Foundry's hotbar goes away. It comes back whenever the bar is hidden, and the 1-0 keys always work. A setting puts the macros behind a button or back in Foundry's hotbar.
- The bar keeps clear of the players list and the chat box, and shrinks a little or moves up in small windows.
- Each player chooses their own settings.

## 📦 Installation

In Foundry, open **Add-on Modules**, click **Install Module** and paste this manifest URL:

```
https://github.com/therealsega87/quickened-hud/releases/latest/download/module.json
```

Then enable **Quickened HUD** in your world. After every update, everyone at the table reloads with **Ctrl+F5**.

## 🚀 Quick start

1. Mark the things you use most as **favorites** on your dnd5e character sheet. They fill the bar.
2. Select your token. The bar appears at the bottom of the screen.
3. Rest the pointer on **Spells**, **Basic** or **Checks** to open them.
4. Click to use. That's your turn.

| Do this | To |
|---|---|
| Rest the pointer on a button | Open its menu |
| Click the button | Keep the menu open until you use something in it |
| Middle-click or Shift+click the button | Keep the menu open even after a use |
| Right-click the menu, or press Esc | Close it |
| Shift+click an item or spell | Open its options first |
| Alt+click / Ctrl+click | Roll with advantage / disadvantage |
| Right-click an item on the bar | Open its sheet |
| Shift+Q | Show or hide the bar |
| Drag the grip on the left | Move the bar |

## 🤝 Works with

### Midi-QOL (optional)

- Both modules share one count of the actions you have used. Bonus actions and reactions are shared when Midi-QOL enforces them.
- Target a creature, and ranged or thrown attacks that can't reach it get a red border, long-range ones an amber border. Midi-QOL doesn't check the reach of melee attacks.
- When Midi-QOL offers you a reaction, it lights up on the bar. Turn on **Reactions in the bar** to answer there instead of in Midi-QOL's window, with the seconds counting down. If the bar is hidden or shows another character, the window still appears.
- A badge tells you when Midi-QOL is waiting for someone's roll.
- Fast-forwarding of rolls stays under Midi-QOL's own settings.

### Carolingian UI (optional)

The bar takes on its fonts, backgrounds and accent color. Pick a theme or a custom accent in the Appearance window to use your own.

## 🧩 Requirements

| | Minimum | Tested with |
|---|---|---|
| Foundry VTT | 14 | 14.371 |
| dnd5e | 6.0.0 | 6.1.2 |
| [Midi-QOL](https://foundryvtt.com/packages/midi-qol) (optional) | | 14.7.4 |

The bar is in English. Vehicles and groups don't get one.

## 🛠️ For module developers

### Offer a reaction in the bar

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

### Add a game system

The bar itself knows nothing about D&D. What fills it comes from an adapter, one per game system, loaded only on worlds of that system. dnd5e is the only one so far. [ADAPTERS.md](ADAPTERS.md) explains how to write another, and contributions are welcome.

## 🐛 Bugs and ideas

Open an [issue on GitHub](https://github.com/therealsega87/quickened-hud/issues) or write to me on [Discord](https://discord.com/users/688483231531532323): **therealsega87**. Tell me your versions of Foundry, dnd5e and Midi-QOL, what you clicked and what happened. A screenshot helps, and so do any red errors in the console (F12).

The [changelog](CHANGELOG.md) lists what changed in each version.

## ☕ Support

Quickened HUD is free. If it saves you time at the table, you can [buy me a coffee on Ko-fi](https://ko-fi.com/therealsega).

## 📄 Credits and license

The previews use characters and creatures included with the dnd5e system, with token art by [Forgotten Adventures](https://www.forgotten-adventures.net/).

Released under the [MIT License](LICENSE).
