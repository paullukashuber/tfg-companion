# TFG Companion

A helper for the Minecraft modpack [TerraFirmaGreg-Modern](https://github.com/TerraFirmaGreg-Team/Modpack-Modern). It adds a few aids to the game and a website that runs on your own PC while you play, with structures in 3D, crafting plans, ores, storage and timers.

![The Structures page showing the Electric Blast Furnace in 3D, with the list of blocks it needs](docs/structures.webp)

**A guide, not a cheat.** The companion never clicks or crafts for you. It never shows where a vein is, or what is in a container you have not opened or a tank you have not looked at. The anvil guide helps with an item only after you have forged it once by yourself.

[Install](#install) · [First steps](#first-steps) · [In the game](#in-the-game) · [The website](#the-website) · [Commands and settings](#commands-and-settings) · [Servers](#servers) · [Privacy](#privacy) · [Known limits](#known-limits) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## Install

You need TerraFirmaGreg-Modern for Minecraft 1.20.1 with Forge 47. The current version was made and tested with pack version 0.13.19.

1. Download the `.jar` file from the [latest release](https://github.com/paullukashuber/tfg-companion/releases/latest).
2. Put it into the `mods` folder of your TerraFirmaGreg instance. When updating, delete the older TFG Companion file there.
3. Start the game.

Only you need the mod. Servers and the people you play with do not.

## First steps

1. Join a world. The companion now reads recipes, icons and structures from your pack. This takes between 10 seconds and a minute, and you can keep playing. It happens again only when mods or recipes change.
2. Press **J** to open the website, normally at <http://localhost:25580/>.
3. Choose something you want to build under **Structures** or **Crafting** and click **Pin as goal**. What is still missing then shows on your screen in the game.
4. Open your chests once and look at your drums and tanks, so that the companion can count what is in them.

## In the game

| | |
| --- | --- |
| ![A see-through Electric Blast Furnace standing in the world, with the goal list on the right](docs/outline.jpg) | ![The anvil window with the hit sequence above it](docs/anvil.jpg) |
| Goal list and structure outline | Anvil guide with the hits, the rating and the spare hits |

- **Goals.** The list shows what is missing for one goal, or for all of them together. It counts your inventory, the containers you have opened, and the fluids in drums, super tanks and barrels you have looked at. Parts you have already crafted reduce the raw materials.
- **Structure outline.** Click **Show in world** on the website, then right-click a block. The structure appears there as an outline to build into.
- **Anvil guide.** Above the TFC anvil you see the shortest hit sequence, the button to press next, the rating you will reach and how many extra hits you can still afford. After a wrong hit it finds a new way from where you are.
- **Timers.** Look at something that is working, and the companion tells you in chat when it is done, wherever you are. It knows sealed barrels, pit kilns, charcoal pits, bloomeries, composters, drying bricks, nest boxes, crops and saplings. From Firmalife it knows drying mats, smoking strings and compost tumblers.
- **Machine alerts.** Look at a GregTech machine and type `/companion watch`. When it has not worked for 30 seconds, the companion tells you in chat, with the reason if the machine gives one. For a multiblock, look at its controller. Do the same again to stop watching.

## The website

![The Now page with two things ready to collect and a timeline of what finishes or rots next](docs/now.webp)

| Page | What it does |
| --- | --- |
| **Now** | What is ready, what is still running and what is about to rot. The machines you watch, your goals, what to fetch from which container and what you can craft now, the climate, your nutrients and which food helps most. The way to the next age: what you can do now, and what comes after |
| **Structures** | GregTech multiblocks and structures from the field guide in 3D. Step through the layers, see which hatches fit where, and compare the blocks with what you have |
| **Crafting** | Crafting tree for any item, with batches and total raw materials. Choose your machine tier, swap recipes or stop at ingots. Raw materials link to the ores that give them |
| **Smithing** | Hit sequences for the anvil recipes you have forged once |
| **Metals** | Alloy calculator that knows how many ingots you have, forging and melting temperatures, fuels |
| **Ores** | Which veins hold an ore, at what height and in which rock and biome, and which small rocks give them away |
| **Crops** | What grows where you are standing |
| **Storage** | Every container you have opened and every tank you have looked at, with "Where did I put it?" across all of them. You can give containers names of your own. The Food view lists what rots first |
| **Make now** | What you can make with what you have, and what lacks just one thing |
| **Production** | Say how many of an item you want per second and see which machines to build, how much power they draw, which generators cover it and what to bring in. **Plan crafting** turns the machines into a crafting plan you can pin |

Everything is read from your installed pack, so it matches your version. The keys **1** to **9** and **0** switch pages, and **/** jumps to the search.

<details>
<summary>More pictures</summary>

![The Crafting page with the crafting tree of an LV Electric Motor and its raw materials](docs/crafting.webp)

![The Ores page listing the veins that contain cassiterite](docs/ores.webp)

</details>

The website has a light and a dark mode. Switch between them at the top right.

The website pictures show sample data.

## Commands and settings

| Command | What it does |
| --- | --- |
| `/companion` | Opens the website, like **J** |
| `/companion guide always` | Shows the anvil guide for every item from the start |
| `/companion guide earned` | Shows it only for items you have forged once (default) |
| `/companion watch` | Starts or stops watching the GregTech machine you look at |
| `/companion timers on` or `off` | Switches the chat messages about finished things and stopped machines |
| `/companion cleargoal` | Removes all goals |
| `/companion export` | Reads the pack's data again |

In the controls menu under "TFG Companion" you can change the **J** key and set one for "Show next goal", "Watch the machine you look at" and "Plan the item under the mouse". The last one works in your inventory and in EMI, and opens the item's crafting plan on the website.

To change the settings, open **Mods** in the game menu, pick TFG Companion and press **Config**. They are stored in `config/tfgcompanion-client.toml` in the instance folder. `enabled`, `port` and `allowLan` work after a game restart.

| Setting | Default | What it does |
| --- | --- | --- |
| `anvilGuide` | `true` | Anvil guide in the game |
| `earnAnvilGuide` | `true` | Guide only items you have forged once |
| `goalHud` | `true` | Goal list on the screen |
| `hudRight`, `hudTopPercent` | `4`, `45` | Its distance from the right edge, and its height in percent of the screen |
| `rememberContainers` | `true` | Remember what was in containers you opened and tanks you looked at |
| `timerMessages` | `true` | Chat messages about finished things and stopped machines |
| `alertSound` | `true` | A sound with these messages |
| `enabled` | `true` | Run the website |
| `port` | `25580` | Port of the website. If it is taken, the next nine are tried |
| `allowLan` | `false` | Let other devices in your network open the website |
| `autoExport` | `true` | Read the pack's data again when mods or recipes changed |

### On a phone or tablet

Turn on "Allow other devices in my network" (`allowLan`) in the settings, restart the game and open `http://<IP address of your PC>:25580/` on the other device. Everyone in the same network can then see your live game data, including your position. They can also change your goals, dismiss timers, stop watching machines, show a structure outline and start an export. Turn it on only in a network you trust.

## Servers

The companion works on servers that do not have it. Two things are different there:

- **Ores** come from the pack files on your PC, because servers do not send them. If the server's owner changed the veins, the page shows the pack's version.
- **Time** also passes while others play without you, so food rots and devices finish in the meantime.

## Privacy

The companion sends nothing to the internet. The website is reachable only from your own PC unless you turn on `allowLan`. Its data is in the `tfgcompanion` folder of the instance.

## Known limits

- Times for crops and saplings are estimates. Crops also need the right temperature and water.
- The way to the next age follows the pack's quest book, so it knows only what the book has ticked off. It lists some alternatives the book gives, such as panning for copper, until you have finished the step they lead to. Where you skipped a quest that the book still wants, the step names it. The book's path ends at IV.
- A timer starts only after you have looked at the thing for about a second. [What has a timer](#in-the-game) is listed above. Ovens, pots, firepits and torches have none.
- A watched machine can only be read while its chunk is loaded near you. If it stopped while you were away, you hear about it once you are back. A machine that was switched off, by you or by a cover, is not reported.
- The alloy calculator counts ingots only, not dusts or ores.
- "Craft now" does not check for machines, tools and filled molds. A part that needs a fluid you have to make first, such as molten metal, waits until the fluid is in a tank you have looked at.
- Only metals and minerals under their own name link to an ore. Alloys do not.
- What is inside backpacks and lunchboxes is not counted.
- Fluids are counted only in GregTech drums and super tanks and in TFC barrels, after you have looked at them for about a second. Other tanks, machines, buckets and cells are not counted.
- Production plans leave out better coils, parallel hatches, batch mode and the extra byproducts of higher tiers. They suggest only the small generators up to HV, because the output of the large ones depends on the rotor or on additives. Fuel for boilers and losses in cables are not included.
- Playing together was tested in a world opened to LAN. Timers and food have not been tested on a dedicated server, and neither have the timers for smoking strings and compost tumblers at all.
- The companion is in English only.

Something wrong? Please [open an issue](https://github.com/paullukashuber/tfg-companion/issues/new/choose).

## Build it yourself

You need JDK 17, a second JDK from version 21 up, and an installed pack. Create `gradle-local.properties` with the path to the pack:

```properties
pack_dir=C:/Users/you/curseforge/minecraft/Instances/TerraFirmaGreg-Modern
```

Then build the mod. It ends up in `build/libs`.

```sh
./gradlew assemble
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the JDK setup, the tests and working on the website.

## Credits and licence

TFG Companion is free software under the [LGPL-3.0-or-later](LICENSE), which builds on the [GPL-3.0](COPYING).

It includes:

- [three.js](https://threejs.org) r182, [MIT licence](src/main/resources/companion_web/vendor/three-LICENSE.txt)
- [Instrument Sans](https://github.com/Instrument/instrument-sans), [SIL Open Font License](src/main/resources/companion_web/fonts/OFL.txt)

It builds on the work of [TerraFirmaGreg](https://github.com/TerraFirmaGreg-Team/Modpack-Modern), [TerraFirmaCraft](https://github.com/TerraFirmaCraft/TerraFirmaCraft), [GregTech CEu Modern](https://github.com/GregTechCEu/GregTech-Modern), [Firmalife](https://github.com/eerussianguy/firmalife) and [EMI](https://github.com/emilyploszaj/emi). None of their files are in this repository. The game graphics in the pictures belong to their authors.

This is an unofficial fan project. It is not affiliated with or endorsed by the TerraFirmaGreg team, the authors of these mods, Mojang or Microsoft.
