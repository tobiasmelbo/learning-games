import itemsJson from "../../data/items.json";
import kitsJson from "../../data/kits.json";
import familiesJson from "../../data/families.json";
import maths from "../../data/drop-tables/maths.json";
import elements from "../../data/drop-tables/elements.json";
import typing from "../../data/drop-tables/typing.json";
import target from "../../data/drop-tables/target.json";
import magic from "../../data/drop-tables/magic.json";
import griblo from "../../data/drop-tables/griblo.json";
import binary from "../../data/drop-tables/binary.json";
import astronomy from "../../data/drop-tables/astronomy.json";
import advmath from "../../data/drop-tables/advmath.json";
import cloze from "../../data/drop-tables/cloze.json";
import graphs from "../../data/drop-tables/graphs.json";
import units from "../../data/drop-tables/units.json";
import daily from "../../data/drop-tables/daily.json";
import { CatalogSchema, DropTableSchema, KitsSchema, type DropTable, type Item } from "./schema";

/** Every item, including retired ones (saves may still hold them). */
export const allItems: readonly Item[] = CatalogSchema.parse(itemsJson).items;
/** Items that can drop and show in the collection. */
export const items: readonly Item[] = allItems.filter((i) => !i.retired);
export const itemById: ReadonlyMap<string, Item> = new Map(allItems.map((i) => [i.id, i]));
export const families: readonly string[] = familiesJson.families;

const kits = KitsSchema.parse(kitsJson).kits;
/** Model units per cell for a kit (DESIGN.md §6.2); 1 when not set. */
export const kitScale = (kit: string): number => kits[kit]?.scale ?? 1;
/** An item's model scale: its kit's, times its own `scale`. */
export const itemScale = (item: Pick<Item, "kit" | "scale">): number =>
  kitScale(item.kit) * (item.scale ?? 1);

export const dropTables: Readonly<Record<string, DropTable>> = Object.fromEntries(
  [maths, elements, typing, target, magic, griblo, binary, astronomy, advmath, units, cloze, graphs, daily].map((t) => {
    const table = DropTableSchema.parse(t);
    return [table.game, table];
  }),
);

/** URL of an item's model, respecting Vite's base path. */
export const modelUrl = (item: Item): string => import.meta.env.BASE_URL + item.model;
