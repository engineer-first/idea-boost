"use client";

import { CornerUpLeft } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactElement, useState } from "react";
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
import type { RoomStepPhase } from "@/contracts/phase";
import styles from "./restart-writing-confirm-dialog.module.css";

export type RestartWritingTrigger = {
  /** 操作名。送信待ちの間は「切り替え中…」になる。 */
  label: string;
  disabled: boolean;
  busy: boolean;
};

export type RestartWritingConfirmDialogProps = {
  phaseNumber: RoomStepPhase["phase"];
  disabled: boolean;
  pending?: boolean;
  onConfirm: () => void;
  /**
   * 確認を開くボタンを差し替える（上部のステップバーの「個人」など）。
   * 渡さないときは、矢印と操作名を並べたボタンを出す。
   */
  renderTrigger?: (trigger: RestartWritingTrigger) => ReactElement;
};

export function RestartWritingConfirmDialog({
  phaseNumber,
  disabled,
  pending = false,
  onConfirm,
  renderTrigger,
}: RestartWritingConfirmDialogProps) {
  const t = useTranslations("app.boardRestart");
  const locationMessages = useTranslations("app.boardLocation") as (
    key: string,
  ) => string;
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  const waiting = requested && pending;
  // 押す前に「全員で書くステップへ戻る」ことが分かるよう、戻り先を操作名に含め、確認の決定ボタンと同じ言葉にする。
  // 戻り先は番号（1-1）でなく、ステップバーと同じ名前（個人）で言う。番号とステップバーの名前は結びつきにくい（2026-12-03 オーナーの指摘）。
  const step = locationMessages(`stepNames.${phaseNumber}-1`);
  const actionLabel = t("action", { step });
  const label = waiting ? t("switching") : actionLabel;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setRequested(false);
      }}
    >
      <AlertDialogTrigger asChild>
        {renderTrigger ? (
          renderTrigger({
            label,
            disabled: disabled || pending,
            busy: waiting,
          })
        ) : (
          <Button
            type="button"
            variant="outline"
            className={`h-11 shrink-0 text-sm ${styles.trigger}`}
            disabled={disabled || pending}
            aria-busy={waiting || undefined}
          >
            <CornerUpLeft aria-hidden="true" className={styles.icon} />
            <span
              key={label}
              className={`${styles.label} inline-block transition-[opacity,translate] duration-[140ms] starting:translate-y-0.5 starting:opacity-0 motion-reduce:transition-none`}
            >
              {label}
            </span>
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle
            className="text-balance"
            aria-label={t("aria", { step })}
          >
            <span className="inline-block">{t("lead", { step })}</span>
            {locale === "en" ? " " : <wbr />}
            <span className="inline-block">{t("title")}</span>
          </AlertDialogTitle>
          <AlertDialogDescription>{t("description")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="max-[400px]:px-1 max-[400px]:text-sm">
            {t("cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            className="max-[400px]:px-1 max-[400px]:text-sm"
            disabled={disabled || pending}
            onClick={() => {
              if (disabled || pending) return;
              setRequested(true);
              onConfirm();
            }}
          >
            {actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
