"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  FilePlus,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import type { TouchPrdResult } from "@/contracts/card-requests";
import {
  TOUCH_LABEL_MAX,
  TOUCH_OPTIONS_MAX,
  TOUCH_PARTS_MAX,
  TOUCH_ROWS_MAX,
  TOUCH_TEXT_MAX,
  type TouchPage,
  type TouchPart,
} from "@/contracts/touch-screen";
import { type TouchOp, touchOpBlocked } from "@/contracts/touch-screen-ops";
import { cn } from "@/lib/utils";
import {
  carriedPicks,
  EMPTY_PLAY,
  goToPage,
  isDeadEnd,
  pickedFor,
  playPage,
  type TouchPlay,
} from "../logic/touch-screen-play";
import type { TouchUse } from "../logic/use-touch-counts";
import type { TouchScreenControls } from "../logic/use-touch-screens";
import {
  TouchAiForm,
  TouchAiPending,
  type TouchScreenAi,
} from "./touch-ai-form";
import { TouchText } from "./touch-text";

const fieldClass = "rounded-lg bg-secondary";
const optionClass = `${fieldClass} min-h-10 px-3 py-2 text-left text-base leading-6 pointer-coarse:min-h-11`;
const actionClass =
  "w-full rounded-lg bg-foreground px-3 py-3 text-center text-base font-bold text-background";

const newId = () => `n${crypto.randomUUID().slice(0, 8)}`;

type PartProps = {
  part: TouchPart;
  page: TouchPage;
  pages: TouchPage[];
  play: TouchPlay;
  onPlay: (play: TouchPlay) => void;
};

/** 使ってみるときの部品。押した選択と書いた文は、自分の画面だけに残る。 */
function PlayPart({ part, page, pages, play, onPlay }: PartProps) {
  const t = useTranslations("app.touchScreen");
  const pick = (value: string): TouchPlay => ({
    ...play,
    picks: new Map(play.picks).set(part.id, value),
  });
  switch (part.kind) {
    case "heading":
      return <p className="text-xl leading-7 font-bold">{part.text}</p>;
    case "body":
      return (
        <p className="text-base leading-7 whitespace-pre-wrap md:text-sm md:leading-6">
          {part.text}
        </p>
      );
    case "choice":
      return (
        <fieldset
          className="min-w-0 space-y-1.5"
          aria-label={part.label || t("text.option")}
        >
          {part.label ? (
            <legend className="text-xs text-muted-foreground">
              {part.label}
            </legend>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {part.options.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={play.picks.get(part.id) === option.id}
                className={cn(
                  optionClass,
                  "cursor-pointer wrap-anywhere aria-pressed:bg-foreground aria-pressed:text-background",
                )}
                onClick={() => onPlay(pick(option.id))}
              >
                {option.text || t("empty")}
              </button>
            ))}
          </div>
        </fieldset>
      );
    case "field":
      return (
        <label className="block space-y-1.5">
          <span className="block text-xs text-muted-foreground">
            {part.label}
          </span>
          <input
            className={cn(
              fieldClass,
              "h-11 w-full px-3 text-base outline-none focus:ring-2 focus:ring-ring",
            )}
            maxLength={TOUCH_TEXT_MAX}
            placeholder={part.placeholder}
            value={play.picks.get(part.id) ?? ""}
            onChange={(event) => onPlay(pick(event.target.value))}
          />
        </label>
      );
    case "list":
      return (
        <ul className="space-y-1.5">
          {part.rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className={cn(
                  fieldClass,
                  "flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left",
                )}
                onClick={() => onPlay(goToPage(pages, pick(row.id), part.goTo))}
              >
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block text-base leading-6 font-bold md:text-sm">
                    {row.title || t("empty")}
                  </span>
                  <span className="block text-xs leading-5 text-muted-foreground">
                    {row.note}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              </button>
            </li>
          ))}
        </ul>
      );
    case "action":
      return (
        <button
          type="button"
          className={cn(actionClass, "cursor-pointer wrap-anywhere")}
          onClick={() => onPlay(goToPage(pages, play, part.goTo))}
        >
          {part.label || t("empty")}
        </button>
      );
    case "picked": {
      const text = pickedFor(pages, play.picks, part.of, page.id);
      const name = part.label || t("picked");
      return (
        <p className={cn(fieldClass, "px-3 py-6 text-center wrap-anywhere")}>
          {text ? (
            <>
              <span className="block text-xs text-muted-foreground">
                {name}
              </span>
              <span className="block text-xl leading-8 font-bold">{text}</span>
            </>
          ) : (
            <span className="text-base text-muted-foreground">{name}</span>
          )}
        </p>
      );
    }
  }
}

/** 直すときの部品。文はその場で書け、選択肢と行は 1 つずつ足し引きできる。 */
function EditPart({
  part,
  disabled,
  controls,
}: {
  part: TouchPart;
  disabled: boolean;
  controls: TouchScreenControls;
}) {
  const t = useTranslations("app.touchScreen");
  const text = (
    key: string,
    value: string,
    label: string,
    options: { className?: string; long?: boolean; multiline?: boolean } = {},
  ) => (
    <TouchText
      key={key}
      textKey={key}
      value={value}
      label={label}
      maxLength={options.long ? TOUCH_TEXT_MAX : TOUCH_LABEL_MAX}
      multiline={options.multiline}
      disabled={disabled}
      controls={controls}
      className={options.className}
    />
  );
  const removeItem = (itemId: string, name: string) => {
    const op: TouchOp = { op: "remove-item", partId: part.id, itemId };
    const hint = t("removeItem", { name: name || t("empty") });
    return (
      <Hint label={hint}>
        <button
          type="button"
          aria-label={hint}
          className="grid size-7 shrink-0 cursor-pointer place-items-center self-center rounded-md text-muted-foreground hover:text-foreground disabled:opacity-50 pointer-coarse:size-11"
          disabled={disabled || touchOpBlocked(op, controls.writing)}
          onClick={() => controls.edit([op])}
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      </Hint>
    );
  };
  const addItem = (op: TouchOp, name: string) => (
    <Hint label={name}>
      <button
        type="button"
        aria-label={name}
        className="grid min-h-10 min-w-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
        disabled={disabled}
        onClick={() => controls.edit([op])}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </Hint>
  );
  switch (part.kind) {
    case "heading":
      return text(part.id, part.text, t("text.heading"), {
        className: "-mx-1.5 text-xl leading-7 font-bold",
        long: true,
      });
    case "body":
      return text(part.id, part.text, t("text.body"), {
        className: "-mx-1.5 text-base leading-7",
        long: true,
        multiline: true,
      });
    case "choice":
      return (
        <div className="space-y-1.5">
          {text(`${part.id}.label`, part.label, t("text.label"), {
            className: "-mx-1.5 text-base text-muted-foreground",
          })}
          <div className="flex flex-wrap gap-1.5">
            {part.options.map((option, index) => (
              <span
                key={option.id}
                className={cn(optionClass, "flex max-w-full px-1.5 py-1")}
              >
                {text(
                  `${part.id}.${option.id}`,
                  option.text,
                  `${t("text.option")} ${index + 1}`,
                  { className: "min-w-12" },
                )}
                {part.options.length > 1
                  ? removeItem(option.id, option.text)
                  : null}
              </span>
            ))}
            {part.options.length < TOUCH_OPTIONS_MAX
              ? addItem(
                  {
                    op: "add-item",
                    partId: part.id,
                    index: part.options.length,
                    item: { id: newId(), text: "" },
                  },
                  t("addOption"),
                )
              : null}
          </div>
        </div>
      );
    case "field":
      return (
        <div className="space-y-1.5">
          {text(`${part.id}.label`, part.label, t("text.label"), {
            className: "-mx-1.5 text-base text-muted-foreground",
          })}
          {text(
            `${part.id}.placeholder`,
            part.placeholder,
            t("text.placeholder"),
            {
              className: cn(
                fieldClass,
                "p-1.5 text-base text-muted-foreground",
              ),
            },
          )}
        </div>
      );
    case "list":
      return (
        <div className="space-y-1.5">
          {part.rows.map((row, index) => (
            <div
              key={row.id}
              className={cn(fieldClass, "flex min-w-0 px-1.5 py-1.5")}
            >
              <span className="grid min-w-0 flex-1">
                {text(
                  `${part.id}.${row.id}.title`,
                  row.title,
                  `${t("text.rowTitle")} ${index + 1}`,
                  { className: "text-base font-bold" },
                )}
                {text(
                  `${part.id}.${row.id}.note`,
                  row.note,
                  `${t("text.rowNote")} ${index + 1}`,
                  {
                    className: "text-base text-muted-foreground",
                    long: true,
                  },
                )}
              </span>
              {part.rows.length > 1 ? removeItem(row.id, row.title) : null}
            </div>
          ))}
          {part.rows.length < TOUCH_ROWS_MAX
            ? addItem(
                {
                  op: "add-item",
                  partId: part.id,
                  index: part.rows.length,
                  item: { id: newId(), title: "", note: "" },
                },
                t("addRow"),
              )
            : null}
        </div>
      );
    case "action":
      return text(`${part.id}.label`, part.label, t("text.action"), {
        className: cn(actionClass, "p-2"),
      });
    case "picked":
      return text(`${part.id}.label`, part.label, t("text.picked"), {
        className: cn(
          fieldClass,
          "px-3 py-5 text-center text-base text-muted-foreground",
        ),
      });
  }
}

/** 選んだ部品の操作。画面の枠の右の外に縦に並べ、部品にも文にも重ねない。 */
function PartActions({
  part,
  page,
  disabled,
  controls,
  asking,
  onAsk,
}: {
  part: TouchPart;
  page: TouchPage;
  disabled: boolean;
  controls: TouchScreenControls;
  asking: boolean;
  /** 自分の AI に直しを頼む欄を開く・閉じる。答えを待っている間は押せない。 */
  onAsk?: (() => void) | null;
}) {
  const t = useTranslations("app.touchScreen");
  const index = page.parts.indexOf(part);
  const remove: TouchOp = { op: "remove", partId: part.id };
  const blocked = touchOpBlocked(remove, controls.writing);
  const move = (next: number) => () =>
    controls.edit([{ op: "move", partId: part.id, index: next }]);
  const actions = [
    ...(onAsk !== undefined
      ? [
          {
            id: "ask",
            name: t("ai.ask"),
            icon: <Sparkles aria-hidden="true" className="text-ai" />,
            off: onAsk === null,
            expanded: asking,
            run: () => onAsk?.(),
          },
        ]
      : []),
    {
      id: "up",
      name: t("up"),
      icon: <ArrowUp aria-hidden="true" />,
      off: index === 0,
      run: move(index - 1),
    },
    {
      id: "down",
      name: t("down"),
      icon: <ArrowDown aria-hidden="true" />,
      off: index === page.parts.length - 1,
      run: move(index + 1),
    },
    {
      id: "remove",
      name: blocked ? t("removeBlocked") : t("remove"),
      icon: <Trash2 aria-hidden="true" />,
      off: blocked,
      run: () => controls.edit([remove]),
    },
  ];
  return (
    <div
      role="toolbar"
      aria-label={t("actions")}
      aria-orientation="vertical"
      className="absolute top-0 left-[calc(100%+16px)] z-10 flex flex-col rounded-lg bg-card p-1 shadow-tool pointer-coarse:p-0.5"
    >
      {actions.map((action) => (
        <Hint key={action.id} label={action.name} side="right">
          <span>
            <Button
              variant="ghost"
              size="icon-lg"
              className="pointer-coarse:size-11"
              aria-label={action.name}
              aria-expanded={"expanded" in action ? action.expanded : undefined}
              disabled={disabled || action.off}
              onClick={action.run}
            >
              {action.icon}
            </Button>
          </span>
        </Hint>
      ))}
    </div>
  );
}

/** 企画書に入れる。結果はボタンのすぐ下に出す。 */
function AddToPrd({
  pages,
  disabled,
  onAdd,
}: {
  pages: readonly TouchPage[];
  disabled: boolean;
  onAdd: () => Promise<TouchPrdState>;
}) {
  const t = useTranslations("app.touchScreen.prd");
  const [last, setLast] = useState<{
    state: TouchPrdState | "adding";
    shape: string;
  } | null>(null);
  // 結果は、押した時の形のままの間だけ出す。直した後も「入れました」と言わない。
  const shape = JSON.stringify(pages);
  const state =
    last && (last.state === "adding" || last.shape === shape)
      ? last.state
      : null;
  return (
    <div>
      <Button
        variant="secondary"
        className="w-full pointer-coarse:min-h-11"
        disabled={disabled || state === "adding"}
        onClick={async () => {
          setLast({ state: "adding", shape });
          setLast({ state: await onAdd(), shape });
        }}
      >
        <FilePlus aria-hidden="true" />
        {t("add")}
      </Button>
      <p
        role="status"
        className={cn(
          "text-center text-xs text-muted-foreground",
          state && "mt-1.5",
          state === "full" && "text-warning",
          (state === "error" || state === "denied") && "text-danger-text",
        )}
      >
        {state ? t(state) : null}
      </p>
    </div>
  );
}

/** denied は、押し直しても入らない失敗（成果を見られない・ログインが切れた）。 */
export type TouchPrdState = TouchPrdResult | "denied" | "error";
export type TouchScreenCardProps = {
  controls: TouchScreenControls;
  disabled?: boolean;
  /** 選んだ部品の直しを自分の AI に頼む口。無ければ出さない。 */
  ai?: TouchScreenAi;
  /** 企画書に入れる。無ければ出さない。 */
  onAddToPrd?: () => Promise<TouchPrdState>;
  /** 触った・直した・頼んだ。中身は渡さない。 */
  onUsed?: (what: TouchUse) => void;
};

/** 欄が消えてフォーカスの行き先を失った人を、選んでいる部品の操作の帯へ戻す。ほかの所にいる人は動かさない。 */
function focusActions(root: RefObject<HTMLElement | null>) {
  if (document.activeElement === document.body)
    root.current
      ?.querySelector<HTMLElement>('[role="toolbar"] button:not(:disabled)')
      ?.focus();
}

/** 待っていた直しが終わったら、その結果を 1 度だけ持つ。次に頼む・ほかの部品を選ぶと消す。 */
function useAiResult(ai: TouchScreenAi | undefined) {
  const [result, setResult] = useState<TouchScreenAi["last"]>(null);
  const waited = useRef<readonly string[]>([]);
  const pending = ai?.pending.map((item) => item.partId).join(" ") ?? "";
  const last = useRef(ai?.last ?? null);
  last.current = ai?.last ?? null;
  useEffect(() => {
    const now = pending === "" ? [] : pending.split(" ");
    const ended = waited.current.filter((id) => !now.includes(id));
    waited.current = now;
    if (last.current && ended.includes(last.current.partId))
      setResult(last.current);
  }, [pending]);
  return { result, clearResult: () => setResult(null) };
}

/**
 * 触れる画面案（ADR 0074）。「使ってみる」で押して進み、「直す」でその場の文と並びを変える。
 * 見ている画面・押した選択・書いた文は自分の画面だけの物で、直した形だけが全員に届く。
 */
export function TouchScreenCard({
  controls: given,
  disabled = false,
  ai,
  onAddToPrd,
  onUsed,
}: TouchScreenCardProps) {
  const t = useTranslations("app.touchScreen");
  const [editing, setEditing] = useState(false);
  const [play, setPlay] = useState<TouchPlay>(EMPTY_PLAY);
  const [selected, setSelected] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const controls: TouchScreenControls = {
    ...given,
    edit: (ops) => {
      const sent = given.edit(ops);
      if (sent) onUsed?.("part");
      return sent;
    },
    typeText: (key, text, composing) => {
      if (!composing) onUsed?.("text");
      given.typeText(key, text, composing);
    },
  };
  const { result, clearResult } = useAiResult(ai);
  const root = useRef<HTMLDivElement>(null);
  const waitingFor = ai?.pending.find((item) => item.partId === selected);
  /** 答えを待っている部品と、まだ AI が受け取っていないか。 */
  const waiting = new Map(
    ai?.pending.map((item) => [item.partId, item.cancel !== undefined]),
  );
  // 頼みが受け付けられたら欄を閉じる。答えが届いたときに欄が出直して、書いている所を奪わない。
  const accepted = waitingFor !== undefined;
  const cancelable = waitingFor?.cancel !== undefined;
  useLayoutEffect(() => {
    if (!accepted || !asking) return;
    focusActions(root);
    setAsking(false);
  }, [accepted, asking]);
  // 「やめる」を押すとそのボタンも消えるので、押した人だけ操作の帯へ戻す。
  const canceled = useRef(false);
  useLayoutEffect(() => {
    if (cancelable || !canceled.current) return;
    canceled.current = false;
    focusActions(root);
  }, [cancelable]);
  const select = (partId: string | null) => {
    if (partId !== selected) {
      setAsking(false);
      clearResult();
    }
    setSelected(partId);
  };
  const { pages } = controls;
  const page = playPage(pages, play);
  if (!page) return null;
  const carried = editing ? [] : carriedPicks(pages, play.picks, page);
  return (
    <TooltipProvider>
      <div ref={root} className="space-y-2">
        {ai ? (
          <p role="status" className="sr-only">
            {ai.pending.length > 0
              ? t(
                  ai.pending.some((item) => !item.cancel)
                    ? "ai.pending"
                    : "ai.waiting",
                )
              : result
                ? t(result.changed ? "ai.done" : "ai.unchanged")
                : null}
          </p>
        ) : null}
        <div className="flex items-center justify-between">
          {/* biome-ignore lint/a11y/useSemanticElements: 2 つの切り替えのまとまりで、フォームの項目ではない。 */}
          <div
            role="group"
            aria-label={t("mode")}
            className="flex rounded-lg bg-secondary p-0.5"
          >
            {[false, true].map((edit) => (
              <button
                key={String(edit)}
                type="button"
                aria-pressed={editing === edit}
                className="min-h-8 cursor-pointer rounded-md px-3 text-sm text-muted-foreground aria-pressed:bg-card aria-pressed:font-bold aria-pressed:text-foreground pointer-coarse:min-h-11"
                onClick={() => {
                  setEditing(edit);
                  select(null);
                }}
              >
                {edit ? t("edit") : t("play")}
              </button>
            ))}
          </div>
          {editing ? (
            <Hint label={t("undo")}>
              <Button
                variant="ghost"
                size="icon"
                className="pointer-coarse:size-11"
                aria-label={t("undo")}
                disabled={disabled || !controls.canUndo}
                onClick={controls.undo}
              >
                <Undo2 aria-hidden="true" />
              </Button>
            </Hint>
          ) : null}
        </div>
        <div className="min-h-80">
          <div className="mb-3 flex gap-0.5">
            {pages.map((item) => {
              const current = item === page;
              const tabClass = "min-w-0 flex-1 rounded-md px-1 text-center";
              return editing && current ? (
                <TouchText
                  key={item.id}
                  textKey={`${item.id}.title`}
                  value={item.title}
                  label={t("text.title")}
                  maxLength={TOUCH_LABEL_MAX}
                  disabled={disabled}
                  controls={controls}
                  className={cn(
                    tabClass,
                    "bg-secondary p-0 text-base font-bold",
                  )}
                />
              ) : (
                <button
                  key={item.id}
                  type="button"
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    tabClass,
                    "min-h-7 cursor-pointer truncate text-sm text-muted-foreground hover:bg-secondary aria-[current=page]:bg-secondary aria-[current=page]:font-bold aria-[current=page]:text-foreground pointer-coarse:min-h-11",
                  )}
                  onClick={() => {
                    setPlay({ ...play, pageId: item.id });
                    if (!editing) onUsed?.("play");
                    select(null);
                  }}
                >
                  {item.title || t("empty")}
                </button>
              );
            })}
          </div>
          {carried.length > 0 ? (
            <p className="mb-2 text-xs text-muted-foreground wrap-anywhere">
              {carried.join("・")}
            </p>
          ) : null}
          <div className="space-y-3.5">
            {page.parts.map((part) =>
              editing ? (
                // biome-ignore lint/a11y/noStaticElementInteractions: 中の欄へ移る・押すと、その部品の操作を出すだけ。操作は中の欄とボタンが持つ。
                <div
                  key={part.id}
                  data-touch-part={part.id}
                  className={cn(
                    "relative rounded-md",
                    selected === part.id &&
                      "ring-2 ring-state-select ring-offset-4 ring-offset-card has-[textarea:not([data-touch-ask]):focus]:ring-0 has-[textarea:not([data-touch-ask]):focus]:ring-offset-0",
                  )}
                  onFocus={() => select(part.id)}
                  onPointerDown={() => select(part.id)}
                >
                  <EditPart
                    part={part}
                    disabled={disabled}
                    controls={controls}
                  />
                  {selected === part.id ? (
                    <PartActions
                      part={part}
                      page={page}
                      disabled={disabled}
                      controls={controls}
                      asking={asking}
                      onAsk={
                        ai
                          ? waitingFor
                            ? null
                            : () => {
                                clearResult();
                                setAsking((open) => !open);
                              }
                          : undefined
                      }
                    />
                  ) : null}
                  {waiting.has(part.id) ? (
                    // 右の角は、ほかの人が書いている鉛筆の場所。
                    <Sparkles
                      aria-label={t(
                        waiting.get(part.id) ? "ai.waiting" : "ai.pending",
                      )}
                      role="img"
                      className="absolute -top-2 -left-2.5 size-5 rounded-full bg-card p-0.5 text-ai motion-safe:animate-pulse"
                    />
                  ) : null}
                  {ai && selected === part.id ? (
                    waitingFor ? (
                      <TouchAiPending
                        ai={ai}
                        pending={waitingFor}
                        onCancel={() => {
                          canceled.current = true;
                        }}
                      />
                    ) : asking ? (
                      <TouchAiForm
                        partId={part.id}
                        ai={ai}
                        disabled={disabled}
                        onSent={() => onUsed?.("ask")}
                        onClose={() => {
                          setAsking(false);
                          requestAnimationFrame(() => focusActions(root));
                        }}
                      />
                    ) : null
                  ) : null}
                  {result?.partId === part.id && !result.changed ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("ai.unchanged")}
                    </p>
                  ) : null}
                </div>
              ) : (
                <PlayPart
                  key={part.id}
                  part={part}
                  page={page}
                  pages={pages}
                  play={play}
                  onPlay={(next) => {
                    onUsed?.("play");
                    setPlay(next);
                  }}
                />
              ),
            )}
            {editing && isDeadEnd(pages, page) ? (
              <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-warning">
                {t("deadEnd")}
                <Button
                  variant="secondary"
                  className="pointer-coarse:min-h-11"
                  disabled={disabled || page.parts.length >= TOUCH_PARTS_MAX}
                  onClick={() =>
                    controls.edit([
                      {
                        op: "insert",
                        pageId: page.id,
                        index: page.parts.length,
                        part: {
                          id: newId(),
                          kind: "action",
                          label: t("next"),
                          goTo: null,
                        },
                      },
                    ])
                  }
                >
                  {t("addAction")}
                </Button>
              </p>
            ) : null}
          </div>
        </div>
        {onAddToPrd ? (
          <AddToPrd pages={pages} disabled={disabled} onAdd={onAddToPrd} />
        ) : null}
      </div>
    </TooltipProvider>
  );
}
