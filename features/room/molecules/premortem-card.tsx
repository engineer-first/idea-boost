"use client";

import { ArrowRight, Check, Plus, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  FOLLOW_THROUGH_PREMORTEM_MAX,
  type FollowThroughSection,
  type PremortemReason,
} from "@/contracts/outcome-follow-through";
import type { PremortemChange } from "../logic/follow-through-tools";
import {
  Card,
  CardFeedback,
  ConfirmRemoveButton,
  type FollowThroughFeedback,
  TextField,
  unavailableClass,
} from "./follow-through-card";

export const PREMORTEM_SECONDS = 5 * 60;

export type PremortemCardProps = {
  reasons: readonly PremortemReason[];
  /** 前提マップに入れた理由の id。 */
  inMap: ReadonlySet<string>;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onChange: (change: PremortemChange) => Promise<boolean>;
  onToAssumption: (reason: PremortemReason) => Promise<boolean>;
};

function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** 5 分の目安。端末の中だけで数え、ほかの人とは合わせない。 */
function PremortemTimer() {
  const t = useTranslations("app.followThrough.premortem");
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (endsAt === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt) {
        setEndsAt(null);
        setDone(true);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  const left =
    endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <div className="flex flex-wrap items-center gap-3">
      {endsAt === null ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => {
            const start = Date.now();
            setNow(start);
            setDone(false);
            setEndsAt(start + PREMORTEM_SECONDS * 1000);
          }}
        >
          <Timer aria-hidden="true" />
          {t("timerStart")}
        </Button>
      ) : (
        <>
          {/* 毎秒は読み上げない。終わったときだけ知らせる。 */}
          <span role="timer" className="text-base font-semibold tabular-nums">
            {t("timerLeft", { time: formatTime(left) })}
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setEndsAt(null)}
          >
            {t("timerStop")}
          </Button>
        </>
      )}
      <p role="status" className="basis-full text-base empty:hidden">
        {done ? t("timerDone") : ""}
      </p>
    </div>
  );
}

/**
 * プレモーテム（Gary Klein）。「3 か月後これは失敗していた。なぜ？」を各自が書き、
 * 理由を前提マップの候補へ流し込む。書いた人は記録しない。
 */
export function PremortemCard({
  reasons,
  inMap,
  saving,
  feedback,
  onChange,
  onToAssumption,
}: PremortemCardProps) {
  const t = useTranslations("app.followThrough.premortem");
  const [text, setText] = useState("");
  const busy = saving !== null;
  const full = reasons.length >= FOLLOW_THROUGH_PREMORTEM_MAX;
  const canAdd = text.trim() !== "" && !full && !busy;
  return (
    <Card title={t("title")} description={t("description")}>
      <p className="rounded-lg bg-muted px-4 py-3 text-lg font-bold leading-7">
        {t("prompt")}
      </p>
      <PremortemTimer />
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!canAdd) return;
          const saved = await onChange({
            kind: "add",
            reason: { id: crypto.randomUUID(), text: text.trim() },
          });
          if (saved) setText("");
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label={t("reason")}
            value={text}
            onChange={setText}
            placeholder={t("placeholder")}
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          className={`min-h-11 ${unavailableClass}`}
          aria-disabled={!canAdd}
        >
          <Plus aria-hidden="true" />
          {t("add")}
        </Button>
      </form>
      {full ? (
        <p className="text-sm text-muted-foreground">
          {t("full", { max: FOLLOW_THROUGH_PREMORTEM_MAX })}
        </p>
      ) : null}
      {reasons.length === 0 ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-base leading-7">
          {t("empty")}
        </p>
      ) : (
        <ul className="space-y-2">
          {reasons.map((reason) => (
            <li
              key={reason.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3"
            >
              <p className="min-w-0 flex-1 basis-48 text-base leading-7 [overflow-wrap:anywhere]">
                {reason.text}
              </p>
              {inMap.has(reason.id) ? (
                <span className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground">
                  <Check aria-hidden="true" className="size-4" />
                  {t("inMap")}
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className={`min-h-11 ${unavailableClass}`}
                  aria-disabled={busy || undefined}
                  aria-label={`${t("toAssumption")}：${reason.text}`}
                  onClick={() => {
                    if (!busy) void onToAssumption(reason);
                  }}
                >
                  <ArrowRight aria-hidden="true" />
                  {t("toAssumption")}
                </Button>
              )}
              <ConfirmRemoveButton
                label={t("remove", { text: reason.text })}
                title={t("removeTitle", { text: reason.text })}
                description={t("removeDescription")}
                cancel={t("removeCancel")}
                confirm={t("removeConfirm")}
                busy={busy}
                onConfirm={() =>
                  void onChange({ kind: "remove", id: reason.id })
                }
              />
            </li>
          ))}
        </ul>
      )}
      <CardFeedback section="premortem" feedback={feedback} stale={false} />
    </Card>
  );
}
