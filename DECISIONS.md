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

