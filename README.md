# TFG Companion

A client-side helper mod for [TerraFirmaGreg-Modern](https://github.com/TerraFirmaGreg-Team/Modpack-Modern) (Minecraft 1.20.1, Forge 47.4.x), with its own website that runs on your PC while you play.

## In game

- **Anvil guide, earned.** The first time you forge something you are on your own. Once you have finished an item by yourself, the guide unlocks for it in that world: with the item and a plan on a TFC anvil, a strip above the window shows the shortest hit sequence, outlines the next button, and shows the rating you will reach and how many extra hits you can still afford. A wrong hit is simply solved again from where you are. It never presses anything for you.
- **Goals.** Pin crafting plans and structures on the website. The HUD shows what is still missing for one goal or for all of them together, counting your inventory and the containers you have opened. Parts you have already crafted reduce the raw materials. "Show next goal" can be bound to a key in the controls menu.
- **Timers.** Look at something that is working (a sealed barrel, pit kiln, charcoal pit, bloomery, composter, drying bricks, saplings, crops, fertilised eggs, Firmalife drying mats, smoking strings and compost tumblers) and the companion remembers when it is done and says so in chat, wherever you are. Crops and saplings are estimates. It never looks at things you have not stood in front of.
- **Structure outline.** "Show in world" on the website projects a multiblock where you right-click.

Press **J** (or run `/companion`) to open the website, normally at <http://localhost:25580/>. On the website the keys **1** to **9** switch pages like the hotbar, and **/** jumps to the search.

## Website

| Page | What it does |
| --- | --- |
| Now | What is ready, what is still running, what is about to rot, your goals, climate, food and nutrients, live |
| Structures | GregTech multiblocks and field guide structures in 3D: rotate, step through layers, see which hatches fit where, block list against what you have |
| Crafting | Crafting tree for any item with batches and total raw materials. Choose your machine tier, swap recipes, stop at ingots |
| Smithing | Hit sequence for every anvil recipe you have forged once |
| Metals | Alloy calculator, forging and melting temperatures, fuels |
| Ores | Pick an ore and see which veins hold it, most plentiful first: rock, height or depth, biome, and which small rocks to look for on the ground or in caves. Pack data only, never the position of a vein |
| Crops | What grows where you are standing |
| Storage | Every container you have opened as a grid of slots, and "Where did I put it?" across all of them. The Food view lists what rots first, including food in small vessels you carry and on food shelves |
| Make now | Everything one recipe away from what you have, and what lacks just one thing. Things your goals need come first |

All data is read from the pack you have installed, so it matches your version. The first start in a world exports it (about 10 seconds to a minute, you can keep playing), and again only when mods or recipes change.

## Install

Put `build/libs/tfg-companion-1.20.1-0.4.0.jar` into the `mods` folder of your instance and remove any older version. It is client-only and also works when a server does not have it.

Everything works on servers too. Servers do not send ore generation to players, so there the Ores page reads the veins from the pack files on your own PC. If a server owner changed the veins, the page shows the pack's version.

## Settings and commands

`config/tfgcompanion-client.toml` has switches for the anvil guide, goal list and container memory, the HUD position, and the port. `/companion export` exports again, `/companion guide always` shows the anvil guide for every item from the start, `/companion guide earned` goes back to unlocking. `/companion timers off` stops the messages about finished things. `/companion cleargoal` removes all goals.

`allowLan = true` lets a phone or tablet in your network open the site at your PC's IP address. Everyone in that network can then see your live game data and change your goal, so leave it off elsewhere.

## Privacy

Nothing is sent to the internet. The site listens only on your own PC unless you turn on `allowLan`. Data is stored in the `tfgcompanion` folder of the instance.

## Build and test

Needs JDK 17, plus a JDK 21 or newer for Gradle's Minecraft setup (`tools_java` in `gradle.properties`). Set `pack_dir` in `gradle-local.properties` to an installed pack; the mod compiles against its jars.

```powershell
./gradlew test assemble
```

```powershell
node --test src/test/web/planner.test.mjs src/test/web/solver.test.mjs src/test/web/finder.test.mjs src/test/web/veins.test.mjs src/test/web/keep.test.mjs
```

Run the Gradle tests first: they write the cases the website's solver is compared with. To edit the website without rebuilding, start the game with `-Dtfgcompanion.web=<path to src/main/resources/companion_web>`.

## Licence

LGPL-3.0-or-later. The website bundles [three.js](https://threejs.org) (MIT) and the font [Instrument Sans](https://github.com/Instrument/instrument-sans) (SIL Open Font License, see `companion_web/fonts/OFL.txt`).
