"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CARD_ANSWER_MAX, type GraphCard } from "@/contracts/outcome-graph";

export type GraphReadable = { card: GraphCard; number: number };

/**
 * 回答の入ったカードの指示と回答を、省かずに読む。onEdit を渡すと、AI の回答を人が直せる
 * （AI の回答は消さずに残り、直した文を出す）。
 */
export function GraphAnswerDialog({
  readable,
  open,
  onOpenChange,
  onEdit,
  startEditing = false,
}: {
  readable: GraphReadable | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 直した文を保存する。保存できたら true。 */
  onEdit?: (body: string) => Promise<boolean>;
  /** 開いたときから直す形にする（吹き出しの「直す」から開いたとき）。 */
  startEditing?: boolean;
}) {
  const t = useTranslations("app.outcomeGraph");
  const fieldId = useId();
  const answer = readable?.card.answer ?? null;
  const shown = answer ? (answer.edited ?? answer.body) : "";
  const [draft, setDraft] = useState<string | null>(
    startEditing && onEdit ? shown : null,
  );
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save() {
    if (!onEdit || draft === null || draft.trim() === "" || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onEdit(draft.trim());
    setSaving(false);
    if (ok) setDraft(null);
    else setFailed(true);
  }
  return (
    <Dialog
      open={open && readable !== null}
      onOpenChange={(next) => {
        if (!next) {
          setDraft(null);
          setFailed(false);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        data-graph-keep=""
        className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>
            {readable ? t("number", { n: readable.number }) : ""}
          </DialogTitle>
        </DialogHeader>
        {readable ? (
          <div className="space-y-4">
            <p className="whitespace-pre-line text-base font-semibold leading-7">
              {readable.card.instruction}
            </p>
            {answer ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-xs text-muted-foreground">
                    {answer.model
                      ? t("model", { model: answer.model })
                      : t("answer")}
                  </p>
                  {onEdit && draft === null ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      onClick={() => setDraft(shown)}
                    >
                      {t("edit")}
                    </Button>
                  ) : null}
                </div>
                {draft !== null ? (
                  <form
                    className="space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save();
                    }}
                  >
                    <label htmlFor={fieldId} className="sr-only">
                      {t("editField")}
                    </label>
                    <textarea
                      id={fieldId}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      rows={8}
                      maxLength={CARD_ANSWER_MAX}
                      className="w-full resize-y rounded-lg bg-secondary px-3 py-2 text-base leading-7 focus-visible:outline-2 focus-visible:outline-ring"
                    />
                    {failed ? (
                      <p role="alert" className="text-sm text-danger-text">
                        {t("editError")}
                      </p>
                    ) : null}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setDraft(null);
                          setFailed(false);
                        }}
                      >
                        {t("editCancel")}
                      </Button>
                      <Button
                        type="submit"
                        disabled={saving || draft.trim() === ""}
                      >
                        {t("editSave")}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="whitespace-pre-line rounded-lg bg-secondary px-3 py-2 text-base leading-7">
                    {shown}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
