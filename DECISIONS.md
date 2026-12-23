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
20. **A volume of its own for world sounds?** M, or the setting, turns all
    sound on or off. A slider for just the world's sounds would add a
    setting and Norwegian texts; say if you want it (BACKLOG "Sound: next
    steps"). Have a listen to the sounds in `shots/sounds/` too: tell me any
    that grate.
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
