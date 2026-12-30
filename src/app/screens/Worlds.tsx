import { useEffect, useState } from "preact/hooks";
import { t } from "../../i18n";
import { getThumb, removeThumb, updateSave } from "../../storage/save";
import { MAX_WORLDS, newWorld } from "../../storage/schema";
import { Modal } from "../../ui/components";
import { go } from "../router";
import { useSave } from "../state";

export function Worlds() {
  const save = useSave();
  const [confirm, setConfirm] = useState<string | null>(null);
  // Read after mount: the Hub saves the current world's thumbnail in its effect,
  // which runs just before this one when the window opens.
  const [, setThumbsRead] = useState(0);
  useEffect(() => setThumbsRead((n) => n + 1), []);
  const create = () => {
    const w = newWorld(t("worlds.defaultName", { n: save.worlds.length + 1 }));
    updateSave((s) => {
      s.worlds.push(w);
      s.activeWorldId = w.id;
    });
    go(`#/world/${w.id}`);
  };
  const rename = (id: string, name: string) =>
    updateSave((s) => {
      const w = s.worlds.find((x) => x.id === id);
      if (w && name.trim()) w.name = name.trim().slice(0, 40);
    });
  const remove = (id: string) => {
    updateSave((s) => {
      const w = s.worlds.find((x) => x.id === id);
      if (!w) return;
      for (const p of w.pieces) s.inventory[p.item] = (s.inventory[p.item] ?? 0) + 1;
      s.worlds = s.worlds.filter((x) => x.id !== id);
      if (!s.worlds.length) s.worlds.push(newWorld(t("worlds.defaultName", { n: 1 })));
      if (s.activeWorldId === id) s.activeWorldId = s.worlds[0]!.id;
    });
    removeThumb(id);
    setConfirm(null);
  };
  const victim = save.worlds.find((w) => w.id === confirm);
  return (
    <div class="page stack">
      <div class="row">
        <p class="muted grow" style={{ margin: 0 }}>
          {t("worlds.intro", { max: MAX_WORLDS })}
        </p>
        <button class="btn primary" disabled={save.worlds.length >= MAX_WORLDS} onClick={create}>
          {t("worlds.create")}
        </button>
      </div>
      <div class="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
        {save.worlds.map((w) => {
          const thumb = getThumb(w.id);
          return (
            <div
              key={w.id}
              class="panel stack"
              style={{ padding: 12, borderColor: w.id === save.activeWorldId ? "var(--accent)" : undefined }}
            >
              <div
                style={{
                  aspectRatio: "16/10",
                  background: "var(--panel-2)",
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                {thumb && (
                  <img src={thumb} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                )}
              </div>
              <NameInput name={w.name} onRename={(name) => rename(w.id, name)} />
              <span class="muted">{t("worlds.pieces", { count: w.pieces.length })}</span>
              <div class="row">
                <button
                  class="btn primary"
                  onClick={() => (updateSave((s) => void (s.activeWorldId = w.id)), go(`#/world/${w.id}`))}
                >
                  {t("worlds.open")}
                </button>
                <button class="btn ghost" onClick={() => setConfirm(w.id)}>
                  {t("worlds.delete")}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {victim && (
        <Modal label={t("worlds.deleteTitle")} onClose={() => setConfirm(null)}>
          <div class="stack">
            <h2>{t("worlds.deleteTitle")}</h2>
            <p>{t("worlds.deleteText", { name: victim.name, count: victim.pieces.length })}</p>
            <div class="row">
              <button class="btn bad" onClick={() => remove(victim.id)}>
                {t("worlds.delete")}
              </button>
              <button class="btn" onClick={() => setConfirm(null)} autoFocus>
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/**
 * A world's name, renamed as you type. It may be empty while you type (to
 * write a new name from scratch); every world still has a name: one left
 * empty gets back the name it had before you started typing.
 */
function NameInput({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  // The name when the field was entered: what an emptied field goes back to.
  const [start, setStart] = useState(name);
  return (
    <input
      value={draft ?? name}
      aria-label={t("worlds.name")}
      maxLength={40}
      onInput={(e) => {
        const v = (e.target as HTMLInputElement).value;
        setDraft(v);
        if (v.trim()) onRename(v);
      }}
      onFocus={() => setStart(name)}
      onBlur={() => {
        if (draft !== null && !draft.trim()) onRename(start);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur();
      }}
      style={{
        fontWeight: 700,
        border: "2px solid var(--line)",
        borderRadius: 8,
        padding: "4px 8px",
      }}
    />
  );
}
