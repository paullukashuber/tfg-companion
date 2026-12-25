# Roadmap

Ideas for after 0.9.0, best first within each group. Nothing here is promised, and the order is a judgement about what helps most for the least work, not a count of requests.

Every idea keeps to the rules of the companion: it only shows what you have already seen, it never plays for you, it works on servers without the mod, and it sends nothing to the internet.

**Size:** S is a change to one or two files. M adds a new part with its own tests. L is several releases' worth or touches most of the website.

## Next

| # | Idea | What you get | Size |
| --- | --- | --- | --- |
| 1 | **Whole multiblocks in a production goal** | "Plan crafting" on the Production page also brings the casings, coils and hatches of large machines, not just their controller | M |
| 2 | **From raw material to ore** | Raw materials in a crafting plan link to the ore that gives them, so "I need tin" leads straight to where to look | S |
| 3 | **Food warnings in chat** | A message before food you have seen goes bad, such as "Beef in the vessel at 10, 64, 20 rots in 2 days" | S |
| 4 | **Alloys from what you have** | The alloy calculator shows how many ingots of each metal you own and the most you can make with them | S |
| 5 | **Show me the chest** | A button in "Where did I put it?" that marks the container in the world for a while | M |
| 6 | **Cooking timers** | Timers for pots and Firmalife ovens, like those for barrels and kilns | M |

1. The blocks are in the structure files the Structures page loads. Some structures come in several sizes, so the player has to choose one. *Touches `pages/production.js`.*
2. `findOres` in `veins.js` already finds the ores for a word like "tin". It goes by names, so "Tin Dust" first has to become "tin", and a material without a match gets no link. *Touches `pages/crafting.js`.*
3. The dates are stored and the timers already write to chat. One message for everything that is due, with its own setting, or it becomes noise. *Touches `live/ContainerMemory.java`, `CompanionConfig.java`.*
4. Dusts and ores melt too, but counting ingots first is enough. *Touches `pages/metals.js`.*
5. The place of every container is stored. What is new is drawing a mark in the world and an address in the web server to ask for it. *Touches `web/WebServer.java`, `pages/storage.js`.*
6. The game has a counter for both. **To check first:** whether the server sends it to the client while no window is open. If not, this one drops out. *Touches `live/TimerWatch.java`, `live/FirmalifeBlocks.java`.*

## Later

| # | Idea | What you get | Size |
| --- | --- | --- | --- |
| 7 | **Planting calendar** | For each crop, the months in which it grows where you stand, and whether it still ripens before the cold | M |
| 8 | **AE2 storage counts** | Open an ME terminal once, and goals, plans and "Make now" count what is in the network | M |
| 9 | **Backpacks and lunchboxes count** | What is in them counts like any other container, after you have opened them | M |
| 10 | **Stock alerts** | "Tell me when creosote falls below 16,000 mB" | M |
| 11 | **Prospecting log** | A list of the veins you have found, with your notes, next to each ore on the Ores page | M |

7. TFC can work out the temperature for any date, not only for now. Water in the soil changes with irrigation, so the calendar can only judge temperature. *Touches `live/LiveState.java`, `pages/crops.js`.*
8. AE2 gives the client a list of the network's contents while a terminal is open. The counts age once it is closed, so the page has to say when they were read. A network with several terminals must count once. This matters most once players have AE2. *Touches `live/ContainerMemory.java`.*
9. They move around with you, so they cannot be remembered by place as chests are. **To check first:** whether each one has an id that the client can see. *Touches `live/ContainerMemory.java`, `live/FoodReader.java`.*
10. Works well for tanks, which are read again while they are loaded. Chests are only as fresh as the last time you opened them, so start with fluids. *Touches `live/ContainerMemory.java`, `live/WorldStore.java`, `pages/storage.js`.*
11. Only what you enter yourself. The companion must not find veins. The pack already has a map with waypoints, so this is worth it only for the link to the ore. *Touches `live/WorldStore.java`, `pages/ores.js`.*

## Big

| # | Idea | What you get | Size |
| --- | --- | --- | --- |
| 12 | **Deeper production plans** | Better coils, parallel hatches, extra byproducts, fuel for boilers and large generators, one at a time | L |
| 13 | **Other languages** | The website in the language of the game | L |

12. This is most of the "Known limits" list for the Production page. Coils come first, because every plan with an Electric Blast Furnace gains from them. Large generators come last, because their output depends on the rotor. *Touches `planner.js`, `export/RecipeExporter.java`.*
13. The game part already has a language file. The website's text is written into every page, so it all has to be moved out first, and every later feature then needs its text in each language. *Touches every file in `js/pages`.*

## Reliability

No new features, but these are open in the README's "Known limits":

- Test timers and food on a dedicated server.
- Test the timers for smoking strings and compost tumblers, which have never been tried.

It is best to do both before number 3 and number 6, which build on them.

## Not planned

- **Showing where veins are, or what is in containers you have not opened.** That would be a cheat.
- **Clicking, crafting or moving items for you.** Same reason.
- **Watching machines far away.** The client does not know what happens in chunks that are not loaded. It would need a mod on the server.
- **Notifications on a phone.** Browsers allow them only on secure pages, and the companion's address in your network is not one.
- **Accounts, cloud sync or statistics.** The companion sends nothing to the internet.
