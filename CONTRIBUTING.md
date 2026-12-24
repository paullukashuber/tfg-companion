# Contributing

Bug reports and pull requests are welcome. For anything larger than a fix, please open an issue first.

## Set up

You need:

- **JDK 17**, which the mod is built with.
- **A newer JDK, 21 or later**, which Gradle uses to prepare Minecraft. The default is 25. Set another one with `tools_java` in `gradle.properties` or `-Ptools_java=21`.
- **An installed TerraFirmaGreg-Modern pack.** The mod compiles against the jars in its `mods` folder. They belong to their authors, so they are not in this repository.
- **Node.js 22 or later**, only for the website tests.

Tell Gradle where the pack is by creating `gradle-local.properties` in the project folder. Git ignores this file. Use forward slashes:

```properties
pack_dir=C:/Users/you/curseforge/minecraft/Instances/TerraFirmaGreg-Modern
```

## Build and test

On Windows use `gradlew.bat`, elsewhere `./gradlew`. Run the Gradle tests first, because they write the cases that the website's anvil solver is compared with.

```sh
./gradlew test assemble
node --test src/test/web/*.test.mjs
```

The jar ends up in `build/libs`.

To see what the crafting planner makes of real items, point it at the data the mod exported:

```sh
node src/test/web/pack-check.mjs <instance>/tfgcompanion/data gtceu:lv_electric_motor
```

## Work on the website

The website is plain JavaScript without a build step. Start the game with this JVM argument and it is served from your working copy, so a page reload shows your changes:

```
-Dtfgcompanion.web=<path to this repository>/src/main/resources/companion_web
```

## Where things are

| Folder | Contents |
| --- | --- |
| `src/main/java/dev/tfgcompanion/export` | Turns the pack's recipes, icons, structures and ore veins into files for the website |
| `src/main/java/dev/tfgcompanion/live` | What changes while you play: goals, containers, food, timers |
| `src/main/java/dev/tfgcompanion/smith` | Anvil guide and its solver |
| `src/main/java/dev/tfgcompanion/hud` | Goal list on the HUD |
| `src/main/java/dev/tfgcompanion/web` | The local web server |
| `src/main/resources/companion_web` | The website |

## Ground rules

The companion is a guide, not a cheat. Changes should keep to this:

- It never plays for you: no clicking, no automation.
- It never shows what you could not know, such as where a vein is or what is in a container you have not opened or a tank you have not looked at.
- It stays client-only and works on servers that do not have it.
- It makes no requests to the internet.

By contributing you agree that your work is published under LGPL-3.0-or-later.
