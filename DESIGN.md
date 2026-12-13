# Learning Games: Design Document

Status: draft v0.2 (2026-12-13). This is the source of truth for what to build.
"Learning Games" is a working name; it will change once a domain is chosen.

> **For Claude Code:** read this whole document before writing code. Build one
> milestone at a time ([§15](#15-build-order-and-milestones)), keep every
> milestone shippable, and don't build ahead. Items marked **[OPEN]** are
> proposals that are not decided yet. Build them as written unless told
> otherwise, keep the data formats intact, and leave a `TODO(design):` comment
> so they're easy to change.

---

## 0. Open questions

These are guesses made to keep the doc complete. Each is marked **[OPEN]**
where it appears. Answers change the doc, not the architecture.

1. **Block families per game.** Proposed: maths → city/modern, typing →
   tech/industry, elements → nature/fantasy. Creatures from elements,
   characters from maths and typing, ground and basic blocks from all.
   ([§6.2](#62-families))
2. **Clear thresholds.** Maths: answer all 10 before the timer runs out.
   Elements: 10 of 12 correct in time. Typing: 90% accuracy.
   ([§8](#8-games))
3. **Drop weights, pity threshold (10 clears), bonus multipliers, typing WPM
   bands and difficulty multipliers.** All starting values to tune by
   playtesting. ([§7](#7-loot-system), [§8.4](#84-game-3-typing))
4. **World size.** Proposed 32×32 cells, 12 levels high. ([§10.1](#101-world-model))
5. **Worlds and inventory.** Proposed: up to 5 worlds, one shared inventory;
   deleting a world returns its pieces. ([§10.6](#106-multiple-worlds))
6. **Daily feature.** Wanted: daily goals, possibly a daily minigame such as
   a friendly hangman. Rewards, word source and exact goals are open. No
   mechanic that punishes missing a day. ([§8.5](#85-daily-puzzle-and-goals))
7. **Anything beyond building.** Not answered. Proposed: purely creative.
   Creatures wander, nothing produces resources.
8. **Element answer format.** Proposed: 4-choice multiple choice at every
   level. Typing the name could be an extra mode later. ([§8.3](#83-game-2-element-symbols))
9. **Typing language separate from UI language** (e.g. Norwegian UI, English
   typing). Proposed: yes, as a setting.
10. **Tech stack and hosting.** Proposed: TypeScript, Vite, Preact, Three.js,
    GitHub Pages. ([§3](#3-tech-stack))
11. **Placement test.** Proposed: short optional test per game that unlocks
    the right difficulty, so strong players skip easy levels. ([§8.1](#81-shared-game-rules))
12. **Copy-paste transfer code** in addition to file export. ([§11.4](#114-exportimport-format))
13. **Sources and licences** for the Norwegian element names.
14. **Knowledge base.** Format, topic list, and how content is written
    (by the person, generated with AI and reviewed, or both), plus who checks
    facts and the Norwegian versions. ([§12.3](#123-knowledge-base))

---

## 1. Vision

A website where you play short learning games and, by playing them, collect
blocks, buildings, characters and creatures to build your own 3D worlds.

- **The games teach.** Each game trains a real skill: mental maths, the
  chemical element symbols, and typing. More games come later.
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
| Characters | No avatar. Characters and creatures are collectible and placeable. Animals walk around. |
| Rounds | 30 s to 1 min. One item per successful round. |
| Maths | 5 difficulties. A task and a number input. Includes powers. Finish the set before the timer runs out. |
| Elements | 5 difficulties. Symbol → name only. Common elements first; the top level samples all 118. |
| Typing | 30 s test, 4 difficulties (short words → all words → paragraphs → full passage race). Loot tier = WPM × difficulty multiplier. |
| Daily | Daily goals and a daily puzzle (e.g. a friendly hangman). Details open. |
| Knowledge base | One shared base of topic texts, explanations and keywords (school subjects and science). It feeds the typing texts and the daily puzzle words, and later other games. |
| Visual style | Clean, flat, rounded rectangles, matching Kenney's simple look. |

---

## 3. Tech stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | |
| Build/dev | Vite | Static output in `dist/`. |
| 3D | Three.js | Pin the version at install. `GLTFLoader`, `InstancedMesh`. |
| UI | Preact + `@preact/preset-vite` | **[OPEN]** Small and React-compatible. Alternatives: React, Svelte, vanilla TS. |
| State | Small typed store around the save object | Zustand works with Preact; a hand-written store is fine too. |
| Validation | Zod | Validates saves on load and import, and data files in tests. |
| Tests | Vitest for logic; Playwright for a few smoke tests | Loot, generators, scoring, grid rules and migrations need unit tests. |
| Lint/format | ESLint + Prettier | |
| Deploy | GitHub Pages via GitHub Actions | **[OPEN]** Netlify or Cloudflare Pages work too, and make a custom domain easy. Set Vite `base` accordingly. |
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
│  └─ drop-tables/{maths,elements,typing}.json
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
│  │  ├─ shared/                    # run lifecycle, timer, results, placement test
│  │  ├─ maths/
│  │  ├─ elements/
│  │  └─ typing/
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
Hub ─► Play ─► Game home ─► (first time: optional placement test)
                        ─► pick difficulty ─► Round ─► Results ─► Box opening ─► back
Hub ─► Inventory (drawer while building)
Menu ─► Worlds · Collection · Stats · Settings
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
| `#/settings` | Language, typing language, sound, graphics, export/import, reset |

Keyboard shortcuts matter on PC: `Enter` to start/replay a round, `Esc` to
leave, number keys for multiple choice, build hotkeys in the hub.

**Starter kit:** a new save gets a handful of common blocks so the first
world isn't empty. **[OPEN]** exact contents.

---

## 6. Items, families and categories

### 6.1 Concepts

- **Item:** anything that goes in the inventory and can be placed.
- **Category:** how the inventory and collection group items:
  `block`, `slope`, `wall`, `floor`, `building`, `nature`, `prop`,
  `character`, `creature`.
- **Shape:** how an item sits in the grid ([§10.2](#102-piece-shapes)).
- **Family:** the theme an item belongs to; families tie items to games.
- **Rarity:** `common`, `uncommon`, `rare`, `epic`, `legendary`.

### 6.2 Families

**[OPEN]** proposal, following the person's idea that maths and typing give
modern/tech items and elements give nature/fantasy/biology.

| Family | Fed by | Kenney source (verify on kenney.nl) | Example items |
|---|---|---|---|
| `basic` | all games | Nature Kit, Platformer Kit blocks | grass block, dirt, stone, slopes, sand, water |
| `city` | maths | City Kit (Roads, Suburban, Commercial) | road, house, shop, skyscraper |
| `tech` | typing | City Kit Industrial, Car Kit, Space Kit | factory, car, antenna, rocket |
| `nature` | elements | Nature Kit | trees, rocks, flowers, crystals |
| `fantasy` | elements | Castle Kit, Fantasy Town Kit | tower, castle wall, wizard hut |
| `creatures` | elements | Kenney animal/creature packs | cat, sheep, fish, dragon-like |
| `characters` | maths, typing | Kenney character packs | townsfolk, workers, astronaut |

An item can drop from more than one place: a table lists families **and**
can `include` single items from other families. The collection page shows
every source ([§9.2](#92-collection-page)).

The asset research recommends the 2024–25 Kenney 3D remakes for one shared
look, with the Island and City kits as the best-covered sets
([research report](https://claude.ai/artifact/DCTWaHRVeKSB6EVt7Z4wmY)).
Different Kenney kits use different unit sizes, so `data/kits.json` stores a
scale and offset per kit to fit the grid.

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
      "stack": [1, 1]
    }
  ]
}
```

- `id` is `<family>.<snake_case_name>` and never changes once shipped (saves
  refer to it). To retire an item, set `"retired": true`.
- `size` is `[width, height, depth]` in cells/levels at rotation 0.
- `stack` is `[min, max]` copies per drop. Basic blocks drop in stacks so
  players can actually build terrain.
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
    { "id": "typing.t5", "minScore": 80, "weights": { "common": 35, "uncommon": 33, "rare": 20, "epic": 10, "legendary": 2 } }
  ]
}
```

All numbers are **[OPEN]** starting values.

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
grey, uncommon green, rare blue, epic purple, legendary gold. Respect
`prefers-reduced-motion`.

### 7.7 Honesty rules

- Odds for every tier are one click away, before and after playing.
- No purchases, no currency, no limited-time items.
- Daily goals and the daily puzzle ([§8.5](#85-daily-puzzle-and-goals)) reward
  showing up, but nothing is lost by missing a day.

---

## 8. Games

### 8.1 Shared game rules

**Round lifecycle** (shared shell in `games/shared/`):
`ready (press Enter) → 3 s countdown → round → results → (if cleared) box opening`.

Rounds last 30 s to 1 min. Two kinds:

- **Set rounds** (maths, elements): a fixed set of tasks and a time limit.
  Finish quickly and the round ends early. Run out of time and the round is
  lost.
- **Timed rounds** (typing): always 30 s; the result decides the reward.

**Clear rule.** Only a clear drops a box. Lost or abandoned rounds give
nothing, but they still count as "played" in stats.

**Round result** (every game produces this; loot and stats consume it):

```ts
interface RoundResult {
  game: "maths" | "elements" | "typing";
  difficulty: number;        // 1-5 for maths/elements, 1-4 for typing
  tierId: string;            // drop tier, e.g. "maths.d3" or "typing.t4"
  cleared: boolean;
  accuracy: number;          // 0..1
  score: number;             // game-specific, higher is better
  durationMs: number;
  flawless: boolean;
  personalBest: boolean;
}
```

**Unlocking.** Difficulty *n+1* unlocks after the first clear of *n*.

**Placement test** (**[OPEN]**). Offered the first time a game is opened,
skippable, retakeable from the game home. About 1–2 minutes, adaptive: start
in the middle, step up after a streak of right answers, step down after
misses. Unlocks every difficulty up to the one the player handled. No loot.

**Mastery bias.** Each game tracks what the player gets wrong and mixes more
of it into later rounds. This is the learning layer under the game layer.

### 8.2 Game 1: Mental maths

A task is shown (e.g. `7 × 8`, `2⁵`, `25% of 80`) with a number input below.
The input is focused automatically. **When the typed answer is correct, the
next task appears immediately** (no Enter). If the typed answer has as many
digits as the right answer and is wrong, the input flashes red and clears;
that counts as a mistake, and the player tries again.

- **Round:** 10 tasks.
- **Clear:** all 10 answered before the time limit. **[OPEN]**
- **Score:** time taken (lower is better; stored as `bestTimeMs`).
- **Flawless:** no mistakes.
- Answers are always integers (negative allowed from D4). Input accepts
  digits and a leading minus only.

| Difficulty | Tasks | Time limit |
|---|---|---|
| D1 | + and − within 20, no negative results | 45 s |
| D2 | + and − within 100; × tables 2–10 | 60 s |
| D3 | + and − with 3-digit numbers; × up to 12 × 12; exact ÷; squares 1–12 | 60 s |
| D4 | 2-digit × 1-digit; 3-digit ÷ 1-digit; negatives; squares to 20; cubes to 5; powers of 2 to 2¹⁰ | 60 s |
| D5 | 2-digit × 2-digit; percentages with integer answers; mixed powers (3⁴, 5³); square roots of perfect squares | 60 s |

Starting values, to tune. Tasks come from per-difficulty generators in
`games/maths/generators.ts` (pure, seedable, unit-tested). Each task has a
**skill tag** (e.g. `mul.7`, `add.carry`, `pow.2`). **Mastery:** track error
rate and average time per skill tag; about 30% of each round comes from the
player's weakest tags at that difficulty.

### 8.3 Game 2: Element symbols

The player sees a **symbol** and picks the element's **name**.

- **Round:** 12 symbols.
- **Answer format:** 4 choices, also selectable with keys `1`–`4`.
  **[OPEN]** a typed-name mode later.
- **Clear:** at least 10 of 12 correct before the time limit (45 s). **[OPEN]**
- **Score:** correct answers, then time as a tiebreaker.
- **Flawless:** 12/12.
- After a wrong answer, show the right one for about 1 s (the timer keeps
  running), so the player learns it.
- At higher difficulties, distractors get harder: names that start the same
  way or elements with similar symbols (e.g. for `Na`: Nitrogen, Neon,
  Nickel).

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

The exact lists are **[OPEN]**; put them in the JSON so they're easy to move.
**Mastery:** a Leitner box (1–5) per element; right moves it up, wrong moves
it to 1. About half of each round comes from the lowest boxes in the pool.
The game home shows a small periodic table coloured by mastery.

**Content:** `content/shared/elements.json` holds `number`, `symbol`, `level`.
Names are per language in `content/<lang>/elements.json` (English "Sodium",
Norwegian "Natrium"). **[OPEN]** Norwegian names must be checked against a
reliable Norwegian source.

### 8.4 Game 3: Typing

A simple, clean typing test. Always **30 seconds**, or until the text is
done. Live colouring of correct and wrong letters, a caret, a countdown.

**Text source.** The paragraphs come from the knowledge base
([§12.3](#123-knowledge-base)), so students type real facts while they
practise. `scripts/build-content.ts` runs as a prebuild step and derives word
pools from all paragraphs: lowercase, punctuation stripped, de-duplicated,
split into short words (≤ 5 letters) and all words. **[OPEN]** let the player
pick a topic for Hard/Expert.

| Difficulty | Text | Multiplier |
|---|---|---|
| 1 Easy | random short words, lowercase, no punctuation | ×0.8 |
| 2 Medium | random words of any length, lowercase, no punctuation | ×1.0 |
| 3 Hard | real paragraphs with capitals and punctuation (`. , ' ? !`) | ×1.2 |
| 4 Expert | race mode: one whole passage, as written; finish it before 30 s if you can | ×1.4 |

- **WPM:** `(characters in correctly typed words, including spaces / 5) / minutes`.
  Also show accuracy and raw WPM.
- **Clear:** accuracy at least 90% and the round reached the end (30 s or
  passage done). **[OPEN]**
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

**Typing language** is a separate setting from the UI language (**[OPEN]**).
Content licence: don't copy text or word lists from other typing sites.

### 8.5 Daily puzzle and goals

**[OPEN]** in the details; the person wants a daily feature and suggested a
friendlier hangman.

**Daily puzzle (proposal):** a word-guessing game in the spirit of hangman,
without the gallows. A picture builds up or a little creature gets closer to
a treat with each correct letter; wrong guesses use up "tries" (e.g. 6),
shown as something harmless like balloons popping.

- One puzzle per day, the same for every player on that date. The word is
  chosen from a list in `content/<lang>/daily.json` with a PRNG seeded by
  the local date, so it works without a server.
- Words are **keywords from the knowledge base** ([§12.3](#123-knowledge-base)),
  with the topic as a hint ("Biology"). After solving (or failing), the
  player sees the keyword's short explanation and can read the paragraph it
  comes from. The build script collects all keywords marked `daily: true`
  into the daily list.
- Played on the keyboard; letters can also be clicked. Keywords can contain
  æ, ø, å, spaces and hyphens; spaces and hyphens are shown from the start.
- Solving it gives a **daily box** (**[OPEN]** which tier/families; perhaps
  a small chance at a daily-only item).
- If you miss a day, nothing happens. Past days can't be replayed
  (**[OPEN]**).

**Daily goals (proposal):** 2–3 small goals each day, generated from the
date, e.g. "Clear 3 maths rounds", "Reach 40 WPM", "Get 12/12 in elements".
Each finished goal gives a box; finishing all of them gives a bonus box.
Goals should nudge players across all games and toward their weak spots.

Save: `daily: { date: string; puzzle: { guesses: string[]; solved: boolean };
goals: { id: string; progress: number; done: boolean }[] }`, reset when the
date changes. Stats track days played and puzzles solved, but there is no
streak counter that resets.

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
- Thumbnails rendered at runtime from the GLB to an offscreen canvas and
  cached. **[OPEN]** or pre-render PNGs with a build script.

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

- A fixed 3D grid: **32 × 32 cells, 12 levels high** (**[OPEN]**, easy to
  change in one constant; keep it small for now).
- A world starts with a flat base plate at level 0 (a free, non-removable
  ground) so there's always something to build on. **[OPEN]** base style.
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
| `creature` / `character` | one cell, moves at runtime | no | needs standable ground |

Rules (all in `hub/world.ts`, pure functions with unit tests):

- Volume pieces can't overlap. Walls can't share the same edge.
- A piece above level 0 needs support: at least one cell under its footprint
  must be the top of a `block` or a `floor`.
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

### 10.5 Creatures and characters

- Placed like props, but move at runtime.
- **Wander:** pick a random neighbouring cell with standable ground and no
  blocking piece, walk there (model's walk animation if it has one, else a
  little hop), idle 1–5 s, repeat. They can step up or down one level on
  slopes and stay within a few cells of where they were placed.
- Clicking one shows its name and a short, translatable flavour line.
- Only the placement cell is saved, not the runtime position.

### 10.6 Multiple worlds

- A player can have several worlds (**[OPEN]** proposed max 5) and name them.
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

A hidden debug overlay (`?debug`) shows fps and draw calls.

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
    typingLocale: string;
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
  };
  daily: DailyState;                         // see §8.5
  history: RoundLog[];                       // last 200 only
}

interface GameProgress {
  unlocked: number;                          // highest unlocked difficulty
  placementDone: boolean;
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

**[OPEN]** Also offer a copy-paste transfer code (compressed base64), handy
on school PCs where downloads are awkward.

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
| `content/<lang>/elements.json` | `{ "H": "Hydrogen", "He": "Helium", ... }` |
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
  ([§8.5](#85-daily-puzzle-and-goals)).
- Later: a "learn more" reader, quiz games built from the keywords, links from
  collection items to related topics.

**Format (proposal, [OPEN]):** one file per topic and language.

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

**Content sourcing [OPEN]:** write by hand, generate with an AI model and
review by hand, or both. Whatever the method, facts must be checked before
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
  accent colour (maths blue, elements green, typing orange **[OPEN]**).
- Accessible contrast, visible focus rings, everything reachable by keyboard.

---

## 15. Build order and milestones

Each milestone ends with a deploy and something playable.

### M0: Skeleton
- Vite + TS + Preact + Three.js, ESLint, Prettier, Vitest, Playwright.
- GitHub Actions: lint, test, build, deploy.
- Hash router with placeholder screens; design tokens; base UI components.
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
- All 5 maths difficulties, unlocking, mastery bias, placement test.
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
- 4 typing difficulties, WPM × multiplier tiers,
  keyboard heatmap, typing language setting.
- `tech` family.

### M5: Collection, stats, worlds
- Collection page with sources, stats page, multiple worlds with thumbnails.
- Audio pass, keyboard navigation, performance pass against the budget.

### M5b: Daily
- Daily puzzle using knowledge base keywords, and daily goals
  ([§8.5](#85-daily-puzzle-and-goals)).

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
