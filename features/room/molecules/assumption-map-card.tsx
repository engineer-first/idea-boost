"use client";

import { ClipboardCopy, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type DragEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  type Assumption,
  type AssumptionMap,
  FOLLOW_THROUGH_ASSUMPTIONS_MAX,
  type FollowThroughSection,
} from "@/contracts/outcome-follow-through";
import {
  type AssumptionChange,
  type AssumptionQuadrant,
  assumptionQuadrant,
} from "../logic/follow-through-tools";
import {
  Card,
  CardFeedback,
  ConfirmRemoveButton,
  type FollowThroughFeedback,
  fieldClass,
  TextField,
  toggleClass,
  unavailableClass,
} from "./follow-through-card";

/** 4 つの区分。Assumption Mapping（David Bland）の並びで、右上を最初に試す区分にする。 */
const GRID: readonly Exclude<AssumptionQuadrant, "unplaced">[] = [
  "known",
  "test-first",
  "ignore",
  "later",
];
const PLACEMENT = {
  "test-first": { importance: "high", evidence: "weak" },
  known: { importance: "high", evidence: "strong" },
  later: { importance: "low", evidence: "weak" },
  ignore: { importance: "low", evidence: "strong" },
  unplaced: { importance: null, evidence: null },
} as const satisfies Record<
  AssumptionQuadrant,
  Pick<Assumption, "importance" | "evidence">
>;
const DRAG_TYPE = "application/x-idea-boost-assumption";

export type AssumptionMapCardProps = {
  map: AssumptionMap;
  saving: FollowThroughSection | null;
  feedback: FollowThroughFeedback;
  onChange: (change: AssumptionChange) => Promise<boolean>;
  /** 最初に試す前提を、テストカードの「一番危うい前提」に写す。 */
  onCopyToTestCard: (text: string) => Promise<boolean>;
};

function AssumptionItem({
  item,
  first,
  busy,
  pendingFocus,
  onChange,
  onCopyToTestCard,
  onRemoved,
}: {
  item: Assumption;
  first: boolean;
  busy: boolean;
  /** 置き場所を変えた前提の id。別の枠で作り直されたら、その選択欄へフォーカスを戻す。 */
  pendingFocus: RefObject<string | null>;
  onChange: (change: AssumptionChange) => Promise<boolean>;
  onCopyToTestCard: (text: string) => Promise<boolean>;
  /** 消した前提のボタンは無くなるので、カードの見出しへフォーカスを移す。 */
  onRemoved: () => void;
}) {
  const t = useTranslations("app.followThrough.assumptions");
  const [copied, setCopied] = useState(false);
  const quadrant = assumptionQuadrant(item);
  // 選択欄は矢印キーでも値が変わるので、選んだだけでは保存せず「置く」で確定する。
  const [choice, setChoice] = useState<AssumptionQuadrant>(quadrant);
  const [base, setBase] = useState(quadrant);
  if (base !== quadrant) {
    setBase(quadrant);
    setChoice(quadrant);
  }
  const canPlace = choice !== quadrant && !busy;
  const select = useRef<HTMLSelectElement>(null);
  const selectId = useId();
  useEffect(() => {
    if (pendingFocus.current !== item.id) return;
    pendingFocus.current = null;
    select.current?.focus();
  }, [pendingFocus, item.id]);
  return (
    <li
      className="space-y-2 rounded-lg border border-border bg-background p-3"
      draggable={!busy}
      onDragStart={(event: DragEvent) => {
        event.dataTransfer.setData(DRAG_TYPE, item.id);
        event.dataTransfer.effectAllowed = "move";
      }}
    >
      <p className="text-base leading-7 [overflow-wrap:anywhere]">
        {item.text}
      </p>
      {first || item.fromPremortem ? (
        <p className="flex flex-wrap gap-2 text-sm">
          {first ? (
            <span className="rounded-full border border-foreground px-2 py-0.5 font-semibold">
              {t("firstBadge")}
            </span>
          ) : null}
          {item.fromPremortem ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
              {t("fromPremortem")}
            </span>
          ) : null}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={selectId} className="sr-only">
          {t("placeLabel", { text: item.text })}
        </label>
        <select
          ref={select}
          id={selectId}
          className={`${fieldClass} min-h-11 min-w-0 flex-1 basis-40`}
          value={choice}
          onChange={(event) =>
            setChoice(event.target.value as AssumptionQuadrant)
          }
        >
          {(["unplaced", ...GRID] as const).map((value) => (
            <option key={value} value={value}>
              {t(`quadrants.${value}`)}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="secondary"
          className={`min-h-11 ${unavailableClass}`}
          aria-disabled={!canPlace}
          aria-label={t("placeAction", { text: item.text })}
          onClick={() => {
            if (!canPlace) return;
            // 置き場所が変わると別の枠で作り直されるので、そこで選択欄へフォーカスを戻す。
            pendingFocus.current = item.id;
            void onChange({
              kind: "place",
              id: item.id,
              ...PLACEMENT[choice],
            }).then((saved) => {
              if (!saved) pendingFocus.current = null;
            });
          }}
        >
          {t("place")}
        </Button>
        <ConfirmRemoveButton
          label={t("remove", { text: item.text })}
          title={t("removeTitle", { text: item.text })}
          description={t("removeDescription")}
          cancel={t("removeCancel")}
          confirm={t("removeConfirm")}
          busy={busy}
          onConfirm={async () => {
            if (await onChange({ kind: "remove", id: item.id })) onRemoved();
          }}
        />
      </div>
      {quadrant === "test-first" ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={toggleClass}
            aria-pressed={first}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy)
                void onChange({ kind: "first", id: first ? null : item.id });
            }}
          >
            {t("markFirst")}
          </button>
          {first ? (
            <Button
              type="button"
              variant="secondary"
              className={`min-h-11 ${unavailableClass}`}
              aria-disabled={busy || undefined}
              onClick={async () => {
                if (!busy) setCopied(await onCopyToTestCard(item.text));
              }}
            >
              <ClipboardCopy aria-hidden="true" />
              {t("toTestCard")}
            </Button>
          ) : null}
          <p role="status" className="basis-full text-sm text-muted-foreground">
            {first && copied ? t("copiedToTestCard") : ""}
          </p>
        </div>
      ) : null}
    </li>
  );
}

/**
 * 前提マップ。「これが正しくないと失敗する」前提を、重要度 × 根拠の 4 つに分ける。
 * 置き場所は選択欄で選ぶ（スマホ・キーボードでも置ける）。PC ではドラッグでも置ける。
 */
export function AssumptionMapCard({
  map,
  saving,
  feedback,
  onChange,
  onCopyToTestCard,
}: AssumptionMapCardProps) {
  const t = useTranslations("app.followThrough.assumptions");
  const [text, setText] = useState("");
  const [over, setOver] = useState<AssumptionQuadrant | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = saving !== null;
  const full = map.items.length >= FOLLOW_THROUGH_ASSUMPTIONS_MAX;
  const canAdd = text.trim() !== "" && !full && !busy;
  const unplaced = map.items.filter(
    (item) => assumptionQuadrant(item) === "unplaced",
  );
  const pendingFocus = useRef<string | null>(null);
  const itemProps = {
    busy,
    pendingFocus,
    onChange,
    onCopyToTestCard,
    onRemoved: () => heading.current?.focus(),
  };

  function drop(quadrant: AssumptionQuadrant) {
    return {
      onDragOver: (event: DragEvent) => {
        if (busy || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        setOver(quadrant);
      },
      onDragLeave: (event: DragEvent) => {
        // 枠の中の子要素へ入っただけなら、強調を消さない。
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(null);
      },
      onDrop: (event: DragEvent) => {
        setOver(null);
        const id = event.dataTransfer.getData(DRAG_TYPE);
        if (!id || busy) return;
        event.preventDefault();
        void onChange({ kind: "place", id, ...PLACEMENT[quadrant] });
      },
    };
  }

  return (
    <Card
      title={t("title")}
      description={t("description")}
      headingRef={heading}
    >
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!canAdd) return;
          const saved = await onChange({
            kind: "add",
            item: {
              id: crypto.randomUUID(),
              text: text.trim(),
              importance: null,
              evidence: null,
              fromPremortem: null,
            },
          });
          if (saved) setText("");
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label={t("text")}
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
          {t("full", { max: FOLLOW_THROUGH_ASSUMPTIONS_MAX })}
        </p>
      ) : null}
      {map.items.length === 0 ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-base leading-7">
          {t("empty")}
        </p>
      ) : (
        <>
          {unplaced.length > 0 ? (
            <section
              aria-label={t("quadrants.unplaced")}
              className="space-y-2"
              {...drop("unplaced")}
            >
              <h4 className="text-sm font-semibold">
                {t("quadrants.unplaced")}
              </h4>
              <ul className="grid gap-2 sm:grid-cols-2">
                {unplaced.map((item) => (
                  <AssumptionItem
                    key={item.id}
                    item={item}
                    first={false}
                    {...itemProps}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {GRID.map((quadrant) => {
              const items = map.items.filter(
                (item) => assumptionQuadrant(item) === quadrant,
              );
              const testFirst = quadrant === "test-first";
              return (
                <section
                  key={quadrant}
                  aria-label={t(`quadrants.${quadrant}`)}
                  // ドラッグ中の色は、ふだんの枠線・背景と同時に付けない（どちらが勝つかが CSS の出力順で決まるため）。
                  className={`min-h-28 space-y-2 rounded-lg border p-3 ${testFirst ? "border-2" : ""} ${over === quadrant ? "border-state-select bg-state-select/10" : testFirst ? "border-foreground" : "border-border bg-muted/40"} ${testFirst ? "order-first sm:order-none" : ""}`}
                  {...drop(quadrant)}
                >
                  <h4 className="text-sm font-semibold">
                    {t(`quadrants.${quadrant}`)}
                    {testFirst ? (
                      <span className="ml-2 font-normal text-muted-foreground">
                        {t("testFirstNote")}
                      </span>
                    ) : null}
                  </h4>
                  {items.length > 0 ? (
                    <ul className="space-y-2">
                      {items.map((item) => (
                        <AssumptionItem
                          key={item.id}
                          item={item}
                          first={map.firstId === item.id}
                          {...itemProps}
                        />
                      ))}
                    </ul>
                  ) : null}
                </section>
              );
            })}
          </div>
          <p className="text-sm text-muted-foreground">
            {map.firstId ? null : `${t("firstHint")} `}
            <span className="hidden sm:inline">{t("dragHint")}</span>
          </p>
        </>
      )}
      <CardFeedback section="assumptions" feedback={feedback} stale={false} />
    </Card>
  );
}
