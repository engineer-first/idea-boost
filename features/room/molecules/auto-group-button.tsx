"use client";

import { LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { useAnySurfaceOpen } from "@/components/ui/open-surfaces";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import {
  type AutoGroupingRejectReason,
  type AutoGroupingStatus,
  type AutoGroupingStyle,
  AutoGroupingStyleSchema,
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
  // 分け方。渡したときだけカードに選択を出す（既定は「似た内容」で、変えたい人だけが選ぶ）。
  style?: AutoGroupingStyle;
  onStyleChange?: (style: AutoGroupingStyle) => void;
  // bar は進行バーに置く文字つきのボタン、tool は道具欄に置くアイコンのボタン（フリーボード）。
  variant?: "bar" | "tool";
  // tool のとき、ほかの道具と同じ大きさにするクラス。
  triggerClassName?: string;
  // カードを開く向き。道具欄（左の縦の列）からは右に開く。
  side?: "top" | "right";
  // ボタンが見えているか。進め方の案内が覆っている間は false を渡し、吹き出しを待たせる。
  introReady?: boolean;
  // 見えてから吹き出しを出すまでの間（登場の動きが終わるのを待つ）。
  introDelayMs?: number;
};

// 「AI の学習に使われません」を、ボタンが現れたときに吹き出しで出しておく長さ。
const NO_TRAINING_INTRO_MS = 4000;

// ボタンが現れるたびに（部品が付いたときに）、1 度だけ数秒の間 true を返す。
// 同じステップにいる間の状態の変化（計算中 → 完了など）では出し直さない。
// 進め方の案内・招待などの窓が開いている間は待ち、閉じてから出す。出ている間に窓が開いたら、そこで終える。
// enabled は出すかどうかだけを決め、時計は見えるようになったとき（ready）から数える
// （あとから添えられても、見えてから数秒の間だけ出す）。
function useNoTrainingIntro(
  enabled: boolean,
  ready: boolean,
  delayMs: number,
): {
  visible: boolean;
  dismiss: () => void;
} {
  const covered = useAnySurfaceOpen();
  // 登場の動きが終わったか。窓に覆われている間も進める。
  const [due, setDue] = useState(false);
  const [stage, setStage] = useState<"waiting" | "visible" | "done">("waiting");
  // サーバーの描画では出さず、画面に付いてから出す。
  useEffect(() => {
    if (!ready) return;
    if (delayMs === 0) {
      setDue(true);
      return;
    }
    const timer = window.setTimeout(() => setDue(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [ready, delayMs]);
  useEffect(() => {
    if (stage === "waiting" && due && ready && !covered) setStage("visible");
    if (stage === "visible" && covered) setStage("done");
  }, [stage, due, ready, covered]);
  // 消す時計は出ている間だけ持つ。効果が付け直されても出たままにならない。
  useEffect(() => {
    if (stage !== "visible") return;
    const timer = window.setTimeout(
      () => setStage("done"),
      NO_TRAINING_INTRO_MS,
    );
    return () => window.clearTimeout(timer);
  }, [stage]);
  const dismiss = useCallback(
    () => setStage((current) => (current === "visible" ? "done" : current)),
    [],
  );
  return { visible: enabled && stage === "visible" && !covered, dismiss };
}

// カードの 1 グループに見本として出す付箋の枚数。
const SAMPLE_COUNT = 2;

// 整理のステップの下中央（進行バー）か、フリーボードの左の道具欄に置く「AI でグループ分け」。押すと分け方の案をカードで見せ、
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
  style,
  onStyleChange,
  variant = "bar",
  triggerClassName,
  side = "top",
  introReady = true,
  introDelayMs = 0,
}: AutoGroupButtonProps) {
  const t = useTranslations("app.autoGrouping");
  const noTraining = useTranslations("app.aiNoTraining");
  const descriptionId = useId();
  const titleId = useId();
  const styleName = useId();
  const unavailable = status === "unavailable";
  const busy = pending || previewing || status === "computing";
  const description = !connected
    ? t("offline")
    : pending
      ? t("pending")
      : unavailable
        ? t(reason === "limit" ? "limit" : "disabled")
        : t(status);
  // AI を使わない環境では、AI に送らないので添えない。
  const mentionsNoTraining = !(unavailable && reason === "disabled");
  // 進行バーの形では常設せず、ボタンが現れたときに数秒だけ吹き出しで出し、あとは指したときのヒントに含める。
  const intro = useNoTrainingIntro(
    variant === "bar" && mentionsNoTraining,
    introReady,
    introDelayMs,
  );
  const [hintOpen, setHintOpen] = useState(false);
  // 頼まれずに出た吹き出しに Escape を使わせない（盤面の Escape が 2 回要る）。
  // 吹き出しは開いている間 document で Escape を受けるので、その手前の window で消してから先へ通す。
  // 消える動きの間も受けてしまうため、このときだけ動きを省く。
  const [escaped, setEscaped] = useState(false);
  const introVisible = intro.visible;
  const dismissIntro = intro.dismiss;
  useEffect(() => {
    if (!introVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229)
        return;
      flushSync(() => {
        dismissIntro();
        setHintOpen(false);
        setEscaped(true);
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [introVisible, dismissIntro]);
  const noTrainingLine = (
    <span className="inline-flex items-center gap-1">
      <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
      {noTraining("short")}
    </span>
  );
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
    // 枠は置き場所（進行バー・道具欄）が持つ。ここはボタンと説明・案のカードだけにする。
    <>
      <Popover
        open={open}
        onOpenChange={(next) => (next ? onPreview() : onClose())}
      >
        {variant === "tool" ? (
          // 道具欄のほかの道具と同じ形。AI の操作なのでアイコンを AI の色にし、名前はほかの道具と同じツールチップで出す
          // （DESIGN.md のボタン）。
          <Hint label={t("label")} side={side}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={open ? "secondary" : "ghost"}
                size="icon-sm"
                className={triggerClassName}
                disabled={unavailable || !connected}
                aria-label={t("label")}
                aria-busy={busy}
                aria-describedby={descriptionId}
              >
                {busy ? (
                  <LoaderCircle
                    aria-hidden="true"
                    data-testid="auto-group-spinner"
                    className="text-ai motion-safe:animate-spin"
                  />
                ) : (
                  <Sparkles aria-hidden="true" className="text-ai" />
                )}
              </Button>
            </PopoverTrigger>
          </Hint>
        ) : (
          <Hint
            label={
              intro.visible ? (
                noTrainingLine
              ) : mentionsNoTraining ? (
                <span className="flex flex-col gap-1">
                  {description}
                  {noTrainingLine}
                </span>
              ) : (
                description
              )
            }
            open={intro.visible || hintOpen}
            contentClassName={
              escaped ? "data-[state=closed]:hidden" : undefined
            }
            onOpenChange={(next) => {
              setHintOpen(next);
              if (next) setEscaped(false);
              if (!next) intro.dismiss();
            }}
          >
            {/* 押せない間も理由を出せるよう、ヒントは外側の枠で受ける。 */}
            <span className="inline-flex">
              <PopoverTrigger asChild>
                {/* DESIGN.md の AI の操作（`ai`・`button-ai`） */}
                <Button
                  type="button"
                  className="h-11 bg-linear-to-r from-ai to-primary px-4 text-sm font-bold text-primary-foreground hover:brightness-90 disabled:bg-none"
                  disabled={unavailable || !connected}
                  aria-busy={busy}
                  aria-describedby={descriptionId}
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
            </span>
          </Hint>
        )}
        <PopoverContent
          side={side}
          align={side === "right" ? "start" : "center"}
          // スマホ縦でも画面の端に貼りつかないよう、左右の余白（16px）を残す。
          collisionPadding={16}
          aria-labelledby={titleId}
          className="flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
        >
          <h2 id={titleId} className="text-base font-bold">
            {t("proposalTitle")}
          </h2>
          {style !== undefined && onStyleChange ? (
            <div
              role="radiogroup"
              aria-label={t("styleLegend")}
              className="flex gap-1 rounded-lg bg-muted p-1"
            >
              {AutoGroupingStyleSchema.options.map((option) => (
                <label
                  key={option}
                  className="flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-sm text-muted-foreground has-checked:bg-background has-checked:font-bold has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-50"
                >
                  <input
                    type="radio"
                    name={styleName}
                    value={option}
                    className="sr-only"
                    checked={style === option}
                    disabled={!connected || pending}
                    onChange={() => onStyleChange(option)}
                  />
                  {t(`style.${option}`)}
                </label>
              ))}
            </div>
          ) : null}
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
          {variant === "tool" ? <AiNoTrainingNote compact /> : null}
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
        {mentionsNoTraining ? ` ${noTraining("short")}` : null}
      </span>
    </>
  );
}
