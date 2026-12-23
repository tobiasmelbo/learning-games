import { t } from "../../i18n";
import { clearCorrupt, corruptData } from "../../storage/save";
import { Modal } from "../../ui/components";

export function CorruptNotice({ onClose }: { onClose: () => void }) {
  const download = () => {
    const data = corruptData();
    if (!data) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    a.download = "learning-games-corrupt-save.json";
    a.click();
  };
  return (
    <Modal label={t("corrupt.title")} onClose={onClose}>
      <div class="stack">
        <h2>{t("corrupt.title")}</h2>
        <p>{t("corrupt.text")}</p>
        <div class="row">
          <button class="btn" onClick={download}>
            {t("corrupt.download")}
          </button>
          <button class="btn primary" onClick={() => (clearCorrupt(), onClose())}>
            {t("common.ok")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
