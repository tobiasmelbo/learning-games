import { useMemo, useState } from "preact/hooks";
import { dropTables, families, items } from "../../catalog";
import { RARITIES, type Item } from "../../catalog/schema";
import { formatDate, formatPercent, t } from "../../i18n";
import { sourcesOf } from "../../loot/sources";
import { Modal, RarityTag, TerrainBadge, itemName, terrainHint } from "../../ui/components";
import { Thumb } from "../../ui/Thumb";
import { useSave } from "../state";

const tierLabel = (tierId: string) => {
  // The daily table has no game of its own (no games.daily.* keys).
  if (tierId === "daily.crate") return t("daily.crate");
  const [game, tier] = tierId.split(".");
  return `${t(`games.${game}.title`)} ${tier?.toUpperCase()}`;
};

export function Collection() {
  const save = useSave();
  const [open, setOpen] = useState<Item | null>(null);
  const placed = useMemo(() => {
    const m: Record<string, number> = {};
    for (const w of save.worlds) for (const p of w.pieces) m[p.item] = (m[p.item] ?? 0) + 1;
    return m;
  }, [save.worlds]);
  const found = items.filter((i) => save.discovered[i.id]).length;
  return (
    <div class="page stack">
      <p>{t("collection.progress", { n: found, total: items.length })}</p>
      {families.map((f) => {
        const list = items
          .filter((i) => i.family === f)
          .sort(
            (a, b) => RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity) || a.id.localeCompare(b.id),
          );
        if (!list.length) return null;
        return (
          <section key={f} class="stack">
            <h2>
              {t(`families.${f}`)}{" "}
              <span class="muted">
                {list.filter((i) => save.discovered[i.id]).length}/{list.length}
              </span>
            </h2>
            <div class="grid-cards">
              {list.map((i) => {
                const known = !!save.discovered[i.id];
                return (
                  <button
                    key={i.id}
                    class={`panel stack rarity ${i.rarity}`}
                    style={{
                      position: "relative",
                      padding: 8,
                      borderColor: "var(--rc)",
                      alignItems: "center",
                      cursor: "pointer",
                    }}
                    onClick={() => setOpen(i)}
                  >
                    <Thumb item={i} locked={!known} />
                    {known && <TerrainBadge item={i} />}
                    <span style={{ fontSize: "var(--fs-s)", fontWeight: 600 }}>
                      {known ? itemName(i.id) : "???"}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      {open && (
        <Detail
          item={open}
          known={!!save.discovered[open.id]}
          at={save.discovered[open.id]}
          owned={(save.inventory[open.id] ?? 0) + (placed[open.id] ?? 0)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Detail({
  item,
  known,
  at,
  owned,
  onClose,
}: {
  item: Item;
  known: boolean;
  at?: string;
  owned: number;
  onClose: () => void;
}) {
  const sources = sourcesOf(item.id, dropTables, items);
  return (
    <Modal label={known ? itemName(item.id) : "???"} onClose={onClose}>
      <div class="stack" style={{ alignItems: "center", textAlign: "center" }}>
        <Thumb item={item} size={140} locked={!known} />
        <h2>{known ? itemName(item.id) : "???"}</h2>
        <RarityTag rarity={item.rarity} />
        {known && terrainHint(item) && (
          <span class="road-note">
            <TerrainBadge item={item} /> {terrainHint(item)}
          </span>
        )}
        {known && <p class="muted">{t("collection.owned", { count: owned, date: formatDate(at!) })}</p>}
        <div style={{ width: "100%" }}>
          <h3>{t("collection.sources")}</h3>
          {sources.length ? (
            <table class="odds">
              <tbody>
                {sources.map((s) => (
                  <tr key={s.tierId}>
                    <td>{tierLabel(s.tierId)}</td>
                    <td class="num">{formatPercent(s.chance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p class="muted">{t("collection.noSource")}</p>
          )}
        </div>
        <button class="btn" onClick={onClose}>
          {t("common.close")}
        </button>
      </div>
    </Modal>
  );
}
