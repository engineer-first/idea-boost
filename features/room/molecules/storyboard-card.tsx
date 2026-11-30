"use client";

import { ImageDown, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
  FOLLOW_THROUGH_PANELS_MAX,
  FOLLOW_THROUGH_PANELS_MIN,
  type FollowThroughSection,
} from "@/contracts/outcome-follow-through";
import { storyboardPanels } from "../logic/follow-through-tools";
import { useFollowThroughDraft } from "../logic/use-follow-through-draft";
import {
  Card,
  CardFeedback,
  CardForm,
  type FollowThroughFeedback,
  TextField,
  unavailableClass,
} from "./follow-through-card";

export type StoryboardCardProps = {
  panels: readonly string[];
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  exportFailed: boolean;
  onSave: (panels: string[]) => void;
  /** 手元に見えているコマ（未保存を含む）を画像にする。 */
  onExport: (panels: string[]) => void;
};

/** 全部空なら「まだ書いていない」として保存する。 */
function normalize(panels: readonly string[]): string[] {
  return panels.every((panel) => panel.trim() === "") ? [] : [...panels];
}

/**
 * ストーリーボード（GV Sprint）。決めたアイデアを使う人の体験を 6〜8 コマに分けて書き、
 * 画像で書き出す。
 */
export function StoryboardCard({
  panels,
  saving,
  feedback,
  exportFailed,
  onSave,
  onExport,
}: StoryboardCardProps) {
  const t = useTranslations("app.followThrough.storyboard");
  const { draft, dirty, stale, setDraft, reset } = useFollowThroughDraft<
    string[]
  >([...panels], storyboardPanels);
  const empty = draft.every((panel) => panel.trim() === "");
  // 書いたコマは黙って消さない。最後のコマが空のときだけ消せる。
  const lastWritten = (draft.at(-1) ?? "").trim() !== "";
  const canRemove = draft.length > FOLLOW_THROUGH_PANELS_MIN && !lastWritten;
  const removeHintId = useId();
  return (
    <Card title={t("title")} description={t("description")}>
      <CardForm
        dirty={dirty}
        saving={saving}
        onSubmit={() => onSave(normalize(draft))}
      >
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {draft.map((panel, index) => (
            // コマは位置で決まるので、番号を key にする。
            // biome-ignore lint/suspicious/noArrayIndexKey: コマの番号そのものが識別子。
            <li key={index} className="rounded-lg border border-border p-3">
              <TextField
                multiline
                label={t("panel", { n: index + 1 })}
                value={panel}
                placeholder={t(`hints.${index + 1}` as "hints.1")}
                onChange={(value) =>
                  setDraft(draft.map((item, i) => (i === index ? value : item)))
                }
              />
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className={`min-h-11 ${unavailableClass}`}
            aria-disabled={draft.length >= FOLLOW_THROUGH_PANELS_MAX}
            onClick={() => {
              if (draft.length < FOLLOW_THROUGH_PANELS_MAX)
                setDraft([...draft, ""]);
            }}
          >
            <Plus aria-hidden="true" />
            {t("addPanel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={`min-h-11 ${unavailableClass}`}
            aria-disabled={!canRemove}
            aria-describedby={lastWritten ? removeHintId : undefined}
            onClick={() => {
              if (canRemove) setDraft(draft.slice(0, -1));
            }}
          >
            <Minus aria-hidden="true" />
            {t("removePanel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={`min-h-11 ${unavailableClass}`}
            aria-disabled={empty}
            onClick={() => {
              if (!empty) onExport(draft);
            }}
          >
            <ImageDown aria-hidden="true" />
            {t("export")}
          </Button>
        </div>
        {/* 押せない理由は読み上げで伝える。見た目は破線で伝わるので、制約を常に書かない。 */}
        {draft.length > FOLLOW_THROUGH_PANELS_MIN && lastWritten ? (
          <p id={removeHintId} className="sr-only">
            {t("removePanelHint")}
          </p>
        ) : null}
        {exportFailed ? (
          <p
            role="alert"
            className="rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text"
          >
            {t("exportFailed")}
          </p>
        ) : null}
      </CardForm>
      <CardFeedback
        section="storyboard"
        feedback={feedback}
        stale={stale}
        dirty={dirty}
        onReset={reset}
      />
    </Card>
  );
}
