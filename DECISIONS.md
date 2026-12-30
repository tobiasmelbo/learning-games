# Decisions and open questions (autonomous work)

Judgement calls made while working on my own, newest last. Each says what,
why, and how to undo. See [BACKLOG.md](BACKLOG.md) for where the code is.

## Decisions

1. **Walkers jump up one block** (was [OPEN] for hoppers only). Matches the
   Minecraft-style movement the user asked for. Undo: in
   `src/hub/creatures.ts`, only set `jump` for `hop`.
2. **Movers may share a cell; they bump and are nudged apart** instead of
   reserving cells. Undo: not trivial; reservation existed in the old
   grid-step `creatures.ts` (git history).
3. **Developer mode tops items up to 20** (doesn't add 20 each press) and marks
   them discovered. `src/app/dev.ts`.

4. **Car kit scale 0.45** (was 1, [OPEN]). Cars now fit one-cell roads: a
   sedan is one cell, trucks and vans 1×1×2. Footprints of the 25 car items
   were recomputed. Undo: `data/kits.json` car scale, then re-fit in the picker.
5. **Pirate kit scale 0.4**, the same as cube pets and watercraft. Its ships
   are big (2×4×4, four levels tall); fine for a legendary/epic drop, but
   they need wide water to look right.
6. **191 new items** from 14 kits, curated rather than everything
   (`scripts/picker/picks/2026-12-23.mjs`). Rarity: commons for basic
   building pieces and plain decorations, rare to legendary for characters,
   animals, vehicles and showpieces. Stack: by rarity (blocks and floors
   [3,6] when common), movers always 1.
7. **Three new families:** `winter` (maths), `space` (typing, target),
   `spooky` (elements); all also in the daily crate. Pirate items go in
   `fantasy`. Families are a loose guideline (DESIGN.md §6.2).
8. **Shapes measured, not guessed:** slope directions and openings come from
   the picker's geometry code. The rock cave had no measurable opening and
   became a plain prop. Hexagon castle towers left out (1.3 levels tall, they
   don't stack). Roofs left out (nothing can stand on top of walls).
9. **Characters names:** the mini characters without a clear role are
   "Villager"; the rest by look (doctor, police officer, office worker,
   scientist, pirate, adventurer, soldier).
10. **Daily word list at run time**, not from a build script: the knowledge
    base is small and already loaded per language. Fewer than 365 words, so
    words repeat; each pass is a new shuffle. Today 14 usable English words
    and 13 Norwegian (others are too long or two words).
11. **Daily goals:** 3 a day (DESIGN.md said 2–3), at most one "clear N
    rounds" per game. Targets are small (2–3 rounds, 25/40 WPM) so a short
    session can finish them. A goal box rolls from the tier of the round that
    finished it, with pity as normal.
12. **Daily stats without a save migration:** `daily.stats` has a zod
    default, so older saves load unchanged (tested). No schema bump.
13. **Solving in 1–3 guesses** rolls the crate with the flawless bonus
    (×1.25), as DESIGN.md suggested.
14. **Paragraph shown inline** after the daily word instead of a link: there
    is no reading screen for topics yet.
15. **Synthesised sounds** instead of a sound pack: no new asset licence
    (parked category), nothing to download, ~3 KB. A Kenney audio pack
    (CC0) could replace them later. Wrong answers get a soft low tone, not a
    buzzer. Typing makes no per-key sound (too busy).
16. **Floating island look** for the world plate (soil + stone under the
    grass) and a sky gradient with light fog, so the world doesn't look like
    a flat sheet. Undo: `island`/`skyTexture` in `src/hub/scene.ts`.
17. **Daily badge on Play:** an orange "!" while today's word isn't finished.
    No streaks or nagging beyond that (DESIGN.md: no streak counter).
18. **Per-item rarity rule for drop tables:** within a tier, a rarer item
    never drops more often than a more common one. With the new catalog, the
    starting weights broke this at the top levels (Mental maths level 5: the
    one legendary at 2% vs each common at 1%). Weights are capped to fit;
    rare-or-better at the top level goes from 32% to 25–30%. Pace is about
    the same: at 6 clears a day, half the items in ~5 weeks, 90% in ~5
    months. Maths also gets the `creatures` family (more epics/legendaries).
    Undo: restore the weights in `data/drop-tables/`.
19. **Simulated player for balance:** moves up a level after 5/15/35/70 clears,
    personal best on 1 in 5 rounds. Rough, but enough to compare changes.
20. **Merge model parts by material** at load time (draw calls, §10.7). Mirrored
    parts and parts with different vertex attributes are left alone. Visual
    result checked in the filled-world shot.
21. **New topics in both languages:** a test requires every topic in en and
    nb, so I wrote the Norwegian versions too, marked `reviewed: false`
    (see questions). Facts kept simple and checkable; same source/licence as
    the existing topics ("Written for Learning Games", CC0).
22. **Markdown is not Prettier-formatted** (`.prettierignore`): Prettier would
    re-wrap DESIGN.md's tables and paragraphs. Everything else is.

### Ground, time of day, animations, bubbles (second round)

23. **Ground is a string per world** (one char per cell) rather than pieces:
    compact, easy to validate, and painting never touches inventory.
24. **Save schema v2 starts fresh** (your choice): v1 saves become a new save
    with the old settings kept. Undo: drop the 1→2 migration.
25. **Unlock rings** 8/12/16/20/24/28/32 at 0/5/15/35/60/100/150 of cleared
    rounds + solved daily words (`RINGS` in `src/hub/ground.ts`). You asked
    for an 8 × 8 start; the extra early ring (12 × 12 after 5 rounds) gives a
    first reward on day one. At ~6 clears a day, 32 × 32 takes about a month.
26. **Paint rules:** removing ground under a piece is refused (rather than
    removing the piece); a stroke is one undo step; a floor on water counts
    as land for what stands on it (so you can build on a bridge or dock).
27. **Movers stranded by painting** (their spot painted away) go back to
    their home cell, which always keeps its ground.
28. **River and water items retired** (`nature.river_*`, `nature.water`);
    loot tables rebuilt with `npm run balance-tables`.
29. **Camera frames the painted ground**, not the whole 32 × 32 grid, so a
    new world doesn't look tiny.

30. **Night stays light** (blue moonlight, fill light ≥ 0.9): playability
    beats realism for kids.
31. **The moon in the sky is decoration**, painted top-right where it can be
    seen; the moonlight comes from behind the camera so fronts stay lit.
32. **Lamps fake their light** (halo + ground pool) instead of real point
    lights: real lights cost shader time per light on every material.

33. **Animated pets are rebuilt as one skinned mesh** (`rigify`): with
    their seven parts each, 40 movers went from 246 to 452 draw calls; now
    286. Figures keep their own skinned meshes.
34. **Talking movers stop and face each other**, cars too (a beep, then on
    they go). Chats need a free slot (≤ 4 bubbles) and a 12–18 s cooldown.
35. **Phrases are "greetings // answers" in one string per role**
    (`hub.chatter.<role>`), so translators see them together.

36. **From the final review:** a mover that can't stand where it is after a
    change goes home (was: pushed up on top); a bridge can't be removed from
    under something that would end up in water; painting tracks one finger,
    so pinch-zoom with the ground tool doesn't paint.

37. **Road and path tiles lose their own grass verges** (materials named
    "grass"), so they sit on any painted ground; the terrain is pushed back in
    depth so flat tiles at level 0 always draw on top of it. Their thumbnails
    lose the verge too.
38. **Water shader:** wave normals, sky reflection, sun glints plus a
    viewer-facing glitter (the sun is usually behind the camera), caustics in
    the shallows, foam at the *visible* waterline (the bed rises above the
    surface ~0.2 cells from the edge) and a ring that rolls out.

39. **Model facing:** checked every mover on a contact sheet (`npm run
    facing`). Only the space kit faces the other way (alien, both
    astronauts, the three craft, the rover); they get `forward: "-z"` in the
    catalogue, and the game turns them (moving and in the placement ghost).
    Everything else faces +Z already. The field only allows ±Z: a model
    facing sideways would also need its footprint swapped.

40. **Clips made in code** for figures and animals without their own (space
    alien, both astronauts, gingerbread, nutcracker, reindeer). The space
    figures swing their limb parts (walk, sprint, jump with arms up, fall,
    a wave when talking); the one-piece holiday models waddle, bob, squash
    and nod. Vehicles stay still. `rigify` now merges parts per material
    (one draw each), which keeps the draw budget (286).

41. **Bag picks replace the selected hotbar slot:** an item picked from the
    bag (or middle-clicked in the world) that isn't on the hotbar goes into
    the slot of the item you're holding; with nothing selected, the last slot
    as before.

42. **Roads have a direction = the tile's layout.** I read "direction" as
    which sides a tile opens to (straight, corner, crossing), not one-way
    roads. A new catalogue field `exits` gives each road tile's openings at
    rot 0 (checked from above against the models: city straight ns, city
    corner es, space straight ns, space corner nw, crossings nesw). Cars
    only drive between tiles whose openings meet, keep to the right-hand
    lane, turn at corners, pick a way at junctions (straight 3:1 over a
    turn, never back), turn around at dead ends, and drive on and on
    instead of wandering near home. They slow down behind traffic in their
    lane and pass oncoming cars without bumping. Boats still wander freely.
43. **Road marks in build mode:** blue lines from each road tile's middle to
    its open sides, orange with a bar where the road just ends. A road tile
    being placed shows its lines and how they join. Existing worlds with
    straight tiles used as corners now show orange there, and cars turn
    around until a corner tile is placed.

44. **City crossing is 1×1** (you said yes; old saves don't matter yet). Its
    middle square sits on the cell and its arms reach half a cell into the
    next tiles, as the kit draws it; road tiles bigger than their cell sit
    0.004 higher so the overlap doesn't flicker.

45. **Daytime look** (night unchanged): a deeper blue sky with a sun and
    hand-placed puffy clouds painted on the sky canvas (warm and peach at
    dawn and dusk, gone at night); a warmer, stronger sun with a cooler,
    weaker sky fill, so blocks shade and shadows show; slightly deeper
    grass.

46. **Rounded stone blocks.** Steinblokk (both), Steinskråning (both) and
    Steintrapp now use rounded models in the Platformer Kit's style
    ("Gressblokk"), made by `scripts/make_stone_blocks.py` from the kit's
    grass blocks (CC0, already credited): the palette's grass swatches
    repainted light grey (stone) or warm grey (rock), the narrow slope
    squeezed into one cell, the steps built from two low blocks. Ids,
    names, sizes and uphill directions are unchanged. The sun's shadow got
    a bias: smooth rounded models showed shadow stripes without it. Other
    nature-kit rocks (cave, large, tall, head) are untouched; say if they
    should go the same way.

47. **Greens that fit the grass.** The nature kit's teal leaves and grass
    are recoloured when models load (`RECOLOUR` in `models.ts`, by kit and
    material name): leafy trees, bushes, flowers, crops, grass tufts and the
    grassy tops of nature rocks get fresh greens a little darker than the
    ground; pines (Furu, Rund furu) the deep fir green of "Lite grantre";
    the city tree too. Autumn, snowy and textured (castle, holiday,
    graveyard, platformer) trees are unchanged.

48. **Sound button in the HUD** (top right, before stats): a speaker that
    turns `settings.sound` off and on (the same setting as in Settings), red
    and crossed out when off; M does the same. There's no music yet, so one
    button covers it.

49. **Seamless island corners.** Where two side walls share a rounded
    corner, each half of the curve was shaded and tucked in along its own
    wall's flat direction, so they met in a seam with a sliver of stone
    sticking out below. Points on a rounded corner now use the curve's own
    outward direction for both (`roundedWithNormal` in `terrain.ts`).

50. **Typing scroll:** the text box scrolls by whole lines and keeps the
    line you're on second from the top (it subtracted the box's own offset
    before, so it under-scrolled and cut lines in half).
51. **Box meter while typing:** a bar of points at the current pace with a
    mark per box tier (T2–T5, coloured like the boxes), the box you're on
    track for and the points to the next. The real minimum for a box is
    clearing (90% accuracy), so under that the bar goes grey with "Keep
    accuracy at 90%…"; the first few letters get grace. Tier colours moved
    to `src/ui/tiers.ts` (shared with the box opening).

52. **Typing levels 1–2 use only plain letters** (a–z, æ ø å): words with
    é, ü and the like (today only "én") come only in levels 3–4, which type
    the sentences as written.

53. **Number target: one target, 30 s** at every level (was 5/4/2/3
    targets in 60 s). Rounds are shorter, so this game now gives boxes
    faster per minute played than before; its tiers and drop tables are
    unchanged.
54. **")" wraps what's there** when no "(" is open: `3 + 3` → `(3 + 3)`.
    It does nothing on a single value or an expression already wrapped
    whole, and still closes an open "(" as before.

55. **Number target level 2 checks itself** like level 1: the running
    value shows, reaching the target wins at once, and a wrong try no longer
    ends the round. Flawless at D2 is now "no Backspace or Esc".

56. **Box pile:** boxes are kept unopened instead of going straight into
    the inventory. Contents are rolled when earned (odds and pity unchanged,
    and the results screen's odds stay true); the item arrives when the box
    is opened. A gold gift button with a count in the hub's top bar (`O`)
    opens the waiting boxes; the results screen has "Open" and "Play again"
    (keep them). Daily crates and goal boxes go to the pile too. Old saves
    load with an empty pile (zod default), so no schema bump.

57. **Quick opening:** "Next" within 1.5 s of a reveal opens the next box
    at once (no shake); a click anywhere on the window opens a shaking box.
    Waiting longer keeps the full shake, so the moment isn't lost when you
    take your time.

58. **Grass block green matches the ground:** the Platformer Kit palette's
    two grass swatches (x 448–512, y 256–384) are repainted from teal green
    to the ground's green, each pixel keeping its shade
    (`scripts/recolour_platformer_grass.py` writes
    `public/models/platformer/Textures/colormap.png` from the raw kit). This
    covers every grass-topped platformer piece (grass blocks, the big and
    tall ones, the grass hill). Rendered side by side, block tops and ground
    now measure about the same (127,182,78 vs 122,186,76).

59. **Rock cave → rock arch:** `nature.rock_cave` (the nature kit's square
    cave prop, "Steinhule") is gone, with its model. In its place
    `nature.rock_arch` ("Rock arch"/"Steinbue"): two narrow rounded rock
    pillars and a thick rounded top, built from the Gressblokk shapes in the
    rock palette (`arch-rock` in `scripts/make_stone_blocks.py`). It's a
    passage open north-south, like the platformer door arch (clearance 1,
    stacks 2 high), so creatures walk through it. Still rare.

60. **Grass steps** (`basic.grass_steps`, "Grass steps"/"Gresstrapp"):
    the rock steps' shape in the game's grass palette (`steps-grass` in
    `scripts/make_stone_blocks.py`), uncommon like the rock steps. One more
    uncommon item tipped the per-item odds order in two maths tiers, so
    `maths.d4` uncommon 32 → 33 and `maths.d5` common 35 → 35.5, uncommon
    30.5 → 31.5 (rare-or-better odds per tier unchanged in order; the
    balance test checks both).

61. **Mars tiles recoloured** (`RECOLOUR_MODEL` in `src/hub/models.ts`):
    the space kit's ground tile takes the painted Mars ground's rust
    (0xc96a3f); its roads a darker packed dust (0xa9512d) with dark wheel
    ruts (0x6e2f1b) instead of pale pink stripes. Only these four models;
    the kit's rocks share the material name and keep their colour.
62. **Props nothing stands on:** catalog `standOn: false` on 59 props
    (trees, bushes, cacti, lamps, lanterns, gravestones, signs, flags,
    statues, pointed roofs, war machines, snowmen…). In the physics they're
    no floor and can't be climbed, and one level above them stays clear, so
    walkers go round them (also from a block beside them) and birds fly a
    little higher. Crates, barrels, chests, hay bales, stumps, big rocks,
    towers and the spring can still be stood on.
63. **Rocket builds up:** pointing at the top of a block targets the level
    right above it, whatever its model's height (`buildLevel` in
    `src/hub/world.ts`; the 0.7-high fins made the target their own cell,
    "occupied"). New catalog `fill: true` stretches a model to its cells'
    full height; set on the rocket fins, so the modules stack flush.

64. **Terrain badges for movers:** the road badge became `TerrainBadge`
    (`src/ui/components.tsx`): road floors as before, and every mover by its
    movement: drivers a road sign (dark), boats and the fish waves (blue),
    flyers wind (light blue), walkers and hoppers a paw (green). Shown on
    bag cards, hotbar slots and the collection; the collection's item window
    says it in words ("Moves in water"…).

65. **Mars roads use the city roads' tiles** (the racing kit, verges
    dropped, same exits and 1×1 crossing) recoloured per item
    (`RECOLOUR_ITEM` in `src/hub/models.ts`): a rust-brown surface
    (0x7a4532) with pale dust kerbs (0xe2b48f), the Mars ground showing
    around them. Replaces the rutted full-cell tiles of 61; the Mars corner
    now opens east and south at rot 0, like the city one. The Mars ground
    tile keeps the rust of 61.
66. **Tagger round 2: 69 items from the untouched kits**
    (`scripts/picker/picks/2026-12-23b.mjs`, applied with `autotag.mjs`).
    The user chose all four themes and a curated round:
    - **Fun places (city):** arcade, shop stands and racing set pieces.
    - **Home (new family "home"):** furniture, house walls and giant food.
    - **Adventure:** survival camp (nature), dungeon and arena (fantasy),
      UFOs (space).
    - **Factory and station:** tech and space.
    - **Five new walking figures** (characters): gamer, shopkeeper, orc,
      hero and guard. They use the mini-characters rig and its clips, and
      all face +Z already (`npm run facing`).

    How it was set up:
    - **Kit scales** (`data/kits.json`): food 2, furniture 1, factory 1,
      survival 2, tower-defense 0.7. These keep pieces at the 1-cell grain
      next to the ~0.75-high figures: the cake is 2×2, the robot arm 3 high,
      the conveyor and palisade tile 1 wide.
    - **Furniture walls** (1.29 high) use `size: [1, 1, 1]` with `fill`, so
      they are one level, like the cabin walls.
    - **The "home" family** goes in the typing, target and daily tables, the
      ones with the fewest families.
    - **`standOn: false`** on props with no flat top, by the rule of 62.
    - **The round rug is a floor piece**, not decor: decor on a floor sinks
      into it, and the rug is 0.01 thick.
    - **Left out after the dry run:** the factory machine (2×2×2, too big
      for what it is), the station's rock skip (1×2, it reads as a cart),
      the furniture stairs (they slope over 2 cells at 1.07 high and don't
      meet a level), and the arena soldier as a second "soldier" (its id
      was taken, so it came in as the guard).
    - **`autotag.mjs` now passes** `standOn`, `forward`, `fill` and `size`
      through from a pick's `extra`.
    - **Chatter:** the shopkeeper matched the spooky "keeper" (the graveyard
      keeper), so that pattern is now anchored. The guard gets the soldier
      lines and the hero the knight lines; the gamer, shopkeeper and orc
      get the villager lines.
    - **Balance:** `npm run balance-tables` lowered a few rare and epic
      weights, because the pools grew.
    - **Credits:** CREDITS.md now lists all 23 kits in use, with their
      versions and the additional credits of Mini Arcade and Mini Arena.
67. **Flat colours baked into one draw** (`bakeFlatColours` in
    `src/hub/models.ts`). The furniture and racing kits (and the nature
    kit's trees) colour a model with one plain material per colour; the
    stove has five, and each was a draw of its own, twice with shadows.
    - **What it does:** at load, parts whose materials differ only in colour
      get that colour as a vertex colour, under one white material. Then
      `mergeParts` joins them, so they draw once.
    - **Left as they were:** parts with a texture, glass or vertex colours
      of their own.
    - **Looks:** a pixel diff of the gallery before and after showed only
      the moving figures changed.
    - **Draws:** the perf scene now picks 80 different prop kinds; before,
      the catalog had only 45 one-cell props. On the same scene as before
      (`PERF_ITEMS=<old items.json>`), draws went from 280 to 238. The full
      80-kind scene is 306 (388 without baking), with shadows on.
      Weak PCs run with shadows off, which roughly halves that, so the
      §10.7 goal of under 300 holds there.
68. **Conveyors carry movers** (asked for by the user; DESIGN.md §10.5).
    - **Catalog:** two new fields. `top` is a raised floor's height in cells;
      `belt` is the way it carries at rot 0, turned with the piece. The
      conveyor gets `top: 0.4` (its belt surface, measured from the model)
      and `belt: "e"`. The belt runs along the model's x axis: the rounded
      x ends are where it wraps round its rollers, the kit's long piece is 2
      long in x, and the variant with side rails has them on the z sides.
      (First set to "s" across the belt, by reading the rounded ends as the
      sides; the user saw the arrow crossing the belt.) Which way along x
      isn't shown by the model, so +X was picked; R turns it.
    - **Physics:** a raised floor is a low solid, so walkers step onto it
      without jumping (0.4 is under the 0.55 step). `Collision.belt` tells
      which way the belt under a mover's middle runs.
    - **Movers:** in `creatures.ts`, anything walking or hopping on a belt is
      moved 0.6 cells/s along it (walking is 1.1), through `tryGround`, so
      walls stop it. Flyers aren't carried; cars and boats can't get onto a
      belt.
    - **Placement:** only movers can share a conveyor's cell. A prop or decor
      would sink 0.4 into the belt, and there is no lift for pieces on a
      raised floor.
    - **Build mode:** a yellow arrow on each belt, drawn with the road marks
      (`roadmarks.ts`), and on the placement preview.
    - **Stepping on** (the user saw movers walk into the belt, then pop up).
      The body box is as wide as the model's smaller side, so a long
      animal's head, or a figure's legs, got into the belt before the box
      touched it. The fixes:
      - A walking mover's nose (half the model's length ahead) now also
        counts for raised floors (`support`'s `ahead`).
      - A hopper coming down partly inside a belt lands on top of it.
      - Head bumps ignore anything low enough to step onto.
      - The step up is drawn over a few frames (`shownY` in `creatures.ts`).
    - **Checks:** `tests/physics.test.ts` and `tests/world.test.ts`. In
      `scripts/shots.mjs`, a 5-cell belt with the gamer on it: the
      "conveyor" check makes the gamer stand still at the start and steps
      the game 180 × 1/60 s (1.80 cells east, as expected). "Conveyor
      step-up" walks the cat and the orc across the belt and fails if either
      is drawn inside it. There are also the `move-conveyor` and
      `ground-belt-marks` shots.
69. **The user's list of 2026-12-23** (removals, sizes, rarities, bag
    search).
    - **Removed** (catalog, names, review list, model files, picks files):
      - the six path tiles (`nature.path_*`), grass tile
        (`nature.ground_grass`) and moon ground (`space.ground`): the painted
        ground does their job;
      - the pit garage, billboard, small tent, and campfire with pot.

      The starter kit's 4 straight paths became 4 fences, a common wall
      piece; the starter kit as a whole is still an open point. The Mars
      recolour of the moon ground went with it.
    - **Per-item `scale`** (times the kit's), also used by the picker:
      - The planet hologram table is scale 3 on a 2×2 footprint, 1.5 wide
        and 1.2 high.
      - The robot arm is scale 0.65: 2.1 high and 2 levels, down from 3.2 and
        3 levels. "A bit smaller" was read as one level less, so it stays on
        the grid.
    - **Rarities:**
      - Oobi, Ooli, Oopi, Oozi and Oodi are legendary. Oodi was left out of
        the list at first and stayed epic; the user then asked for it too.
      - The "Alien" figure (`characters.alien`) is epic.
      - The ghost and the gingerbread man are epic.
      - Every figure, animal and vehicle is uncommon (green) or better: 14
        were common, among them the villagers, the shopkeeper and the big
        rowboat.

      `npm run balance-tables` then lowered some rare weights; with more
      uncommons, rares were too likely per item. With Oodi legendary it
      lowered two epic weights too (daily crate 12.5 → 12.1, maths d5 5.4 →
      4.9).
    - **Bag search** (`src/ui/search.ts`, `Hub.tsx`):
      - A field in the bag's header; a typed name filters across every tab.
      - Every typed word must appear in the name, in any order. Case and
        accents are ignored, so "a" finds "å"; æ and ø stay letters of their
        own.
      - `/` opens the bag in the field, Enter takes the first match into
        your hand, and Esc clears, then leaves the field.
      - Check: "bag search" in `scripts/shots.mjs`.
    - **Thumbnails, what you see first** (the backlog idea, needed once
      search showed blank cards):
      - A card asks for its picture only when it is on screen
        (`IntersectionObserver` in `Thumb.tsx`).
      - The queue draws the newest batch first, in order, and a card that
        asks again moves forward (`thumbnails.ts`).
      - A search's results now show within 0.3 s in the harness, which used
        to take about 28 s.
70. **Sound in the world** (DESIGN.md §10.10, `src/audio/`). The user asked
    for creatures and vehicles to make sound by their distance to the
    camera, with planning and time.
    - **Synthesised, not recorded.** Each sound is a recipe of oscillators,
      noise and filters, as data, the same way the UI sounds were already
      made.
      - There are no files to download, no licences, and nothing for the
        build to fetch.
      - Recipes can be tested (times in order, ending in silence, short) and
        rendered offline. The harness writes all 47 to `shots/sounds/*.wav`
        with their peak and loudness. Their levels were evened out from a
        30 dB spread to about 15 dB.
      - The giraffe's hum and the UFO were moved up, so laptop speakers can
        play them (they are poor below about 150 Hz).
    - **The listener is the camera.** Distance and left/right are worked out
      in JS (`mix.ts`) from the camera's view of each mover; WebAudio's
      PannerNode is not used. The numbers stay testable and the same ones
      choose the loops.
      - The falloff is a little gentler than 1/d (`ROLLOFF` 0.8). With 1/d
        the usual building view (40–60 away) was nearly silent.
      - Measured in the test world: a car is heard at 1.0 up close and 0.25
        from far, and the whole mix sits about 8–10 dB lower from the
        default view than zoomed in.
    - **Budget:**
      - 6 loops at most, the loudest, with a 25 % head start for one already
        playing so two at about the same distance don't swap.
      - 8 one-shots at most.
      - One animal call in the world at a time, at most one every 1.2 s.
      - Each animal calls every 10–28 s; sirens every 40–90 s, and only
        while driving.
    - **Speech bubbles** now sound from where the speaker is, in its own
      voice (babble, a call, a horn, a bell…). They used to play the same
      blip everywhere, and `sfx.blip` is gone.
    - **A mover you place says hello** (at most 2 at once, so opening
      another world isn't a choir).
    - **Mixing:**
      - `context.ts` now owns the one AudioContext. The UI sounds (`sfx.ts`)
        and the world each have a bus, the world at 0.6.
      - A limiter keeps a busy world and a box opening together from
        clipping.
      - The Hub never unmounts and its movers keep going behind windows, so
        without more the engines would drone through a maths round. The
        world is muffled behind a menu (gain 0.25, low-pass 700 Hz) and
        silent during a round or the daily word. Check: "sound behind
        windows".
      - M or the setting silences both.
      - No context is made before the page's first click or key: one made
        earlier starts muted, and Chrome warns about it.
      - It pauses while the tab is hidden.
    - **Not done (backlog):**
      - a volume of its own for world sounds (it would add a setting and
        Norwegian texts);
      - ambience (birds by day, crickets at night, lapping water);
      - sounds from things that don't move (a campfire, a fountain, arcade
        machines);
      - footsteps.
    - **Checks:**
      - `tests/audio.test.ts`: falloff, pan, choosing loops, every recipe
        playable, babble, and every mover having a sound.
      - `npm run shots -- --only sounds`, which reports:
        - "sound recipes": every sound renders, nothing clips, nothing is
          silent;
        - "sound live": the context runs and loops play in the test world;
        - "sound calls": animals call;
        - "sound distance": closer is louder.
71. **Menu and box animations, and turning them off** (DESIGN.md §14
    "Motion", §7.6). The user asked for GUI animations, above all for opening
    and closing the Play menu and the box pile, with a setting to turn them
    off ("I think that is a WCAG standard?").
    - **The WCAG part:** yes. 2.3.3, Animation from Interactions (level
      AAA), asks that motion caused by using the page can be turned off.
      There was already a "Reduce motion" setting (follow the device / on /
      off) behind a `reduce-motion` class. It is kept, not doubled:
      - Shown as **"Animations: Follow my computer / On / Off"**, with a line
        on what it covers. "Reduce motion: On" was a double negative for a
        child. The save is unchanged (`reducedMotion`), so this doesn't
        break saves.
      - **Fix:** "Off" (reduced motion off, so animations on) used to be
        overruled by a CSS `@media (prefers-reduced-motion)` rule. Now App
        works out the setting with the device's (`useReduceMotion`, which
        updates live) and CSS only follows the class.
    - **Windows:**
      - They grow out of the button that opened them and shrink back into
        it. This also works opened by key: P, O and Esc go through
        `openFrom`.
      - `App` keeps a closing window for 200 ms (`useExit`) with the same
        component instance. Its screen isn't mounted again, which matters:
        mounting `BoxOpening` again would open the next box.
      - Moving between pages slides the inside, by depth. The frame keeps
        its place, and its width and colour change smoothly.
      - A closing window is `inert`, and its Esc does nothing.
    - **The Play menu:** the tiles pop in one after the other (70 ms apart).
      The fill mode is `backwards`, so hovering still lifts them afterwards.
    - **Boxes:**
      - The drop and squash fit inside the existing 1.3 s shake, so opening
        takes no longer.
      - Then a flash, the lid flying off, rays in the rarity's colour, and
        confetti by rarity (0, 6, 12, 18 or 28 pieces).
      - Clicking through a pile stays quick: rushed boxes skip the shake as
        before, and the burst doesn't block a click.
    - **The bag** animates out as well as in. **Confirmation dialogs** pop
      like windows.
    - **Checks:**
      - `tests/motion.test.ts`.
      - `npm run shots -- --only motion` ("gui motion"):
        - the Play window grows from its button and shrinks on Esc;
        - the tiles animate in;
        - a legendary find gets 28 pieces of confetti;
        - with animations off, nothing animates and the window goes at
          once.
      - Pictures of the in-between moments: `shots/anim-*.png`. The harness
        pauses every animation as the element appears and sets the time.
72. **Optimisation for weak school PCs** (asked for by the user; DESIGN.md
    §10.7, §9.2). Measured first with a new harness mode, `npm run shots --
    --prod --only cost`: a production build, a first visit, and CPU time of
    all Chrome's processes. Its graphics run in software here, so whole
    numbers are far worse than a real graphics card's; the changes were
    chosen by what they remove, and the numbers show the direction.
    - **Behind a window the world isn't drawn.** The window's backdrop blur
      had to be worked out again for every frame the world drew. Behind the
      menu it cost more than the hub alone (366% of a core against 336%).
      Now:
      - behind a menu, movers go on moving and are heard, 15 steps a
        second, but nothing is drawn: 377% → 39–56%;
      - during a round and the daily word nothing moves at all.

      Movement goes on behind menus so the muffled sound stays alive, and
      the world has moved on when the window closes.
    - **The HUD lost its backdrop blur** (4 px behind 82% opaque panels):
      redone every frame for little. The hub went from 4 to 15 frames a
      second in the software test with the blur gone.
    - **Rounds redraw 4 times a second, not every frame** (`useTimer`): the
      seconds and the bar's steps, with the bar gliding between them by a
      `transform` transition. Before, the whole round re-rendered and laid
      out every frame while a student typed. The software test can't show
      this (its frames come 4 a second either way); on a real PC it's 60 →
      4 re-renders a second.
    - **Resolution steps** (100%, 75%, 60%): see DESIGN.md §10.7. Down only,
      and only when the graphics, not our code, are slow. The test harness
      turns it off for its pictures (localStorage `lg.fullres`).
    - **One renderer for every turntable** (`src/ui/Turntable.tsx`). Each box
      opened made a new WebGL context and compiled its shaders again
      (hundreds of ms on a weak PC). It always did when the item changed; the
      reveal's `key` from decision 71 made it so for every box. Now one
      renderer moves to the turntable on screen; a second one at once gets
      its own.
      - In the box-rush check (software drawing), 4 boxes took 31 s; now
        2.0 s.
      - The check itself also had two faults, now fixed: it waited for the
        "Next" button to settle after its entrance, and it took a slow
        picture between the reveal and the click. Both pushed the click past
        the 1.5 s quick-open window.
    - **Quick opening, timed better** (`BoxOpening.tsx`). The 1.5 s window
      started in an effect, which waits for the next frame. A quick click on
      a slow PC could come before it, and the next box shook anyway. Now:
      - the window starts as soon as the reveal is in the page (a layout
        effect);
      - a click counts from when it happened (`event.timeStamp`), not from
        when a busy page got round to it.

      Box rush now: 4 boxes in 0.65 s, no shake, twice in a row.
    - **The typing check** typed 260 characters and then 42 typos, but some
      level 1 texts are only about 300 long, so the round sometimes ended
      under it. It now leaves 60 characters free, and its two checks count
      as failures.
73. **Slim models** (`scripts/slim-models.mjs`, `npm run slim-models`).
    Dropped with the data only they used:
    - the clips the game never plays (35 → 6 for figures);
    - tangents, which only normal maps use (no model has one).

    Everything else is copied byte for byte, so nothing looks different;
    the movement and gallery checks show the figures animating. 22.0 MB →
    14.1 MB (233 of 325 models). The picker slims what it copies, so its
    "same size, skip" check still works. To get a clip back: add it to
    `KEEP` and `USED_CLIPS`, copy the raw model again, slim. Tests:
    `tests/assets.test.ts` (nothing left to drop, the two clip lists equal,
    every accessor inside its buffer).
74. **Ready-made item pictures** (`scripts/thumbs.mjs`, `npm run thumbs`;
    the open question in DESIGN.md §9.2, answered). The collection drew all
    322 pictures from the models: a first visit downloaded 12.9 MB, and
    after two minutes only 222 pictures were done.
    - Now: 328 WebP files, 0.7 MB in all, drawn by the game's own code in
      headless Chrome. The collection downloads 0.8 MB and shows every
      picture at once.
    - Each picture is versioned by a hash of what it was drawn from (the
      catalog entry less rarity, family and other undrawn fields; the kit;
      the model and textures; `models.ts` and `thumbnails.ts`).
    - A stale picture fails a test. A missing one (a new item from the
      picker) is drawn at runtime as before.
    - `Thumb` loads three.js only for those.
75. **A service worker** (`src/sw/worker.js`; the plugin in `vite.config.ts`
    builds it with the build's file lists; registered in `main.tsx` in the
    build only).
    - **What it stores and when:**
      - the app on install (64 files);
      - models and pictures the first time they're used, in stores named by
        a hash of all of them.
    - **Pages:** network first with a 3 s wait, then the stored page.
    - **New versions:** a new worker waits for the old tabs to close (no
      `skipWaiting`): a page never loses the chunks it was built with.
    - **School PCs that clear browser data** at logout lose the stores too.
      Smaller models and pictures are what helps there.
    - **Lookups ignore `Vary`.** The preview server answers with `Vary:
      Origin`, and module scripts ask with an Origin header, so offline the
      rounds' chunks weren't found until lookups ignored it.
    - **Check:** `npm run shots -- --prod --only offline` loads the site,
      lets the worker take over, cuts the network and opens the hub, the
      menu and a maths round (OK).
    - **First visit,** hub of the test world: 3.7 → 2.6 MB. A new
      `--prod` option builds the site and serves the build for the harness.
76. **What to practise, and tips** (DESIGN.md §8.7; your item from the
    list: feedback on what to practise, and hints).
    - **Built:**
      - a "practise these" box on the results screen of all four games;
      - a maths hint after two misses on one task;
      - a tip on each ready screen;
      - "Practise more" on the maths game page.
    - **Hints show only after two misses,** never the answer, and they cost
      nothing. The round's score and box don't change: a hint is a step,
      not a shortcut.
    - **The maths steps are numbers, not words** ("10 × 7 − 7 = 70 − 7"), so
      they need no translation and suit both languages. Each task now
      carries its sum (`MathTask.calc`), so the steps are worked out rather
      than parsed from the text.
    - **At most three lines.** A long list of everything missed is in the
      collapsed review already; three is something to act on.
    - **Element origins:** the 21 elements whose symbol doesn't follow the
      English or Norwegian name. Co, Cd, Ca, Bi and others follow the
      English name, so only Norwegian players see their tips. Ca is from
      Latin *calx* (lime), and Co and Bi from Latin *cobaltum* and
      *bismuthum* (the German *Kobalt*/*Wismut* came first, but the Latin
      form is the one that gives the symbol). W is from German *Wolfram*,
      and Zn from German *Zink*.
    - **The origin tip shows with the answer for the same 1.1 s** when a
      symbol is skipped. That is short to read it in, but the results screen
      shows it again; a longer pause would cost round time.
    - **Typing fingers:** standard touch typing, with å, ø and æ on the
      right little finger. Keys outside the letter rows (é) get no finger.
    - **The target's way there** is shown openly only for a missed target.
      A reached one keeps its shorter route in the collapsed review, as
      before.
    - **Not done:**
      - weak spots for Number target (its skill tags would need names);
      - a tip on the ready screen chosen from the player's own weak spots
        (the tips are general for now).
    - **Checks:** `tests/tips.test.ts` (steps for every kind of task) and
      `tests/practice.test.ts` (origins, practice choice, fingers, weak
      spots). `npm run shots -- --only practice` is all OK, in Norwegian.
77. **The world froze in Firefox at the first click** (your report; fixed).
    - **Cause:** the world's sound loops gave their wobble (LFO) a stop time
      of 1e9 s, meaning "never". Chrome accepts that; Firefox throws a
      `RangeError`.
    - **Why it froze:** the error came from inside the frame loop, so the
      loop ended. The world stood still while the menus worked.
    - **Why it hung:** each new frame (any mouse move asks for one) tried the
      loop again. Its first oscillators were already started, so sounds that
      never stop piled up.
    - **Why at the first click:** that is when the browser lets sound start.
    - **Fixed in three layers:**
      - an LFO that lasts as long as its loop now gets no stop time of its
        own, and stops with the loop (`synth.ts`);
      - if the world's sounds fail anyway, they go quiet until the page is
        reloaded, with one message in the console. They are never retried
        each frame (`world.ts`);
      - an error in the movers' tick no longer ends the frame loop: it is
        reported once, and the world keeps drawing (`scene.ts`).
    - **Check:** `npm run shots -- --only clicks`.
      - It clicks, right-clicks, drags and places in the world, and measures
        frames, main-thread time and sound loops after each.
      - It makes Chrome as strict as Firefox about start and stop times.
      - Last, it breaks the sounds on purpose: the world must go quiet and
        keep drawing (OK).
      - `REAL_GPU=1` runs any check on the graphics card, with sound only
        after a click.
    - The harness can't run Firefox itself yet: Playwright needs its own
      Firefox build, which isn't installed here.

78. **The world was a din; volume sliders** (your report, 2026-12-25: "a
    constant cacophony… I still hear every noise even quite far away", and
    "there should be an audio slider").
    - **Why it was loud everywhere:** loudness was measured from the camera.
      Looking down from 40–60 away, everything on screen is about that far
      from the camera, so the whole map sounded the same. The fade was gentle
      too (0.57 per doubling of the distance, heard out to 90).
    - **The listener** now sits 40 % of the way from the point the camera
      looks at toward the camera (`mix.ts` LISTENER). What's in the middle of
      the screen is louder than what's at the edges, and zooming out still
      quiets everything. Pan is still from the camera.
    - **Steeper fade:** full within 5, 0.33 per doubling (ROLLOFF 1.6),
      nothing past 40. From the usual building view (50), the middle is at
      about 0.11 and things 30 cells off are silent. Fully zoomed out, a
      faint murmur (0.06).
    - **Fewer at once:** at most 4 engine loops (was 6) and 5 one-shots (was
      8). Animal calls are at least 2.5 s apart anywhere (was 1.2), and only
      when they would be heard at 0.08 or more.
    - **A Volume slider in Settings** (all sound). It's saved as
      `settings.volume`, 0–1. The default 0.8 matches the old level. It was
      added with a default, without a schema bump, so saves don't break. The
      slider value is squared so it feels even. It ticks when you let go, so
      you can hear the level, and is greyed out while sound is off. (A
      separate "World sounds" slider was there briefly; you asked for just
      one.)
    - **Checks:** a new test in `tests/audio.test.ts` pins the levels above.
      `--only sounds` passes ("sound distance": heard 1.00 close vs 0.09 far,
      before about 3× apart).

79. **The volume slider drops down from the HUD's speaker button** (your
    request). It shows on hover; a click still turns sound on or off. It
    also shows with keyboard focus (Tab), but not after a mouse click on the
    slider, so it goes away when the mouse leaves (a quarter second's grace,
    so you can move onto it). The button's tooltip is gone, because it
    covered the panel; the panel's last line says "Turn sound off (M)"
    instead. `src/hub/SoundButton.tsx`; check `--only soundpanel`.

80. **An even steeper fade** (your report, 2026-12-25: still a din when a
    world with many creatures opens). Each one was quiet, but many together
    added up. Now (`mix.ts`): full loudness within 4, 0.25 per doubling of
    the distance (ROLLOFF 2), nothing past 32.
    - A full world opens with the camera about 58 away. There, the middle
      plays at 0.03 (it was 0.07 after decision 78, and 0.33 before it).
      Things 20 cells off are silent.
    - The middle comes up as you zoom in: 0.11 at 30 away, 0.44 at 15, and
      full at 10.
    - Animal calls now need 0.04 (was 0.08), so they don't go quiet as soon
      as you zoom out a little; at the opening view there are none.
    - The "sound live" check now zooms in before listening, since the
      opening view is meant to be near silent. "Sound behind windows" failed
      once and then passed on the same code, so it is flaky in headless
      Chrome.

81. **Steeper still** (your report, 2026-12-25: "even more dramatic").
    - **Why it was still loud:** a world opens framed on the part you've
      built on, not the whole map. A compact world full of creatures opens
      with the camera about 25–30 away, with every creature near the middle
      of the screen.
    - **The fade:** 0.125 per doubling of the distance (ROLLOFF 3), still
      full within 4, nothing past 28. Middle of the screen by camera
      distance: 10 → full, 15 → 0.30, 20 → 0.13, 27 → 0.05, 30 → 0.04,
      45 → 0.01, 58 → 0.003 (silent). Five cells off the middle is about
      half of that.
    - **Fewer at once:** at most 3 engine loops (was 4) and 3 one-shots (was
      5).
    - The "sound live" check listens from closer in (camera about 13 away).

82. **Quieter engines, hums and hops** (your request, 2026-12-25). Every
    loop (cars, trucks, karts, tractors, boats, UFOs, jets, bees) now plays
    at half its level (`world.ts` LOOP_VOL 0.5). Hop landings (thump for
    animals, boing for figures) went from 0.7 to 0.35 of a call's loudness
    (HOP_VOL). The recipes are unchanged, so each sound's character and its
    balance against the other loops stay the same. Checked: the engine in
    "sound distance" now plays at 0.175 close up (was 0.35).

83. **Your testing notes** (in Norwegian, 2026-12-25), point by point:
    1. **One bench:** the holiday "Benk" (`winter.bench`) is gone. The
       smaller park bench (`spooky.bench`) is now "Bench" / "Benk".
    2. **One fence:** "Plankegjerde" (`nature.fence_planks`) is gone;
       "Gjerde" stays.
    3. **The gate opens:** when anyone comes within 0.85 of its middle, it
       swings open (about 100°) and shuts again after.
    4. **The planet hologram** glows blue with a halo. The planet turns, the
       ring turns the other way, and both bob up and down.
    5. **The satellite dish** sweeps slowly back and forth.
    6. **The log walls line up.** The wreath, the window and the door stuck
       out from the wall, so their boxes were off-centre. A new catalog field
       `centre` places them by the wall's own middle.
    7. **Water lilies** go on water only, at level 0, and float on it. They
       are decor, so boats and swimmers pass over them.
    8. **Arcade machines can be played:** the arcade machine, prize wheel,
       dance machine, claw machine, pinball, basketball, air hockey, vending
       machine and capsule machine.
       - Now and then (3 in 10 times a figure picks somewhere to go) a figure
         walks to a free machine near its home. It stands in the cell in
         front, facing the machine, and plays for 5–9 s.
       - It says "🕹️" ("🥤" at the vending machine, "🎁" at the capsule
         machine), with no voice.
       - The machine lights up and makes its own sound: a chiptune, the
         wheel's slowing ticks, beats, the claw's whirr, bumpers, bounces,
         a puck, a can dropping, a capsule's rattle.
       - The wheel spins down, the claw goes round and dips, the ball
         bounces, the puck slides.
    9. **Snow steps** ("Snøtrapp", uncommon): two snowy low blocks, like the
       grass steps (`make_stone_blocks.py`).
    10. **The Christmas tree** glows softly and has 22 twinkling lights.
    11. **Palisade** is "Plankegjerde" in Norwegian.
    12. **Buoys** go on water only, bob, and boats steer around them.
    13. **The jewel** turns, bobs, shimmers and glints now and then. **The
        star** turns slowly and shines, with a halo.
    14. **The banner** stands on a wooden frame with two posts
        (`make_banner_stand.py`, from the same banner model). It is still a
        Thing (prop).
    15. **The banner tower** (`city.banner_tower`) is gone.
    16. **Tables:** a prop or decor can stand on the round table, crates,
        barrels, chests, the treasure chest, the hay bale, the bookcase, the
        cash register and the stove (catalog `surface`). It sits on the
        table's top, however high that is. A table with something on it
        can't be taken away until that is moved. Characters, animals,
        vehicles and blocks don't go on tables.

    How it's done:
    - **Moving props** are drawn one by one (`src/hub/props.ts`), not
      instanced like the rest. There are few in a world, and they keep the
      world animating.
    - **Saves keep everything:** a piece, bag item, box or history entry of
      a removed item becomes its replacement when a save loads
      (`src/storage/replaced.ts`): the holiday bench → park bench, plank
      fence → fence, banner tower → banner. There is no schema bump.
    - **Checks:** new tests in `world`, `movement`, `storage` and `audio`.
      The `--only liveprops` shots build a test world with all of this and
      report who played what. One run: "villager 🕹️, orc 🎁, gamer 🕹️".
      The thumbnails were redrawn and the drop tables rebalanced for the new
      uncommon item.

84. **Engines quieter again, and figures land with a hop** (your requests,
    2026-12-25).
    - Every engine, hover and hum loop is halved again: a quarter of its
      level (`LOOP_VOL` 0.25).
    - Characters and animals that walk now make the hop sound when they
      land after a jump (up onto a block, off a ledge): a boing for figures,
      a thump for animals, at the hop loudness (0.35). They don't hop around
      all the time; only real jumps make it.

85. **Item pictures face the right way** (your report, 2026-12-25: the
    astronaut and the green alien faced away). The picture renderer and the
    bag's turntable ignored the catalog's `forward`, which the world uses to
    turn models that face the other way. Now they use it too. Seven pictures
    were redrawn: both astronauts, the alien, three spacecraft and the rover.

86. **Headlights** (your request, 2026-12-25). Everything that drives (27
    cars, trucks, karts, tractors and the rover) has two lamps at its front
    and a pale fan of light on the ground ahead, about two cells long
    (`src/hub/headlights.ts`). They fade in at dusk with the street lamps
    (`scene.nightGlow`) and are hidden by day. They are glow sprites and one
    flat textured quad, not real lights, so a road full of cars costs a weak
    graphics card nothing extra in lighting. They don't light up other
    pieces. Seen in `shots/time-headlights.png` (`--only time`).

87. **Castle pieces, and your castle notes** (2026-12-25). The castle kit
    has 76 models; we used 15.
    - **New from the kit** (picks `2026-12-25.mjs`):
      - wall corner (Murhjørne);
      - wall stairs (Murtrapp; up east at rot 0, onto a wall);
      - a plain tower wall (Tårnmur);
      - a tall roof and a rounded roof (Høyt tårntak, Rundt tårntak).
    - **Castle gate (Borgport):** the stone bridge with the kit's wooden
      castle door in its arch (`scripts/make_castle.py`). The door swings
      open when anyone at ground level comes within about a cell, and shuts
      after. Kenney's own doorway with a portcullis was tried first. Squeezed
      to one level its arch was only 0.47 high, lower than our figures. A
      portcullis big enough for the bridge's arch would have stuck up through
      the top when raised.
    - **Wall torch (Veggfakkel):** new geometry (iron bracket, wooden handle,
      a flame that flickers). It goes on a cell's edge like a fence, so it
      hangs on the face of the wall beside it, half a level up (new catalog
      field `lift`). It glows at night with the lamps.
    - **One level:** walls, corners, stairs, bridge and gate are squeezed to
      one level (`fill`). The wall's walkway was at 1.22 and the bridge's deck
      at 1.18. Now both meet a block's top, so the bridge lines up with the
      wall as an archway. Castle walls were 2 levels before (drawn 1.31 high,
      so whatever stood on top floated). In existing worlds those walls are
      now half as tall, and a piece placed on top of one floats a level up.
      There's no migration: stack a second wall to get the old height.
    - **Slottstårn (`fantasy.tower`) is gone:** towers are built from a base,
      wall pieces and a top. Saves turn it into Tårnfot.
    - **Tårnfot under Tårnvinduer:** the base and tops are 1.00 wide, the
      kit's middle pieces 0.93, so each middle sat in a step. The middles
      and the tower arch are widened to 1.00 (in their copies), so towers are
      straight.
    - **Thrown animals:** now and then (15 in 100 times an animal picks where
      to go) an animal walks up to a nearby catapult or trebuchet. It
      climbs into the bucket, the arm swings ("🚀", its own call, and a
      creak-thwack-whoosh), and it flies tumbling 5–8 cells (trebuchet 7–11).
      It comes down where it can stand ("💫"). It lands short if the way is
      blocked, and climbs back out if there's nowhere to land. The arm winds
      back in about 3 s. In the trebuchet's file the sling and weight were
      also there a second time outside the arm; those copies are hidden.
    - **Checks:** `npm run shots -- --only castle` builds a small castle, takes
      pictures of the walls, the gate shut and open, the towers, and the
      torches at night, and reports who was thrown. One run: fox 10.9 cells,
      cat 5.7, penguin 8.9.

88. **World names, and the TV** (your notes, 2026-12-25).
    - **World names:** the name field can now be emptied while you type, to
      write a new name from scratch. Each change is saved as you type.
      Leaving the field empty gives back the name it had before you started.
      Enter or Esc finishes. Every world still has a name. Checked with
      `--only worldname`.
    - **The TV** works like the arcade machines. Now and then a figure walks
      up, stands a step back, says "📺" and watches for 10–16 s. A TV on a
      table is watched from the floor in front.
    - **What's on:** one of five programmes at random, drawn at 40×26 pixels
      and shown pixelated (`src/hub/tv.ts`). Each starts with a moment of
      snow.
      - The news: a reader at a desk whose mouth moves, a picture over the
        shoulder, a ticker. A news sting, then the reader babbling.
      - Animals: an elephant ambling across a meadow, birds. Birdsong, a moo,
        a trumpet, a roar.
      - A cartoon: a bouncing, squashing ball with a face. A slide whistle,
        a bonk, a boing.
      - Football: players chasing the ball, the score. The crowd and a
        whistle.
      - A music show: a singer, disco lights, an equaliser. A chiptune bar.
    - **Sounds:** a programme's sounds come every 2–3 s while it's on, a
      little quieter than the arcade machines. Checked with `--only tv`
      (pictures of each programme, then who watched).

89. **Catapults, castle walls, machines, the dance** (your notes, 2026-12-25).
    - **Catapult throws** are more common (a 25% chance where 15% was), and
      figures get thrown too, not only animals. A thrower walks to the
      nearest side of the catapult it can actually reach, by a real path,
      and hops into the bucket from there. Any side works.
    - **Castle walls can't be jumped onto from the ground.** New catalog
      flag `climb: false` on the wall, wall corner, castle gate, stone
      bridge, the tower pieces and the mausoleum. Once up on top, a figure
      can walk along the wall and over a gate or bridge. The way up is the
      wall stairs (Murtrapp) or any slope. The Murtrapp is a plain slope
      (it rises west to east, like Skråning), so it can be entered from any
      side. I first closed its sides, but figures got stuck against them.
    - **Not stood on:** the vending machine, the air hockey table and the
      planet hologram, like the other arcade machines.
    - **The dance machine:** a figure hops up onto the pad, faces the
      screen and dances for 8–12 s. It steps, sways, bobs on the beat and
      spins every eighth beat. The machine's beat plays all the while, then
      the figure hops back down. Checked with `--only liveprops` (picture
      `liveprops-dance`).

90. **Seats, springs, the stove, the till, the potion** (your notes, 2026-12-25).
    - **Gate and bridge:** the Borgport and Steinbro models were 0.93 wide
      against the wall's 1.00. They're widened to the full cell (as the
      tower middles were in 87), so the wall runs on without a gap. Their
      walkways already met the wall's at the same height.
    - **Seats:** characters, not animals, sit on the armchair (Lenestol),
      the sofa, the bench and the toilet. They hop on, sit facing forward
      in the characters' own "sit" pose (kept from the Kenney models now:
      `USED_CLIPS`, slim `KEEP`) for 8–14 s, then hop down. The toilet
      flushes when they get up. Bubbles: 😌, and 🧻 on the toilet.
    - **Springs:** an animal or a character that stands on a spring (Fjær)
      is thrown about 1.6 cells up with a boing, and the spring squashes
      and wobbles. They bounce 1–3 times, then jump off. Now and then one
      goes to a spring nearby on purpose. Catalog: `bounce`, and `top`
      (0.45) for props too, so they stand on the spring, not above it.
    - **Used like the arcade machines:** the cash register (ka-ching, 💸),
      the stove (sizzling for 6–10 s, 🍴) and the potion (a slurp and two
      gulps, ❤️). The potion stays where it is.
    - **Dance machine:** the thump is gone. Only the melody plays, every
      1.2 s, so it keeps time.
    - **Removed:** the key (Nøkkel), now a jewel in saves, and the tall
      jack-o'-lantern, now the plain one (`replaced.ts`).
    - **Høyt gress** is drawn twice the size. Both grass models were 0.25
      tall.
    - **Your answers:** the cash register is now "Kasseapparat" (the crate
      stays "Kasse"); the seat bubbles stay; and castle walls in old saves
      keep their new, lower height (no save fix).
    - **Checked** with `--only uses` (pictures `uses-*`), `castle`,
      `liveprops` and `sounds`.

91. **The long list of 2026-12-25, step 1: removals and merges.** The steps
    are listed at the top of BACKLOG.md.
    - **Removed:** Høyt tårntak and Rundt tårntak (only Tårntak stays),
      Trakt, Bombe, Krans, Piratflagg, Gullmynt, Hjerte, Leirkrukke, Ved and
      Busk. Stor busk is now called "Busk". Køyeseng is replaced by a new
      single bed, "Seng" (Kenney furniture `bedSingle`, uncommon).
    - **In saves** each becomes the nearest kept item (`replaced.ts`):
      | Removed | Becomes |
      |---|---|
      | Høyt tårntak, Rundt tårntak | Tårntak |
      | Trakt | Stor kasse |
      | Bombe, Leirkrukke | Tønne |
      | Krans | Rød pakke |
      | Piratflagg | Flagg |
      | Gullmynt | Juvel |
      | Hjerte | Stjerne |
      | Ved | Vedstabel |
      | Busk | the new "Busk" (the bigger one) |
      | Køyeseng | Seng |
    - **New tool:** `scripts/remove_items.py old=new …` does all of a
      removal in one go: the catalog entry, names, picture, review entry,
      pick, the model if nothing else uses it, and the save mapping.
    - **Two items are called "Skattekiste"** (`basic.chest`, platformer
      kit, and `fantasy.treasure_chest`, pirate kit). Both will open in
      step 6.

92. **Step 2: collision fits the models.**
    - **Real heights:** a prop or block was a box as high as its cells, so
      animals stood on an invisible lid above low things (a sofa is 0.46
      high, a bed 0.37). `scripts/model_tops.py` measures every model, with
      each node's turn and scale (`scripts/glb_bounds.py`), and writes `top`
      for the 92 items lower than their cells. Movers now stand on the real
      surface.
    - **Hopping on:** a low prop is hopped onto once it's 0.15 above the
      feet, not strolled up like a stair step.
    - **Hangar:** new catalog flag `roof`. A flat-topped prop takes anything
      built on its top, as a block does. The Hangar has it.
    - **Checks:** new tests in `physics.test.ts` and `world.test.ts`.
      `movement`, `castle` and `uses` pass. Fixed in the checks: the
      conveyor step-up check now clears a figure's sitting or dancing
      first, and `devUse` resets "stuck" as `plan()` does. That was why
      figures sent by the check gave up after a second. `devCalm` stops
      figures using things on their own during a check.

93. **Step 3: furniture colours that pop** (`models.ts` `RECOLOUR`). The
    furniture kit's wood is a warm honey now, the sheets crisp white and
    the metal darker. Each piece has its own bright colour:
    | Piece | Colour |
    |---|---|
    | Sofa | coral red |
    | Armchair | teal |
    | Single bed | blue |
    | Double bed | purple |
    | Round rug | orange with a red ring |
    | TV | red frame, dark screen |
    | Fridge | mint |
    | Stove | red retro, off-white top |
    | Bookcase | dark red wood |
    | Round table | orange wood |
    | Bathtub | pale blue |
    | Potted plant | terracotta pot, fresh green leaves |
    | Floor lamp | yellow shade |

94. **Step 4: rarities and drop amounts by rule** (`scripts/rarity_rules.py`,
    89 items changed, then `npm run balance-tables`).
    - **Animals, figures, vehicles:** one at a time (they already were).
      Their rarities stay.
    - **Usable pieces are rare and drop 1:** machines, seats, beds, both
      treasure chests, the fridge, the stove, the springs, the weapon rack,
      the anvil, the campfire, the tent, the cannon, the ballista, the
      robot arm. The sofa and the cash register were common, 1–3.
    - **Epic, 1:** the showpieces, which are the claw and dance machines,
      the catapult, the trebuchet, the hangar, the mausoleum, the stone
      tower, the statue, the stone head, the star and the giant cake.
    - **Basic building pieces:** common, 3–6 at a time. That covers blocks,
      floors, walls, fences, slopes, the castle wall, and road and river
      straights and corners. Variants (doors, windows, crossings, corners
      of walls, tall or long blocks) are uncommon, 2–4.
    - **Nature:** flowers, grass and crops are common, 2–5. Trees are
      common, 1–2; special trees are uncommon or rare.
    - **Plain props:** common, 1–3. Fancier ones are uncommon, 1–2.
    - The script's lists name only the pieces a rule can't tell by
      category. Run it again after adding items.

95. **Step 5: solar panels and wizards.** Kenney has neither, so both are
    made by `scripts/make_extras.py`, with `scripts/boxmodel.py` for models
    built from boxes.
    - **Solcellepanel** (`tech.solar_panel`, uncommon, 1–2): 4 × 3 dark blue
      cells in a silver frame on a post, tilted 30° toward its front.
    - **Blå trollmann** (`characters.wizard_blue`, rare) and **Lilla
      trollmann** (`characters.wizard_purple`, epic) are the mini-characters
      scientist made over. His coat is the robe, his shirt a lighter shade
      of it, and his hair grey. He gets a white beard and a pointed hat with
      a gold band and star. The hat and beard hang from the head bone, so
      they move with every animation (checked walking and sitting).
    - **How the recolour works:** the kit colours each part with a shared
      texture of colour strips. The coat, shirt and hair now point at strips
      the scientist doesn't use, painted in the wizards' own texture copies.
      The scientist himself is unchanged.

96. **Step 6: chests and the fridge open.** Characters use them like the
    machines (props.ts MACHINES: new `opens` and `gold`).
    - **Both treasure chests** (platformer and pirate): the lid swings up
      on its back hinge, gold inside glows with a soft halo, and the
      character says 🪎. After 3–4 s the lid shuts. The sound is a creak,
      then a sparkle.
    - **The fridge:** both doors swing open on their side hinges for 3–5 s.
      Bubble 🥛 (mine; your note didn't name one). The sound is the seal
      popping, a bottle clinking and a hum.
    - **🪎 is Unicode 17 (2025).** I checked that the Windows emoji font
      draws it in colour (the same font Firefox uses on Windows).
    - **Check:** `--only uses` now covers both chests and the fridge.

97. **Step 7: sleep.** Characters (not animals) sleep in the single bed,
    the double bed and the camp tent.
    - **Lying down:** they hop on and lie on their backs, head to the
      headboard. Along the tent's ridge, they lie inside it. The Kenney
      figures have no lying clip, so the model is tilted back in its idle
      pose (`place()`). They say 😴, then 💤 every few seconds, and snore
      softly.
    - **When:** going to bed is its own choice, apart from playing. The
      chance runs from 4% by day (a nap) to 45% at night (`SLEEP_CHANCE`,
      by the scene's night light). A nap is 12–18 s, and a night's sleep
      2.5 times that.
    - **Clips:** the figures' models keep six more Kenney clips now, for
      the next steps: holding, pick-up, interact, attack (melee), drive and
      crouch (`KEEP` and `USED_CLIPS`; the models went from 3.9 to 4.6 MB).
    - **Check:** `--only sleep` (pictures `sleep-*`).

98. **Step 8: the campfire.** The stone ring has four logs in a little
    pyramid now, built in code (`makeFire`). Your "with Ved": the separate
    Ved item went in 91.
    - **Lighting:** a character crouches at it for 2–3 s (the Kenney
      "crouch" clip, MACHINES `pose`) and says 🔥. A match strikes and the
      fire catches with a whoosh.
    - **Burning:** it burns 45 s by itself (`burn`), then dies down over
      the last 4 s. You see flickering flame blocks, an orange point light
      on the ground around it, a glow and grey smoke puffs rising, and hear
      crackles. Nobody relights it while it burns.
    - **Check:** `--only sleep` lights it at night (picture `campfire`).

99. **Step 9: air hockey for two.** A character goes to one end of the
    table and waits there, saying ⏳ (every few seconds while nobody's
    coming).
    - **Joining:** each second it looks for a character walking by, within
      6 cells and not busy (not chatting, using something or riding). The
      nearest is called over to the other end and says 🙋.
    - **The game:** they play 8–12 s, the paddles and puck moving as
      before. One wins at random: it says 🏆, hops twice and a little
      fanfare with a cheer plays (`cheer`). The other claps 👏.
    - **Nobody comes:** after 18 s the waiter gives up with 😕. If the
      joiner is taken away on its way (picked up, stuck), the waiter waits
      on for someone else. If the waiter leaves, the joiner goes back to
      what it was doing.
    - **Placement:** both end cells must be free to stand on, or the table
      isn't chosen.
    - **Check:** `--only hockey` (pictures `hockey-play`, `hockey-win`).
    - **One test flake:** the `movement` conveyor step-up check failed once
      in this round (cat and orc), then passed twice. The cat can't be
      called to the table, so I take it to be frame timing.

100. **Step 10: weapons.** The weapon rack (Våpenstativ) now holds weapons:
     three slots between its posts, standing in front of the bar. It starts
     with a sword and a spear and one slot free.
     - **Models:** the sword and spear are Kenney's mini-characters
       weapons, the anvil's hammer the survival kit's (same CC0 kits,
       copied in). They're not catalog items (`src/hub/held.ts`).
     - **Taking one:** a character goes to the rack (12% when it picks what
       to do), reaches (the "interact-right" clip), says 🗡️ and walks off
       with a random weapon. Its arm is held forward in the "holding-right"
       pose while the legs walk, and the weapon sits in its fist.
     - **Bringing it back:** after 25–45 s it takes the weapon back to a
       rack with room near where it is, saying 👌. If there's no room after
       four tries, the weapon's put away (gone).
     - **The anvil (Ambolt):** a character (10%) works it for 5–7 s with
       the hammer, in time with the "attack-melee-right" swing. Each strike
       clangs and throws sparks. Then it says ✨ and carries a new sword or
       spear to a rack. It only goes if a rack near the anvil has room.
     - **Who:** only figures with a right-arm bone take or make weapons
       (the mini-characters, including the wizards). A figure carrying one
       doesn't sleep, play, ride a catapult or bounce on a spring until
       it's put back.
     - **Not saved:** what's in a rack is lost on reload, when it starts
       with two again. That keeps the save format unchanged.
     - **Fix for every machine:** a wide figure (the knight) couldn't reach
       a machine from the side. The spot in front was inside its width of
       the machine's cell, so it got stuck. Each figure's spot (and its end
       at air hockey) now clears the cell for its own size.
     - **Check:** `--only weapons` (take, carry, put back, forge with
       sparks, deliver; pictures `weapons-*`). The `--only hockey` check now
       puts the passer-by near the table: it had once wandered out of reach
       and the waiter rightly gave up.

101. **Step 11: the ballista and the cannon fire.** A character goes to
     fire one (as it would play a machine), reaches out ("interact-right")
     and says 🎯 at the ballista or 💥 at the cannon.
     - **The ballista:** its own bolt flies off nearly straight, point
       first, with a twang. The bolt on the machine is gone until it's
       reloaded 2.5 s later.
     - **The cannon:** a cannonball flies in a low arc with a boom. Its
       user stands behind it (the muzzle is its front: new MACHINES
       `useFrom: "back"`).
     - **Hits:** a character in the way (not the one firing, nor one
       sitting, asleep, dancing or riding) is hit. It says 😵, hops and is
       pushed about a cell along the shot, slowing (stopped by walls). A
       bonk plays. Animals aren't hit (your note said characters).
     - **Misses:** a wall or the ground stops the shot. It lies there 2.5 s
       and fades.
     - **Aiming:** the shot goes the way the machine points, so you aim it
       by turning it. Reach is about 9 cells for a bolt and 6 for a ball,
       both flying low enough to hit a standing figure.
     - **Code:** `src/hub/projectiles.ts`; props `fire`/`fireShot`/
       `takeShots`; creatures `shotHits` and `knock`.
     - **Check:** `--only siege` (pictures `siege-*`; 5 runs in a row OK).
       It now turns `devCalm` on and clears visits at once: a figure had
       sometimes already gone to the ballista by itself.

102. **Step 12: the robot arm.** A robot arm with a conveyor in one of the
     8 cells around it, and a character standing beside it (not on the
     belt, not busy), now and then lifts that character onto the belt.
     - **The movement:** the arm turns and reaches down to the character's
       head; the claws close and it says 😮. The arm lifts it high, turns,
       lowers it onto the belt and lets go (😄), then straightens up. The
       belt carries it off.
     - **Timing:** it takes about 6 s. The arm looks every few seconds and
       starts at 60% when it finds someone. After a lift it rests 8–16 s.
     - **How it reaches:** the base turns, and the two hinges are solved for
       each point, so it reaches a character anywhere around it.
     - **Interruptions:** if the character is taken away, the arm
       straightens up. If the arm is removed, the character drops.
     - **Code:** props `arms`/`armSolve`/`armPose`/`armGrab`; creatures
       `armStep`/`armStart`; physics `beltIn`.
     - **Check:** `--only arm` (pictures `arm-lift` and `arm-belt`).

103. **Step 13: boats with a crew.** The canoe, both rowboats, the sailing
     ship and the pirate ship now wait where they are until a character
     comes to sail them. The other boats sail as before.
     - **Boarding:** a character within reach (about 8 steps) that is
       choosing what to do goes, at 8%, to the shore cell nearest a waiting
       boat. If the boat is still free, it steps in and says 🚣 (⛵ on the
       ships).
     - **On board:** in the canoe and rowboats it sits ("drive" clip) and
       rows with both arms while the boat moves; in the rowboats it faces
       the stern, like a rower. On the ships it stands at the helm on the
       deck, aft. It moves with the boat, and doesn't chat or get hit by
       shots.
     - **Leaving:** after 25–45 s the boat heads for the nearest water cell
       next to land it can reach. There the character steps onto the land
       and says 👋. The boat waits there for the next one. If no shore is in
       reach it sails on and tries again 8 s later.
     - **Removed things:** if the boat is removed, its crew is put back home
       on land. If the crew is removed, the boat is free again.
     - **Fix for all movers:** the stuck timer no longer counts while a
       mover is still turning to face its goal. Sailing turns at 1.2 rad/s,
       so a boat facing away gave up and planned again, over and over,
       before it had turned round.
     - **Not saved:** who is in a boat, as with racks (decision 98).
     - **Check:** `--only boats` (pictures `boats-rowboat`,
       `boats-pirate_ship` and their `-landed` pictures).

104. **Step 14: conversations.** When two movers meet, what they say now
     comes from `converse` in `src/hub/chatter.ts`, and depends on who they
     are and the time of day.
     - **Special pairs:** some characters have their own exchange (70% of
       the time): astronaut and alien, knight and ghost, police and pirate,
       two pirates, two robots, two knights, scientist and robot. At night
       a ghost often says "The night is ours!".
     - **Animals:** a cat hisses at a dog (😾 / ❗); a fox eyes a chick or a
       bunny, a cat a fish, a lion a pig (😋 / 😱); a polar bear waves at a
       penguin (👋 / ❓); a monkey offers a giraffe a 🍌. Two animals of a
       kind say ❤️. In the morning their feelings are ☀️, 🎵, 😄 or ❤️; at
       night they are sleepy (💤, 🌙, 🥱).
     - **A character meets an animal:** it talks to it ("Hello, little
       🐶!", "Can I pet you?"), and the animal answers with ❤️, 😄 or 🎵.
       It is sleepy at night, and says 😱 to a ghost.
     - **Weapons:** a character carrying a sword or spear is asked about it
       half the time ("Nice sword!"), and answers ("It goes on the rack!").
     - **Time of day:** in the morning, evening and night, characters greet
       by the time of day half the time ("Good morning!", "Look at the
       sunset!", "Good night!"). At night villagers always do, because
       their own lines are about nice days.
     - **Three lines:** in about 30% of conversations between characters,
       the first speaker also says goodbye ("Bye!", "See you!").
     - **Code:** `converse`, `dayPart` in `chatter.ts`. In `creatures.ts`,
       `maybeChat` uses them, and a bubble can queue a later line (`then`).
       The bubble fade-in now uses each line's own age.
     - **Check:** `--only talk` (pictures `talk-day`, `talk-morning`,
       `talk-night`), and new tests in `tests/chatter.test.ts`.

105. **A little uncommon at level 1.** Mental maths, Element symbols and
     Typing at their easiest level now give 8% uncommon (was only common),
     so beginners can win a figure, an animal or a vehicle early. Number
     target level 1 already gave 20%.
106. **Characters in every game's boxes.** The characters family is now in
     the Element symbols and Number target boxes too, so the games that give
     the anvil, ballista and arcade machines also give someone to use them.
     Element symbols goes from 155 to 187 items and from 3 to 8 legendaries.
     `npm run balance-tables` changed nothing.
107. **Number target pays less per minute.** Levels 3 and 4 have 45 s rounds
     (were 30 s), and their rare and epic odds are lower: level 3 rare 14%
     (was 18%), epic 4% (5%); level 4 rare 16% (20%), epic 5% (5.9%).
108. **Number target level 3 shows the running value** and checks the answer
     by itself, like levels 1–2, so targets up to 999 are less of a cliff.
     Only the algebra level (4) still has Enter to check.
109. **Mental maths level 5:** one factor of a two-digit product is now
     friendly (11–19, or a multiple of 5 up to 90: 78 × 15, not 78 × 64),
     and the round is 75 s (was 60 s).
110. **Element levels evened out** without a sixth level (which would have
     moved players at level 5 back): arsenic, vanadium, cadmium, bismuth,
     polonium and caesium moved to level 3; protactinium, actinium, hafnium,
     rhenium, thallium, gadolinium, erbium and technetium to level 5. Levels
     now add 15, 15, 22, 27 and 39 elements (were 15, 15, 16, 41, 31). The
     level texts say "about 50" and "about 80". The Leitner boxes are by
     symbol, so saves are unaffected.

111. **Griblo in the world** (your request): `characters.griblo`, legendary,
     in the characters family (so every game but the daily crate can drop
     him). Made by `scripts/make_extras.py` from the purple wizard: 80% as
     tall, green head (skin and hair strips of his own texture,
     `Textures/griblo.png`), a big nose and pointed ears as boxes on the head
     bone, and no beard. He keeps the scientist's round glasses, which read as
     big eyes. Picture: `shots/griblo-close.png` (`--only griblo`).
112. **New game: Magic squares** (`magic`, 5 levels, your go-ahead). Fill the
     empty squares so every row, column and diagonal adds up to the sum.
     - Levels: 3 × 3 with 1–9 and 3 or 5 squares to fill (60 s, 90 s);
       3 × 3 with other numbers (a·k + b) and 6 to fill (120 s); 4 × 4 with
       1–16 and 7 or 10 to fill (180 s, 240 s).
     - Every puzzle has exactly one solution: a random square (the Lo Shu
       turned or mirrored, or one of the 7040 4 × 4 squares found by a
       shuffled search), then squares are hidden only while a solver still
       finds a single solution (`src/games/magic/logic.ts`).
     - Controls: click a square or use the arrows, type a number or click
       one of the number buttons; a number already used elsewhere moves. The
       sums at the ends of each line turn green when right and red when over.
       A lone "1" among 1–16 goes in after 0.9 s or with Enter.
     - Ranked by time; flawless is no wrong full square. A missed round shows
       the solution and a tip (the middle of a 3 × 3 is the sum ÷ 3).
     - Boxes: basic, nature, home, winter, characters, with the Mental maths
       odds (the balancing script lowered the epic odds at levels 4–5: this
       pool has few epics).
113. **New game: Griblo's code** (`griblo`, 5 levels, your go-ahead). Program
     Griblo to collect all the gold on a grid. Each step costs 1 mana; a wall
     or an empty mana bar stops him, and you edit and run again as often as
     the time allows.
     - Levels: moves (1); repeat with a block limit (2); "while free →" with
       one program for two maps of different lengths, so only loops that
       look at the walls work (3); a spell "zap" (a function) with a block
       limit (4); Python (5).
     - No repeats: each puzzle comes from a random hidden program (the
       recipe), walked on an open plane: its path is the floor, gold lies on
       it, the rest is wall, plus a few dead ends. The block limit and mana
       come from the recipe, so it always has a solution, and the limit is
       always below the number of plain moves, so the level's idea is needed.
       Tests check 30 seeds per level.
     - Blocks: a palette, a program list with a blinking insertion line,
       containers you click into, − / + on repeat, a direction button on
       while. Keys: arrows add moves, R, W, Z, Backspace, Enter runs, Tab
       switches between spell and program. The running block lights up.
       From level 2 a fold-out shows the program in Python.
     - Python (level 5): a small interpreter of our own
       (`src/games/griblo/python.ts`), not Pyodide (a 10 MB download): `move`,
       `free`/`wall`, `for i in range(n)`, `while`, `if`/`elif`/`else`, `def`
       without parameters, `pass`, comments; `griblo.move(...)` also works,
       as in Griblo's Greed. Mistakes name the line and say what was
       expected. Tab indents, Enter keeps the indent, Ctrl+Enter runs.
     - Ranked by time; flawless is solved on the first run. A missed round
       shows one way in arrows.
     - Boxes: basic, fantasy, tech, spooky, characters, Mental maths odds.
     - Not in the daily goals yet (they are the same for everyone from the
       date; adding games changes every future day's goals).
     - Check: `--only puzzles` plays every level of both games with the
       answers dev mode exposes (pictures `puzzles-*`); both pass all 10.
     - The saves get the two games without a schema bump (zod defaults).

114. **Morning fixes, 2026-12-28** (your list):
     - Beds and the tent no longer snore; the `snore` recipe is gone.
     - Sleepers lay on the furthest-back point of their model (hair, a hat
       brim, a cape), so most floated above the mattress. They now lie on the
       back of their legs and body (the model's z between 15 % and 55 % of its
       height, `backOf` in `creatures.ts`); hair and capes sink into the
       pillow and mattress.
     - Magic squares: a double click on a square empties it (not a given
       one). The how-to says so, in both languages ("dobbeltklikk på en rute
       for å tømme den" is mine).
     - The character is just "Griblo" in both languages, and the Griblo's
       code blurb drops "the goblin wizard" / "goblintrollmannen".

115. **Level cards in balanced rows** (your note): all levels in one row when
     the panel is wide enough (it is at 1280 px), otherwise 3 a row (5 → 3 + 2),
     then 2 on narrow screens, with a short last row centred. A container query
     on `.levels` in `app.css`; `--n` is the game's number of levels.

116. **Typing: level 4 harder, top box a bit harder** (your request; a fifth
     level with Backspace off was tried and dropped). The old level 4 (one
     passage, about 120 characters) was easier than level 3, only shorter
     and with a higher multiplier. Now level 4 types four passages from the
     harder half by `hardness` (digits, symbols, capitals, long words) and
     needs 95 % accuracy to clear (levels 1–3: 90 %), still ×1.4. The race
     (finish early) is gone. The top box (T5) needs 90 points, was 80: at
     level 4 about 64 WPM instead of 57. Norwegian rule text is mine. Old
     level-4 bests stay on level 4.

117. **Box opening: the tier always shows, and more fun** (your request;
     `BoxOpening.tsx`, `box.css`).
     - **Tier as stars** (1–5; a crown for the daily crate): on the shaking
       box, as a mark next to the find's rarity, and on each card of "Open
       all". The same colours as before.
     - **Quick opening stays instant** but is no longer box-less: the box,
       in its tier's colour with its stars, splits in two and falls away
       behind the find (part of the burst, no extra wait).
     - **A row of boxes** at the top when there is more than one: waiting
       boxes in their tier's colour with their number, the current one
       raised; an opened box turns into its find (picture, rarity border).
     - **Anticipation:** while a rare, epic or legendary box shakes, light in
       the rarity's colour leaks from under the lid (legendary flickers).
       Common and uncommon stay plain, so the glow means something.
     - **"Open all" (A)** when two or more boxes are left: opens the rest at
       once and shows every find of the session in a grid, best first, with
       NEW and rarity, cards popping in one after another; the best rarity's
       sound plays.
     - Animations off: no shake, split or glow; the stars, row and grid stay.
     - Check: `--only games` now also checks the stars on the shaking box and
       the rushed find, the split box, the row, and "Open all" (pictures
       `boxes-shake`, `boxes-rush`, `boxes-all`). Rush: 3 boxes in about
       0.25 s, none shook.
     - Norwegian texts are mine: "Åpne alle {n} (A)", "Boks på nivå {n}",
       "{count} bokser åpnet".

118. **Mental maths levels reworked** (your request; `generators.ts`). From
     what's known about how hard the facts are: big facts are slower and
     more often wrong than small ones (the problem-size effect, 8 × 9 vs
     2 × 4), but ties (7 × 7) are much easier than their size, and 6–9 ×
     6–9 get mixed up the most. Usual teaching order: 2, 10, 5, then squares
     and 9, then 3 and 4, then 6, 7, 8.
     - 1 (50 s, was 45): + and − to 20, and the 2, 5 and 10 tables (× 2–10).
     - 2: + and − to 100, all the tables 2–10 (so 7 × 8 too), squares 1–10.
     - 3: three-digit + and −, the hard core (6–9 × 6–9, not squares) and
       the 11 and 12 tables, ÷ to 12, squares 11–15, roots to √144.
     - 4: as before (2-digit × 1-digit, ÷, negatives, cubes, powers of 2),
       squares 13–20 and roots √169–√400; trivial 1³ and 2¹, 2² dropped.
     - 5: as before (2-digit × 2-digit, percent, powers), squares and roots
       of bigger numbers with a trick: 21, 22, 25, tens, fives (35² = 1225).
     - New skill tags (`mul.easy`, `mul.hard`, `sq.10`, `sq.15`, `sq.big`,
       `root.12`, `root.20`); old `mul.12` and `sq.12` stats in saves are
       ignored by "Practise more". Norwegian texts are mine.
     - The practice check now skips to a task with a hint (`__hasHint`): a
       task like 10 × 6 or 3 + 4 has none, so the check could fail by chance.

119. **The coding game is called "Griblo's Greed"** in English and "Grådige
     Griblo" in Norwegian (your names; was "Griblo's code" / "Griblos
     kode"). The game id stays `griblo`, so saves are untouched.

120. **Games grouped by school subject** (your choice of names, set A):
     🔢 Maths / Matematikk (Mental maths, Number target, Magic squares),
     💻 Computing / Teknologi (Typing, Griblo's Greed), 🔬 Science /
     Naturfag (Element symbols).
     - `subject` on each game in `registry.ts`; `SUBJECTS` sets the order
       and icon. A new game only needs its subject.
     - Play screen: a heading per subject (icon, name, a one-line blurb, a
       line in the subject's colour), its tiles under it, up to three in a
       row. Keys 1–6 follow the order on screen, so they changed (Typing was
       3, now 4; Element symbols was 2, now 6).
     - A game's own page shows its subject as a chip before the blurb.
     - Tiles: smaller titles kept clear of the corner glyph, which now fit
       three across.
     - Blurbs are mine: "Sums, tables and number puzzles" / "Regning,
       gangetabeller og tallgåter", "Typing and programming" / "Tastatur og
       programmering", "The world around us" / "Verden rundt oss".

121. **Griblo's Greed: a quicker, clearer editor** (your note that the UI
     wasn't responsive or intuitive; `GribloRound.tsx`, `griblo.css`).
     - The real cause of the lag: the block list and palette were made
       fresh inside the round, which redraws 4 times a second for its
       clock, so they were thrown away and rebuilt each time. A click whose
       press and release fell on either side of a rebuild was lost, and the
       caret never blinked. They are now drawn in place.
     - Board and program side by side: the maps, mana and run buttons on
       the left stay in view while the program grows on the right (one
       column in a narrow window). The palette stays at the top as you
       scroll.
     - Moves and casts are small arrow tiles in rows (a 9-block program fits
       in two lines); loops are full width. A × on a tile shows on hover
       (always on touch screens). The loop holding the caret is outlined.
     - New buttons: Step (one move at a time; S), Stop, a speed toggle
       (🐢 / 🐇, kept between rounds), Undo (Ctrl+Z) and Clear.
     - New keys: 2–9 sets the times of the repeat you are in or just after,
       Esc steps out of a loop, Delete, Home/End. Esc still leaves the
       round when there is nothing to step out of. A key list under the
       program shows only the keys of that level (the old hint line named W
       on level 2, which has no while).
     - While running: the walked squares turn gold, Griblo faces the way he
       walks, coins pop when picked up, a wall he hits flashes red and the
       failing block or Python line is marked red, not yellow.
     - Clicking no longer scrolls the window to the round.
     - Removing a block keeps the caret beside the blocks it was next to.
     - Checked by `npm run shots -- --only gribloui` (keys, slow clicks while
       the clock redraws, undo, step, a fast run to the end) and
       `--only puzzles`.
     - Also fixed a lint error in `Play.tsx` (an unused variable from
       decision 120).
122. **Lily pads float** (your note that they looked static next to the
     buoy, and then that the water washed over them; `props.ts`,
     `models.ts`, `terrain.ts`). The pad's flat top sat 0.01 below the
     still water, and the swell moves the surface ±0.02, so it was always
     under. Now its top sits just above the water (`LILY_SINK`), and it
     rides the water's own swell: `waterSwell`/`waterSlope` in
     `terrain.ts` are the same formula the water's shader uses (it reads
     the constants from `SWELL`), at the water's own clock. It tips with
     the swell's slope (×1.5, to show) and drifts slowly round on its
     stem. A cell's middle is always far enough from the shore for the
     full swell. The item pictures were redrawn (`models.ts` changed).
     Checked in `--only liveprops` (`shots/liveprops-pond.png`).
123. **No tier stars on what came out of a box** (your choice; changes
     117). The stars stay on the closed box and on the box as it splits
     open, and the row above still shows each box's tier. They are gone
     from the find's tags and from the "Open all" cards. The `box tiers`
     check in `--only games` now checks that the find has none.
124. **Castle pieces that fit together** (your notes on Tårnfot, Borgport,
     Slottsport and Steinbro; `scripts/make_castle.py`).
     - **Why they didn't fit:** our walls are the kit's squeezed to one
       level, so their brown foot ends at 0.34, while the tower base kept
       the kit's 0.45. The widening from decision 87 (tower middles, arch,
       bridge to a full cell) had been undone: saving in the picker copied
       the kit's files back over them. And a wall at the first turn ran
       north-south (its light faces east and west) while the gate and bridge
       ran east-west, so a wall built left to right showed its brown ends,
       with a groove between blocks, next to the gate.
     - **Wall (Slottsmur):** turned a quarter. At the first turn it now runs
       east-west like the gate and bridge, light faces toward the camera.
       **In existing worlds every castle wall turns a quarter**: walls built
       north-south now need one turn (R).
     - **Tårnfot:** the wall's brown foot, with a tower wall (corner pillars
       and all) above it: its foot meets a wall's, and Tårnmur, Tårnvinduer
       and Tårndør go on up from its pillars.
     - **Borgport:** the bridge's arch made as thick as a wall, with the
       wall's light faces, brown foot and battlements, and the wooden door
       (it still swings open). The arch is a little taller than before.
     - **Steinbro:** the same arch, with the bridge's own railing on top,
       its walkway about at the wall's.
     - **Slottsport:** a full cell wide, with the brown foot at its corners.
     - The picker no longer copies a kit file over a model our scripts made
       (they say `make_castle.py` in the file), and a test checks that the
       castle files are the made ones. `make_castle.py` slims what it makes.
     - New check: `npm run shots -- --only castlefit` (close-ups of each
       join). `--only castle` still passes (gate opens, animals thrown).
125. **Build menu tabs by use** (your choice, set "by use"; `src/catalog/menu.ts`).
     The tabs no longer follow the catalog's categories, which say how a
     thing behaves (figures walk, animals graze, vehicles drive) and stay as
     they were. Now: Ground (blocks, slopes, roads, water), Walls & fences,
     Castle (walls, corner, stairs, gate, bridge, tower pieces, torch, flags,
     siege machines, weapon rack, target), Buildings, Furniture (home
     things, not the giant food), Games & fun (arcade machines, the spring),
     Things (the rest, 60), Nature, Figures, Animals, Vehicles. A test checks
     every tab is used and every castle and tower piece is in Castle.
126. **Castle stairs and gate, shots, rowing, WASD** (your notes).
     - **Murtrapp** is new: steps up east from the ground to the wall's
       walkway, as wide as the wall, with its foot and light faces
       (`make_castle.py`; no `fill`). The kit's narrow-wall stairs were
       thinner than the wall and climbed along a little wall of their own.
     - **Borgport** has two doors that meet in the middle and swing out
       together (nodes `door-l` / `door-r`; the kit's door cut down its
       middle and mirrored).
     - **Shots** fly far: a bolt nearly straight, a cannonball in a low arc
       (at most half a cell up, so it still hits someone close), on till
       they hit someone, a wall, a thing, a block or the ground; off the
       world's edge they fall away. Also fixed: a shot now and then stopped
       right at its own machine (its ball still overlapped the machine's
       cell for a step), which was also why `--only siege` failed at
       random. New check `--only siegerange` (nobody in the way: both fly
       off the world).
     - **Rowing:** each frame's stroke was added on top of the last (the
       seated pose doesn't move the arms), so the arms spun. Now it's on
       the arm's resting pose. `--only boats` checks the arm swings at
       most about half a turn (0.50).
     - **WASD / arrows:** moved 0.35 cells a frame (about 21 a second at
       60 Hz, more on faster screens), and the keys held were forgotten at
       every redraw. Now by time: a third of the zoom distance a second
       (2.5–9), easing in over a third of a second, diagonals no faster.
       New check `--only pan` (W held a second: about 5 cells).
127. **Faster conveyors** (your note): a belt carries what stands on it at
     1.8 cells a second, was 0.6 (walking is 1.1). `--only arm` still
     passes (the figure lands on the belt and rides off).
128. **Robot arms that actually lift** (your note: never saw one, tested
     with Oopi). Two causes:
     - The arm only took **walking** figures; Oopi and the other platformer
       figures **hop**. Hoppers are lifted too now.
     - It only looked every few seconds for someone standing still right
       beside it, which a wandering figure hardly ever was. Now a figure
       sometimes (1 in 4 times it picks what to do, with a free arm and a
       belt within reach of home) **walks to a cell beside the arm and
       waits** there (up to 6 s); the arm lifts it at once.
     - New check `--only armwild`: Oopi a few cells off, nothing nudged;
       lifted after 7, 15 and 30 s in three runs. `--only arm` still passes.
129. **Fish, bath, space computer, landing boats** (your list, 2026-12-28;
     the whole list's plan and progress is in `PLAN-2026-12-28.md`).
     - The fish is **rare** (blue) instead of epic; drop tables rebalanced
       (`npm run balance-tables`).
     - The **bathtub** is sat in (🛁, a splash), the **space computer** is
       worked at (💻, keys and beeps every 2.4 s). New sounds `splash`,
       `compute`. Both added to `--only uses`.
     - A boat's crew only steps off onto a cell it stands on the ground of,
       fits in without touching anything, and can walk on from (3+ cells
       within reach). Built over while sailing in: it finds another shore.
       New check `--only boatprops` (a pond ringed with barrels but for a
       gap: the crew landed in the gap three times out of three).
130. **A shared quiz round** for the four new games
     (`src/games/shared/QuizRound.tsx`, `quiz.ts`, `quiz.css`): 10
     questions, typed (right the moment it's right; Enter gives up) or
     picked (click or 1–4). A miss shows the answer and how to get there
     until Enter/"Next" (not on a timer, so it can be read; the round's
     clock keeps running). Clear with 8 of 10. Score: right answers, then
     time left (like the element game), so best results rank by score.
     Typed answers compare loosely: spaces, decimal comma, leading zeros,
     upper/lower case, and the same number written another way (0.5 =
     1/2). Results list the misses with how. Each game: 5 levels, its own
     drop table (the element game's odds, its own families). Check:
     `npm run shots -- --only quiz` plays every level of every quiz game
     with one miss (`QUIZ_GAMES=binary` for one).
131. **Binary numbers** (Computing, `src/games/binary/logic.ts`): level 1
     numbers 2–15 both ways; 2 up to 63, plus "how many numbers can k bits
     hold" and "the largest"; 3 up to 255 and adding in binary; 4
     hexadecimal ↔ decimal and ↔ binary (nibbles); 5 everything up to 1023
     (hex to FFF). Every miss explains with powers of two. Times 150–240 s.
132. **Astronomy** (Science, `src/games/astronomy/`): mostly picked
     answers (4 choices), a few typed numbers. Level 1 the planets and our
     place (closest, biggest, red, rings, a year, a day); 2 planet order,
     years, the Moon's month, the asteroid belt, Pluto; 3 moons (Titan,
     Ganymede, Phobos…), odd planets (Uranus on its side, Venus backwards,
     Saturn would float), AU; 4 stars and constellations, with **star
     pictures** drawn from real positions (11 constellations, north up and
     east left as seen; `sky.ts`) and "which constellation is Vega in?";
     5 light, galaxies, eclipses, seasons, the Sun. Each level mixes in a
     few from the two before. Moon counts of the giants are left out (they
     keep changing). Facts and their "why" are in `games.astronomy.facts`.
133. **Logs and trig** (Maths, `advmath`, `src/games/advmath/logic.ts`):
     logs are typed (3/2 and 1.5 both count), exact values picked from 4
     (always with the sign-flipped value and the sin/cos swap among the
     wrong ones: the usual slips). Level 1 logs of whole powers (lg, log₂,
     log₃, log₅) and sin/cos/tan at 0–90°; 2 negative and root logs, ln,
     all angles in degrees; 3 the log rules, other bases (log₄ 8 = 3/2),
     radians; 4 solving 2ˣ = 32 / log₂ x = 5, radians all round, arcsin /
     arccos / arctan (principal values); 5 degrees ↔ radians, sin x = 5/13 →
     cos x, lg 20 from lg 2 ≈ 0.301 and lg 3 ≈ 0.477, all mixed. Every
     exact value is tested against Math.sin/cos/tan.
134. **Units and prefixes** (Science, `units`, `src/games/units/logic.ts`):
     conversions are typed (no unit needed; 3 000, 3000 and 3,000 all
     count), the rest picked. Level 1 km/m/cm/mm, kg/g, L/mL, whole numbers,
     bigger → smaller unit only, kilo/centi/milli; 2 decimals both ways,
     hours/minutes/seconds, more prefixes; 3 area (m² ↔ cm² …), volume (m³,
     dm³ = L, cm³ = mL), km/h ↔ m/s, "which is the most?"; 4 micro and nano,
     mg, ms, energy (kWh ↔ MJ) and power (kW, MW, GW); 5 everything. All
     conversions come from one table of units (`UNITS`), so the answers and
     the "1 km = 1 000 m, so multiply" lines are computed, and tested by
     converting back. Numbers show with thin-space groups (25 000). The
     usual slip is always among the choices: milli for kilo, the sign-flipped
     trig value and the sin/cos swap, the arcsin/arccos mix-up (`choice(…,
     keep)` in `quiz.ts`).
135. **Fighting** (your list, 2026-12-28; `src/hub/combat.ts` the rules,
     `creatures.ts` `combatStep` and on). Two sides: **dark** (purple
     wizard, skeleton, vampire, zombie, orc, pirate) and **light** (knight,
     blue wizard, hero, guard, archer); everyone else keeps out of it.
     - A fighter that sees a foe within 6 cells (and no further than 10
       from its own home) drops what it's doing (😠 / ⚔️), closes in and
       strikes when in reach. Up close: bare fists (7) until it has a
       weapon from a rack: sword 22, spear 18 (reaches a little further).
       Bare-handed with a rack near, it fetches a weapon first, and fighters
       go for weapons more often and keep them 4× as long.
     - **Archers** (health 45) always hold a bow and shoot arrows (12) from
       2.5–6.5 cells, backing off from anyone closer; **wizards** (55) cast
       spells (16, a glowing ball in their side's colour) from 1.8–4.5.
       Close fighters have 100. Arrows and spells fly past friends and stop
       at walls. Health comes back slowly after 6 s without a hit.
     - Hurt figures show a **health bar** (the frame in their side's
       colour). At no health: 💫, falls on its back, lies 2.2 s, is gone 3 s,
       then pops back in **where it was placed**, at full health (✨). A
       weapon it held goes back to a rack with room.
     - A **cannonball or ballista bolt knocks out any figure** (fighter or
       not) the same way, after its knock along (decision 101).
     - Not fought: figures asleep, in a boat, held by an arm, in a
       catapult. While a check calms figures (`devCalm`), nobody fights.
     - New sounds `zap`, `thud`, `poof`; the kit's bow and arrow models.
     - Check: `npm run shots -- --only battle` (blows and arrows land,
       spells fly, someone knocked out and back home, fighters armed, a
       villager left alone, a cannon knocks out a villager who comes back):
       OK 4 runs in a row. The uses check now also frees every seat at its
       start (a figure on the sofa made it fail now and then).
136. **Second list of the day** (`PLAN-2026-12-28b.md`, while you were away).
     - **Fighting can be switched off:** Settings, "Figures fight" ("Figurer
       slåss"), on by default (`settings.fighting`, added without a schema
       bump). Off: nobody picks a fight or hits back, and a cannonball or
       bolt only knocks a figure along, as before decision 135. Checked at
       the end of `--only battle`.
     - **Firefox in the harness:** `npx playwright install firefox` is done
       (Firefox 162), and `npm run shots -- --firefox [--only …]` runs any
       check in it, pictures in `shots/firefox/`.
     - **The conveyor check** still expected the old belt speed (0.6
       cells/s, before decision 127). It now measures 1 s at 1.8 cells/s.
     - **`--only brawl`:** both whole sides among villagers, boats, beds,
       seats, racks, an arm and the siege engines for 90 s; fails on anyone
       down for good, lost, fighting from a bed, seat, boat or arm, or
       frozen beside a foe. OK in Chrome and Firefox.
     - **Everything checked:** the whole suite in Chrome passes; in Firefox
       quiz, uses, boats, boat among props, battle (5 of 5), sight and brawl
       pass. Firefox drew the brawl at about 160 frames a second (Chrome's
       software drawing in the harness: 8, which says nothing about players).
       `--prod --only offline` passes.
     - **Check fixes:** battle's cannon part now frees every machine first
       and sends the worker by name (`devUse(item, who)`); it had now and
       then found the target villager at the cannon itself, and a shot
       sometimes missed in Firefox's slower frames (it fires again after
       15 s). Firefox's "Navigated away from page" errors, from checks
       leaving a page while it loads, aren't counted.
     - **Tidy-ups:** three older files formatted; the build's elements.json
       warning gone (the languages' glob leaves out `content/shared`).
       Seen flaky, not changed: `--only practice` "maths weak spots" failed
       once then passed (it depends on which tasks come up); the conveyor
       step-up check passed in all three runs today.
137. **Your notes from testing the fights, the ship and the stairs.**
     - **Fighters see, not sense** (`Collision.sees` in `physics.ts`): a
       foe is only spotted if a line from eyes to eyes, looked along every
       0.1 cell, passes no wall, block or prop at that height (figures, and
       props lower than the eyes, don't block). A foe it is already after
       is chased 4 s out of sight (round a corner), then given up. No blows
       or shots through a wall either: it goes round first.
     - **Fighters find their way** (`pathTo` in `movement.ts`, `closeIn`):
       a breadth-first search over the walking grid (at most 16 steps) to
       the nearest cell in reach that sees the foe, round walls, through
       gates, round water; then corners are cut wherever a straight walk is
       clear (nothing at knee height, no water). Close by (under 1.6 cells)
       with nothing between, straight at it. Several after one foe spread
       round it (each next one 50° further round) instead of queueing.
       Fighters look every 0.25 s; the search runs only at their 0.4–0.65 s
       look round, so it costs little.
     - **Ship's helm:** on both big ships the steerer now stands on the raised
       stern deck behind the wheel (the seat was mid-deck in front of it).
     - **Castle stairs** (Murtrapp) have `climb: false` like the walls: walked
       up from their low end (or down from the walkway), never jumped onto
       from beside. So from outside a wall there is no way up. Note: a stair
       placed in the line of the wall with its low end outside is still a
       way up from that side; place its foot inside.
     - Checks: `--only sight` (a wall: no fight; a gate on their line:
       they fight through it; water with one land crossing: the knight goes
       round by it, never into the water), `battle`, `brawl`, `boats`; unit
       tests for sight lines, paths and the stairs.

138. **A gentler knock-out** (your note: they lay down and floated). A
     knocked-out figure no longer falls over. It reels on its feet for
     0.7 s (a slow dizzy turn and a little wobble, 💫 or 😵 over its head),
     then fades away where it stands over 0.9 s, shrinking a quarter, and
     is gone 3.6 s before it pops back in at home with ✨, as before (5.2 s
     in all, unchanged). Figures share materials with others of their kind,
     so a fading one wears see-through copies of its own (made once, kept
     on the figure) and its own again once it's whole; it stops casting a
     shadow halfway. Every figure is now turned and sized about its feet,
     so neither the reel nor the pop-in can lift it off the ground.
     (`DOWN` in `combat.ts`, `fade` and `place` in `creatures.ts`.)
139. **Deck crew on the two big ships** (pirate ship, sailing ship). The
     first to board takes the helm as before. If anyone nearby is free,
     the ship then calls them over (🙋, each with a 70 % chance, up to the
     two free seats, within 8 cells) and waits up to 7 s. They sit on the
     main deck between the masts, facing each other across it, in the sit
     pose. It sets off as soon as everyone called is aboard, or at once if
     nobody was called. A figure that comes by while it waits can also
     join. Ashore, the helmsman steps off where the ship lands and those on
     deck onto free cells beside it. If the helmsman is taken away, one
     from the deck takes the wheel. Rowboats and the canoe still hold one.
     Check: `--only deckcrew`.
140. **Fighters use the cannon and the ballista.** A fighter within 2.5
     cells of a loaded cannon or ballista (nobody using it, not
     reloading) mans it if a foe is in its sights: 3–12 cells off, within
     the turn the engine can make (46° either way from how it was placed),
     nothing in the way, and nobody but foes near the line of fire. A siege
     shot knocks out anyone, so it holds fire when a friend or a villager
     is in the way. It says 🎯, steps behind it, the engine turns smoothly
     onto the foe (and keeps following it), and it fires. Not while a foe
     is right on top of it (under 2.5 cells): then it fights by hand.
     (`siegesNear`, `aimFor`, `aimAt` in `props.ts`; `manSiege` in
     `creatures.ts`.) Also fixed: a fighter hit from behind on its way to
     a catapult now drops the catapult and turns to fight (the brawl check
     caught one fighting "from a catapult").
     - Checks: `--only volley` (an orc mans a cannon and knocks out a
       knight off to one side while a villager is left alone, with
       pictures of the knock-out; a ballista with a villager on the line
       holds fire). `deckcrew`, `volley`, `boats`, `boatprops`, `battle`,
       `brawl`, `sight` pass in Chrome and Firefox (brawl at 124 frames a
       second in Firefox). `brawl` now counts "down for good" in game
       time: Chrome's software drawing ran at 4 frames a second today (8
       last time, with or without the fade), which slows the game itself.
       In the full unit run, `loot.test.ts` "every item can drop
       somewhere" timed out (5.03 s against 5 s) on the slow machine; it
       doesn't fail otherwise.

141. **School texts for six upper-secondary courses** (your list). 67 new
     topics in `content/nb/knowledge` and `content/en/knowledge` (the tests
     need every topic in both), each with three paragraphs and their
     keywords, written from the LK20 competence aims in force now:
     - **Naturfag Vg1 SF, NAT01-05** (new from 1 August 2026; NAT01-04 has
       expired): 14 topics, on waves, wireless communication, radiation,
       the Big Bang, bonds, carbon compounds, pollutants in food chains,
       nutrients, DNA and heredity, climate and species, biotechnology,
       hypotheses and models with risk assessment, health and judging
       sources, and programs that model.
     - **Matematikk 1T, MAT09-02** (new from 1 August 2026): 10, on
       expressions and identities, quadratics and the square rules,
       inequalities and systems, function types, rate of change and the
       derivative, polynomial division, trigonometry with the sine, cosine
       and area rules, proof, algorithms (bisection) and modelling.
     - **Matematikk R1, MAT03-02**: 8, on logarithms, logistic growth,
       limits and continuity, rules of differentiation and
       non-differentiable points, analysing functions, vectors and
       parametric lines, inverse functions and a project with real data.
     - **Fysikk 1, FYS01-02**: 12, on motion, Newton's laws, work and energy
       (energy quality, efficiency), momentum, numerical methods (Euler,
       terminal velocity), circuits, temperature and heat, thermal
       radiation, the Earth's radiation balance, atom models, fusion and
       the elements, and judging energy claims.
     - **Kjemi 1, KJE01-02**: 13, on naming, periodic trends, molecular
       shape and polarity, moles and reaction types, concentration and
       water and air quality, titration and gravimetry, spectroscopy,
       enthalpy, rate and equilibrium, solubility, acids and bases, green
       chemistry and laboratory safety.
     - **Biologi 1, BIO01-02**: 10, on classification, the cell membrane,
       cell division, homeostasis, structure and function, infections,
       vaccines, antibiotics and resistance, ecosystems and biodiversity,
       and land use and nature management.
     Every number and claim was checked while writing, with worked examples
     where they help (2^x = 50 gives 5.64; a 2000 W kettle on 230 V draws
     almost 9 A; melting 1 kg of ice takes 334 kJ). Three were corrected on
     review: elements heavier than iron also form in old giant stars, not
     mainly in supernovae; Geiger and Marsden ran the gold-foil experiment
     under Rutherford; hazard pictograms are black symbols in red-bordered
     diamonds. All are marked `reviewed: false`, as the older texts are.
     - **How they're written:** levels 3 (Naturfag SF, 1T) and 4 (the rest),
       subjects physics, chemistry, biology, maths and technology, plus a
       new `science` ("naturfag") for the two topics on method and sources.
       A new optional `course` field (`naturfag-sf`, `matematikk-1t`,
       `matematikk-r1`, `fysikk-1`, `kjemi-1`, `biologi-1`) names the
       course, and `source` names the curriculum code, so the texts can be
       filtered by course later. Formulas are written with keyboard
       characters only (x^2, *, /, [3, 4], |x|, "delta H", "grader" for °).
       é (Linné) and â (Le Châtelier) are typed with dead keys.
     - **Daily words:** 84 new in Norwegian and 99 in English (a word that
       is already a daily word elsewhere is not marked again). This makes
       the daily puzzle harder for young players; see question 35.
     - **Checks:** two new unit tests in `tests/typing.test.ts` (texts use
       only typable characters; no daily word twice in a language).
       `--only typingtexts` plays level 3 and 4 rounds in both languages
       through to the end at 100 %.

142. **New game: Fact gaps** (`cloze`, Science, 5 levels, your go-ahead),
     and two changes to the games already in.
     - **Fact gaps** (`src/games/cloze/`) takes a paragraph from the
       knowledge texts and cuts out one of its keywords, everywhere it stands
       in the text, so it can't be read off. Level 1: pick the word among 4,
       the wrong ones from other subjects. Level 2: the wrong ones come from
       the same subject. Level 3: type it, with the first letter and a stroke
       per letter shown. Level 4: only the strokes. Level 5: the keyword's
       explanation is shown, and you type the word (first letter shown).
       A miss shows the word and its explanation.
     - Wrong choices are other keywords, written like the answer (one word
       or several), never from the same topic and never already in the text,
       so two choices can't both fit.
     - **Which texts:** with "All texts", level 1 takes the general texts,
       level 2 adds Naturfag Vg1 and 1T, and levels 3–5 take every text. A
       course chosen on the game page (Naturfag Vg1, 1T, R1, Fysikk 1,
       Kjemi 1, Biologi 1, or the general texts) is used by every level. The
       choice is kept in the save (`games.cloze.course`).
     - **Typing gets the same picker** (`games.typing.course`, partly
       answering question 35). With a course chosen, levels 1–2 take their
       words from its texts and levels 3–4 type them. With "All texts",
       level 3 now takes only texts up to Vg1, so the hardest course texts
       come at level 4.
     - **Every quiz game leans toward your weak spots** (binary, astronomy,
       logs and trig, units, and the two new ones). Each answer is noted
       under its kind of question (`games.<id>.weak`; older answers fade by
       0.9 each time). A round is picked from three made rounds, with kinds
       weighted by 1 + 4 × their miss rate, at most 2 more of a kind than
       the level gives, and in the level's order. With nothing missed it is
       the round as made. The game page has a "Practise more" panel with
       the three kinds missed most and the last miss of each.
     - Drop table `cloze.json` (families nature, creatures, winter, basic,
       characters; the element game's odds). Colour brown.
143. **New game: Graph detective** (`graphs`, Maths, 5 levels, your
     go-ahead): read a function off its graph. The graph is drawn in SVG
     (`src/games/shared/GraphView.tsx`) with a grid, labelled axes, curves
     broken at asymptotes, and marked points. On wide screens the answers sit
     beside it.
     - Level 1, lines: slope, where the line crosses the y- and x-axes, the
       rule, and f(x).
     - Level 2, parabolas: zeros, smallest or largest value, symmetry line,
       the rule, and where f < 0.
     - Level 3, cubics (u³ − 3u and u³/4 − 3u, moved): top and bottom
       points, where f falls, "at which x is f′(x) < 0", and how many zeros.
       Cubics that touch the axis are left out.
     - Level 4: exponential functions (f(0), growth factor, horizontal
       asymptote, the rule) and hyperbolas k/(x − p) + q with |k| ≤ 3
       (both asymptotes, the rule).
     - Level 5: f′ from a dashed tangent, average rate of change between
       two marked points (with the secant drawn), which f′(x) belongs to a
       parabola, mixed with levels 3–4.
     - Every typed answer is read from grid points, so it's exact. Fractions
       and decimals both count (1/2 = 0.5). No answer comes twice in a
       round.
     - Drop table `graphs.json` (families city, spooky, fantasy, basic,
       characters). Colour vermilion.
     - Checks for both games: `tests/newquiz.test.ts` (every course in both
       languages, every level, 40 seeds of graphs; the word is never left in
       its text; curves lie inside their windows; the weak-spot leaning).
       `--only quiz` now plays both (all levels pass in Chrome and Firefox),
       and the screen list has their pages.
     - `tests/loot.test.ts` "every item can drop somewhere" now has a 20 s
       timeout. With two more tables it took 6 s against the 5 s default on
       this machine; it passes.
144. **The game is called Kubium** (your call, 2026-12-30; domain kubium.no).
     Same name in both languages: `app.name` in `en.json` and `nb.json`, the
     page title in `index.html`, and the heads of DESIGN.md and CREDITS.md.
     Unchanged on purpose: the `lg.*` save keys (changing them would wipe
     saves), the package name, and the "Written for Learning Games" `source`
     notes in the topic files (players never see them).
     Follow-up the same day: the Pages build now uses `BASE: /` for the custom
     domain kubium.no, and downloaded saves are named `kubium-save-<date>.json`
     / `kubium-corrupt-save.json`. The export's `app` tag stays
     "learning-games", so older exports still import.
145. **Phones and tablets** (your ask, 2026-12-30: "runs well and looks good
     on mobile"). A touch screen is one whose main pointer is a finger
     (`(hover: none) and (pointer: coarse)`, `src/ui/touch.ts`); a laptop
     with a touch screen keeps the desktop hints. `<html class="touch">`
     hides keyboard-only hints (`.kbd-only`, the `.key` badges on the menu
     and Play), and `t()` prefers a `touch.<key>` wording ("tap", not
     "click / press Enter") when the locale has one.
     - **The world HUD:** below 1180 px wide or 600 px high the bottom bar
       takes the space left of Play and its slots scroll sideways; on an
       upright phone the top keeps menu, world, boxes, clock icon and sound
       (collection, stats and settings are in the menu), the tools get a row
       of their own, and Play sits above the bar. Insets keep clear of a
       notch (`viewport-fit=cover`). The hover volume panel is off on touch
       (Volume is in Settings). A short screen shrinks the ground palette.
     - **Building by finger:** a tap places, a second finger turns it into
       a pinch or pan (nothing is placed), and holding on a piece picks that
       item up (a short buzz where the phone can). One finger turns the view.
     - **Number pad:** phone keyboards differ (iPhone's number pad has no
       minus; hex answers need A–F), so touch screens get an on-screen pad
       (`src/games/shared/Keypad.tsx`) in Mental maths and the quiz games'
       number answers; the field then opens no system keyboard. Its last key
       is "Show the answer". Text answers get a "Show the answer" button on
       touch (Element symbols too, instead of Enter).
     - **Layouts:** windows fill a phone, with thinner frames; the collection
       goes three to a row; the daily puzzle's tiles and keys shrink to fit
       (keys 31 px wide, like a phone's own); graphs give way so the answer
       fits; the box screen fits a phone on its side; form controls and
       settings rows are at least 44 px high. The page shrinks when the
       keyboard opens (`interactive-widget=resizes-content`), so an answer
       field stays in view.
     - **Check:** `npm run shots -- --only mobile` shoots every screen and
       game (home and a running round) on a phone upright (390×844), on its
       side and on a tablet (820×1180), fails on controls under 36 px, off
       the screen or a page that scrolls sideways, and builds by touch in
       Chrome (tap, pinch, long press). `MOBILE_PAGES=` picks screens.
       Pictures in `shots/mobile`.

## Questions for you

1. **Norwegian names of the 191 new items** and the family names "Vinter",
   "Verdensrommet", "Skummelt" were written by me: please review
   (`src/i18n/locales/nb.json`, or the picks file).
2. **Review the new items** in the picker (`npm run picker`, opens on
   "Needs review"; select, check, press A, save).
3. **Norwegian daily texts** (`daily.*` in `nb.json`) are mine. Also: should
   Norwegian daily words allow the inflected forms the knowledge base uses
   ("cellen", "atomer"), or should the topics mark a base form?
4. **Norwegian texts of the 11 new topics** (`content/nb/knowledge/`, files
   marked `reviewed: false`) are mine: please check wording and level. The
   English ones are also unreviewed (`reviewed: false`, as before).
5. **Norwegian ground texts** (`hub.ground.*`, `hub.errors.locked/used/
   waterUnder/landUnder/ground/water/land`, the "G: bakke" help) are mine.
6. **Norwegian clock texts** (`hub.clock.*`) are mine.
7. **Phrases in both languages** (`hub.chatter.*`) are mine: please check
   tone and that they suit young players, especially the Norwegian ones.
8. **Road badge text in Norwegian** ("Biler kan kjøre på denne") is mine.
   Paths and wooden platforms got no badge: cars can't drive on them. Want a
   similar sign on paths (walkers) or bridges?
9. **Sound button texts in Norwegian** ("Slå på lyd" / "Slå av lyd", and
   "M: lyd" in the help line) are mine.
10. **Box meter texts in Norwegian** (`games.typing.meter.*`: "Boks T3",
    "… poeng til for T4", "Den beste boksen!", "Hold nøyaktigheten på 90 %
    eller mer for å få en boks") are mine.
11. **Number target texts** (`games.target.rules.*`, `liveHint`) updated in
    both languages for one target in 30 s and the wrapping ")"; the
    Norwegian wording is mine.
12. **Box pile texts in Norwegian** (`boxes.*`: "Bokser", "Åpne {count}
    boks/bokser", "Ingen bokser venter…", "Ikke nå? Boksene venter på
    deg…", "Spill igjen", and "O: åpne bokser" in the help line) are mine.
13. **"Steinbue"** (the rock arch's Norwegian name) is mine.
14. **"Gresstrapp"** (the grass steps' Norwegian name) is mine.
15. **Badge texts in Norwegian** (`collection.moves.*`: "Kjører på veier",
    "Beveger seg i vann", "Flyr gjennom lufta", "Går på land") are mine.
16. **Norwegian names of the 69 new items** (the 7th column of
    `scripts/picker/picks/2026-12-23b.mjs`) are mine. The least sure:
    - "Klokran" (claw machine);
    - "Lekeautomat" (capsule toy machine);
    - "Blink" (archery target);
    - "Trakt" (hopper);
    - "Ved" (firewood);
    - "Kjempemuffins" (giant cupcake);
    - "Gamer" (kept as is).
17. **"Hjem"** as the name of the new "Home" family is mine.
18. **The picker's "Needs review" list is now 251 items** (from rounds 1
    and 2, less the ones removed in 69). Approve, rename or retire them with
    `npm run picker`.
19. **Bag search texts in Norwegian** (`hub.search.*`: "Søk…", "Søk i
    sekken", "Ingenting i sekken heter «…»", and "/: søk" in the help line)
    are mine.
20. **"Lydstyrke"** for the Volume slider is mine (decisions 78–79). And
    tell me if the world is now too quiet, or which sounds still grate
    (`shots/sounds/`).
21. **Animation setting texts in Norwegian** are mine:
    - "Animasjoner", with "Følg datamaskinen", "På" and "Av";
    - the help line, "I menyer og vinduer, og når bokser åpnes. Av er
      roligere."

    The English is "Animations" with "Follow my computer", "On" and "Off".
22. **Practice and tip texts in Norwegian** are mine (`nb.json`):
    - "Øv på dette", "Øv mer på", and "Tips:" before a hint;
    - the ready-screen tips (`games.*.tips`), 14 in all;
    - the element origins ("Fe kommer fra latin «ferrum».") and the language
      names "latin", "gresk" and "tysk";
    - the fingers ("venstre langfinger"…) and "Skriv den med {finger}.";
    - the names of the 20 maths skills ("Gangetabellen", "Tosifret ganger
      ensifret"…);
    - the advice lines ("Senk farten litt…", "Nær er en god start…").

    Have a look at `shots/practice-*.png` to see them in place.
23. **Norwegian names in decision 83** follow your notes: "Benk" for the
    park bench, "Plankegjerde" for the palisade, "Snøtrapp" for the snow
    steps. The emoji the figures say at machines (🕹️, 🥤, 🎁) are mine.
24. **Three items were removed** (decision 83): `winter.bench`,
    `nature.fence_planks` and `city.banner_tower`. Their model files are
    deleted in the working tree. Saves keep them as the replacement items.
25. **Castle names in Norwegian** (decision 87) are mine: "Murhjørne",
    "Murtrapp", "Tårnmur", "Høyt tårntak", "Rundt tårntak", "Borgport" and
    "Veggfakkel".
26. **Norwegian conversation texts** (decision 104) are mine:
    `hub.chatter.time`, `.pairs`, `.pet`, `.carry` and `.bye` in `nb.json`.
    For example "Opp og hopp!", "Natten er vår!", "Hvem er en flink 🐶?",
    "Det skal i stativet!". Also tell me if you want more pairs, or other
    animals that should react to each other.

27. **Griblo** is from your game Griblo's Greed: tell me if he should look
    different (no glasses, another robe colour, a staff), and whether the
    names "Griblo's code" / "Griblos kode" and the spell name "zap" work.
28. **Norwegian texts for the two new games** are mine: "Magiske
    kvadrater", "Griblos kode", "Goblintrollmannen Griblo", "Så lenge
    ledig", "Trylleformelen «zap»", "Bruk zap", the error messages
    (`games.griblo.py.*`) and the rest under `games.magic` and
    `games.griblo` in `nb.json`. The Python keywords stay English.
29. **Daily goals** don't include the new games yet (decision 113): adding
    them changes the goals of every coming day. Say if you want them in.
30. **Norwegian texts for the Griblo buttons** (decision 121) are mine:
    "Steg", "Stopp", "Angre", "Tøm", "Griblo er på vei …", "Vanlig fart /
    Fort", and the key list ("gå", "gjenta", "antall ganger", "så lenge",
    "bruk formelen", "formel / program", "ut av løkka", "fjern", "angre",
    "kjør", "ett steg", "rykk inn") under `games.griblo` in `nb.json`.
31. **Norwegian tab names** (decision 125) are mine: "Bakke", "Vegger og
    gjerder", "Borg", "Bygninger", "Møbler", "Spill og moro", "Ting",
    "Natur", "Figurer", "Dyr", "Kjøretøy" (`menuTabs` in `nb.json`).
32. **Norwegian texts for the four new games** (decisions 130–134) are
    mine: `quiz`, `games.binary`, `games.astronomy` (planet names Merkur,
    Venus, Jorda, Mars, Jupiter, Saturn, Uranus, Neptun; constellations
    Store bjørn, Lille bjørn, Kassiopeia, Sydkorset, Svanen, Løven,
    Skorpionen, Lyren, Tyren, Store hund; «Karlsvogna», «Nordstjerna»),
    `games.advmath` ("Logaritmer og trigonometri") and `games.units`
    ("Enheter og prefikser"; prefixes written hekto, desi, mikro).
33. **Fighting balance** (decision 135): health 100 / 45 / 55, damage fist
    7, sword 22, spear 18, arrow 12, spell 16, sight 6 cells. Say if fights
    are too long, too short, or too common; and whether you'd like a way
    to switch fighting off in a world.
34. **Siege engines in fights** (decision 140): one shot knocks out a foe
    from up to 12 cells, as a siege shot always has. Say if that's too
    strong (for example a longer reload in a fight, or only hurting).
35. **The new school texts** (decision 141) are now 201 of the 255
    paragraphs the typing game's levels 3 and 4 pick from, and 84 of the
    141 Norwegian daily words. Do you want typing to let the player pick a
    course (or keep upper-secondary texts to level 4), and should the daily
    puzzle keep these words, or only the easier ones? The Norwegian texts
    are mine and unreviewed; a teacher's read of them would be worth it.
36. **Norwegian texts for the two new games** are mine: "Faktahull",
    "Grafdetektiv", the prompts and explanations (`games.cloze.*`,
    `games.graphs.*`), the course names ("Naturfag Vg1", "Allmenne
    tekster") and "Øv mer på" for the quiz games. Is typing's level 3
    (now only texts up to Vg1 with "All texts") the split you want?

37. **Norwegian touch texts** (decision 145) are mine: the `touch.*` block
    in `nb.json` ("Trykk: plasser", "Hold på en brikke", "Vis svaret",
    "Trykk på teksten hvis tastaturet ikke vises" …). Also: the typing game
    on a phone uses the phone's own keyboard, so its finger tips and the
    "Your keys" map mean little there; hide them on touch, or keep them?
