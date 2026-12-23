# Credits

Learning Games (working name) is built on the work of others. Thank you!

The in-site About page (`#/about`) shows the same list, translated. Keep the
two in sync: the page reads from `data/credits.json`, and this file is the
human-readable record. See [DESIGN.md §16](DESIGN.md#16-credits-and-licences).

## Art and assets

| What | By | Licence | Link |
|---|---|---|---|
| 3D models (kits listed below as they are added), UI pieces, fonts | Kenney | CC0 1.0 | [kenney.nl](https://kenney.nl) |

Kenney's assets are public domain (CC0), so credit is not required. We give
it anyway, because the hub would not exist without them. We don't use the
Kenney logo.

Kenney kits in use (name and version from each kit's `License.txt`; all CC0,
all at [kenney.nl/assets](https://kenney.nl/assets)). Models are copied to
`public/models/<kit>/` by the picker (`npm run picker`); add a kit here when
its first model goes in.

| Kit | Version | Used for |
|---|---|---|
| Car Kit | 3.1 | Cars, vans and trucks |
| Castle Kit | 2.0 | Castle walls, towers, siege engines |
| Cube Pets | 2.0 | Animals |
| Factory Kit | 3.0 | Robot arm, hopper, cog, crate, conveyor |
| Food Kit | 2.0 | Giant food |
| Furniture Kit | 2.0 | Furniture, house walls, floors |
| Graveyard Kit | 5.0 | Spooky pieces and figures |
| Holiday Kit | 2.0 | Winter cabin, presents, gingerbread |
| Mini Arcade | 1.2 | Arcade machines, gamer (additional credits: Fleur Keijsers, Guus Vermeulen) |
| Mini Arena | 1.1 | Statue, trophy, weapon rack, guard (additional credit: Tony Schär) |
| Mini Characters | 2.0 | People |
| Mini Dungeon | 2.0 | Potion, banner, orc, hero |
| Mini Forest | 1.0 | Archer, archery target |
| Mini Shop | 2.1 | Shop stands, shopkeeper |
| Nature Kit | 2.1 | Trees, rocks, plants, fences |
| Pirate Kit | 2.1 | Ships, cannons, treasure |
| Platformer Kit | 4.1 | Blocks, slopes, platforms |
| Racing Kit | 2.0 | Roads (also on Mars), grandstand, flags |
| Space Kit | 2.0 | Spacecraft, rockets, astronauts |
| Space Station Kit | 1.0 | Station computer, container, planet table |
| Survival Kit | 2.0 | Camp tent, anvil, firewood, palisade |
| Tower Defense Kit | 2.1 | UFOs |
| Watercraft Kit | 2.1 | Boats |

## Technology

| What | Used for | Licence | Link |
|---|---|---|---|
| TypeScript | Language | Apache-2.0 | [typescriptlang.org](https://www.typescriptlang.org) |
| Vite | Build and dev server | MIT | [vite.dev](https://vite.dev) |
| Preact | User interface | MIT | [preactjs.com](https://preactjs.com) |
| Three.js | 3D hub | MIT | [threejs.org](https://threejs.org) |
| Zod | Save and data validation | MIT | [zod.dev](https://zod.dev) |
| Vitest | Unit tests | MIT | [vitest.dev](https://vitest.dev) |
| Playwright | Browser tests | Apache-2.0 | [playwright.dev](https://playwright.dev) |
| ESLint, Prettier | Code quality | MIT | [eslint.org](https://eslint.org), [prettier.io](https://prettier.io) |
| GitHub Pages | Hosting | (service) | [pages.github.com](https://pages.github.com) |

Check licences again when dependencies are installed; `package.json` is the
source of truth for what ships.

## Content

- **Element data:** facts are not copyrightable. Record the source used here
  when `data/elements.json` is added.
- **Knowledge base topics:** list each topic with its author and licence here
  when it is added.
