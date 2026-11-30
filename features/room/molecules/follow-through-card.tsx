"use client";

import { Check, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  type Ref,
  useId,
  useState,
} from "react";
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
import {
  FOLLOW_THROUGH_TEXT_MAX,
  type FollowThroughSection,
  type FollowThroughUpdate,
} from "@/contracts/outcome-follow-through";

/** 版は container が付ける。view は区画と値だけを返す。 */
export type FollowThroughEdit = FollowThroughUpdate extends infer Update
  ? Update extends FollowThroughUpdate
    ? Omit<Update, "revision">
    : never
  : never;
/**
 * 直前に保存したカードの結果。知らせはそのカードの保存ボタンの近くに出す。
 * outdated は、一覧の操作をほかの人の変更に当て直せなかったとき（消された一歩など）。
 */
export type FollowThroughFeedback = {
  section: FollowThroughSection;
  kind: "saved" | "error" | "outdated";
} | null;

export const fieldClass =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const cardClass = "rounded-lg border border-border bg-card p-4 sm:p-6";
// 選んだ状態は主色を使わず、線と面と太字で示す（DESIGN.md の色・状態）。
export const pillClass =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border px-4 text-base has-checked:border-foreground has-checked:bg-muted has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring";
export const toggleClass =
  "inline-flex min-h-11 items-center rounded-full border border-border px-4 text-base aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:font-semibold aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
// 押せない間も disabled にしない。押した直後に disabled にするとブラウザがフォーカスを外すため、
// aria-disabled で伝え、操作は送信側で止める。見た目は Button の disabled と同じにする。
export const unavailableClass =
  "aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:border-line-strong aria-disabled:bg-background aria-disabled:text-muted-foreground aria-disabled:shadow-none aria-disabled:hover:bg-background aria-disabled:active:translate-y-0";

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  max = FOLLOW_THROUGH_TEXT_MAX,
  multiline = false,
  rows,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  max?: number;
  multiline?: boolean;
  /** 複数行のとき、最初から見せる行数。 */
  rows?: number;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className={`${fieldClass} min-h-24`}
          rows={rows}
          value={value}
          maxLength={max}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          className={fieldClass}
          value={value}
          maxLength={max}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

/**
 * カードの知らせ。「保存しました」は常にある読み上げ領域（見た目は隠す）に入れ、
 * 見た目の表示は別に出す。失敗と重なりはその場に出す。
 */
export function CardFeedback({
  section,
  feedback,
  stale,
  dirty = false,
  onReset,
}: {
  section: FollowThroughSection;
  feedback: FollowThroughFeedback;
  stale: boolean;
  /** 保存した後にまた書き換えたら、「保存しました」を消す。 */
  dirty?: boolean;
  onReset?: () => void;
}) {
  const t = useTranslations("app.followThrough");
  const mine = feedback?.section === section ? feedback.kind : null;
  const saved = mine === "saved" && !stale && !dirty;
  return (
    <>
      <p role="status" className="sr-only">
        {saved ? t("saved") : ""}
      </p>
      {saved ? (
        <p
          aria-hidden="true"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground"
        >
          <Check className="size-4" />
          {t("saved")}
        </p>
      ) : null}
      {mine === "error" || mine === "outdated" ? (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text"
        >
          {mine === "error" ? t("saveError") : t("outdated")}
        </p>
      ) : null}
      {stale ? (
        <div className="space-y-2 rounded-lg bg-warning-soft px-4 py-3 text-base text-warning">
          <p role="status">{t("conflict")}</p>
          {onReset ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={onReset}
            >
              {t("useLatest")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function Card({
  title,
  description,
  headingRef,
  children,
}: {
  title: string;
  description?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cardClass}>
      <h3
        id={id}
        ref={headingRef}
        tabIndex={-1}
        className="text-base font-bold focus-visible:outline-none"
      >
        {title}
      </h3>
      {description ? (
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      ) : null}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

/** カードの入力と保存ボタン。Enter でも保存できるよう form にする。 */
export function CardForm({
  dirty,
  saving,
  onSubmit,
  children,
}: {
  dirty: boolean;
  saving: FollowThroughSection | null;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("app.followThrough");
  return (
    <form
      className="space-y-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (dirty && saving === null) onSubmit();
      }}
    >
      {children}
      {/* 短い通信待ちでは文言を変えず、二重の保存だけを防ぐ（DESIGN.md）。 */}
      <Button
        type="submit"
        className={`min-h-11 ${unavailableClass}`}
        aria-disabled={saving !== null || !dirty}
      >
        {t("save")}
      </Button>
    </form>
  );
}

/** 全員で共有していて戻せないものは、消す前に確かめる（DESIGN.md の危険な操作）。 */
export function ConfirmRemoveButton({
  label,
  title,
  description,
  cancel,
  confirm,
  busy,
  onConfirm,
}: {
  label: string;
  title: string;
  description: string;
  cancel: string;
  confirm: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(next) => setOpen(next && !busy)}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-label={label}
          aria-disabled={busy || undefined}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">{cancel}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="min-h-11"
            onClick={onConfirm}
          >
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
