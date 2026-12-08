"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  AutoGroupingRejectReason,
  AutoGroupingStatus,
} from "@/contracts/auto-grouping";
import type { AutoGroupProposal } from "../logic/use-auto-grouping";
import { AiNoTrainingNote } from "./ai-no-training-note";

export type AutoGroupButtonProps = {
  status: AutoGroupingStatus;
  reason: "disabled" | "limit" | null;
  // 「これにする」を送って結果を待っている。
  pending: boolean;
  connected: boolean;
  // 案のカードを開いているか。
  open: boolean;
  // 案を頼んで待っている。
  previewing: boolean;
  proposal: AutoGroupProposal | null;
  proposalError: AutoGroupingRejectReason | null;
  onPreview: () => void;
  onClose: () => void;
  onApply: () => void;
};

// カードの 1 グループに見本として出す付箋の枚数。
const SAMPLE_COUNT = 2;

// 整理のステップの下中央に置く「AI でグループ分け」。押すと分け方の案をカードで見せ、
// 「これにする」で初めて付箋が動く（勝手に動かさない）。状態は文言を変えず、アイコンと説明で伝える。
export function AutoGroupButton({
  status,
  reason,
  pending,
  connected,
  open,
  previewing,
  proposal,
  proposalError,
  onPreview,
  onClose,
  onApply,
}: AutoGroupButtonProps) {
  const t = useTranslations("app.autoGrouping");
  const descriptionId = useId();
  const titleId = useId();
  const unavailable = status === "unavailable";
  const busy = pending || previewing || status === "computing";
  const description = !connected
    ? t("offline")
    : pending
      ? t("pending")
      : unavailable
        ? t(reason === "limit" ? "limit" : "disabled")
        : t(status);
  const groups = proposal?.groups ?? [];
  const canApply =
    connected &&
    !pending &&
    !previewing &&
    proposalError === null &&
    groups.length > 0;
  const notice = previewing
    ? t("previewing")
    : proposalError !== null
      ? t(`reason.${proposalError}`)
      : proposal && groups.length === 0
        ? t("noGroups")
        : null;
  return (
    // 枠は置き場所（下部中央の進行バー）が持つ。ここはボタンと説明・案のカードだけにする。
    <>
      <Popover
        open={open}
        onOpenChange={(next) => (next ? onPreview() : onClose())}
      >
        <PopoverTrigger asChild>
          {/* DESIGN.md の AI の操作（`ai`・`button-ai`） */}
          <Button
            type="button"
            className="h-11 bg-linear-to-r from-ai to-primary px-4 text-sm font-bold text-primary-foreground hover:brightness-90 disabled:bg-none"
            disabled={unavailable || !connected}
            aria-busy={busy}
            aria-describedby={descriptionId}
            title={description}
          >
            {busy ? (
              <LoaderCircle
                aria-hidden="true"
                data-testid="auto-group-spinner"
                className="motion-safe:animate-spin"
              />
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            {t("label")}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="center"
          // スマホ縦でも画面の端に貼りつかないよう、左右の余白（16px）を残す。
          collisionPadding={16}
          aria-labelledby={titleId}
          className="flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
        >
          <h2 id={titleId} className="text-base font-bold">
            {t("proposalTitle")}
          </h2>
          <div role="status" className="text-sm empty:hidden">
            {notice === null ? null : (
              <p className="flex items-center gap-2">
                {previewing ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 shrink-0 motion-safe:animate-spin"
                  />
                ) : null}
                {notice}
              </p>
            )}
          </div>
          {groups.length > 0 && !previewing ? (
            <ul className="flex max-h-[min(50vh,22rem)] flex-col gap-2 overflow-y-auto">
              {groups.map((group) => (
                <li
                  key={`${group.name}:${group.notes[0]?.id ?? ""}`}
                  className="rounded-lg border border-border px-3 py-2"
                >
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold">{group.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {t("count", { count: group.notes.length })}
                    </span>
                  </p>
                  <ul className="mt-1 flex flex-col gap-0.5 text-sm text-muted-foreground">
                    {group.notes.slice(0, SAMPLE_COUNT).map((note) => (
                      <li key={note.id} className="line-clamp-2">
                        {note.content}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("close")}
            </Button>
            {proposalError === "failed" ? (
              // AI が失敗したときだけ、カードの中で案を頼み直せるようにする。
              <Button type="button" variant="outline" onClick={onPreview}>
                {t("retry")}
              </Button>
            ) : null}
            {/* 案を受け入れて付箋を動かす操作。AI に頼む操作ではないので主ボタンにする。 */}
            <Button
              type="button"
              className="font-bold"
              disabled={!canApply}
              aria-busy={pending}
              onClick={onApply}
            >
              {pending ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="motion-safe:animate-spin"
                />
              ) : null}
              {t("apply")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
      {/* AI を使わない環境では、AI に送らないので添えない。 */}
      {unavailable && reason === "disabled" ? null : (
        <AiNoTrainingNote compact className="px-1 max-[639px]:justify-center" />
      )}
    </>
  );
}
