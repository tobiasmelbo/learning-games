# Kubium: Design Document

Status: draft v0.5 (2026-12-14). This is the source of truth for what to build.
The game is called Kubium (from "kube" and "-ium", like an element); domain kubium.no.

> **For Claude Code:** read this whole document before writing code. Build one
> milestone at a time ([§15](#15-build-order-and-milestones)), keep every
> milestone shippable, and don't build ahead. Items marked **[OPEN]** are
> proposals that are not decided yet. Build them as written unless told
> otherwise, keep the data formats intact, and leave a `TODO(design):` comment
> so they're easy to change.

---

## 0. Open questions

Most design questions are answered. These remain; each is marked **[OPEN]**
where it appears. Build the proposal as written until answered.

1. **First-clear bonus.** Proposed: an extra box from the same tier. Should it
   be boosted (e.g. guaranteed uncommon or better)? ([§8.1](#81-shared-game-rules))
2. **Norwegian element names and spelling variants**, checked against a
   reliable Norwegian source. ([§8.3](#83-game-2-element-symbols))
3. **Knowledge base format and subjects.** The person and Claude will work on
   the content together; the format in [§12.3](#123-knowledge-base) is a
   starting point.
4. **Smaller details** marked [OPEN] in place: starter kit, base plate style,
   removing supporting pieces, hoppers climbing, game accent colours,
   thumbnail method, daily-only items.
5. **Number target game.** Final name, and the flawless rule for submit
   difficulties. ([§8.5](#85-game-4-number-target))

All odds, thresholds and timings are agreed **starting values** to tune by
playtesting.

### Answered (2026-12-13)

- Families are a loose guideline for which game rewards which objects.
- Clears: maths all 10 in time, elements 10 of 12 in time, typing 90%
  accuracy. Failed rounds give nothing.
- Stack: TypeScript, Vite, Preact, Three.js, GitHub Pages.
- Odds, pity and bonuses as proposed.
- World 32×32×12, easy to change later; up to 5 worlds, shared inventory.
- Daily puzzle is Wordle-style with varying word lengths from the knowledge
  base, plus daily goals. Solving it gives a daily crate with a real chance
  of rare loot. Guesses don't have to be real words.
- Building only. Creatures wander; some fly, some hop; they collide with
  blocks and the world edge and walk up slopes.
- Elements: typed answers only, no multiple choice.
- Typing uses the menu language.
- No placement test. Each difficulty unlocks by clearing the previous one,
  and the first clear of a difficulty gives a bonus drop.
- Both copy-paste code and file export for moving devices.

---

## 1. Vision

A website where you play short learning games and, by playing them, collect
blocks, buildings, characters and creatures to build your own 3D worlds.

- **The games teach.** Each game trains a real skill: mental maths, the
  chemical element symbols, typing, and reaching a target number with
  arithmetic (and, at the top level, algebra). More games come later.
- **The hub motivates.** The hub is a 3D block builder. Every cleared game
  run drops one random item from a visible drop table. Better play and harder
  levels give better odds at rarer items.
- **Short rounds.** A round lasts 30 seconds to 1 minute. It should feel like
  "one more go".
- **Honest.** No money, no hidden odds, no punishing timers.

### Audience and use

Upper secondary school and college students, maybe middle school, and adults
who like this kind of thing. A typical use: a student finishes their work in
class and gets to play as a reward. Students will mostly play on **school
PCs with mouse and keyboard**. Players who already know a subject must be
able to reach their level fast.

### Principles

1. **Learning first.** Loot only comes from a genuine clear. You can't farm
   by failing fast or mashing.
2. **Transparent loot.** Every drop table and its odds are visible. Nothing
   can be bought.
3. **Static and private.** No backend, no accounts, no tracking. Progress
   lives in the browser and can be exported.
4. **International from day one.** English is the base language and every
   user-facing string goes through the i18n layer. Norwegian (Bokmål) is the
   first translation.
5. **Runs on a weak school PC.** See the performance budget
   ([§10.7](#107-rendering-and-performance-budget)).

### Non-goals (for now)

- Accounts, servers, leaderboards, teacher views. (Room is left for a backend,
  see [§13](#13-future-backend-hook).)
- A player avatar.
- Phone support. Desktop first; tablet and phone later.
- Any form of purchase or currency.

---

## 2. Decisions summary

| Area | Decision |
|---|---|
| Hosting | Static site, no backend. |
| Persistence | `localStorage` behind one storage module, one versioned save object. Export/import as a file. |
| Language | English base, i18n layer, Norwegian Bokmål first. Per-language content packs. |
| Hub | 3D block builder in Three.js with Kenney CC0 low-poly assets. Fixed-size grid with stacking. Blocks, slopes, walls and multi-cell pieces (2×2, 4×4). |
| Worlds | A player can have several worlds. |
| Economy | No currency. Each clear drops one item. Basic blocks may drop in stacks. |
| Loot | Visible drop tables per game and tier. Higher tiers add rarer items but can still drop basics. Bad luck protection. Performance bonuses. Duplicates are just more to build with. |
| Inventory | Grouped by category, with counts. Placing uses one; removing returns it. |
| Collection | A page with every block, character and creature, locked ones as silhouettes, and every way to get each one. |
| Stats | Per game: times played, clears, and boxes earned per tier. |
| Characters | No avatar. Characters, creatures and vehicles are collectible and placeable. Animals walk, hop, fly or swim; cars drive on roads; boats sail on water and rivers. |
| Rounds | 30 s to 1 min. One item per successful round. |
| Unlocking | No placement test. A difficulty unlocks by clearing the one before; the first clear of each difficulty gives a bonus drop. |
| Maths | 5 difficulties. A task and a number input. Includes powers. Finish the set before the timer runs out. |
| Elements | 5 difficulties. Symbol → typed name only. Common elements first; the top level samples all 118. |
| Number target | 4 difficulties. Reach a target from a set of numbers with + − × ÷. D1–D2 show the running value; D3–D4 submit, and a wrong answer loses the round. D4 builds polynomials from expressions. |
| Typing | 30 s test in the menu language, 4 difficulties (short words → all words → paragraphs → full passage race). Loot tier = WPM × difficulty multiplier. |
| Daily | A Wordle-style daily word puzzle using knowledge base keywords, plus 2–3 daily goals. |
| Knowledge base | One shared base of topic texts, explanations and keywords (school subjects and science). It feeds the typing texts and the daily puzzle words, and later other games. |
| Visual style | Clean, flat, rounded rectangles, matching Kenney's simple look. |

---

## 3. Tech stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | |
| Build/dev | Vite | Static output in `dist/`. |
| 3D | Three.js | Pin the version at install. `GLTFLoader`, `InstancedMesh`. |
| UI | Preact + `@preact/preset-vite` | Small and React-compatible. |
| State | Small typed store around the save object | Zustand works with Preact; a hand-written store is fine too. |
| Validation | Zod | Validates saves on load and import, and data files in tests. |
| Tests | Vitest for logic; Playwright for a few smoke tests | Loot, generators, scoring, grid rules and migrations need unit tests. |
| Lint/format | ESLint + Prettier | |
| Deploy | GitHub Pages via GitHub Actions | A custom domain comes later. Keep Vite `base` configurable. |
| Routing | Hash routes (`#/worlds`, `#/play/maths`) | Works on any static host. |

Rules:

- No runtime calls to third-party servers. Self-host fonts and all assets.
  This keeps the site free of GDPR issues.
- No analytics.
- The product name lives in one place (`app.name` in the i18n files) so
  renaming is one change.

---

## 4. Folder structure

```
learning-games/
├─ DESIGN.md
├─ README.md
├─ CREDITS.md                       # source + licence of every asset/content file
├─ index.html
├─ vite.config.ts
├─ public/
│  └─ assets/
│     ├─ models/<kit>/...glb        # Kenney models, only the ones we use
│     ├─ ui/...                     # Kenney UI pack pieces, icons
│     ├─ audio/...
│     └─ fonts/...
├─ content/                         # learning content
│  ├─ shared/
│  │  └─ elements.json              # number, symbol, level (1-5)
│  ├─ en/
│  │  ├─ elements.json              # element names
│  │  └─ knowledge/<topic>.json     # knowledge base: paragraphs + keywords
│  └─ nb/
│     ├─ elements.json
│     └─ knowledge/<topic>.json
├─ data/                            # game design data, language-independent
│  ├─ items.json                    # item catalog
│  ├─ kits.json                     # per-Kenney-kit scale/offset
│  ├─ families.json
│  └─ drop-tables/{maths,elements,typing,target}.json
├─ scripts/
│  └─ build-content.ts              # validates the knowledge base, derives word pools
│                                   # and the daily word list
├─ src/
│  ├─ main.tsx
│  ├─ app/                          # shell, router, screens
│  ├─ ui/                           # shared components + design tokens
│  ├─ i18n/
│  │  ├─ index.ts                   # t(), locale switching, Intl helpers
│  │  └─ locales/{en,nb}.json
│  ├─ storage/
│  │  ├─ save.ts                    # the ONLY code that touches localStorage
│  │  ├─ schema.ts                  # Zod schema + TS types
│  │  ├─ migrations.ts
│  │  └─ transfer.ts                # export/import
│  ├─ catalog/                      # loads/validates items, families, tables
│  ├─ loot/
│  │  ├─ rng.ts                     # seedable RNG
│  │  ├─ roll.ts                    # drop roll, pity, bonuses
│  │  ├─ odds.ts                    # displayed odds (same code path as roll)
│  │  └─ sources.ts                 # reverse lookup: item -> where it drops
│  ├─ games/
│  │  ├─ shared/                    # round lifecycle, timer, results
│  │  ├─ maths/
│  │  ├─ elements/
│  │  ├─ typing/
│  │  └─ target/                  # generators, solver (Web Worker), poly.ts
│  └─ hub/
│     ├─ scene.ts                   # renderer, camera, lights
│     ├─ world.ts                   # world data model + placement rules (pure, tested)
│     ├─ models.ts                  # GLB loading/caching, instancing
│     ├─ build-tools.ts             # pick, ghost preview, place, rotate, remove
│     └─ creatures.ts               # wandering behaviour
└─ tests/
   └─ e2e/
```

Everything a designer might tweak (items, odds, texts, difficulty settings)
lives in JSON under `data/` and `content/`, not in code.

---

## 5. Screens and flow

```
First launch ─► Welcome (pick language) ─► create first world ─► Hub
Hub ─► Play ─► Game home ─► pick unlocked difficulty ─► Round ─► Results
                                                    ─► Box opening (+ first-clear bonus box) ─► back
Hub ─► Inventory (drawer while building)
Menu ─► Worlds · Collection · Stats · Settings · About
```

| Route | Screen |
|---|---|
| `#/` | Last opened world, or welcome on first launch |
| `#/worlds` | List of worlds: create, rename, delete, open |
| `#/world/:id` | 3D builder + toolbar + inventory drawer |
| `#/play` | Game picker |
| `#/play/:game` | Game home: difficulty picker, personal bests, drop table odds |
| `#/play/:game/run` | Active round |
| `#/collection` | Collection page |
| `#/stats` | Stats page |
| `#/settings` | Language, sound, graphics, export/import, reset |
| `#/about` | About and credits ([§16](#16-credits-and-licences)) |

Keyboard shortcuts matter on PC: `Enter` to start/replay a round, `Esc` to
leave, build hotkeys in the hub.

**Starter kit:** a new save gets a handful of common blocks so the first
world isn't empty. **[OPEN]** exact contents.

---

## 6. Items, families and categories

### 6.1 Concepts

- **Item:** anything that goes in the inventory and can be placed.
- **Category:** how the inventory and collection group items:
  `block`, `slope`, `wall`, `floor`, `building`, `nature`, `prop`,
  `character`, `creature`, `vehicle`.
- **Shape:** how an item sits in the grid ([§10.2](#102-piece-shapes)).
- **Movement:** how a character, creature or vehicle moves on its own:
  `walk`, `hop`, `fly`, `drive`, `sail`, `swim` ([§10.5](#105-creatures-characters-and-vehicles)).
  Items without it stay put.
- **Terrain:** what a ground piece is for movers: `road`, `path`, `water`,
  `river`. Cars drive on roads, boats sail on water and rivers, walkers keep
  to dry ground ([§10.2](#102-piece-shapes)). Pieces without it are plain
  ground.
- **Family:** the theme an item belongs to; families tie items to games.
- **Rarity:** `common`, `uncommon`, `rare`, `epic`, `legendary`.

### 6.2 Families

Families are a **loose guideline** for which game rewards which objects, not
a strict rule: maths and typing lean modern/tech, elements leans
nature/fantasy/biology. Any table can `include` items from other families.

| Family | Fed by | Kenney source (verify on kenney.nl) | Example items |
|---|---|---|---|
| `basic` | all games | Nature Kit, Platformer Kit blocks | grass block, dirt, stone, slopes, sand, water |
| `city` | maths, target | City Kit (Roads, Suburban, Commercial) | road, house, shop, skyscraper |
| `tech` | typing, target | City Kit Industrial, Car Kit, Space Kit | factory, car, antenna, rocket |
| `nature` | elements | Nature Kit | trees, rocks, flowers, crystals |
| `fantasy` | elements | Castle Kit, Fantasy Town Kit | tower, castle wall, wizard hut |
| `creatures` | elements | Kenney animal/creature packs | cat, sheep, fish, dragon-like |
| `characters` | maths, typing | Kenney character packs | townsfolk, workers, astronaut |
| `winter` | maths | Holiday Kit | snowman, log cabin walls, reindeer, Christmas tree |
| `space` | typing, target | Space Kit | astronaut, rocket pieces, space craft, moon roads |
| `spooky` | elements | Graveyard Kit | ghost, skeleton, gravestones, crypt, iron fence |

All families also feed the daily crate. Pirate Kit items (ships, cannon,
treasure chest) belong to `fantasy`.

An item can drop from more than one place: a table lists families **and**
can `include` single items from other families. The collection page shows
every source ([§9.2](#92-collection-page)).

The asset research recommends the 2024–25 Kenney 3D remakes for one shared
look, with the Island and City kits as the best-covered sets
([research report](https://claude.ai/artifact/DCTWaHRVeKSB6EVt7Z4wmY)).
Different Kenney kits use different unit sizes, so `data/kits.json` stores a
scale per kit to fit the grid (`{ "version": 1, "kits": { "car": { "scale": 0.5 } } }`;
a missing kit means scale 1, i.e. one model unit is one cell).

**Placing a model in its footprint:** scale it by its kit's scale, centre
its bounding box on the footprint (x and z) and put its lowest point on the
floor of the bottom cell. Some Kenney models are not centred on their origin,
so this avoids per-model offsets. The footprint (`size`), not the model's
shape, is what collides ([§10.2](#102-piece-shapes)); a model may stick out
of it a little. The asset picker shows both in a 3D preview and can fit the
footprint to the model.

### 6.3 Item catalog format (`data/items.json`)

```json
{
  "version": 1,
  "items": [
    {
      "id": "basic.grass_block",
      "family": "basic",
      "category": "block",
      "shape": "block",
      "size": [1, 1, 1],
      "rarity": "common",
      "model": "models/platformer/block-grass.glb",
      "kit": "platformer",
      "stack": [3, 6]
    },
    {
      "id": "basic.grass_slope",
      "family": "basic",
      "category": "slope",
      "shape": "slope",
      "size": [1, 1, 1],
      "rarity": "common",
      "model": "models/platformer/block-grass-slope.glb",
      "kit": "platformer",
      "stack": [2, 4]
    },
    {
      "id": "fantasy.castle_wall",
      "family": "fantasy",
      "category": "wall",
      "shape": "wall",
      "size": [1, 2, 1],
      "rarity": "uncommon",
      "model": "models/castle/wall.glb",
      "kit": "castle",
      "stack": [1, 2]
    },
    {
      "id": "city.skyscraper",
      "family": "city",
      "category": "building",
      "shape": "prop",
      "size": [2, 4, 2],
      "rarity": "epic",
      "model": "models/city-commercial/skyscraper-a.glb",
      "kit": "city",
      "stack": [1, 1]
    },
    {
      "id": "creatures.sheep",
      "family": "creatures",
      "category": "creature",
      "shape": "creature",
      "size": [1, 1, 1],
      "rarity": "rare",
      "model": "models/animals/sheep.glb",
      "kit": "animals",
      "stack": [1, 1],
      "movement": "walk"
    },
    {
      "id": "nature.ground_river_straight",
      "family": "nature",
      "category": "floor",
      "shape": "floor",
      "size": [1, 1, 1],
      "rarity": "uncommon",
      "model": "models/nature/ground_riverStraight.glb",
      "kit": "nature",
      "stack": [2, 4],
      "terrain": "river"
    },
    {
      "id": "tech.taxi",
      "family": "tech",
      "category": "vehicle",
      "shape": "vehicle",
      "size": [1, 1, 1],
      "rarity": "rare",
      "model": "models/car/taxi.glb",
      "kit": "car",
      "stack": [1, 1],
      "movement": "drive"
    }
  ]
}
```

- `id` is `<family>.<snake_case_name>` and never changes once shipped (saves
  refer to it). To retire an item, set `"retired": true`.
- `size` is `[width, height, depth]` in cells/levels at rotation 0.
- `stack` is `[min, max]` copies per drop. Basic blocks drop in stacks so
  players can actually build terrain.
- `movement` (optional) is set on characters, creatures and vehicles that
  move; `terrain` (optional) on ground pieces that are road, path, water or
  river.
- `uphill` (slopes only, optional): `"n"`, `"e"`, `"s"` or `"w"`, the
  direction the model rises **as authored** (at `rot` 0). Kenney kits differ
  (platformer slopes rise north, nature-kit slopes south), so it is stored per
  model. The asset picker measures it from the model's triangles and shows a
  top view to confirm. A slope without `uphill` (e.g. a corner piece) is not
  walkable ([§10.2](#102-piece-shapes)).
- `through` (passages only): `"ns"`, `"ew"` or `"both"`, the direction of
  the opening at `rot` 0. `clearance` (passages, and walls with a doorway):
  how many levels at the bottom are open. The picker measures both
  ([§10.2](#102-piece-shapes)).
- The catalog is edited with the local asset picker (`npm run picker`, see
  README), which also copies the chosen GLBs into `public/models/<kit>/`.
- Display names come from i18n: `items.<id>.name`.
- A test checks that every `model` file exists, every item has an English
  name, and every family is reachable from at least one drop table.

---

## 7. Loot system

### 7.1 Roll algorithm

A drop tier gives **weights per rarity**. Its **pool** is every item from
the table's families plus its `include` list. A roll:

1. Apply performance bonuses to the rarity weights ([§7.3](#73-performance-bonus)).
2. Apply bad luck protection ([§7.4](#74-bad-luck-protection)).
3. Pick a rarity by weight. Skip rarities with an empty pool.
4. Pick an item uniformly from that rarity's pool. (Duplicates are fine;
   no bias toward unowned items.)
5. Roll the stack size from the item's `stack` range.
6. Add to inventory, mark discovered, update stats and pity, save.

Displayed odds per item = rarity chance ÷ pool size. `loot/odds.ts` uses the
same code as `roll.ts`, so the UI can never disagree with the real odds.

### 7.2 Drop table format (`data/drop-tables/maths.json`)

```json
{
  "game": "maths",
  "families": ["basic", "city", "characters"],
  "include": [],
  "pity": { "rarity": "rare", "after": 10 },
  "tiers": [
    { "id": "maths.d1", "weights": { "common": 100 } },
    { "id": "maths.d2", "weights": { "common": 80, "uncommon": 20 } },
    { "id": "maths.d3", "weights": { "common": 60, "uncommon": 30, "rare": 10 } },
    { "id": "maths.d4", "weights": { "common": 45, "uncommon": 32, "rare": 18, "epic": 5 } },
    { "id": "maths.d5", "weights": { "common": 35, "uncommon": 33, "rare": 20, "epic": 10, "legendary": 2 } }
  ]
}
```

Typing has the same five tiers, but which one you get depends on your
result, not on a pick ([§8.4](#84-game-3-typing)):

```json
{
  "game": "typing",
  "families": ["basic", "tech", "characters"],
  "include": [],
  "pity": { "rarity": "rare", "after": 10 },
  "tiers": [
    { "id": "typing.t1", "minScore": 0,  "weights": { "common": 100 } },
    { "id": "typing.t2", "minScore": 25, "weights": { "common": 80, "uncommon": 20 } },
    { "id": "typing.t3", "minScore": 40, "weights": { "common": 60, "uncommon": 30, "rare": 10 } },
    { "id": "typing.t4", "minScore": 60, "weights": { "common": 45, "uncommon": 32, "rare": 18, "epic": 5 } },
    { "id": "typing.t5", "minScore": 90, "weights": { "common": 35, "uncommon": 33, "rare": 20, "epic": 10, "legendary": 2 } }
  ]
}
```

All numbers are agreed starting values, to tune by playtesting. **Rule:**
within a tier, a rarer item never drops more often than a more common one
(per item, after dividing by the pool size). `npm run balance-tables` caps
the weights to keep this after catalog changes; `tests/balance.test.ts`
checks it. The live weights are in `data/drop-tables/`.

### 7.3 Performance bonus

Multiplies the weight of every rarity above `common`:

| Bonus | Condition | Multiplier |
|---|---|---|
| Personal best | Beat your best for this game and difficulty | ×1.5 |
| Flawless | No mistakes in the round | ×1.25 |

Bonuses stack (max ×1.875). The results screen shows active bonuses and the
final odds before the box opens.

### 7.4 Bad luck protection

- Each tier counts clears since its last drop of `pity.rarity` or better.
- On the `after`-th clear without one, that drop is guaranteed to be at least
  that rarity (roll only among rarities `>= pity.rarity`, using the tier's
  weights).
- Only for tiers that can roll that rarity.
- The UI shows it: "Guaranteed rare within 4 clears".

### 7.5 Seeded RNG

`loot/rng.ts` is a small seedable PRNG (e.g. mulberry32). Production seeds
from `crypto.getRandomValues`; tests use a fixed seed. Include a statistical
test: 100k rolls, observed rates within tolerance of displayed odds.

### 7.6 Box opening

The reward moment. A short (1–2 s, skippable with any key) animation: a box
in the tier's colour shakes and opens, a glow in the item's rarity colour,
the item model spins on a turntable, "NEW!" if it's the first one, with a
sound. Then "Play again" (`Enter`) or "Go build". Rarity colours: common
grey, uncommon green, rare blue, epic purple, legendary gold. Respect the
Animations setting ([§14](#14-visual-style)).

The box drops in and lands with a squash, then shakes harder and harder. As
it opens, a white flash goes off and the lid flies away. Rays in the rarity's
colour turn slowly behind the find, and confetti bursts out: none for a
common item, 6 to 28 from uncommon up to legendary. The tags and the name
rise in just after.

**The box pile.** Earned boxes are kept in the save (`boxes`), unopened,
oldest first. What's inside is rolled when the box is earned, so odds,
bonuses and pity work as above; the item only reaches the inventory (and
counts as discovered) when the box is opened (`src/loot/boxes.ts`). The
results screen offers "Open" or "Play again" (keeping the boxes). Boxes not
opened wait behind a gold gift button in the hub's top bar, with their count
(`O`), which opens them one by one (`#/boxes`). Closing the window early
keeps the rest. A click anywhere opens a shaking box, and clicking "Next"
within 1.5 s of a reveal opens the next box at once, with no shake, so a
pile goes quickly.

### 7.7 Honesty rules

- Odds for every tier are one click away, before and after playing.
- No purchases, no currency, no limited-time items.
- Daily goals and the daily puzzle ([§8.6](#86-daily-puzzle-and-goals)) reward
  showing up, but nothing is lost by missing a day.

---

## 8. Games

### 8.1 Shared game rules

**Round lifecycle** (shared shell in `games/shared/`):
`ready (press Enter) → 3 s countdown → round → results → (if cleared) box opening`.

Rounds last 30 s to 1 min. Two kinds:

- **Set rounds** (maths, elements, number target): a fixed set of tasks and a time limit.
  Finish quickly and the round ends early. Run out of time and the round is
  lost.
- **Timed rounds** (typing): always 30 s; the result decides the reward.

**Clear rule.** Only a clear drops a box. Lost or abandoned rounds give
nothing, but they still count as "played" in stats.

**Round result** (every game produces this; loot and stats consume it):

```ts
interface RoundResult {
  game: "maths" | "elements" | "typing" | "target";
  difficulty: number;        // 1-5 for maths/elements, 1-4 for typing/target
  tierId: string;            // drop tier, e.g. "maths.d3" or "typing.t4"
  cleared: boolean;
  accuracy: number;          // 0..1
  score: number;             // game-specific, higher is better
  durationMs: number;
  flawless: boolean;
  personalBest: boolean;
}
```

**Unlocking.** There is no placement test. Difficulty 1 is open; difficulty
*n+1* unlocks after the first clear of *n*. This applies to every game
(the 4 difficulties of typing and number target too). Rounds are short, so a strong player reaches
the top in a few minutes.

**First-clear bonus.** The first clear of each difficulty gives a **bonus
box** on top of the normal one, rolled from the same tier and shown with a
"First clear!" banner. **[OPEN]** whether the bonus box is boosted. Tracked
in `GameProgress.firstClears`.

**Mastery bias.** Each game tracks what the player gets wrong and mixes more
of it into later rounds. This is the learning layer under the game layer.

### 8.2 Game 1: Mental maths

A task is shown (e.g. `7 × 8`, `2⁵`, `25% of 80`) with a number input below.
The input is focused automatically. **When the typed answer is correct, the
next task appears immediately** (no Enter). If the typed answer has as many
digits as the right answer and is wrong, the input flashes red and clears;
that counts as a mistake, and the player tries again.

- **Round:** 10 tasks.
- **Clear:** all 10 answered before the time limit.
- **Score:** time taken (lower is better; stored as `bestTimeMs`).
- **Flawless:** no mistakes.
- Answers are always integers (negative allowed from D4). Input accepts
  digits and a leading minus only.

| Difficulty | Tasks | Time limit |
|---|---|---|
| D1 | + and − within 20, no negative results; the 2, 5 and 10 tables | 50 s |
| D2 | + and − within 100; all × tables 2–10 (hard facts like 7 × 8 too); squares 1–10 | 60 s |
| D3 | + and − with 3-digit numbers; the hard facts 6–9 × 6–9 and the 11 and 12 tables; exact ÷ to 12; squares 11–15; square roots to √144 | 60 s |
| D4 | 2-digit × 1-digit; 3-digit ÷ 1-digit; negatives; squares 13–20 and their roots; cubes 2–5; powers of 2 to 2¹⁰ | 60 s |
| D5 | 2-digit × 2-digit; percentages with integer answers; mixed powers (3⁴, 5³); squares and roots of bigger numbers (25², √3600) | 75 s |

Starting values, to tune. Tasks come from per-difficulty generators in
`games/maths/generators.ts` (pure, seedable, unit-tested). Each task has a
**skill tag** (e.g. `mul.7`, `add.carry`, `pow.2`). **Mastery:** track error
rate and average time per skill tag; about 30% of each round comes from the
player's weakest tags at that difficulty.

### 8.3 Game 2: Element symbols

The player sees a **symbol** and **types** the element's **name** in the menu
language. No multiple choice.

- **Round:** 12 symbols.
- **Input:** a text field, focused automatically. **When the typed name
  matches, the next symbol appears immediately** (like maths). `Enter`
  submits a wrong or unfinished answer, which counts as wrong; the correct
  name is shown for about 1 s (the timer keeps running), so the player learns
  it.
- **Matching:** case-insensitive, trimmed. Accepts listed spelling variants
  per language (e.g. English "aluminium"/"aluminum", "sulfur"/"sulphur";
  Norwegian variants as needed). No other typo tolerance: spelling is part of
  what's learned.
- **Clear:** at least 10 of 12 correct before the time limit (60 s, since typing
  names takes longer than clicking, tune in playtesting).
- **Score:** correct answers, then time as a tiebreaker.
- **Flawless:** 12/12.

Elements are grouped by **how commonly known they are**, not by atomic
number. Each element in `content/shared/elements.json` has a `level` from 1
to 5. A difficulty samples from all elements with `level <=` its number.

| Difficulty | New elements | Pool size (approx.) | Examples |
|---|---|---|---|
| D1 | the most everyday elements | ~15 | H, He, C, N, O, Na, Mg, Al, Si, P, S, Cl, K, Ca, Fe |
| D2 | common school-chemistry elements | ~30 | Li, F, Ne, Ar, Cu, Zn, Ag, Au, I, Hg, Pb, Sn, Ni, Cr, U |
| D3 | well-known metals and gases | ~50 | Ti, Mn, Co, Br, Kr, Xe, Pt, W, Rn, Ba, Sr, Ra, B, Be, Se |
| D4 | less common | ~85 | lanthanides partly, Ga, Ge, As, Rb, Cs, Zr, Mo, Pd, Cd, ... |
| D5 | everything | 118 | the rest, including the superheavy elements |

The exact lists are a first guess; they live in the JSON so they're easy to move.
**Mastery:** a Leitner box (1–5) per element; right moves it up, wrong moves
it to 1. About half of each round comes from the lowest boxes in the pool.
The game home shows a small periodic table coloured by mastery.

**Content:** `content/shared/elements.json` holds `number`, `symbol`, `level`.
Names and accepted variants are per language in `content/<lang>/elements.json`
(English "Sodium", Norwegian "Natrium"). **[OPEN]** Norwegian names and
variants must be checked against a reliable Norwegian source.

### 8.4 Game 3: Typing

A simple, clean typing test. Always **30 seconds**, or until the text is
done. Live colouring of correct and wrong letters, a caret, a countdown.

**Text source.** The paragraphs come from the knowledge base
([§12.3](#123-knowledge-base)), so students type real facts while they
practise. `scripts/build-content.ts` runs as a prebuild step and derives word
pools from all paragraphs: lowercase, punctuation stripped, de-duplicated,
split into short words (≤ 5 letters) and all words. Later, the player could
pick a topic for Hard/Expert.

| Difficulty | Text | Multiplier |
|---|---|---|
| 1 Easy | random short words, lowercase, no punctuation | ×0.8 |
| 2 Medium | random words of any length, lowercase, no punctuation | ×1.0 |
| 3 Hard | real paragraphs with capitals and punctuation (`. , ' ? !`) | ×1.2 |
| 4 Expert | real paragraphs, the harder half (digits, symbols, capitals, long words); 95 % accuracy to clear | ×1.4 |

- **WPM:** `(characters in correctly typed words, including spaces / 5) / minutes`.
  Also show accuracy and raw WPM.
- **Clear:** accuracy at least 90% and the round reached the end (30 s or
  passage done).
- **Loot tier:** `score = WPM × difficulty multiplier`, then the highest tier
  whose `minScore` is reached ([§7.2](#72-drop-table-format-datadrop-tablesmathsjson)).
  The results screen shows the calculation.
- **Flawless:** 100% accuracy.
- **Personal best:** per difficulty.
- **Mastery:** track error rate and speed per letter and bigram; show a
  keyboard heatmap on the game home. Easy/Medium bias word choice slightly
  toward weak letters.
- **Light anti-cheat:** block paste; ignore impossible keystroke rates.
- Must handle æ, ø, å and other non-ASCII letters, and dead keys.

**Typing language** follows the menu language.
Content licence: don't copy text or word lists from other typing sites.

### 8.5 Game 4: Number target

Reach a target number by combining a set of numbers with `+ − × ÷`. It
trains number sense, planning and working backwards, not just recall, so it
is the reasoning game next to mental maths. The top difficulty moves from
numbers to algebra: build a polynomial from smaller expressions.

**Name.** "Number target" is a working name **[OPEN]**. The idea is a
classic numbers puzzle that a TV quiz made famous; don't use that show's
name, layout or music ([§16](#16-credits-and-licences)).

**Screen.** The target is big at the top. Below it is a row of **tiles**
(the numbers, or expressions at D4), then the expression the player is
building, then operator buttons `+ − × ÷ ( )`.

**Input** (keyboard first, mouse works too):

- **Numbers (D1–D3):** type a number; it takes an unused tile with that
  value. A number with no free tile is rejected with a short shake. Clicking
  a tile inserts it too. Used tiles are greyed out.
- **Expression tiles (D4):** each tile has a letter key (`a`–`e`) shown on
  it; press the key or click the tile.
- **Operators:** `+ - * /` (and `x` as ×), `(` `)`. `Backspace` removes the
  last token, `Esc` clears the expression.
- **Rules:** each tile can be used once, and you don't have to use them all.
  Division must be exact. In D1–D3 every intermediate result must be a
  positive whole number (no fractions, no negatives).

**Checking an answer** changes with the difficulty, as the person designed:

- **D1–D2, live:** the running value is shown as you build. When it equals the
  target, the next target appears at once (like maths). There are no wrong
  answers; the only pressure is the timer.
- **D3–D4, submit:** no running value. `Enter` submits. A wrong or invalid
  answer **ends the round as lost**. The screen then shows a correct
  solution, so a loss still teaches something.

| Difficulty | Tiles | Target | Checking | Round | Time |
|---|---|---|---|---|---|
| D1 | 4 numbers, 1–10 | 10–50, needs 2–3 tiles | live | 1 target | 30 s |
| D2 | 5 numbers: four of 1–10 plus one of 10, 15, 20, 25 | 20–200, needs 3+ tiles | live | 1 target | 30 s |
| D3 | 6 numbers: one or two of 25, 50, 75, 100, the rest 1–10 | 101–999, exact | submit | 1 target | 30 s |
| D4 | 4–5 expressions, e.g. `x`, `x + 1`, `x − 2`, `2`, `3` | a polynomial up to degree 3, e.g. `x² + x` | submit | 1 target | 30 s |

Tuned after playtesting: one target in 30 s at every level (it was 2–5
targets in 60 s, which was too tough). D3 is still meant to be quite hard.

**Brackets:** `(` opens one. `)` closes an open one; with none open it wraps
everything typed so far, so `3 + 3` becomes `(3 + 3)`, ready for `÷ 2`
(`closeParen` in `expr.ts`). On a single value, or an expression already
wrapped whole, it does nothing.

- **Clear:** every target reached before the time runs out.
- **Score:** time taken (lower is better, stored as `bestTimeMs`).
- **Flawless:** D1–D2: no `Backspace` or `Esc` used. D3–D4: finished in less
  than half the time limit. **[OPEN]**
- **After the round:** show one solution for every target, also the ones
  you solved, since a shorter route is worth seeing.

**D4, polynomials.** Example: target `x² + x` from tiles `x`, `x + 1`, `2`,
`3`; one answer is `x × (x + 1)`. Allowed: `+ − ×`, and `÷` only by a
whole-number tile when every coefficient divides exactly. Targets are shown
in standard form with superscripts (`2x² − 3x + 1`). Checking expands the
answer into integer coefficients and compares them with the target, so any
equivalent form counts. Polynomial arithmetic lives in
`games/target/poly.ts` (pure, unit-tested); no general CAS is needed.

**Generating targets** (`games/target/generators.ts`, pure and seedable):

1. Draw tiles for the difficulty.
2. Build a random expression tree from a subset of them that follows the
   rules, and take its value (or expanded polynomial) as the target.
3. Run a **solver** over all tiles to confirm it is solvable, find the
   shortest solution to show afterwards, and count solutions as a rough
   difficulty measure. Reject targets that are too easy for the difficulty
   (e.g. one tile already equals the target, or there are very many
   solutions).

A brute-force solver over 6 numbers is fast enough in TypeScript; run it in
a Web Worker and generate the next round while the current one is played.

**Mastery.** Tag each target by what its shortest solution needs: `steps.2`
to `steps.5`, `uses.mul`, `uses.div`, `uses.parens`, and at D4 `poly.deg2`,
`poly.deg3`, `poly.factor`. Track solve rate and time per tag, and bias
about 30% of targets toward the player's weakest tags, like maths.

**Loot.** Four difficulties, four tiers in
`data/drop-tables/target.json`. Each round is harder than a maths round, so
the tiers start one step higher:

```json
{
  "game": "target",
  "families": ["basic", "city", "tech"],
  "include": [],
  "pity": { "rarity": "rare", "after": 10 },
  "tiers": [
    { "id": "target.d1", "weights": { "common": 80, "uncommon": 20 } },
    { "id": "target.d2", "weights": { "common": 60, "uncommon": 30, "rare": 10 } },
    { "id": "target.d3", "weights": { "common": 45, "uncommon": 32, "rare": 18, "epic": 5 } },
    { "id": "target.d4", "weights": { "common": 35, "uncommon": 33, "rare": 20, "epic": 10, "legendary": 2 } }
  ]
}
```

Unlocking and the first-clear bonus work as in [§8.1](#81-shared-game-rules).

### 8.6 Daily puzzle and goals

**Daily puzzle: a Wordle-style word game.** Guess the day's hidden word.
After each guess, every letter is marked: right letter in the right place,
right letter in the wrong place, or not in the word. Use our own name,
layout and colours (from the design tokens), not Wordle's.

- **Word:** a keyword from the knowledge base ([§12.3](#123-knowledge-base))
  marked `daily: true`. Single words only, **4 to 8 letters**, so the length
  varies day to day. The topic is shown as a hint ("Biology").
- **Guesses:** 6. A guess must have the word's length but doesn't have to be
  a real word (any letters are accepted; no dictionary needed).
- **Same for everyone:** chosen with a PRNG seeded by the local date from
  the daily list the build script produces, so it works without a server.
  Avoid repeating a word within a year.
- **Letters:** the on-screen keyboard follows the menu language (æ, ø, å for
  Norwegian) and shows each letter's best known state. Physical keyboard
  works too.
- **After the game:** show the keyword's explanation and a link to read the
  paragraph it comes from. A shareable result grid (emoji squares) to copy is
  a nice extra.
- **Reward:** solving gives a **daily crate**, a special tier with much
  better odds than normal boxes, drawing from all families. Defined in
  `data/drop-tables/daily.json`:

  ```json
  {
    "game": "daily",
    "families": ["basic", "city", "tech", "nature", "fantasy", "creatures", "characters"],
    "include": [],
    "tiers": [
      { "id": "daily.crate", "weights": { "uncommon": 45, "rare": 35, "epic": 15, "legendary": 5 } }
    ]
  }
  ```

  No commons, so it always feels special. Fewer guesses could add the
  performance bonus (solved in 1–3 guesses = ×1.25). It has no pity counter.
  It gets its own look in the box opening. **[OPEN]** daily-only items.
- If you miss a day, nothing happens. Past days can't be replayed.

**Daily goals:** 2–3 small goals each day, generated from the date, e.g.
"Clear 3 maths rounds", "Reach 40 WPM", "Get 12/12 in elements". Each
finished goal gives a normal box from the tier of the round that finished
it; finishing all of them gives a second daily crate. Goals
nudge players across all games and toward their weak spots.

Save: `daily: { date: string; puzzle: { guesses: string[]; solved: boolean };
goals: { id: string; progress: number; done: boolean }[]; stats: { daysPlayed;
puzzlesSolved } }`, puzzle and goals reset when the date changes (`stats` has
a default, so older saves load without a migration).

**As built** (`src/games/daily/`): the word list comes straight from the
knowledge base at run time (no build step); each pass through the list is a
new seeded shuffle, so every word comes up once before any repeats. The
paragraph the word comes from is shown under the explanation rather than
linked. Goals: 3 a day from "clear 2 or 3 rounds of <game>" (at most one per
game), "clear 5 rounds of any game", "type 25 or 40 WPM", "clear Element
symbols without a mistake". The daily card and today's goals sit at the top of
the Play window (key D); route `#/daily`. Stats track days played and puzzles solved, but there is no
streak counter that resets.

### 8.7 What to practise, and tips

Each round ends with what's worth practising, and each game gives tips:
short, concrete, and never the answer before it's earned.

- **Results screen:** a "Practise these" box (open, above the collapsed
  answer review) with at most three lines, and sometimes one piece of
  advice. Rounds fill `RoundReport.practice` (`{text, how?}`, already
  translated) and `tip`.
  - **Maths:** the tasks missed (most misses first), then the one the
    clock ran out on, then one clearly slow task (over 5 s and twice the
    round's median) if there's room. Each shows its answer and the worked
    steps: "9 × 7 = 10 × 7 − 7 = 70 − 7 = 63". For ÷ and √ the check
    instead: "8 × 7 = 56".
  - **Element symbols:** the symbols missed, with where the symbol comes
    from when it doesn't follow the name in the player's language ("Fe
    kommer fra latin «ferrum»."). A symbol "follows" when its first letter
    starts the name and its other letters come in order (Mg in magnesium).
    21 elements have an `origin` in `content/shared/elements.json`: exactly
    those whose symbol doesn't follow the English or the Norwegian name (a
    test keeps it so).
  - **Typing:** the letters missed twice or more (most first, at most
    three), with the finger that should take each in touch typing
    (`src/games/typing/fingers.ts`); below 90% accuracy, advice to slow down.
  - **Number target:** a target not reached gets one way there, in the
    open, and advice to get near first.
- **In the round (maths):** after two misses on one task, a hint shows under
  the answer field: the first step of the way there ("10 × 7 − 7"), or for
  ÷ the question turned round ("? × 7 = 56"). Never the answer itself.
  `src/games/maths/tips.ts` works out the steps from `MathTask.calc`, with
  one mental strategy per kind:
  - **+ and −:** make a ten, or split into tens and ones.
  - **Times tables:** a near ten, a double or a half (×9 = ×10 − once, ×5 =
    half of ×10, ×4 = double twice).
  - **Bigger products:** split one factor (23 × 4 = 20 × 4 + 3 × 4).
  - **÷:** split off a multiple of ten times the divisor.
  - **Squares, powers, percent and roots:** their own rules.

  Each step is checked to come out at the answer, in whole numbers, for
  thousands of generated tasks (`tests/tips.test.ts`).
- **Ready screen:** one tip from the game's list (`games.<id>.tips.t1…`),
  a new one each round.
- **Maths game page:** "Practise more" lists the three weakest skills
  overall (error rate plus slowness, the same score as the mastery bias,
  from 0.3 up), with their level. Rounds at that level already give more of
  them. Elements and Typing have their table and keyboard there already.
- **Harness:** `npm run shots -- --only practice` plays each game badly on
  purpose, in Norwegian, and checks every part above.

---

## 9. Inventory, collection and stats

### 9.1 Inventory

- Stored as `Record<ItemId, number>`, shared by all worlds.
- In the builder, a drawer with tabs per category and a grid of item cards:
  thumbnail, name, rarity border, count. Items with count 0 are hidden.
- Clicking a card enters place mode. Hotbar slots `1`–`9` for quick picks.

### 9.2 Collection page

- Every non-retired item, grouped by family, then rarity.
- Undiscovered items: a dark silhouette and "???".
- **Every item shows where it can drop**: each game and difficulty/tier, with
  its chance, e.g. "Maths D3: 1.2% · Elements D4: 0.8%". Computed by
  `loot/sources.ts` from the drop tables, so it's always correct. This tells
  the player what to play to get it.
- Discovered items also show how many you own (in inventory + placed) and the
  date first found.
- Progress per family ("City 14/32") and overall.
- **Ready-made thumbnails** (`public/thumbs/<id>.webp`, 128 px, about 2 KB
  each, 0.7 MB for all): `npm run thumbs` draws them in headless Chrome with
  the game's own code (`renderThumbnail` in `src/hub/thumbnails.ts`).
  `data/thumbs.json` lists each with a hash of what it was drawn from: the
  catalog entry (less fields that don't change the look: rarity, family,
  movement and the like), the kit's entry, the model and its textures, and
  `models.ts` and `thumbnails.ts`. The hash is also the picture's version in
  its URL (`?v=`), so a browser keeps it until it changes. A test fails on a
  stale picture; the script redraws only new and stale ones (`--all` for
  every one).
- An item with no ready-made picture yet (new from the picker), or whose file
  doesn't load, is drawn at runtime as before: the model in an offscreen
  canvas, one at a time, cards on screen first. The drawing code (three.js)
  loads only then, so the collection and the bag need no models at all.

### 9.3 Stats page

Per game:

- Rounds played, rounds cleared, clear rate.
- Boxes earned per tier (e.g. "Maths: D1 ×42, D2 ×17, D3 ×5").
- Rarity breakdown of everything that game has dropped.
- Personal bests per difficulty.
- Total play time.

Overall: total boxes, items discovered / total, rarest item found.

---

## 10. Hub: the block builder

### 10.1 World model

- A fixed 3D grid: **32 × 32 cells, 12 levels high**. Keep this in one
  config constant (`WORLD_SIZE = { x: 32, y: 12, z: 32 }`) so it's easy to
  change later, and store each world's size in the save so old worlds keep
  working if the default changes.
- **Directions:** `+Y` is up, **north is `-Z`**, east is `+X`, south is
  `+Z`, west is `-X`. Edges (`edge`), slope directions (`uphill`) and the
  picker's top view all use this.
- Level 0 is **painted ground** (§10.8), not a fixed plate: a new world
  starts with an 8 × 8 field in the middle, and the player paints more.
- One cell = one Kenney block unit after kit scaling.
- Positions are integer `(x, y, z)`: `x`/`z` across, `y` up.

### 10.2 Piece shapes

Kenney kits contain full blocks, slopes, thin walls, and larger pieces. The
grid supports them like this:

| Shape | Occupies | Others can stand on top? | Notes |
|---|---|---|---|
| `block` | its full `size` volume | yes | cubes, also 2×2, 4×4, etc. |
| `slope` | its volume | no (top) | orientation matters (`rot`) |
| `floor` | thin layer at the bottom of a cell | yes | paths, tiles, roads |
| `wall` | an **edge** of a cell, `size[1]` levels tall | no | fences, walls, windows; placed on the cell side you point at |
| `prop` | its full `size` volume | no | buildings, trees, furniture, multi-cell (e.g. 2×4×2 skyscraper) |
| `decor` | nothing: no collision, static | no | grass tufts, flowers, small plants; movers walk and drive through it |
| `passage` | its full `size` volume, with an opening at the bottom | no | arches, gates, tunnels, road gantries; movers pass **under** it in the opening's direction |
| `creature` / `character` | one cell, moves at runtime | no | needs standable ground (or water for swimmers) |
| `vehicle` | its `size` volume, moves at runtime | no | cars are placed on `road`, boats on `water`/`river` |

**Terrain.** A `floor`, `block`, `slope` or `passage` piece can carry a `terrain`:

| Terrain | Walk / hop | Drive | Sail / swim | Examples |
|---|---|---|---|---|
| none (plain ground) | yes | no | no | grass, stone, sand |
| `road` | yes | yes | no | road tiles, road ramps and bridges |
| `path` | yes | no | no | footpaths, wooden and stone bridges |
| `water` | no | no | yes | water tiles, lake, sea |
| `river` | no | no | yes | river tiles (counts as water for boats and fish) |

`fly` ignores terrain. A road slope lets cars change level like walkers do
on slopes.

**Slopes.** A slope is a one-way step between two levels:

- **Direction.** Its uphill direction in the world is the item's `uphill`
  turned by the piece's `rot` (each step turns 90° clockwise seen from
  above: n → e → s → w). So `uphill: "n"` at `rot` 1 rises toward east.
- **Rise and length.** A slope rises `size[1]` levels over its length along
  the uphill direction (`size[2]` for north/south, `size[0]` for east/west).
  It is walkable only if it rises at most one level per cell. A long ramp
  (2 cells, 1 level) is one slope piece with a 2-cell footprint.
- **Entering.** A mover enters at the low end, moving uphill, and leaves at
  the high end onto standable ground one level up; or the reverse going
  down. The sides are blocked, like the side of a wedge.
- **Height on the slope** is interpolated along the uphill axis, so movers
  climb smoothly.
- **Not walkable:** corner slopes (they rise diagonally) and slopes without
  `uphill`. They still block like a volume piece. Stairs follow the same
  rules as slopes. **[OPEN]** whether walkers may wade through shallow river tiles,
and whether a bridge over a river lets boats pass underneath.

Rules (all in `hub/world.ts`, pure functions with unit tests):

- Volume pieces can't overlap. Walls can't share the same edge.
- `decor` needs support like any piece, and a cell holds at most one
  `decor`. It never blocks movers. Placing a volume piece into a cell with
  decor is refused. **[OPEN]** or the decor goes back to the inventory.
- A piece above level 0 needs support: at least one cell under its footprint
  must be the top of a `block` or a `floor`.

**Passages and doorways.** Some pieces can be walked *through* but not on:

- A `passage` (arch, gate, tunnel) claims its whole footprint, so nothing
  else can be placed in it and nothing stands on top. Its bottom `clearance`
  levels are open along `through`, turned by `rot` (`ns` ↔ `ew` on odd
  rotations; `both` stays). Above the clearance it is solid.
- A mover may enter a passage cell only from one of its open ends, moving
  along the opening, and leave at the other end; entering from a closed side
  is blocked. A mover taller than `clearance` can't pass (all movers are 1
  level tall for now).
- A passage stands on the ground like any piece. Movers inside it use the
  passage's own `terrain` if it has one (a road tunnel or a gantry over the
  road has `terrain: "road"`, so cars drive through); otherwise it counts as
  plain ground (walkers only).
- A `wall` with a `clearance` is a **doorway**: movers may cross its edge
  through the opening. A wall without one always blocks. Doors are always
  open. **[OPEN]** doors that open and close.
- Removing a piece that supports another piece is blocked, with a message.
  **[OPEN]** or remove everything resting on it.
- Rotation in 90° steps swaps `size[0]` and `size[2]`.
- Everything stays inside the grid bounds.

### 10.3 Build tools

- **Place:** pick an item; a ghost preview follows the cursor, snapped to
  the face you point at (like a voxel builder: pointing at the top of a block
  places on top; pointing at a side places next to it; walls snap to edges).
  Green if valid, red if not. Click to place; stay in place mode while you
  have more.
- **Rotate:** `R`.
- **Remove:** `Shift`+click or a remove tool; the piece goes back to the
  inventory.
- **Pick block:** middle-click a placed piece to select that item.
- **Undo/redo:** `Ctrl+Z` / `Ctrl+Y`, last 50 actions, restoring inventory
  counts too.

### 10.4 Camera

Orbit around a target, pan, zoom, with clamps. Right-drag orbit,
middle-drag or `Space`+drag pan, wheel zoom, `WASD`/arrows pan. A "reset
view" button. Based on `MapControls`/`OrbitControls`. Touch support later.

### 10.5 Creatures, characters and vehicles

The world is purely creative: creatures, characters and vehicles bring it to
life but don't produce anything.

Each item that moves has a `movement` field in the catalog. Any character or
creature can have any of the first three (a flying creature, a hopping
character); vehicles use `drive`, `sail` or `fly`.

| Movement | Behaviour |
|---|---|
| `walk` | Picks a random spot nearby, turns toward it and walks there, idles 1–5 s, repeats. Avoids water. |
| `hop` | Like `walk`, but moves in small hops. |
| `fly` | Flies to random free spots in the air a few levels above home, with a gentle bob. |
| `drive` | Cars. Steers along connected `road` cells to a random spot on the road; never leaves the road. |
| `sail` | Boats. Steers along connected water (ground or floors marked `water`), turning slowly; slower than cars. Never leaves the water. |
| `swim` | Fish and other water creatures. Like `sail`, with a small wiggle and bob. |

A car placed off-road, or a boat off-water, stays parked until a road or
water piece connects to it. **[OPEN]** traffic rules (lanes, driving on the
right) and vehicles larger than one cell.

Movement is **free, like Minecraft mobs** (`hub/physics.ts`, rules tested in
isolation; `hub/creatures.ts` drives it). The world is a grid, but movers are
not: each has a float position, a square collision box sized from its model
(at most 0.9 wide) and a velocity. It turns gradually toward its goal and
moves forward, slowing for sharp turns.

- **The edge of the ground is a wall** (§10.8). Nothing leaves the painted
  ground; a mover whose spot is painted away goes back home.
- **Blocks, props, slopes and the closed part of passages are solid**; walls
  and the sides of a passage opening are thin boxes on cell edges. Movers
  slide along whatever they hit, one axis at a time. Doorways (`clearance`)
  and passage openings let them through.
- **Steps and slopes:** rises up to 0.55 are walked up; a slope is a ramp
  whose height follows its direction.
- **Jumping:** walkers and hoppers jump onto something up to one block high
  with room on top. Two blocks is too high.
- **Gravity:** movers fall off ledges and land on whatever is below. Walkers
  don't walk off drops deeper than two levels; cars and boats don't leave
  their level except by slopes.
- **Terrain:** the cell under a mover's centre must suit it (walkers off
  water, cars on road, boats on water).
- **Other movers:** overlapping movers are nudged apart, as in Minecraft.
- **Conveyors:** a conveyor is a raised floor (catalog `top`, the belt at
  0.4) with a direction (`belt`, turned with the piece). Walkers and hoppers
  standing on it are carried along at 0.6 cells/s, slower than walking, on
  top of their own steps; walls stop them, and off the end they drop to the
  ground. Only movers can share its cell. While building, a yellow arrow on
  each belt shows the way it runs.
- **Wandering:** walkers and hoppers head straight for a random spot within a
  few cells of home; if they stop getting closer for about a second (a wall,
  water), they give up and pick another. Cars and boats get their way from
  the road/water cells (`hub/movement.ts`) and steer through those cells.
  Flyers only pick spots they can reach in a straight line.
- If the world changes under a mover (e.g. its block is removed), it falls;
  if it can no longer stand where it is (something placed on it, its ground
  painted away or to the wrong kind), it goes back to its home cell.
- Clicking one shows its name and a short, translatable flavour line.
- Only the placement cell is saved, not the runtime position.
- **Driving:** vehicles follow the road (`driveRoute` in `movement.ts`):
  only between tiles whose `exits` meet, in the right-hand lane
  (`lanePoint`, `LANE` 0.2), straight ahead three times as often as a turn
  at junctions, never back except at a dead end. The route is extended a
  few cells ahead as they go, so they don't stop. A vehicle slows behind
  anything in its own lane (not oncoming traffic); two vehicles push apart
  with lane-sized radii, so they pass without bumping.
- **Made clips:** figures and animals with no clips of their own get clips
  made in code (`madeClips` in `animated.ts`): limb swings for models with
  `armLeft`/`armRight`/`legLeft`/`legRight` parts, a waddle (figures) or a
  trot rock (animals) with bob and squash for one-piece models.
- **Home markers:** while building (an item picked, remove mode or the
  ground tool), every mover's home cell shows as a dashed outline (blue for
  figures, orange for animals, yellow for vehicles) with a line to where the
  mover is now. Placing on a home cell is refused, so this shows why; the
  marker can be clicked like the mover (remove, middle-click to pick).

**Animation** (`hub/animated.ts`). Models that come with clips play them;
the rest stay static (with the old bob and wiggle).

- Figures (mini characters, platformer and graveyard figures): `idle`,
  `walk` or `sprint` by speed (played faster or slower to match it), `jump`
  while rising (going up a step), `fall` while dropping, `emote-yes` while
  talking. Clips cross-fade.
- Pets (cube pets): `idle`, `walk`, `run`; when they stop they sometimes
  `eat` or `dance`; fliers and swimmers keep flapping. A pet's seven moving
  parts are rebuilt once into one skinned mesh (one bone per part), so it
  costs one draw call, not seven (§10.7).

**Speech bubbles.** When two movers bump into each other they stop, turn to
each other and talk for about 2.5 s; the second answers a moment later.
Animals show their emoji (sometimes with a feeling: ❤️ ❓ 🎵), figures say a
short line for their role (`hub.chatter.<role>`: knight, astronaut, pirate,
robot, doctor, police, scientist, soldier, adventurer, worker, spooky,
gingerbread, alien; villager otherwise), vehicles beep or blow a horn. Each
mover waits 12–18 s before the next chat, and at most four bubbles show at
once. Bubbles are HTML over the canvas, with a soft blip.

### 10.6 Multiple worlds

- A player can have up to 5 worlds and name them.
- The inventory is shared: placing in any world uses the same stock.
- Deleting a world (with confirmation) returns all its pieces to the
  inventory.
- The worlds page shows a thumbnail (a snapshot of the canvas taken on leave)
  and the piece count.

### 10.7 Rendering and performance budget

- WebGL2, pixel ratio capped at 1.5 (setting for 2), one directional light +
  hemisphere light, tone mapping.
- Shadows as a setting; default on only if the first seconds run at 60 fps.
- One `InstancedMesh` per (model, sub-mesh). Rebuild instances for the
  affected model only when a piece changes.
- Load each GLB once (cache) and only for items that are placed or previewed.
- Render on demand when nothing moves; run the loop only while creatures walk
  or the camera moves.

| Target | Goal |
|---|---|
| Typical laptop | 60 fps with a well-filled 32×32 world |
| Weak school PC | 30 fps, < 300 draw calls |
| First load | < 3 MB before the hub is usable (lazy-load games and models) |

A hidden debug overlay (`?debug`) shows fps, draw calls and the resolution
step.

**Behind a window** (`Backdrop` in `scene.ts`): the window's backdrop blurs
the world, and a blur over a moving picture is worked out again for every
frame: on a weak graphics card the dearest thing on screen. So the world is
not drawn behind a window; the last frame stays, blurred once.
- **Behind a menu** (any window but a round) the world goes on 15 times a
  second without drawing: movers move and are heard muffled (§10.10), and
  are where they'd be when the window closes.
- **During a round** and the daily word nothing moves: the round gets the
  computer.
- A frame asked for (a resize, the clock) is still drawn.

The HUD has no backdrop blur either (its panels are 82% opaque).

**One WebGL context for turntables** (box opening): the
renderer moves to the turntable on screen instead of a new context per box.

**Rounds redraw 4 times a second** for the clock (`TIMER_STEP_MS`), not every
frame; the time bar glides between steps on the compositor (a `transform`
transition, no layout).

**Resolution steps** for a slow graphics card: 100%, 75% and 60% of the
pixel ratio. A step down when the live world runs under 36 fps (the median
frame gap over 90 frames or 3 seconds) while our code takes under 60% of
the frame, so fewer pixels will help. Never back up in a session: with
vsync, frame times can't show the room to. localStorage `lg.fullres` = `1`
turns this off (the test harness, whose software drawing is slow).

**Slim models** (`npm run slim-models`, also run by the picker on what it
copies): the clips the game never plays (figures carry 35, it plays 6;
`USED_CLIPS` in `animated.ts`) and tangents (only normal maps use them; no
model has one) are dropped with the data only they used; everything else is
copied byte for byte. 22 MB of models became 14 MB. A test fails on a model
with something left to drop.

**Offline and fast on a slow network** (`src/sw/worker.js`, built by the
plugin in `vite.config.ts`):
- The app's files are stored when the worker installs.
- Pages come from the network if it answers within 3 s (a new version shows
  at once), else from the store.
- Models and pictures are stored the first time they're used. Their stores
  are named by a hash of all of `public/models` or `public/thumbs`, so a new
  set starts a new store.
- A new version's worker waits until no tab has the old one, so a page never
  loses the files it was built with; old stores go when it takes over.
- Only in the build: the dev server removes any worker.

`npm run shots -- --prod --only cost` measures a first visit (bytes for the
hub and the collection) and CPU time with the hub alone, behind the menu and
during a round; `--prod --only offline` checks the hub, the menu and a round
with the network gone.

### 10.8 Ground

The 32 × 32 grid is the outer limit; the **ground the player has painted** is
the world they live in. Pieces at level 0 need ground under them, and movers
never leave it.

- **Data:** `world.ground`, one character per cell (`z * size.x + x`):
  `.` none, `g` grass, `s` sand, `w` water, `m` Mars dust, `n` snow, `r` rock.
  Ground is free and separate from loot. Helpers in `src/hub/ground.ts`.
- **Start:** a centred 8 × 8 grass field with a small pond in a beach.
- **Unlock rings:** the paintable square grows from the centre, 8 → 12 → 16 → 20
  → 24 → 28 → 32, at 0 / 5 / 15 / 35 / 60 / 100 / 150 of *cleared rounds plus
  solved daily words*. A toast and a sound when a ring opens; while painting,
  the land outside the square is shaded and the hint line says how many
  rounds are left.
- **Painting (tool G):** six swatches and "remove"; click or drag. A stroke is
  one undo step. Refused: outside the square; removing ground under a piece;
  water under something that needs land; land under a boat or fish.
- **Water:** sunk a little (bed down to −0.42, surface at −0.12), with a
  shader surface (waves, shallow-to-deep colour, foam at the shore). Only
  boats, fish and floors (bridges, docks) go on water; a floor counts as land
  for what stands on it. Boats ride the surface, fish swim just under it.
  The old river and water pieces are retired.
- **Look:** one generated mesh (`src/hub/terrain.ts`), rebuilt when ground
  changes: colours blend across type borders, a faint checker shows cells,
  outer corners are rounded and the edge of the ground gets soil-over-stone
  walls, so the floating island follows whatever shape is painted. The build
  grid shows only while building.

#**Road marks** (build mode, `roadmarks.ts`): a line from each road tile's
middle to every side it opens to, blue where the neighbour's road meets it,
orange with an end bar where it doesn't. The placement preview of a road
tile is drawn as if placed.

## 10.9 Time of day

- The world follows the **real local clock** by default
  (`settings.timeOfDay: "auto"`, checked every minute). The HUD clock opens a
  slider (live preview while dragging), four presets (sunrise, midday,
  sunset, night) and "Follow the real clock". A chosen time is saved.
- `src/hub/daylight.ts` blends hand-picked moments into light colour and
  strength, fill light, sky gradient, fog, water brightness, stars and a
  night value. Night is blue and soft, never dark: it has to stay playable.
- The sun rises in the east and passes south; the moon takes over between
  20:00 and 05:00. The hand-over happens when the light is dimmest (with a
  short dip), so the shadows' jump isn't seen.
- Stars and the moon are painted on the screen-space sky (the default view
  looks down and sees no 3D sky), kept to the view's aspect.
- Lamps, lanterns, candles and campfires glow at night: a warm halo and a
  pool of light on the ground (two draw calls in all, no real lights).
- Dev: `?dev&time=18.5` shows an hour without saving it.

### 10.10 Sound in the world

Movers make sound from where they are, and **the camera is the listener**:
zoom in on a cow to hear it moo; from the usual building view the whole world
murmurs.

- **Who sounds like what** (`src/audio/voices.ts`, pure):
  - Animals call now and then, each every 10–28 s, with one call in the world
    at a time (at most one every 1.2 s): meow, woof, moo, oink, roar, the
    elephant's trumpet, the reindeer's sleigh bells, the fish's bubbles…
    Hopping animals thump as they land, and the bee buzzes.
  - Vehicles have engines that follow their speed: a car, a lower truck, a
    putt-putt tractor, a buzzy kart, a whining racer, a hum for electric ones,
    a motorboat, waves along a sailing ship's hull, a UFO's warble, a
    spaceship's rush. Rowing boats splash a paddle stroke. Police cars,
    ambulances and fire engines sound a short siren now and then while
    driving.
  - Speech bubbles sound too:
    - Figures babble, a syllable per few letters, rising at a question. Each
      villager has a voice of their own, higher or lower.
    - Astronauts talk over a radio.
    - The robot beeps, the ghost goes "wooo", the skeleton rattles, the
      zombie groans, and the Oobis and the gingerbread man chirp and boing as
      they hop.
    - Animals answer with their call; cars honk, ships ring a bell, tugboats
      blow a foghorn.
  - A mover you place says hello at once.
- **Made, not recorded** (`src/audio/recipes.ts`): every sound is a small
  recipe of oscillators, noise and filters, written as data. There are no
  audio files to download or license. `npm run shots -- --only sounds`
  renders them all to `shots/sounds/*.wav` to listen to, with their levels.
- **Distance** (`src/audio/mix.ts`):
  - Full loudness within 10 of the camera.
  - Then fading a little gentler than 1/d: each doubling of the distance
    keeps 0.57 of it.
  - Silent from 90 (the camera zooms out to 70).
  - Left and right follow the screen; nothing is ever fully on one side.
- **Budget:** at most 6 loops at once (the loudest; one already playing has a
  head start, so they don't swap back and forth), and at most 8 one-shots at
  once.
- **Mixing** (`src/audio/context.ts`):
  - One AudioContext with a bus for the UI and one for the world, the world
    a little lower (0.6).
  - A limiter, so a busy world and a box opening together don't clip.
  - The world keeps going behind windows, so it is heard by where you are
    (`setWorldMix`, from App):
    - in the world: open;
    - behind a menu window: muffled, quieter and dull, like the blurred
      backdrop;
    - during a round and the daily word: silent, nothing to distract.
  - The sound toggle (M) silences both.
  - Sound waits for the page's first click or key (the browser's rule) and
    pauses while the tab is hidden.

---

## 11. Save system

### 11.1 Storage module

`src/storage/save.ts` is the only code that touches `localStorage`:

```ts
loadSave(): Save                         // migrates + validates; new save if none
getSave(): Readonly<Save>
updateSave(fn: (draft: Save) => void)    // mutate, then debounced persist (300 ms)
flush(): void                            // write now (on pagehide)
exportSave(): Blob
importSave(file: File): Promise<ImportResult>   // validate, show summary, replace
resetSave(): void
```

- Key `lg.save`. Before a migration, copy the raw value to `lg.save.backup`.
- If parsing or validation fails, move the data to `lg.save.corrupt`, start
  fresh, tell the player, and let them download the corrupt data.
- Call `navigator.storage.persist()` so the browser is less likely to evict
  the save.
- Settings show the date of the last export and a gentle "Back up your
  progress" reminder. School PCs may wipe browser data, so this matters.
- Watch the size: a full 32×32×12 world must stay well under 1 MB of JSON.

Replacing `localStorage` with a server later changes only this module.

### 11.2 Save schema (v1)

```ts
interface Save {
  schema: 1;
  createdAt: string;                         // ISO
  updatedAt: string;
  lastExportAt?: string;
  settings: {
    locale: string;                          // "en" | "nb" | ...
    sound: boolean;
    music: boolean;
    reducedMotion: "system" | "on" | "off";
    shadows: boolean;
  };
  inventory: Record<string, number>;         // itemId -> count (not placed)
  discovered: Record<string, string>;        // itemId -> first found (ISO)
  worlds: World[];
  activeWorldId: string;
  loot: {
    pity: Record<string, number>;            // tierId -> clears since last >= pity rarity
  };
  games: {
    maths: GameProgress & {
      mastery: Record<string, SkillStat>;    // by skill tag
    };
    elements: GameProgress & {
      leitner: Record<string, 1 | 2 | 3 | 4 | 5>;   // by symbol
    };
    typing: GameProgress & {
      keyStats: Record<string, SkillStat>;   // by letter or bigram
    };
    target: GameProgress & {
      mastery: Record<string, SkillStat>;    // by tag, e.g. uses.div
    };
  };
  daily: DailyState;                         // see §8.6
  history: RoundLog[];                       // last 200 only
}

interface GameProgress {
  unlocked: number;                          // highest unlocked difficulty
  firstClears: number[];                     // difficulties cleared at least once
  best: Record<string, { score: number; timeMs?: number; at: string }>; // by difficulty
  stats: {
    played: number;
    cleared: number;
    playTimeMs: number;
    boxesByTier: Record<string, number>;     // tierId -> count
    dropsByRarity: Record<string, number>;   // rarity -> count
  };
}

interface SkillStat { seen: number; wrong: number; avgMs: number }

interface World {
  id: string;
  name: string;
  createdAt: string;
  size: { x: number; y: number; z: number };   // copied from WORLD_SIZE at creation
  pieces: Piece[];
}

interface Piece {
  item: string;
  x: number; y: number; z: number;          // anchor cell (min corner at rot 0)
  rot: 0 | 1 | 2 | 3;                        // × 90°
  edge?: "n" | "e" | "s" | "w";              // walls only
}

interface RoundLog {
  game: string; difficulty: number; tierId: string; at: string;
  cleared: boolean; score: number;
  drop?: { item: string; qty: number; rarity: string };
}
```

Keep it small: cap `history`, no per-keystroke data.

### 11.3 Migrations

`migrations.ts` holds an ordered list of `{ from, to, migrate(old) }`. Load
runs every step needed, then validates with the current Zod schema. Each
migration has a unit test with a fixture save.

### 11.4 Export/import format

```json
{
  "app": "learning-games",
  "format": 1,
  "exportedAt": "2026-12-13T12:00:00Z",
  "save": { "schema": 1 }
}
```

File name `learning-games-save-YYYY-MM-DD.json`. Import validates, shows a
summary (worlds, items, discovered, last played) and asks before replacing.
Bad files are rejected with a clear message. No attempt to stop players
editing their own file; it's single-player.

**Transfer code:** settings also offer a copy-paste code (the same export,
compressed with e.g. `lz-string` and base64-encoded) for moving between
devices without files, handy on school PCs. Paste it on the other device to
import, with the same validation and summary.

---

## 12. Internationalisation

### 12.1 UI strings

- `src/i18n/locales/en.json` is the source. Other locales may be partial; a
  missing key falls back to English and warns in dev.
- Nested keys: `hub.toolbar.rotate`, `games.maths.title`,
  `items.city.house_small.name`.
- Interpolation with `{name}`; plurals via `Intl.PluralRules`:

```json
{
  "loot": {
    "pityHint": {
      "one": "Guaranteed {rarity} next clear",
      "other": "Guaranteed {rarity} within {count} clears"
    }
  }
}
```

- Numbers, dates and percentages via `Intl`.
- Locale codes: `en`, `nb`. More later.
- Locales are lazy-loaded; only English is in the main bundle.
- `npm run i18n:check` lists missing and unused keys. Runs in CI.
- No sentence building by concatenation; no text inside images.

### 12.2 Content packs

| File | Contents |
|---|---|
| `content/shared/elements.json` | `[{ "number": 1, "symbol": "H", "level": 1 }, ...]` |
| `content/<lang>/elements.json` | `{ "H": { "name": "Hydrogen" }, "Al": { "name": "Aluminium", "variants": ["Aluminum"] }, ... }` |
| `content/<lang>/knowledge/<topic>.json` | knowledge base (see [§12.3](#123-knowledge-base)) |

A game can be played in a language only if its content pack exists; it falls
back to English content and says so.

### 12.3 Knowledge base

One shared base of short, school-relevant texts that several features draw
from. The person wants content on topics taught in Norwegian schools and in
science generally. It is the content backbone of the site.

**Used by:**

- Typing: paragraphs as Hard/Expert texts, and the source of Easy/Medium word
  pools ([§8.4](#84-game-3-typing)).
- Daily puzzle: keywords as the words to guess, with their explanations
  ([§8.6](#86-daily-puzzle-and-goals)).
- Later: a "learn more" reader, quiz games built from the keywords, links from
  collection items to related topics.

**Format (proposal, to refine together):** one file per topic and language.

```json
{
  "id": "biology.cell",
  "subject": "biology",
  "title": "The cell",
  "level": 2,
  "source": "Written for Learning Games",
  "licence": "CC0",
  "reviewed": false,
  "paragraphs": [
    {
      "id": "p1",
      "text": "The cell is the smallest unit of life. Every living thing is made of one or more cells."
    },
    {
      "id": "p2",
      "text": "Mitochondria release energy from food through cellular respiration."
    }
  ],
  "keywords": [
    {
      "word": "mitochondria",
      "explanation": "Parts of the cell that release energy from food.",
      "paragraph": "p2",
      "daily": true
    },
    { "word": "cell", "explanation": "The smallest unit of life.", "paragraph": "p1", "daily": true }
  ]
}
```

- `id` is the same across languages (`content/en/knowledge/biology.cell.json`
  and `content/nb/knowledge/biology.cell.json`), so a topic can exist in one
  language before the other. Translations are written as real Norwegian text,
  not word-for-word, and keywords are chosen per language.
- `subject` is from a fixed list in `data/subjects.json` (e.g. `biology`,
  `chemistry`, `physics`, `maths`, `geography`, `history`, `society`,
  `technology`) with translated names. **[OPEN]** list, and whether to tag
  topics with the Norwegian curriculum (LK20) competence aims.
- `level` 1–5 is how advanced the topic is (middle school → college).
- Paragraphs are 1–3 sentences, 100–300 characters, so one fits a 30 s
  typing round. Plain text only; allowed punctuation is limited to what a
  normal keyboard types easily.
- `build-content.ts` validates every file (Zod), checks that every keyword
  appears in its paragraph, and fails the build on errors.
- `reviewed: false` content can be used in development but is flagged;
  **[OPEN]** whether unreviewed content may ship.

**Content sourcing:** the person and Claude will build the content together. Whatever the method, facts must be checked before
release, and every file records its source and licence. Don't copy text from
textbooks, NDLA, Wikipedia or other sites unless the licence allows it and
it's credited (Wikipedia is CC BY-SA, which would require attribution and
share-alike on those texts).

---

## 13. Future backend hook

Not built now, but not blocked:

- All persistence goes through `storage/save.ts`.
- `RoundResult` is plain and serialisable, ready for leaderboards later.
- Item, tier and world IDs are stable strings.
- One save key per browser; a future "profiles" feature can namespace it.

---

## 14. Visual style

- Clean and friendly, matching Kenney's simple low-poly look.
- Rounded rectangles for buttons, panels and cards; flat colours with a
  subtle bottom shadow (the "chunky button" look of Kenney's UI packs).
- Kenney UI Pack pieces and Kenney fonts (both CC0) as the starting point.
- Design tokens as CSS variables in `src/ui/tokens.css`: colours, radii,
  spacing, the five rarity colours, font sizes.
- Desktop first: layouts for 1280×720 and up, usable down to 1024 wide.
- Games use the same tokens so they feel like one product, each with an
  accent colour (maths blue, elements green, typing orange, number target purple **[OPEN]**).
- Accessible contrast, visible focus rings, everything reachable by keyboard.

**Motion** (`src/ui/motion.ts`, `src/ui/Window.tsx`, `window.css`):
- **Windows** grow out of the button that opened them (Play, the box pile,
  the menu; by key too) and shrink back into it as they close. The backdrop
  fades. Other windows pop up from the middle.
- **Pages inside a window** slide: from the right going deeper (Play → a
  game → a round), from the left going back. The frame stays; it only
  changes width and colour, smoothly.
- **The Play menu:** the daily card and the game tiles pop in one after
  another.
- **The bag** slides away as it closes, as it slides in when it opens.
- **The box opening:** see [§7.6](#76-box-opening).
- **The Animations setting** ("Follow my computer", "On" or "Off";
  `settings.reducedMotion` in the save). WCAG 2.3.3, Animation from
  Interactions: motion that comes from using the page can be turned off.
  - "Follow my computer" uses the device's "reduce motion" setting.
  - Off, App puts `reduce-motion` on `<html>` and CSS stops every animation
    and transition. Windows and the bag go at once rather than staying to
    animate out, the box neither shakes nor bursts, and the turntable stands
    still.
  - Nothing here flashes more than 3 times a second (WCAG 2.3.1). The box's
    flash is one soft white glow.

---

## 15. Build order and milestones

Each milestone ends with a deploy and something playable.

### M0: Skeleton
- Vite + TS + Preact + Three.js, ESLint, Prettier, Vitest, Playwright.
- GitHub Actions: lint, test, build, deploy.
- Hash router with placeholder screens; design tokens; base UI components.
- About page with first credits (§16.1).
- i18n module with `en` and a stub `nb`; language picker.
- Storage module, v1 schema, export/import, tests.

### M1: First loop (the smallest thing that's fun)
- Maths game, D1 and D2, full round lifecycle and results screen.
- Loot roll (rarity weights only) and a simple box opening.
- ~12 items from one Kenney kit: blocks, a slope, a floor, a couple of props.
- One world: base plate, place and remove blocks with face snapping,
  stacking, rotation, orbit camera.
- Inventory drawer with counts.
- Everything persists across reloads.

**Done when:** a new player clears a maths round, gets a block, builds with
it, reloads, and it's still there.

### M2: Loot and maths done properly
- All 5 maths difficulties, unlocking, first-clear bonus, mastery bias.
- Pity, performance bonuses, odds panel, better box opening with sound.
- Inventory tabs, hotbar, pick block, undo/redo.
- Walls and multi-cell pieces.
- ~40 items in `basic`, `city`, `characters`.

### M3: Element symbols
- All 5 difficulties, Leitner mastery, periodic table view.
- `nature`, `fantasy` and `creatures` families; creatures wander.

### M4: Knowledge base and typing
- Knowledge base format, `build-content.ts`, a first set of topics in
  English (5–10 topics is enough to start).
- 4 typing difficulties with unlocking, WPM × multiplier tiers,
  keyboard heatmap.
- `tech` family, with cars that drive on roads and boats that sail on water
  and rivers (§10.5); road, water and river terrain pieces.

### M4b: Number target
- D1–D3 with generator, solver in a Web Worker, solutions after the round.
- D4 polynomials with `poly.ts`.
- Mastery tags, drop table.

### M5: Collection, stats, worlds
- Collection page with sources, stats page, multiple worlds with thumbnails.
- Audio pass, keyboard navigation, performance pass against the budget.

### M5b: Daily
- Daily puzzle using knowledge base keywords, and daily goals
  ([§8.6](#86-daily-puzzle-and-goals)).

### M6: Norwegian release
- Complete `nb` strings and content packs, reviewed by a native speaker.
- Norwegian knowledge base topics, covering subjects from Norwegian schools.
- Playtest and tune odds, thresholds and difficulty.

### Later
More games, more families, bigger worlds, touch/phone support, more
languages, optional backend (leaderboards), a real name and domain.

---

## 16. Credits and licences

- Kenney assets are CC0; no attribution needed, but list Kenney on a credits
  page anyway. Don't use the Kenney logo.
- `CREDITS.md` records the source and licence of every asset pack, text and
  data file, including each knowledge base topic.
- Element facts aren't copyrightable, but record the source used.
- Games inspired by other sites must not copy their names, text, styling or
  data.

### 16.1 About and credits page

A short in-site page at `#/about`, linked from the menu and the settings
screen.

- **Contents:** one line on what the site is, then the same credits as
  `CREDITS.md`: art and assets (Kenney first, with a link to
  [kenney.nl](https://kenney.nl)), technology (TypeScript, Vite, Preact,
  Three.js, and the rest of §3), and content sources.
- **Data:** `data/credits.json` holds the entries (name, role key, licence,
  URL). The page renders from it, so adding a credit is a data change.
- **i18n:** headings and role descriptions are i18n keys (`about.*`).
  Names, licences and URLs are not translated. English first, Norwegian in M6.
- External links open in a new tab with `rel="noopener noreferrer"`. No
  logos, no embeds, no calls to other servers (§3 rules).
- Lands in M0 as a placeholder with Kenney and the stack, and grows with
  each kit or content source added.
