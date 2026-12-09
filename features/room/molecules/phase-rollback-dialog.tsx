"use client";

import { Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { defaultStepKeyOf } from "@/contracts/flow-steps";
import type { RoomPhase } from "@/contracts/phase";
import { useCustomMapStepName } from "./idea-map-settings-context";

export type PhaseRollbackDialogProps = {
  phase: RoomPhase;
  target: RoomPhase;
  disabled: boolean;
  onConfirm: () => void;
};

export function PhaseRollbackDialog({
  phase,
  target,
  disabled,
  onConfirm,
}: PhaseRollbackDialogProps) {
  const t = useTranslations("app.boardRollback");
  const customMapStepName = useCustomMapStepName();
  const phaseMessages = useTranslations("app.boardLocation") as (
    key: string,
  ) => string;
  const [open, setOpen] = useState(false);
  const [finalConfirmation, setFinalConfirmation] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // 戻り先のボタンは、番号でなくステップバーと同じ名前で言う（2026-12-03 オーナーの指摘）。
  // 名前は種類から引く（並べ替えたルームでは、位置の番号と既定のステップが食い違う）。
  const targetName =
    target.kind === "step"
      ? phaseMessages(`stepNames.${defaultStepKeyOf(target)}`)
      : t("lobby");
  const phaseLabel = (value: RoomPhase) =>
    value.kind === "step"
      ? `${value.phase}-${value.step} ${defaultStepKeyOf(value) === "3-3" && customMapStepName ? customMapStepName : phaseMessages(`fullSteps.${defaultStepKeyOf(value)}`)}`
      : phaseMessages("waiting");
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setFinalConfirmation(false);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 justify-start"
          disabled={disabled}
        >
          <Undo2 className="size-4" aria-hidden="true" />
          {t("button")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        data-phase-rollback-dialog
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md"
      >
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle>
            {finalConfirmation ? t("warning") : t("button")}
          </AlertDialogTitle>
          <AlertDialogDescription className="leading-relaxed">
            {finalConfirmation ? (
              t("confirm")
            ) : (
              <>
                {t("description")}
                <br />
                {t("changes")}
                <span className="whitespace-nowrap">
                  <strong className="font-semibold text-foreground">
                    {t("changesEnd")}
                  </strong>
                  {t("period")}
                </span>
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!finalConfirmation && (
          <div className="rounded-lg bg-muted p-4">
            <p className="mb-1 text-xs leading-relaxed text-muted-foreground">
              {t("from", { phase: phaseLabel(phase) })}
            </p>
            <p className="font-semibold">
              {t("to", { phase: phaseLabel(target) })}
            </p>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" ref={cancelRef}>
            {t("cancel")}
          </AlertDialogCancel>
          {finalConfirmation ? (
            <AlertDialogAction
              className="min-h-11"
              disabled={disabled}
              onClick={onConfirm}
              variant="destructive"
            >
              {t("return", { step: targetName })}
            </AlertDialogAction>
          ) : (
            <Button
              className="h-12 w-full font-bold"
              type="button"
              disabled={disabled}
              onClick={() => {
                setFinalConfirmation(true);
                cancelRef.current?.focus();
              }}
            >
              {t("return", { step: targetName })}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
