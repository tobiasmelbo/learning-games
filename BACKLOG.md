# Backlog (autonomous work, from 2026-12-23)

Work done without commits; this file maps each task to the files it touched,
so the one working-tree diff can be reviewed task by task. Decisions and open
questions are in [DECISIONS.md](DECISIONS.md).

Already in the working tree before this list: free (Minecraft-style) movement
(`src/hub/physics.ts`, `src/hub/creatures.ts`, `tests/physics.test.ts`,
DESIGN.md §10.5) and developer mode (`src/app/dev.ts`, Settings, `src/main.tsx`,
locale files).

## In progress: the long list of 2026-12-25 (decisions 91 on)

Your unsorted list, broken into steps, worked one at a time. Ticked when
done and checked; each step's decision number goes next to it. If work
stops, carry on from the first unticked step.

- [x] 1. **Removals and merges.** (91; `scripts/remove_items.py`, `replaced.ts`, picks `2026-12-25b.mjs`) Only the plain Tårntak stays (Høyt and Rundt
      go). Removed: Trakt, Bombe, Krans, Piratflagg, Gullmynt, Hjerte,
      Leirkrukke, Ved. Busk goes and Stor busk becomes "Busk". Køyeseng is
      replaced by a single bed. Saves map every removed item to a near one.
- [x] 2. **Collision fits the models.** (92; `scripts/model_tops.py`, `glb_bounds.py`, physics `low`, catalog `roof`) Pieces are stood on at their model's
      real height, not the cell's. The Hangar's flat roof takes pieces on top.
- [x] 3. **Furniture colours pop** (93; `src/hub/models.ts` RECOLOUR): table, TV, bed, sofa and the rest.
- [x] 4. **Rarities and drop amounts** (94; `scripts/rarity_rules.py`, `npm run balance-tables`) made sensible. Animals, creatures and
      vehicles drop one at a time. Unique and usable pieces are scarce, basic
      building pieces plentiful.
- [x] 5. **New items:** (95; `scripts/make_extras.py`, `boxmodel.py`) solar panels (built, as Kenney has none); two wizards,
      a blue robe (rare) and a purple robe (epic), made from a Kenney figure
      with a hat.
- [x] 6. **Opened by characters:** (96; props `opens`/`gold`, recipes chest/fridge) the treasure chest (gold glows inside, "🪎",
      then it closes) and the fridge.
- [x] 7. **Sleep:** (97; props `sleep`/`lieYaw`, creatures `place()` lying, `SLEEP_CHANCE`, `--only sleep`) beds and the camp tent. Characters only, more often at
      night, sometimes a nap by day.
- [x] 8. **Campfire:** (98; props `burn`/`pose`/`makeFire`, recipes ignite/crackle) logs in it. A character lights it: fire, light and
      smoke for a while.
- [x] 9. **Air hockey for two:** (99; creatures `arrive`/`waitStep`/`callMate`/`startPair`/`endPlay`, `--only hockey`) one waits (⏳), a passer-by joins, and the
      winner cheers.
- [x] 10. **Weapons:** (100; `held.ts`, props `rack`/`forge`, creatures `Job`/`carry`/`hold`, `--only weapons`) the weapon rack holds weapons. Characters take one,
      carry it about and put it back. The anvil makes new weapons for the
      rack.
- [x] 11. **Ballista and cannon** (101; `projectiles.ts`, props `fire`, creatures `shotHits`/`knock`, `--only siege`) fire projectiles. A character that's hit is
      knocked along the way the shot went.
- [x] 12. **Robot arm** (102; props `armSolve`/`armPose`, creatures `armStep`, `--only arm`) lifts a character standing near it onto a conveyor
      belt.
- [x] 13. **Boats with a crew:** the canoe, rowboats, sailing ship and pirate
      ship wait until a character comes by, who boards and rows or steers
      (at the helm) for a while, then leaves it at a shore. Other boats sail
      as now.
- [x] 14. **Conversations,** reworked step by step: time of day, special
      exchanges between certain characters and animals, and more.

## Games round of 2026-12-25 (decisions 105 on) — done

- [x] Balance fixes (105–110): uncommon at level 1, characters in every box,
      Number target pays less per minute and keeps the running value at level
      3, Mental maths level 5 friendlier, element levels evened out.
- [x] Griblo the goblin wizard, legendary (111; `--only griblo`).
- [x] Magic squares (112) and Griblo's code (113), 5 levels each
      (`--only puzzles`).
- [x] Griblo's Greed editor reworked (121; `src/games/griblo/GribloRound.tsx`,
      `griblo.css`, locale files, `scripts/shots.mjs` `--only gribloui`).
- [ ] Next, when you've tried them: your notes on difficulty and looks;
      daily goals for the new games (question 29).

## 1. Test harness — done
`npm run shots [-- --only hub,menu,movement]`: starts Vite, opens every screen
in headless Chrome, saves `shots/*.png`, fails on console errors. The hub is
seeded with a test world; `--only movement` watches movers for 20 s and reports
distance, goals and terrain problems.
- `scripts/shots.mjs` (new), `package.json` (playwright, `shots` script), `.gitignore`
- `src/hub/Hub.tsx`: dev-mode `window.__hub` hook; `src/hub/creatures.ts`: `debugState()`

## 2. Movement tuning — done
Watched in the test world: all movers move, cars stay on roads, boats and
fish in water, walkers climb the slope onto blocks and keep out of water.
- `src/hub/creatures.ts`: vehicles longer than one cell spawn at their footprint centre.

## 3. Model tagging — done
191 new items (79 → 270) chosen from contact sheets of the Kenney kits and
measured from the models; three new families. Everything new is listed in
`data/review.json`; the picker opens on "Needs review" with an Approve button.
- `scripts/picker/autotag.mjs` (new): measures picks with `geometry.mjs`, saves via the picker's `/api/save`, adds names, families, drop tables, review list
- `scripts/picker/picks/2026-12-23.mjs` (new): the picks (model, id, category, shape, rarity, en/nb names)
- `scripts/picker/server.mjs`, `scripts/picker/index.html`: `/api/review`, "Needs review" filter, review badge, Approve (A); review list saved with the catalog
- `data/items.json`, `data/kits.json` (car 0.45, pirate 0.4), `data/families.json`, `data/drop-tables/*.json`, `data/review.json` (new)
- `public/models/**` (195 copied files), `src/i18n/locales/en.json` + `nb.json` (names, family names)
- `scripts/shots.mjs`: `--only gallery` lays out the review items in the game and photographs them
- DESIGN.md §6.2 (families); `eslint.config.js` (fetch/setTimeout globals for scripts)
## 4. Daily puzzle + goals — done
Daily word (6 guesses, on-screen keyboard with æøå in Norwegian, shareable
grid, explanation + paragraph after), daily crate, 3 daily goals with boxes,
stats line. Card + goals on the Play window (key D).
- `src/games/daily/logic.ts` (new): word list, word for a date, marking, goals
- `src/games/daily/progress.ts` (new): new day, guesses, goal progress, rewards
- `src/games/daily/DailyScreen.tsx`, `DailyGoals.tsx`, `daily.css` (new)
- `src/app/router.ts`, `src/app/App.tsx` (`#/daily`), `src/app/screens/Play.tsx` (card)
- `src/app/screens/RunScreen.tsx` (goals after each round), `BoxOpening.tsx` (daily banners, `single` mode)
- `src/games/shared/progress.ts` (`BoxDrop.source`), `src/games/registry.ts` + typing (`wpm` in the report)
- `src/storage/schema.ts` (`daily.stats` with default), `src/app/screens/Stats.tsx`
- en/nb locales (`daily.*`, `box.done`, `stats.daily`); `tests/daily.test.ts` (10 tests)
- `scripts/shots.mjs`: `daily`, `daily-play` (plays a wrong guess and the answer)
## 5. Game feel & hub — done
- **Sounds** (setting existed, no sounds): `src/audio/sfx.ts` (new), synthesised with WebAudio, no files. Placing/removing/blocked in `src/hub/Hub.tsx`; right/wrong in `MathsRound`, `ElementsRound`, `TargetRound`; countdown, win/lose in `RunScreen.tsx`; rattle + rarity jingle in `BoxOpening.tsx`; keys and results in the daily word
- **Bug: world and thumbnails stayed blank after a WebGL context loss** (seen on a fresh first load): `src/hub/scene.ts` redraws on restore; `src/hub/thumbnails.ts` drops failed/blank renders and tells `src/ui/Thumb.tsx` to redraw
- **Floating island + sky:** soil/stone layers under the plate, gradient sky, light fog (`src/hub/scene.ts`)
- **Daily badge** on the HUD Play button while today's word is open (`Hub.tsx`, `hub.css`, `hub.dailyOpen`)
## 6. Balancing & testing — done
- **Loot simulation** `tests/balance.test.ts` (new): guard rails always run (every weighted rarity has items; harder tiers never worse; a rarer item never drops more often per item than a more common one; half the items within ~3 months of regular play). Report: `BALANCE=1 npx vitest run tests/balance.test.ts --silent=false`
- **Tuned drop tables** (`data/drop-tables/*.json`): rarity weights capped by the per-item rule; maths also draws from `creatures`. `scripts/balance-tables.mjs` + `npm run balance-tables` re-apply the cap after catalog changes
- **Bug: Mental maths kept a one-digit answer in the field** (state already "", no re-render), so the next answer counted as wrong: `src/games/maths/MathsRound.tsx` clears the input directly
- **End-to-end playthroughs:** `npm run shots -- --only games` plays a level-1 round of every game and opens the box (fails if one isn't cleared). Rounds expose `window.__answer` in dev mode (`devExpose` in `src/app/dev.ts`)
## 7. Polish & performance — done
- **`?debug` overlay** (§10.7): fps (or "idle" when nothing renders), draw calls, triangles, frame time, movers. `src/hub/DebugOverlay.tsx` (new), `scene.ts` (`stats`), `creatures.ts` (`count`), `Hub.tsx`, `hub.css`
- **Perf check:** `npm run shots -- --only perf` builds a well-filled 32×32 world (1,416 pieces, 46 prop kinds, 40 movers) and prints the overlay numbers
- **Draw calls 527 → 247** in that world (budget: < 300): `mergeParts` in `src/hub/models.ts` merges a model's parts that share a material
- Keyboard: checked, already fine (focus outline, Esc, Enter, number keys)
## 8. More content — done
11 new knowledge topics (7 → 18), in English and Norwegian (Norwegian marked `reviewed: false`): heart, food chains, states of matter, forces, electricity, volcanoes, Ancient Rome, the printing press, democracy, the internet, fractions. Daily words: 14 → 52 (en), 13 → 49 (nb).
- `content/en/knowledge/*.json`, `content/nb/knowledge/*.json` (11 new each)
## 9. Housekeeping — done
- Prettier over `src`, `tests`, `scripts`, `data/*.json`, `eslint.config.js`, `index.html` (formatting only). `*.md` added to `.prettierignore` (hand-written tables). `prettier --check .` is clean
- Line endings: already LF everywhere (`.gitattributes` has `eol=lf`); nothing to change

## Final code review — done
A review of the whole diff found 8 bugs; all are fixed. Some were in older code:
- `src/hub/Hub.tsx`: undo/redo could add items or edit another world (history now cleared on world change, inventory checked); world thumbnails are now saved when a window opens over the world (`Worlds.tsx` reads them after mounting)
- `src/games/daily/DailyScreen.tsx`, `src/storage/schema.ts`: the daily word stays in the language of the first guess (`daily.puzzle.locale`, optional)
- `src/app/screens/Settings.tsx`, `src/storage/transfer.ts`: unknown import errors show "damaged backup"; `null` files are rejected
- `src/hub/creatures.ts`: an outdated sync can no longer add "ghost" creatures
- `src/ui/Turntable.tsx`: releases its WebGL context (too many contexts blanked the world)
- `src/app/screens/Collection.tsx`: the daily crate row shows "Daily crate", not a raw key
- `.github/workflows/deploy.yml`: PR builds no longer cancel a running deploy from main
- Harness: rounds also expose `window.__step`, so two equal answers in a row don't stall the playthrough

## Second round (planned with you): ground, time of day, animations, bubbles

### A. Ground — done
Painted ground with unlock rings, water, island edges, paint tool (DESIGN §10.8).
- `src/hub/ground.ts` (new), `src/hub/terrain.ts` (new), `src/hub/scene.ts`,
  `src/hub/Hub.tsx`, `src/hub/hub.css`, `src/hub/world.ts` (`canPaint`, ground
  rules in `canPlace`), `src/hub/physics.ts`, `src/hub/movement.ts`,
  `src/hub/creatures.ts` (water level, stranded movers), `src/audio/sfx.ts`,
  `src/ui/icons.tsx`
- `src/storage/schema.ts` (v2, `ground`, `timeOfDay`), `src/storage/migrations.ts`
- `data/items.json` (retired river/water), `data/drop-tables/`
- locales; `tests/ground.test.ts` (new), world/physics/movement fixtures
- `scripts/shots.mjs`: test world ground, `ground` mode (close-ups, UI paint
  + undo check, starter world)

### B. Time of day — done
Real clock by default, HUD clock to set a time, stars/moon, lamps glow (DESIGN §10.9).
- `src/hub/daylight.ts` (new), `src/hub/Clock.tsx` (new), `src/hub/scene.ts`
  (lights, sky canvas, glows), `src/hub/terrain.ts` (water light),
  `src/hub/Hub.tsx`, `src/hub/hub.css`, `src/ui/icons.tsx`, locales
- `tests/daylight.test.ts` (new); `scripts/shots.mjs` `time` mode (4 hours + clock)

### C. Animated figures — done
Clips for figures and pets, jump up steps, pets eat/dance; pets rigified for draw calls.
- `src/hub/animated.ts` (new), `src/hub/models.ts` (`loadGltf`), `src/hub/creatures.ts`
- `tests/animated.test.ts` (new); `scripts/shots.mjs` movement mode lists clips, close-ups

### D. Speech bubbles — done
Bump → stop, face, talk; emoji for animals, role lines for figures, horns for vehicles.
- `src/hub/chatter.ts` (new), `src/hub/creatures.ts`, `src/hub/Hub.tsx`, `src/hub/hub.css`,
  `src/audio/sfx.ts`, locales (`hub.chatter.*`)
- `tests/chatter.test.ts` (new); `scripts/shots.mjs` movement mode: chats seen + bump chat shot

### Road badge — done
Items cars drive on (`terrain: "road"`) get a small road sign in the bag, the
hotbar and the collection; the collection detail says "Cars can drive on this".
- `src/ui/components.tsx` (`RoadBadge`), `src/ui/icons.tsx`, `src/ui/base.css`,
  `src/hub/Hub.tsx`, `src/hub/hub.css`, `src/app/screens/Collection.tsx`, locales

### Roads on ground, prettier water — done
- `src/hub/models.ts` (drop tile verges), `src/hub/terrain.ts` (polygon offset,
  water shader), `src/hub/scene.ts` (sun/sky uniforms for water)
- `scripts/shots.mjs`: road close-ups, space road on Mars

### Home markers for movers — done
While building, movers' home cells show as coloured dashed outlines with a line to the mover.
- `src/hub/creatures.ts` (`showHomes`, markers, tethers), `src/hub/Hub.tsx`, DESIGN §10.5
- `scripts/shots.mjs` movement mode: `move-homes` shot

### Movers facing the right way — done
- `src/catalog/schema.ts` (`forward`), `data/items.json` (7 space movers),
  `src/hub/models.ts` (`facingYaw`, used by `pieceMatrix`), `src/hub/creatures.ts`
- `scripts/facing/index.html`, `scripts/facing.mjs`, `npm run facing` (contact sheet)

### Animations for clipless figures — done
- `src/hub/animated.ts` (`madeClips`; `rigify` merges per material), DESIGN §10.5
- `tests/animated.test.ts`; `scripts/shots.mjs` (astronaut, alien, nutcracker, reindeer
  in the meadow; astronaut close-up); `npm run facing -- --clip=walk --t=0.18`

### Bag pick replaces the selected hotbar slot — done
- `src/hub/Hub.tsx` (`choose`); `scripts/shots.mjs` ground mode: `hotbarSwap` check

### Driving follows the road; road marks — done
- `src/catalog/schema.ts` (`exits`), `data/items.json` (6 road tiles), `src/hub/world.ts` (`roadExits`),
  `src/hub/movement.ts` (`roadOpen`, `driveRoute`, `lanePoint`, `roadMarks`), `src/hub/creatures.ts`
  (routes, `extend`, `clearAhead`, lane-sized passing), `src/hub/roadmarks.ts`, `src/hub/scene.ts`
- `tests/movement.test.ts`; `scripts/shots.mjs`: test loop with real corners, a Mars loop with a rover,
  `ground-road-marks` / `ground-mars-marks` shots, vehicle lane report in movement mode, `TRACE=<id>`
- City crossing made 1×1 (`data/items.json`; lift in `src/hub/models.ts` `pieceMatrix`); test loop has a middle road with two crossings

### Nicer daytime — done
- `src/hub/daylight.ts` (day keys), `src/hub/scene.ts` (`skyCanvas`: sun, clouds), `src/hub/terrain.ts` (grass)

### Rounded stone blocks — done
- `scripts/make_stone_blocks.py` → `public/models/platformer/{block,slope}-{stone,rock}.glb`, `steps-rock.glb`,
  `Textures/colormap-{stone,rock}.png`; `data/items.json` (5 items); `src/hub/scene.ts` (shadow bias)
- `scripts/facing.mjs`: `--side` view; `scripts/shots.mjs`: `move-rocks` shot

### Tree and plant greens — done
- `src/hub/models.ts` (`RECOLOUR`, `recolour` in `loadGltf`); `scripts/shots.mjs`: a small wood, `move-wood` shot

### Sound button in the HUD — done
- `src/hub/Hub.tsx` (button, M key), `src/hub/hub.css` (`.hud-btn.off`), `src/ui/icons.tsx` (`sound`, `soundOff`),
  locales (`hub.soundOn`, `hub.soundOff`, help line); `scripts/shots.mjs` ground mode: `soundToggle` check

### Seamless island corners — done
- `src/hub/terrain.ts` (`roundedWithNormal`, `edgePoints`, `buildWalls`); checked with the `ground-edge` shot

### Typing: whole-line scroll, box meter — done
- `src/games/typing/TypingRound.tsx` (scroll, meter), `src/games/typing/BoxMeter.tsx`, `logic.ts` (`meter`),
  `src/ui/tiers.ts` (from `BoxOpening.tsx`), `src/games/shared/game.css`, locales (`games.typing.meter.*`)
- `tests/typing.test.ts`; `scripts/shots.mjs`: `--only typing` (`typingMeter`: scroll and meter checks)

### Typing: no accented letters in levels 1–2 — done
- `src/content/knowledge.ts` (`wordPools`), `tests/typing.test.ts`

### Number target: one target in 30 s; ")" wraps — done
- `src/games/target/generators.ts` (`ROUND`, `TIME_LIMIT_MS`), `expr.ts` (`closeParen`), `TargetRound.tsx`,
  `tests/target.test.ts`, DESIGN §8.5
- Level 2 live too (`ROUND[2].live`), texts and DESIGN §8.5 updated

### Box pile: keep boxes, open later — done
- `src/storage/schema.ts` (`boxes`, `PendingBox`), `src/loot/boxes.ts` (`keepBox`, `openBox`),
  `src/games/shared/progress.ts`, `src/games/daily/progress.ts`, `src/app/screens/BoxOpening.tsx` (opens on reveal),
  `src/app/screens/BoxPile.tsx`, `src/app/App.tsx` + `router.ts` (`#/boxes`), `src/app/screens/RunScreen.tsx`,
  `src/hub/Hub.tsx` + `hub.css` (gift button, `O`), `src/ui/icons.tsx` (`gift`), locales (`boxes.*`), DESIGN §7.6
- `tests/boxes.test.ts`, `tests/daily.test.ts`; `scripts/shots.mjs` `--only games` (`boxPile`)
- Quick opening (`RUSH_MS` in `BoxOpening.tsx`); harness `box rush` check

### Grass blocks: green matched to the ground — done
- `scripts/recolour_platformer_grass.py` → `public/models/platformer/Textures/colormap.png`
- `scripts/shots.mjs`: grass blocks beside the rocks in the movement test world (`move-rocks`)

### Rock cave replaced by a rounded rock arch — done
- `scripts/make_stone_blocks.py` (`arch-rock`) → `public/models/platformer/arch-rock.glb`;
  `public/models/nature/cliff_blockCave_rock.glb` removed
- `data/items.json` (`nature.rock_arch`), `data/review.json`, locales; `scripts/shots.mjs` (`move-arch`)

### Grass steps — done
- `scripts/make_stone_blocks.py` (`steps-grass`) → `public/models/platformer/steps-grass.glb`
- `data/items.json` (`basic.grass_steps`), `data/drop-tables/maths.json` (d4, d5 weights), locales;
  `scripts/shots.mjs` (grass steps in `move-rocks`)

### Mars tiles, props nothing stands on, stacking the rocket — done
- `src/hub/models.ts` (`RECOLOUR_MODEL`; `fill` in `pieceMatrix`), `src/catalog/schema.ts` (`standOn`, `fill`),
  `src/hub/physics.ts` (`noStand`, `PERCH`), `src/hub/world.ts` (`buildLevel`), `src/hub/Hub.tsx`, `data/items.json`
- `tests/physics.test.ts`, `tests/world.test.ts`; `scripts/shots.mjs` (rocket in the Mars area, `ground-rocket`)

### Terrain badges on movers — done
- `src/ui/components.tsx` (`terrainKind`, `terrainHint`, `TerrainBadge`), `src/ui/icons.tsx` (`water`, `air`, `land`),
  `src/ui/base.css`, `src/hub/Hub.tsx`, `src/app/screens/Collection.tsx`, locales (`collection.moves.*`)
- `tests/badges.test.ts`; `scripts/shots.mjs` (`terrain badges` check, `bag-vehicles`, `bag-creatures`)

### Mars roads shaped like the city roads — done
- `data/items.json` (`space.road_*`: racing models, exits, size), `src/hub/models.ts` (`RECOLOUR_ITEM`),
  `scripts/shots.mjs` (Mars loop corners turned)


### Tagger round 2: 69 items from the untouched kits — done
- `scripts/picker/picks/2026-12-23b.mjs`; `scripts/picker/autotag.mjs` (`standOn`, `forward`, `fill`, `size` from
  `extra`); `data/items.json`, `data/kits.json`, `data/families.json` (`home`), `data/review.json`,
  `data/drop-tables/*.json` (rebalanced), locales; `public/models/` (new kit folders)
- `src/hub/chatter.ts` (`^keeper`, guard, hero); `tests/chatter.test.ts`; `CREDITS.md` (kits in use)
- `scripts/shots.mjs`: `GALLERY_PICKS` (gallery of one round), `PERF_ITEMS` (perf scene from another catalog), new
  movers in the test world, a room with furniture walls (`ground-room`)

### Flat colours baked into one draw — done
- `src/hub/models.ts` (`bakeFlatColours`, before `mergeParts`); `tests/models.test.ts`

### Bag thumbnails: visible cards first — done
- `src/ui/Thumb.tsx` asks only once a card is on screen (`IntersectionObserver`); `src/hub/thumbnails.ts` draws
  the newest batch first. A search's cards show in about 0.3 s in the harness (was about 28 s).

### Conveyors carry movers — done
- `src/catalog/schema.ts` (`top`, `belt`), `src/hub/world.ts` (`beltDir`, `isMover`, raised-floor rule in
  `canPlace`), `src/hub/physics.ts` (raised floors as low solids, `belt`), `src/hub/creatures.ts` (`BELT_SPEED`),
  `src/hub/roadmarks.ts` (belt arrows), `src/hub/scene.ts` (arrow on the preview), `data/items.json`
  (`tech.conveyor`)
- `tests/physics.test.ts`, `tests/world.test.ts`; `scripts/shots.mjs` (`conveyor` check, `move-conveyor`,
  `ground-belt-marks`)

### The user's list of 2026-12-23: removals, sizes, rarities, bag search — done
- `data/items.json` (12 items removed, per-item `scale`, the planet table at 2×2, a smaller robot arm, rarities),
  `data/review.json`, locales, picks files, `public/models/`; `src/catalog/schema.ts` and `src/catalog/index.ts`
  (`scale`, `itemScale`); `scripts/picker/index.html`; `src/storage/schema.ts` (starter kit: fences);
  `data/drop-tables/*.json` (rebalanced)
- `src/ui/search.ts`, `src/hub/Hub.tsx` (search field, `/`), `src/hub/hub.css`; `tests/search.test.ts`;
  `scripts/shots.mjs` (`bag search` check, `bag-search` shot)

### Sound in the world — done
- `src/audio/context.ts` (one AudioContext, UI and world buses, limiter, hidden-tab pause), `recipes.ts` (every
  sound as data), `synth.ts` (plays recipes and loops), `mix.ts` (distance, pan, choosing loops), `voices.ts` (who
  sounds like what), `world.ts` (`WorldSound`); `src/audio/sfx.ts` on the shared context; `src/hub/creatures.ts`
  (emitters, hop landings, bubbles, hello on placing)
- `tests/audio.test.ts`; `scripts/shots.mjs --only sounds` (recipes to `shots/sounds/*.wav` with levels; live,
  calls and distance checks)

### Sound: next steps — ideas
- A volume of its own for world sounds in Settings (and maybe on the HUD's sound button: a long press).
- Ambience at the listener: birds by day and crickets at night (from `daylight.ts`), lapping water near water
  cells, wind high up.
- Things that don't move: a crackling campfire, a splashing fountain, beeping arcade machines (static emitters
  from the world's pieces, through the same loop budget).
- Footsteps for walking figures when zoomed in close.
- Music (`settings.music` exists, off by default, nothing plays yet).

### Menu and box animations, with an Animations setting — done
- `src/ui/motion.ts` (`reduceMotion`, `useReduceMotion`, `useExit`, `openFrom`), `src/ui/Window.tsx`
  (`WindowPage`, grow from the button, slide between pages), `src/ui/window.css`, `src/app/App.tsx` (closing
  window, the `reduce-motion` class), `src/ui/base.css` (no `@media` override; dialogs pop),
  `src/app/screens/Play.tsx` and `app.css` (tiles), `src/games/daily/daily.css`, `src/app/screens/BoxOpening.tsx`
  and `box.css` (drop, flash, lid, rays, confetti), `src/hub/Hub.tsx` and `hub.css` (bag out, keys open from
  their button), `src/app/screens/Settings.tsx` (Animations), locales
- `tests/motion.test.ts`; `scripts/shots.mjs --only motion` (`gui motion`, `anim-*.png`)

### Optimisation and offline (service worker) — done
- Behind windows: `src/hub/scene.ts` (`Backdrop`, `setBackdrop`, resolution steps `QUALITY_STEPS`, `judge`),
  `src/hub/Hub.tsx` (`still`), `src/app/App.tsx`, `src/hub/DebugOverlay.tsx`, `src/hub/hub.css` (no HUD blur),
  `src/ui/window.css`
- Rounds' clock: `src/games/shared/useTimer.ts` (`TIMER_STEP_MS`), `TimerBar.tsx`, `game.css`
- Turntables share one renderer: `src/ui/Turntable.tsx`; quick opening timed from the click and the reveal
  (`src/app/screens/BoxOpening.tsx`)
- Slim models: `scripts/slim-models.mjs`, `scripts/picker/server.mjs`, `src/hub/animated.ts` (`USED_CLIPS`),
  `public/models` (233 files)
- Ready-made pictures: `scripts/thumbs.mjs`, `public/thumbs/*.webp`, `data/thumbs.json`, `src/hub/thumbnails.ts`
  (`renderThumbnail`), `src/ui/Thumb.tsx`
- Service worker: `src/sw/worker.js`, `vite.config.ts`, `src/main.tsx`, `eslint.config.js`
- `package.json` (`slim-models`, `thumbs`); `tests/assets.test.ts`; `scripts/shots.mjs` (`--prod`, `--only cost`,
  `--only offline`)

### What to practise, and tips — done
- Maths: `src/games/maths/tips.ts` (`stepsFor`, `hintFor`, `toPractise`), `generators.ts` (`MathTask.calc`),
  `MathsRound.tsx` (hint after two misses), `WeakSpots.tsx` ("Practise more" on the game page)
- Elements: `content/shared/elements.json` (`origin`), `src/games/elements/logic.ts` (`follows`),
  `ElementsRound.tsx`
- Typing: `src/games/typing/fingers.ts`, `TypingRound.tsx`; Target: `src/games/target/TargetRound.tsx`
- Shared: `src/games/registry.ts` (`RoundReport.practice`, `tip`), `src/app/screens/RunScreen.tsx` (results box,
  `ReadyTip`), `src/app/screens/GameHome.tsx`, `src/games/shared/game.css`, `src/i18n/locales/*.json`
- `tests/tips.test.ts`, `tests/practice.test.ts`; `scripts/shots.mjs --only practice`
- Ideas: weak spots for Number target; a ready-screen tip picked from the player's own weak spots

### Firefox: the world froze at the first click — done
- `src/audio/synth.ts` (`lfo` with no stop time for loops), `src/audio/world.ts` (`guard`: sounds go quiet on an
  error), `src/hub/scene.ts` (a failing tick is reported once; the loop goes on)
- `scripts/shots.mjs --only clicks` (Firefox-strict sound times, sounds broken on purpose); `REAL_GPU=1`
- Idea: run the harness in Firefox too (`npx playwright install firefox`, then a `BROWSER=firefox` option)

### Testing notes: moving props, tables, water items, removals — done (DECISIONS.md 83–84)
- Moving props and arcade play: `src/hub/props.ts` (new; `LiveProps`, `MACHINES`), `src/hub/creatures.ts`
  (`goPlay`, `startPlay`, `leaveMachine`; walkers land with a hop sound), `src/audio/recipes.ts` (`MACHINES`),
  `src/audio/world.ts` (`machine()`, `LOOP_VOL` 0.25), `src/hub/scene.ts` (`glowTexture` exported, `dropOf`)
- Catalog fields `water`, `centre`, `surface`: `src/catalog/schema.ts`, `src/hub/ground.ts`, `src/hub/models.ts`
  (`pieceMatrix` drop, `tableDrop`), `src/hub/world.ts` (`standable(…, item)`, `tableUnder`, `onTables`)
- Removed items in saves: `src/storage/replaced.ts` (new), `src/storage/save.ts`
- Data: `data/items.json`, locales, `data/review.json`, `data/thumbs.json`, picks files; new models
  `public/models/platformer/steps-snow.glb` (`scripts/make_stone_blocks.py`) and
  `public/models/mini-dungeon/banner-stand.glb` (`scripts/make_banner_stand.py`, new)
- Checks: `tests/world.test.ts`, `movement.test.ts`, `storage.test.ts`, `audio.test.ts`;
  `scripts/shots.mjs --only liveprops` (new); the `clicks` check listens from closer in
- Ideas: a figure that sits on a bench; things on stacked tables; a buoy light at night

### Castle pieces, gate, torch, thrown animals — done (DECISIONS.md 87)
- Picks `scripts/picker/picks/2026-12-25.mjs`; `scripts/make_castle.py` (new: gate, torch, widened tower middles)
- `data/items.json` (castle walls one level, `fantasy.tower` removed, gate, torch), locales, `src/catalog/schema.ts`
  (`lift`), `src/hub/models.ts`, `src/hub/scene.ts` (torches glow), `src/storage/replaced.ts`
- `src/hub/props.ts` (gate door, torch flame, catapult and trebuchet arms), `src/hub/creatures.ts` (`goLaunch`,
  `rideStep`, `throwFrom`, `land`), `src/audio/recipes.ts` (`launch`)
- `scripts/shots.mjs --only castle`
- Ideas: hexagon towers at 1.3 levels; wall banners; a drawbridge over water; siege tower and ram

### World names, the TV — done (DECISIONS.md 88)
- `src/app/screens/Worlds.tsx` (`NameInput`); `scripts/shots.mjs --only worldname`
- `src/hub/tv.ts` (new: `SHOWS`, `TvScreen`), `src/hub/props.ts` (TV as a watched machine, `takeSounds`, tables),
  `src/hub/creatures.ts` (watching), `src/audio/recipes.ts` (`tv_*`), `src/audio/world.ts` (`machine`: calls, steps,
  the news reader); `scripts/shots.mjs --only tv`
- Ideas: the space station's computer showing screens too; a remote, so the player can change the channel

### Catapults, walls, the dance — done (DECISIONS.md 89)
- `src/hub/physics.ts` (`noClimb`, gate decks), catalog `climb`; `creatures.ts` (`goLaunch` by path, `danceStep`);
  `props.ts` (`onTop`, `again`, `padAt`); tests in `tests/physics.test.ts`

### Seats, springs, the stove, the till, the potion — done (DECISIONS.md 90)
- `props.ts` MACHINES (`seat`, `done`, `dark`, `time`; spring kind), `creatures.ts` (sitting via `danceStep`, springs,
  `goSpring`, `devUse`), `physics.ts` (`spring`, prop `top`), `recipes.ts` (register, sizzle, slurp, flush);
  `scripts/make_castle.py` (`widen_doc`); `scripts/shots.mjs --only uses`

### Gentler knock-out, deck crew, siege engines in fights — done (DECISIONS.md 138–140)
- `src/hub/combat.ts` (`DOWN`), `src/hub/creatures.ts` (`fade`, `place` about the feet; `SHIP_DECK`, `GATHER`,
  `goBoard`/`boardBoat`/`deckFree`/`callCrew`/`disembark`/`stepOff`; `manSiege`, `inLineOfFire`, `Fight.gun`,
  dropping a catapult for a foe), `src/hub/props.ts` (`AIM_ARC`, `siegesNear`, `aimFor`, `aimAt`, `Live.aim`)
- `scripts/shots.mjs` (`openWorld`, `--only volley`, `--only deckcrew`; brawl's "down for good" in game time)

### School texts for six upper-secondary courses — done (DECISIONS.md 141)
- 67 new topics in `content/nb/knowledge/` and `content/en/knowledge/` (ids under `physics.`, `chemistry.`,
  `biology.`, `maths.`, `technology.`, `science.`; each has `course`); `src/content/knowledge.ts` (`course`);
  `daily.subjects.science` in `en.json` / `nb.json`; `tests/typing.test.ts` (typable characters, unique daily
  words); `scripts/shots.mjs --only typingtexts`

### Fact gaps, Graph detective, course picker, quiz weak spots — done (DECISIONS.md 142–143)
- `src/games/cloze/` (`logic.ts`, `ClozeRound.tsx`), `src/games/graphs/logic.ts`, `src/games/shared/GraphView.tsx`,
  `CoursePicker.tsx`, `QuizWeak.tsx`, `quiz.ts` (`passage`, `graph`, `recap`, `lean`, `noteAnswer`),
  `QuizRound.tsx`, `quiz.css`; `src/storage/schema.ts` (`cloze`, `graphs`, `weak`, `course`); registry, Play glyphs,
  tokens, `data/drop-tables/{cloze,graphs}.json`, catalog; typing `logic.ts`/`TypingRound.tsx` (course);
  `GameHome.tsx`; locales (`games.cloze`, `games.graphs`, `courses`, `quiz.weak*`); `tests/newquiz.test.ts`;
  `scripts/shots.mjs` (quiz list, screens)
- Ideas: graph questions where you pick the graph (f from f′); Fact gaps on the elements and astronomy facts

### Phones and tablets — done (DECISIONS.md 145)
- `src/ui/touch.ts` (`isTouch`, `<html class="touch">`), `src/i18n/index.ts` (`touch.<key>` wordings), `src/main.tsx`,
  `index.html` (viewport), `src/ui/base.css` / `window.css` (phone windows, 44 px controls, `.kbd-only`, `.key`),
  `src/hub/Hub.tsx` (pinch guard, long press to pick up, HUD markup), `src/hub/hub.css` (phone/tablet HUD),
  `src/hub/Clock.tsx`; `src/games/shared/Keypad.tsx` (+ `game.css`), `QuizRound.tsx`, `quiz.css`, `MathsRound.tsx`,
  `ElementsRound.tsx` (Show the answer on touch); `daily.css`, `box.css`, `GameHome.tsx`, `RunScreen.tsx`;
  locales (`touch.*`); `scripts/shots.mjs --only mobile` (`MOBILE_PAGES=`)
