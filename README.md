# learning-games
Play educational games, get rewards and build your world.

See [DESIGN.md](DESIGN.md) for the full design.

## Asset picker

`npm run picker` opens a local page (http://localhost:5174) for choosing
Kenney models. It scans the raw Kenney downloads, shows their previews, and
lets you tag each model with category, rarity, surface (shape) and footprint.
Saving writes `data/items.json` and `data/kits.json` (scale per kit), and
copies the chosen GLBs, with their textures, into `public/models/<kit>/`.

A 3D preview shows the selected model in the grid: the blue box is the
footprint (the cells it claims), the dashed orange box the model's real size.
Set the kit scale first, then use "Fit footprint to model" or type the size.
Run `npm install` once before the first use (it installs Three.js).

The raw downloads are not committed. The picker looks for them in
`./kenney_raw`, then `../kenney_raw`; use `--raw <dir>` or `KENNEY_RAW` to
point elsewhere.
