# Roadmap

Ideas for after 0.11.0, best first within each group. Nothing here is promised, and the order is a judgement about what helps most for the least work, not a count of requests.

Every idea keeps to the rules of the companion: it only shows what you have already seen, it never plays for you, it works on servers without the mod, and it sends nothing to the internet.

**Size:** S is a change to one or two files. M adds a new part with its own tests. L is several releases' worth or touches most of the website.

## Next

| # | Idea | What you get | Size |
| --- | --- | --- | --- |
| 1 | **Whole multiblocks in a production goal** | "Plan crafting" on the Production page also brings the casings, coils and hatches of large machines, not just their controller | M |
| 2 | **Food warnings in chat** | A message before food you have seen goes bad, such as "Beef in the vessel at 10, 64, 20 rots in 2 days" | S |
| 3 | **Alloys from what you have** | The alloy calculator shows how many ingots of each metal you own and the most you can make with them | S |
| 4 | **Show me the chest** | A button in "Where did I put it?" that marks the container in the world for a while | M |
| 5 | **Cooking timers** | Timers for pots, like those for barrels and kilns, and for Firmalife ovens if possible | M |

1. The blocks are in the structure files the Structures page loads. Some structures come in several sizes, so the player has to choose one. *Touches `pages/production.js`.*
2. The dates are stored and the timers already write to chat. One message for everything that is due, with its own setting, or it becomes noise. *Touches `live/ContainerMemory.java`, `CompanionConfig.java`.*
3. Dusts and ores melt too, but counting ingots first is enough. *Touches `pages/metals.js`.*
4. The place of every container is stored. What is new is drawing a mark in the world and an address in the web server to ask for it. The places in the goal list on the Now page could then use the same button. *Touches `web/WebServer.java`, `pages/storage.js`.*
5. The source of TFC 3.2.20 shows that the server tells the client when a pot starts to boil and when it is done, so a pot can be timed. The oven in Firmalife 2.1.28 does not send its counter while it cooks, so start with the pot. **To check first:** whether an oven's time can be worked out well enough from the food in it. *Touches `live/TimerWatch.java`, `live/FirmalifeBlocks.java`.*

## Later

| # | Idea | What you get | Size |
| --- | --- | --- | --- |
| 6 | **Animal timers** | "The cow at 10, 64, 20 can be milked again", and when young are born or grown up | M |
| 7 | **Several production lines together** | Keep more than one line, and see the machines, power and raw materials for all of them | M |
| 8 | **Planting calendar** | For each crop, the months in which it grows where you stand, and whether it still ripens before the cold | M |
| 9 | **AE2 storage counts** | Open an ME terminal once, and goals, plans and "Make now" count what is in the network | M |
| 10 | **Backpacks and lunchboxes count** | What is in them counts like any other container, after you have opened them | M |
| 11 | **Names for your containers** | Call a chest "Ores" or "Kitchen" on the Storage page, and see that name everywhere instead of ten times "Chest" | S |
| 12 | **Your own reminders** | `/companion remind 20m check the forge`, for everything that has no timer | S |
| 13 | **Stock alerts** | "Tell me when creosote falls below 16,000 mB" | M |
| 14 | **Prospecting log** | A list of the veins you have found, with your notes, next to each ore on the Ores page | M |

6. The source of TFC 3.2.20 shows that the client knows when an animal was last milked or sheared, its birthday and its pregnancy. Jade shows part of that already. Timers are stored by place, but animals walk, so these need the animal's own id and the place where it was last seen. *Touches `live/TimerWatch.java`, `live/Timers.java`.*
7. `rate` in `planner.js` already takes several targets at once. The page and its address know only one, so the work is there. *Touches `pages/production.js`.*
8. TFC can work out the temperature for any date, not only for now. Water in the soil changes with irrigation, so the calendar can only judge temperature. *Touches `live/LiveState.java`, `pages/crops.js`.*
9. AE2 gives the client a list of the network's contents while a terminal is open. The counts age once it is closed, so the page has to say when they were read. A network with several terminals must count once. This matters most once players have AE2. *Touches `live/ContainerMemory.java`.*
10. They move around with you, so they cannot be remembered by place as chests are. Sophisticated Backpacks gives each backpack an id, and lunchboxes keep their contents in the item itself. **To check first:** whether the client gets to see both. *Touches `live/ContainerMemory.java`, `live/FoodReader.java`.*
11. The name has to survive when the container is opened again, because its entry is then written anew. *Touches `live/ContainerMemory.java`, `web/WebServer.java`, `pages/storage.js`.*
12. In minutes of play, like all timers. A timer belongs to a block so far, and this one has none. *Touches `live/Timers.java`, `CompanionClient.java`, `pages/now.js`.*
13. Works well for tanks, which are read again while they are loaded. Chests are only as fresh as the last time you opened them, so start with fluids. *Touches `live/ContainerMemory.java`, `live/WorldStore.java`, `pages/storage.js`.*
14. Only what you enter yourself. The companion must not find veins. The pack already has a map with waypoints, so this is worth it only for the link to the ore. *Touches `live/WorldStore.java`, `pages/ores.js`.*

## Big

| # | Idea | What you get | Size |
| --- | --- | --- | --- |
| 15 | **Deeper production plans** | Better coils, parallel hatches, extra byproducts, fuel for boilers and large generators, one at a time | L |
| 16 | **Other languages** | The website in the language of the game | L |

15. This is most of the "Known limits" list for the Production page. Coils come first, because every plan with an Electric Blast Furnace gains from them. Large generators come last, because their output depends on the rotor. *Touches `planner.js`, `export/RecipeExporter.java`.*
16. The game part already has a language file. The website's text is written into every page, so it all has to be moved out first, and every later feature then needs its text in each language. *Touches every file in `js/pages`.*

## Reliability

No new features. The first two are open in the README's "Known limits":

- Test timers and food on a dedicated server.
- Test the timers for smoking strings and compost tumblers, which have never been tried.
- Test with pack version 0.13.21. The README names 0.13.19. The quests that the way to the next age relies on are all still in the newer pack.

It is best to do the first two before numbers 2, 5 and 6, which build on them.

## Not planned

- **Showing where veins are, or what is in containers you have not opened.** That would be a cheat.
- **Clicking, crafting or moving items for you.** Same reason.
- **Watching machines far away.** The client does not know what happens in chunks that are not loaded. It would need a mod on the server.
- **Notifications on a phone.** Browsers allow them only on secure pages, and the companion's address in your network is not one.
- **Accounts, cloud sync or statistics.** The companion sends nothing to the internet.
