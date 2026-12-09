import { Plus, RotateCcw, Undo2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollRegion } from "@/components/ui/scroll-region";
import {
  BOARD_FEATURE_NAMES,
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
  isBoardFeatureOn,
} from "@/contracts/board-features";
import type { BoardMode } from "@/contracts/board-mode";
import {
  boardFlowStepsOf,
  defaultFlowSteps,
  type FlowSteps,
} from "@/contracts/flow-steps";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import {
  DEFAULT_NOTE_STYLE,
  NOTE_STYLES,
  type NoteStyle,
} from "@/contracts/note-style";
import {
  type PhaseNumber,
  ROOM_FLOW,
  type StepKind,
} from "@/contracts/room-flow";
import {
  isSkippableStepKey,
  type SkippableStepKey,
  type SkippedSteps,
} from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";
import {
  STEP_MINUTES_MAX,
  STEP_MINUTES_MIN,
  type StepKey,
  StepKeySchema,
  type StepMinutesMap,
} from "@/contracts/step-minutes";
import {
  canMoveStep,
  insertStepAfter,
  isPresetOrder,
  moveStepBefore,
  moveStepBy,
  presetOrderOf,
  removeStepFrom,
  skippedStepsOf,
  stepMoveTargets,
} from "../logic/flow-step-order";
import {
  addableStepsOf,
  FLOW_PART_KINDS,
  type FlowDragSource,
  type FlowPartKind,
  flowDropTargets,
  insertionGapOf,
  isRemovableStep,
  stepsInGap,
} from "../logic/flow-step-slots";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import { getLobbyFlowOverview } from "../logic/lobby-flow";
import { useElementWidth } from "../logic/use-element-width";
import { useFlowStepDrag } from "../logic/use-flow-step-drag";
import { FlowBoardSample } from "./flow-board-sample";
import { FlowTimeBand } from "./flow-time-band";
import { IdeaMapSettingsPicker } from "./idea-map-settings-picker";
import styles from "./lobby-flow-guide.module.css";
import { STEP_KIND_ICONS } from "./step-kind-icons";

// 開始待ちの画面で、始める前に「進み方」と「全体の流れ」を見せる説明パネル。
// ステップ名・目安時間は進行の定義から出す。変える操作を渡されたときだけ、
// 「◯分」の数字をその場で打ち替えられる（新しい部品は足さない、#1683）。
// 外す操作を渡されたときは、行をブロックとして持てる（つまみ・行の間の＋・部品の一覧）。
// 並びは固定の順のまま、外せるステップ（グループ化・2軸評価・投票）を外す・足すだけを扱う。
// やることの説明は並べない。文字が詰まって圧迫感が出るため（2026-12-03 オーナーの指摘）。

const PHASE_MARKERS = { 1: "①", 2: "②", 3: "③" } as const;
// 進め方の選択肢。アイデアだけ出すは、流れに沿ったままアイデアのフェーズから始める。
const START_CHOICES = ["flow", "ideas", "free"] as const;
type StartChoice = (typeof START_CHOICES)[number];

export type LobbyFlowGuideProps = {
  className?: string;
  // ルームの中の進み方（次へ・まって！）の説明を出すか。ホームで流れを組み立てる画面では出さない。
  showHowTo?: boolean;
  // 全体の流れの合計のすぐ下に置く操作（流れを組み立てる画面の「全体の時間を合わせる」）。
  totalAction?: ReactNode;
  // 待機室で変えたステップの時間。変えていないステップは既定の時間を出す。
  stepMinutes?: StepMinutesMap;
  onStepMinutesChange?: (step: StepKey, minutes: number) => void;
  stepMinutesDisabled?: boolean;
  // 2軸評価の軸の名前と背景の型。変える操作を渡されたときだけ、そのステップの中に入口を出す。
  ideaMapSettings?: IdeaMapSettings;
  onIdeaMapSettingsChange?: (settings: IdeaMapSettings) => void;
  ideaMapSettingsDisabled?: boolean;
  // 開始待ちで外したステップ。外す操作を渡されたときだけ、外せるステップに外す・戻すボタンを出す。
  skippedSteps?: SkippedSteps;
  onSkipToggle?: (step: SkippableStepKey) => void;
  skipDisabled?: boolean;
  // ルームのステップの並び（ADR 0045）と、並び全体を送る操作。両方を渡されたときだけ、
  // 行を並べ替えられる（共有と決定の間の行を、持って動かすか Alt＋↑↓）。プリセットの順に
  // 戻った並びは外したステップとして送るかを、渡した側が決める。
  flowSteps?: FlowSteps | null;
  onArrange?: (steps: FlowSteps) => void;
  // 全体の流れの上に置く欄（開始待ちの「AI に相談」）。
  consult?: ReactNode;
  // 進め方（課題からアイデアまで／アイデアだけ出す／フリーボード）。変える操作を渡されたときだけ選ぶ欄を出す。
  boardMode?: BoardMode;
  onBoardModeChange?: (boardMode: BoardMode) => void;
  boardModeDisabled?: boolean;
  // 始めるフェーズ。アイデアから始める（3）ときは、全体の流れにアイデアのフェーズだけを並べる。
  // 変える操作が無い（旧サーバー）ときは、アイデアだけ出すを選べない。
  startPhase?: StartPhase;
  onStartPhaseChange?: (startPhase: StartPhase) => void;
  startPhaseDisabled?: boolean;
  // フリーボードで使う機能（作るときの設定）。変える操作を渡されたときだけ、フリーボードを選んだ間に出す。
  boardFeatures?: BoardFeatures;
  onBoardFeaturesChange?: (features: BoardFeatures) => void;
  boardFeaturesDisabled?: boolean;
  noteStyle?: NoteStyle;
  onNoteStyleChange?: (noteStyle: NoteStyle) => void;
  noteStyleDisabled?: boolean;
  // 行を選ぶと、そのステップのルームの画面を見本で見せる（流れを組み立てる画面）。
  boardSample?: boolean;
};

// 見本を一覧の右の列に置ける組み立ての欄の幅。狭いときは選んだ行の下に出す。
const SIDE_SAMPLE_MIN_WIDTH = 940;
// マウスが行の上を通り過ぎただけで見本が切り替わらないよう、少し止まってから選ぶ。
const HOVER_SELECT_MS = 120;

function kindOfKey(key: string): StepKind | undefined {
  const [phase, step] = key.split("-").map(Number);
  const kinds: readonly StepKind[] | undefined =
    ROOM_FLOW[phase as PhaseNumber];
  return kinds?.[step - 1];
}

function clampMinutes(value: number): number {
  return Math.min(STEP_MINUTES_MAX, Math.max(STEP_MINUTES_MIN, value));
}

// 数字だけを打ち替える欄。押すと数字が選ばれ、Enter か欄を離れると決まる。
// ↑↓ で 1 分ずつ、Esc で打ちかけを取り消す。空のまま離れたら元の時間に戻す。
// 打ち始めるまでは届いた時間を出し続け、押しただけで離れてもほかの人の変更を戻さない。
function MinutesInput({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  disabled: boolean;
  onChange: (minutes: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      enterKeyHint="done"
      autoComplete="off"
      maxLength={2}
      role="spinbutton"
      aria-label={label}
      aria-valuemin={STEP_MINUTES_MIN}
      aria-valuemax={STEP_MINUTES_MAX}
      aria-valuenow={value}
      className={styles.minutesInput}
      data-digits={(draft ?? String(value)).length > 1 ? 2 : 1}
      value={draft ?? String(value)}
      disabled={disabled}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) =>
        setDraft(event.currentTarget.value.replace(/\D/g, "").slice(0, 2))
      }
      onBlur={() => {
        const text = draft;
        setDraft(null);
        if (!text) return;
        const next = clampMinutes(Number(text));
        if (next !== value) onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setDraft(null);
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const base = draft ? Number(draft) : value;
          const next = clampMinutes(base + (event.key === "ArrowUp" ? 1 : -1));
          // 決めた時間は呼び出し側がすぐ value に返すので、打ちかけは残さない。
          setDraft(null);
          if (next !== value) onChange(next);
        }
      }}
    />
  );
}

// 行の間。持ったものを入れられる所に青い線を出し、外したステップが入る所なら＋を置く。
function FlowGap({
  gapId,
  active,
  previousLabel,
  steps,
  stepLabel,
  disabled,
  onAdd,
}: {
  gapId: string;
  active: boolean;
  previousLabel: string | null;
  steps: readonly SkippableStepKey[];
  stepLabel: (key: string) => string;
  disabled: boolean;
  onAdd: (key: SkippableStepKey) => void;
}) {
  const t = useTranslations("app.lobbyFlow");
  const [open, setOpen] = useState(false);
  const added = useRef(false);
  return (
    <div
      className={styles.gap}
      data-flow-gap={gapId}
      data-active={active || undefined}
    >
      <span aria-hidden="true" className={styles.gapLine} />
      {steps.length > 0 && previousLabel ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={styles.gapAdd}
              aria-label={t("addAfter", { step: previousLabel })}
              disabled={disabled}
            >
              <Plus aria-hidden="true" className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className={styles.addMenu}
            // 足すと＋が消えることがあるので、足して閉じたときのフォーカスは足した行へ任せる。
            onCloseAutoFocus={(event) => {
              if (added.current) event.preventDefault();
              added.current = false;
            }}
          >
            {steps.map((key) => (
              <button
                key={key}
                type="button"
                className={styles.addMenuItem}
                onClick={() => {
                  added.current = true;
                  setOpen(false);
                  onAdd(key);
                }}
              >
                <Plus aria-hidden="true" className="size-4" />
                {t("addStep", { step: stepLabel(key) })}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

// 左の部品の一覧。外した種類だけ押せ、持って行の間へ運んでも足せる。行を持ってきて離すと外れる。
function FlowParts({
  ref,
  addable,
  stepLabel,
  disabled,
  dropActive,
  dragging,
  onAdd,
  onDragStart,
  consumeDragClick,
}: {
  ref: Ref<HTMLFieldSetElement>;
  addable: Record<FlowPartKind, SkippableStepKey[]>;
  stepLabel: (key: string) => string;
  disabled: boolean;
  dropActive: boolean;
  dragging: FlowDragSource | null;
  onAdd: (key: SkippableStepKey) => void;
  onDragStart: (
    event: ReactPointerEvent<HTMLElement>,
    kind: FlowPartKind,
  ) => void;
  consumeDragClick: () => boolean;
}) {
  const t = useTranslations("app.lobbyFlow");
  const [openKind, setOpenKind] = useState<FlowPartKind | null>(null);
  const added = useRef(false);
  const holdingStep =
    dragging?.type === "step" && isSkippableStepKey(dragging.key);
  return (
    <fieldset
      ref={ref}
      className={styles.parts}
      data-drop-active={dropActive || undefined}
      data-holding-step={holdingStep || undefined}
    >
      <legend className={styles.partsTitle}>{t("parts.title")}</legend>
      <div className={styles.partsList}>
        {FLOW_PART_KINDS.map((kind) => {
          const Icon = STEP_KIND_ICONS[kind];
          const keys = addable[kind];
          const label = t(`parts.${kind}`);
          const common = {
            type: "button" as const,
            className: styles.part,
            "data-kind": kind,
            "data-dragging":
              (dragging?.type === "part" && dragging.kind === kind) ||
              undefined,
            "aria-label": t("parts.add", { kind: label }),
            disabled: disabled || keys.length === 0,
            onPointerDown: (event: ReactPointerEvent<HTMLElement>) =>
              onDragStart(event, kind),
          };
          const body = (
            <>
              <span aria-hidden="true" className={styles.kindIcon}>
                <Icon className="size-4" />
              </span>
              <span className={styles.partLabel}>{label}</span>
              <Plus aria-hidden="true" className={styles.partPlus} />
            </>
          );
          if (keys.length <= 1)
            return (
              <button
                key={kind}
                {...common}
                onClick={() => {
                  if (consumeDragClick()) return;
                  if (keys[0]) onAdd(keys[0]);
                }}
              >
                {body}
              </button>
            );
          return (
            <Popover
              key={kind}
              open={openKind === kind}
              onOpenChange={(open) => {
                if (open && consumeDragClick()) return;
                setOpenKind(open ? kind : null);
              }}
            >
              <PopoverTrigger asChild>
                <button {...common}>{body}</button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className={styles.addMenu}
                // 足すと＋が消えることがあるので、閉じたときのフォーカスは足した行へ任せる。
                onCloseAutoFocus={(event) => {
                  if (added.current) event.preventDefault();
                  added.current = false;
                }}
              >
                {keys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={styles.addMenuItem}
                    onClick={() => {
                      added.current = true;
                      setOpenKind(null);
                      onAdd(key);
                    }}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    {t("addStep", { step: stepLabel(key) })}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          );
        })}
      </div>
      <span aria-hidden="true" className={styles.partsDropHint}>
        {t("parts.dropToRemove")}
      </span>
    </fieldset>
  );
}

// 持ち上げている間、指についてくる行の写し。
function GhostContent({
  source,
  stepLabel,
  partLabel,
  minutesOf,
  minuteSuffix,
}: {
  source: FlowDragSource;
  stepLabel: (key: string) => string;
  partLabel: (kind: FlowPartKind) => string;
  minutesOf: (key: string) => number | null;
  minuteSuffix: string;
}) {
  const kind: StepKind =
    source.type === "part" ? source.kind : (kindOfKey(source.key) ?? "write");
  const Icon = STEP_KIND_ICONS[kind];
  const minutes = source.type === "step" ? minutesOf(source.key) : null;
  return (
    <>
      <span className={styles.kindIcon}>
        <Icon className="size-4" />
      </span>
      <span className={styles.name}>
        {source.type === "step"
          ? stepLabel(source.key)
          : partLabel(source.kind as FlowPartKind)}
      </span>
      {minutes !== null ? (
        <span className={styles.minutes}>
          {minutes}
          {minuteSuffix}
        </span>
      ) : null}
    </>
  );
}

export function LobbyFlowGuide({
  className,
  showHowTo = true,
  totalAction,
  stepMinutes,
  onStepMinutesChange,
  stepMinutesDisabled = false,
  ideaMapSettings,
  onIdeaMapSettingsChange,
  ideaMapSettingsDisabled = false,
  skippedSteps,
  onSkipToggle,
  skipDisabled = false,
  flowSteps: roomFlowSteps = null,
  onArrange,
  consult,
  boardMode = "flow",
  onBoardModeChange,
  boardModeDisabled = false,
  startPhase = DEFAULT_START_PHASE,
  onStartPhaseChange,
  startPhaseDisabled = false,
  boardFeatures = DEFAULT_BOARD_FEATURES,
  onBoardFeaturesChange,
  boardFeaturesDisabled = false,
  noteStyle = DEFAULT_NOTE_STYLE,
  onNoteStyleChange,
  noteStyleDisabled = false,
  boardSample = false,
}: LobbyFlowGuideProps) {
  const locale = useLocale();
  const t = useTranslations("app.lobbyFlow");
  const features = useTranslations("app.freeBoard.features");
  const noteStyles = useTranslations("app.freeBoard.noteStyle");
  // 予告の帯の止めるボタンと同じ翻訳キーを使い、文言を1か所にそろえる（ADR 0037）。
  const notice = useTranslations("app.boardAdvanceNotice");
  const translate = t as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  // 並べ替えを送れるときは、ルームの並びが正（ADR 0045）。並べ替えた（プリセットの順でない）
  // 並びでは、外したステップも並びから求める（並べ替えた後の足し外しは並びとして送るため）。
  const reorderable = !!onSkipToggle && !!onArrange && !!roomFlowSteps;
  const arranged =
    roomFlowSteps && !isPresetOrder(roomFlowSteps) ? roomFlowSteps : null;
  const skipped: SkippedSteps = arranged
    ? skippedStepsOf(arranged, startPhase, skippedSteps ?? [])
    : (skippedSteps ?? []);
  // 並べ替えに使う今の並び。プリセットの順のうちは、まだ届いていない自分の足し外しも映すよう
  // 外したステップから作る。
  const currentSteps: FlowSteps =
    arranged ?? defaultFlowSteps(skipped, startPhase);
  const presetOverview = getLobbyFlowOverview(
    locale === "en" ? "en" : "ja",
    stepMinutes,
    skipped,
    startPhase,
  );
  const rankOf = (key: string) => {
    const index = currentSteps.findIndex((step) => step.id === key);
    return index < 0 ? Number.POSITIVE_INFINITY : index;
  };
  const overview = arranged
    ? {
        ...presetOverview,
        phases: presetOverview.phases.map((phase) => ({
          ...phase,
          steps: [...phase.steps].sort(
            (a, b) => rankOf(a.number) - rankOf(b.number),
          ),
        })),
      }
    : presetOverview;
  // 行の前の「行の間」の名前（data-flow-gap）。手前の行の既定の番号で付ける（先頭は 0）。
  const rowGapIds = new Map<string, string>();
  for (const phase of overview.phases) {
    let previous = 0;
    for (const step of phase.steps) {
      if (step.skipped) continue;
      rowGapIds.set(step.number, `${phase.phase}:${previous}`);
      previous = Number(step.number.split("-")[1]);
    }
  }
  const startChoice: StartChoice =
    boardMode === "free" ? "free" : startPhase === 3 ? "ideas" : "flow";
  // 進め方と始めるフェーズは別の設定なので、選んだ形になるよう違うほうだけを送る。
  const chooseStart = (choice: StartChoice) => {
    if (choice === "free") {
      onBoardModeChange?.("free");
      return;
    }
    if (boardMode !== "flow") onBoardModeChange?.("flow");
    const nextStartPhase: StartPhase = choice === "ideas" ? 3 : 1;
    if (startPhase !== nextStartPhase) onStartPhaseChange?.(nextStartPhase);
  };
  // 押すボタンの名前を読み上げで区切る引用符。英語表示に日本語のかぎ括弧を混ぜない。
  const [quoteOpen, quoteClose] = locale === "en" ? ["“", "”"] : ["「", "」"];
  // 2軸の名前を変えたときは、ステップ名も同じ軸で示す。
  const mapAxes = ideaMapSettings
    ? resolveIdeaMapAxisLabels(ideaMapSettings, locale === "en" ? "en" : "ja")
    : null;
  const editable = !!onSkipToggle;
  const steps = new Map(
    overview.phases.flatMap((phase) =>
      phase.steps.map((step) => [step.number, step] as const),
    ),
  );
  const stepName = (key: string): string | undefined => {
    const step = steps.get(key);
    if (!step) return undefined;
    return step.kind === "map" && mapAxes?.custom
      ? translate("mapStepName", { y: mapAxes.y, x: mapAxes.x })
      : step.name;
  };
  const stepLabel = (key: string) => `${key} ${stepName(key) ?? ""}`.trim();
  const minutesOf = (key: string) => steps.get(key)?.minutes ?? null;
  const addable = addableStepsOf(skipped, startPhase);
  const gapIdOf = (key: string) => {
    const gap = insertionGapOf(key, skipped);
    return gap ? `${gap.phase}:${gap.after}` : "";
  };
  // 2軸評価を外しても 3-2 から2軸マップは出るので、軸の名前の入口は 3-2 の行へ移す。
  const ideaMapSettingsStep = skipped.includes("3-3") ? "3-2" : "3-3";

  // 直前に外した・足した・動かしたステップ。「元に戻す」で変える前へ戻す。
  // 並べ替えられるときは、変える前の並び（before）へ戻し、動かした順も戻す。
  const [lastChange, setLastChange] = useState<
    | {
        key: SkippableStepKey;
        action: "removed" | "added";
        // 並べ替えた並びで外した・足したときの、前と後の並び。
        before?: FlowSteps;
        after?: FlowSteps;
      }
    | {
        key: string;
        action: "moved";
        before: FlowSteps;
        // 動かした後の並び。ほかの人がその後に変えていたら、元に戻さない。
        after: FlowSteps;
        // 動かした先の、フェーズの中の何番目か。続けて動かしても知らせの文が変わるようにする。
        position: number;
      }
    | null
  >(null);
  // 始めるフェーズを変えたら、見えなくなったステップを戻す知らせは消す。
  const [lastChangePhase, setLastChangePhase] = useState(startPhase);
  if (lastChangePhase !== startPhase) {
    setLastChangePhase(startPhase);
    setLastChange(null);
  }
  const undoRef = useRef<HTMLButtonElement>(null);
  const partsRef = useRef<HTMLFieldSetElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // 足した・外した行が出入りして行き場を失ったフォーカスを、足した行のつまみか「元に戻す」へ渡す。
  // ルームでは変更がサーバーを回って届くので、並びが変わってから移す。
  // shown: 並びに出たら（true）か消えたら（false）移す。to: 移す先（行・元に戻す・行の間の＋）。
  const [pendingFocus, setPendingFocus] = useState<{
    key: SkippableStepKey;
    shown: boolean;
    to: "row" | "undo" | { gap: string };
  } | null>(null);
  const listedNow = pendingFocus ? !skipped.includes(pendingFocus.key) : false;
  useEffect(() => {
    if (!pendingFocus || listedNow !== pendingFocus.shown) return;
    setPendingFocus(null);
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (pendingFocus.to === "row")
      listRef.current
        ?.querySelector<HTMLElement>(`[data-flow-step="${pendingFocus.key}"]`)
        ?.focus();
    else if (pendingFocus.to === "undo") undoRef.current?.focus();
    else
      listRef.current
        ?.querySelector<HTMLElement>(
          `[data-flow-gap="${pendingFocus.to.gap}"] button`,
        )
        ?.focus();
  }, [pendingFocus, listedNow]);
  // 足し外し。並べ替えた並びでは並びとして送り、順を崩さない（外したステップとして送ると、
  // RoomDO は並べ替えをやめてプリセットの順に戻す）。プリセットの順のうちは今までどおり。
  // 並びとして送ったときは、送った並びを返す。
  const toggleStep = (key: SkippableStepKey): FlowSteps | undefined => {
    if (!arranged || !onArrange) {
      onSkipToggle?.(key);
      return undefined;
    }
    const gap = skipped.includes(key) ? insertionGapOf(key, skipped) : null;
    const next = !skipped.includes(key)
      ? removeStepFrom(arranged, key)
      : gap
        ? insertStepAfter(arranged, key, `${gap.phase}-${gap.after}`)
        : undefined;
    if (next) onArrange(next);
    return next;
  };
  // 動かした行は、並びが変わって描き直された後もフォーカスを持ったままにする
  // （ブラウザは、動かした要素のフォーカスを外す）。
  const [movedFocus, setMovedFocus] = useState<string | null>(null);
  const order = currentSteps.map((step) => step.id).join(",");
  useLayoutEffect(() => {
    if (!movedFocus || !order) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-flow-step="${movedFocus}"]`,
    );
    // 一度移したら手放す。行がもうなければ（ほかの人が外した）そのまま手放す。後でほかの人が並べ替えても、別の所にいるフォーカスを奪わない。
    if (row && document.activeElement !== row) row.focus();
    setMovedFocus(null);
  }, [movedFocus, order]);
  const moveStep = (
    key: string,
    next: FlowSteps | null,
    keepFocus: boolean,
  ) => {
    if (!next || !onArrange || skipDisabled) return;
    const moved = next.find((item) => item.id === key);
    setLastChange({
      key,
      action: "moved",
      before: currentSteps,
      after: next,
      position:
        next
          .filter((item) => item.phase === moved?.phase)
          .findIndex((item) => item.id === key) + 1,
    });
    setMovedFocus(keepFocus ? key : null);
    onArrange(next);
  };
  const removeStep = (key: string) => {
    if (!onSkipToggle || skipDisabled || !isRemovableStep(key, skipped)) return;
    const step = key as SkippableStepKey;
    setMovedFocus(null);
    const after = toggleStep(step);
    setLastChange({
      key: step,
      action: "removed",
      before: after && currentSteps,
      after,
    });
    setPendingFocus({ key: step, shown: false, to: "undo" });
  };
  const addStep = (key: SkippableStepKey) => {
    if (!onSkipToggle || skipDisabled || !skipped.includes(key)) return;
    setMovedFocus(null);
    const after = toggleStep(key);
    setLastChange({
      key,
      action: "added",
      before: after && currentSteps,
      after,
    });
    setPendingFocus({ key, shown: true, to: "row" });
  };
  const undoChange = () => {
    if (!lastChange || !onSkipToggle) return;
    if (lastChange.action === "moved") {
      // 動かす前の並びへ戻す。「元に戻す」は消えるので、フォーカスは動かした行へ移す。
      const same = lastChange.after.map((item) => item.id).join(",") === order;
      if (same) onArrange?.(lastChange.before);
      setMovedFocus(lastChange.key);
      setLastChange(null);
      return;
    }
    const isSkipped = skipped.includes(lastChange.key);
    // ほかの人がもう戻していたら、渡し直さない（渡すと逆の変更になる）。
    if (lastChange.action === "removed" ? isSkipped : !isSkipped) {
      // 外した・足した後にほかの人が並びを変えていたら、並び全体は戻さず、その行だけを戻す。
      const same = lastChange.after?.map((item) => item.id).join(",") === order;
      if (same && lastChange.before && onArrange) onArrange(lastChange.before);
      else toggleStep(lastChange.key);
    }
    // 「元に戻す」は消えるので、戻した行か、外した行が入る行の間の＋へ移す。
    setPendingFocus(
      lastChange.action === "removed"
        ? { key: lastChange.key, shown: true, to: "row" }
        : {
            key: lastChange.key,
            shown: false,
            to: { gap: gapIdOf(lastChange.key) },
          },
    );
    setLastChange(null);
  };
  const {
    drag,
    start: startDrag,
    consumeDragClick,
  } = useFlowStepDrag<FlowDragSource>({
    containerRef: listRef,
    partsRef,
    disabled: !editable || skipDisabled,
    onDropAt: (source, gap) => {
      // 並べ替えられるときは、離した所の後ろの行の前へ入れる。
      if (source.type === "step") {
        const before = [...rowGapIds].find(([, id]) => id === gap)?.[0];
        if (before)
          moveStep(
            source.key,
            moveStepBefore(currentSteps, source.key, before),
            false,
          );
        return;
      }
      const key = flowDropTargets(source, skipped, startPhase).find(
        (target) => gapIdOf(target) === gap,
      );
      if (key && isSkippableStepKey(key)) addStep(key);
    },
    onDropRemove: (source) => {
      if (source.type === "step") removeStep(source.key);
    },
  });
  // 盤面の見本で見せるステップ。外したら先頭へ戻す。並べ替えた順で、見本の盤面も変わる。
  const flowSteps = boardSample
    ? boardFlowStepsOf(arranged, skipped, startPhase)
    : [];
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const previewed = flowSteps.some((step) => step.key === previewKey)
    ? previewKey
    : (flowSteps[0]?.key ?? null);
  // 通しで見ている間に映しているステップ。行の印はこちらを追う。
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const highlighted = playingKey ?? previewed;
  // 組み立ての欄はフリーボードの間は描かないので、要素そのものを持って見張り直す。
  const [builderElement, setBuilderElement] = useState<HTMLDivElement | null>(
    null,
  );
  const builderWidth = useElementWidth(boardSample ? builderElement : null);
  const wideSample = boardSample && builderWidth >= SIDE_SAMPLE_MIN_WIDTH;
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 行をポインターで押している間。押したときに入るフォーカスでは選ばず、離した後のクリックで選ぶ。
  // 押した時点で見本が移ると、押した行がカーソルの下から逃げ、持ち上げた影もずれる。
  const rowPressed = useRef(false);
  useEffect(() => {
    if (!boardSample) return;
    const release = () => {
      rowPressed.current = false;
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    // ブラウザの外で離したときは pointerup が届かないので、窓を離れたら下ろす。
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("blur", release);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [boardSample]);
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );
  // 狭い幅で見本の印・止めるを押すと見本が別の行へ移るので、移った先の同じボタンへフォーカスを渡す。
  const [sampleFocus, setSampleFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!sampleFocus) return;
    setSampleFocus(null);
    listRef.current?.querySelector<HTMLElement>(sampleFocus)?.focus();
  }, [sampleFocus]);
  // 広い幅では、見本を選んだ行の高さに合わせて右の列に置く。ページには貼り付けない。
  const sampleColumnRef = useRef<HTMLDivElement>(null);
  const samplePanelRef = useRef<HTMLDivElement>(null);
  const [sampleTop, setSampleTop] = useState(0);
  // 通しで見ている間は、映しているステップの行の高さへ見本を寄せる。
  const sampleAnchor = wideSample ? highlighted : previewed;
  useLayoutEffect(() => {
    if (!wideSample || !sampleAnchor) return;
    const column = sampleColumnRef.current;
    const panel = samplePanelRef.current;
    const rowElement = listRef.current?.querySelector<HTMLElement>(
      `[data-flow-step="${sampleAnchor}"]`,
    );
    if (!column || !panel || !rowElement) return;
    const place = () => {
      const columnTop = column.getBoundingClientRect().top;
      const rowTop = rowElement.getBoundingClientRect().top;
      const room = column.clientHeight - panel.offsetHeight;
      setSampleTop(Math.max(0, Math.min(rowTop - columnTop - 24, room)));
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    // 列の高さと、見本自身の高さ（縮める倍率で変わる）のどちらが変わっても置き直す。
    const observer = new ResizeObserver(place);
    observer.observe(column);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [wideSample, sampleAnchor]);
  const sample =
    boardSample && previewed ? (
      <FlowBoardSample
        steps={flowSteps}
        skippedSteps={skipped}
        flowSteps={arranged}
        selected={previewed}
        onSelect={setPreviewKey}
        onSelectKeepingFocus={(key, target) => {
          setPreviewKey(key);
          if (!wideSample)
            setSampleFocus(
              target === "dot"
                ? `[data-sample-dot="${key}"]`
                : "[data-sample-play]",
            );
        }}
        onPlayingChange={setPlayingKey}
        stepName={stepLabel}
      />
    ) : null;
  const moveHintId = useId();
  const howToTitleId = useId();
  const flowTitleId = useId();
  const boardModeName = useId();
  const noteStyleName = useId();
  const minutesIdPrefix = useId();
  return (
    <ScrollRegion
      aria-label={t("aria")}
      className={className ? `${styles.guide} ${className}` : styles.guide}
      data-testid="lobby-flow-guide"
    >
      <div className={styles.inner}>
        <h2 id={howToTitleId} className={styles.title}>
          {t("howTo")}
        </h2>
        {/* フリーボードには次のステップがないので、次へ・まって！の説明は出さない。 */}
        {showHowTo && boardMode !== "free" && (
          <ol aria-labelledby={howToTitleId} className={styles.howTo}>
            <li>
              <span aria-hidden="true" className={styles.howToNumber}>
                1
              </span>
              <span className={styles.howToText}>{t("doStep")}</span>
            </li>
            <li>
              <span aria-hidden="true" className={styles.howToNumber}>
                2
              </span>
              <span className={styles.howToText}>
                {t("anyone")}
                {/* 押せない見本。実際のボタンと同じ形で、どれを押すかを伝える。 */}
                <span className={styles.nextSample}>
                  <span className="sr-only">{quoteOpen}</span>
                  {t("next")}
                  <span className="sr-only">{quoteClose}</span>
                </span>
                {t("anyoneAfter")}
              </span>
            </li>
            <li>
              <span aria-hidden="true" className={styles.howToNumber}>
                3
              </span>
              <span className={styles.howToText}>
                {t("notice")}
                <span className={styles.holdSample}>
                  <span className="sr-only">{quoteOpen}</span>
                  {notice("hold")}
                  <span className="sr-only">{quoteClose}</span>
                </span>
                {t("noticeAfter")}
              </span>
            </li>
          </ol>
        )}

        {onBoardModeChange && (
          <fieldset className={styles.boardMode}>
            <legend className="sr-only">{t("boardMode.legend")}</legend>
            {START_CHOICES.map((choice) => (
              <label key={choice} className={styles.boardModeOption}>
                <input
                  type="radio"
                  name={boardModeName}
                  value={choice}
                  checked={startChoice === choice}
                  disabled={
                    boardModeDisabled ||
                    (choice !== "free" &&
                      startPhase !== (choice === "ideas" ? 3 : 1) &&
                      (!onStartPhaseChange || startPhaseDisabled))
                  }
                  onChange={() => chooseStart(choice)}
                />
                {t(`boardMode.${choice}`)}
              </label>
            ))}
          </fieldset>
        )}
        {boardMode === "free" ? (
          <>
            <p className={styles.freeHint}>{t("boardMode.freeHint")}</p>
            {onBoardFeaturesChange ? (
              <fieldset className={styles.features}>
                <legend className={styles.featuresLegend}>
                  {features("legend")}
                </legend>
                {BOARD_FEATURE_NAMES.map((feature) => (
                  <label key={feature} className={styles.boardModeOption}>
                    <input
                      type="checkbox"
                      checked={isBoardFeatureOn(boardFeatures, feature)}
                      disabled={boardFeaturesDisabled}
                      onChange={(event) =>
                        onBoardFeaturesChange({
                          ...boardFeatures,
                          [feature]: event.target.checked,
                        })
                      }
                    />
                    {features(feature)}
                  </label>
                ))}
              </fieldset>
            ) : null}
            {onNoteStyleChange ? (
              <fieldset className={styles.features}>
                <legend className={styles.featuresLegend}>
                  {noteStyles("legend")}
                </legend>
                {NOTE_STYLES.map((style) => (
                  <label key={style} className={styles.boardModeOption}>
                    <input
                      type="radio"
                      name={noteStyleName}
                      value={style}
                      checked={noteStyle === style}
                      disabled={noteStyleDisabled}
                      onChange={() => onNoteStyleChange(style)}
                    />
                    {noteStyles(style)}
                  </label>
                ))}
              </fieldset>
            ) : null}
          </>
        ) : (
          <>
            {/* AI に相談する見本はどれも 3 フェーズの流れなので、アイデアだけ出す間は出さない。 */}
            {startPhase !== 3 && consult}
            <div className={styles.flowHeading}>
              <h2 id={flowTitleId} className={styles.title}>
                {t("flowTitle")}
              </h2>
              <span className={styles.total}>
                {translate("total", {
                  phases: overview.phases.length,
                  minutes: overview.totalMinutes,
                })}
              </span>
            </div>
            {totalAction}
            {/* どこに時間を使うかを長さで。足す・外す・時間を変えるたびにその場で変わる。 */}
            <FlowTimeBand
              phases={overview.phases.map((phase) => ({
                phase: phase.phase,
                steps: phase.steps
                  .filter((step) => !step.skipped)
                  .map((step) => ({
                    key: step.number,
                    kind: step.kind,
                    minutes: step.minutes,
                  })),
              }))}
              className={styles.band}
              data-testid="lobby-flow-band"
            />
            <div
              ref={setBuilderElement}
              className={styles.builder}
              data-editable={editable || undefined}
              data-side-sample={wideSample || undefined}
              data-holding={drag ? true : undefined}
            >
              {editable ? (
                <FlowParts
                  ref={partsRef}
                  addable={addable}
                  stepLabel={stepLabel}
                  disabled={skipDisabled}
                  dropActive={drag?.over === "remove"}
                  dragging={drag?.source ?? null}
                  onAdd={addStep}
                  onDragStart={(event, kind) =>
                    startDrag(event, {
                      source: { type: "part", kind },
                      targets: flowDropTargets(
                        { type: "part", kind },
                        skipped,
                        startPhase,
                      ).map(gapIdOf),
                      removable: false,
                    })
                  }
                  consumeDragClick={consumeDragClick}
                />
              ) : null}
              <ol
                ref={listRef}
                aria-labelledby={flowTitleId}
                className={styles.phases}
              >
                {overview.phases.map((phase) => {
                  let previous = 0;
                  return (
                    <li
                      key={phase.phase}
                      aria-labelledby={`${flowTitleId}-phase${phase.phase}`}
                      className={styles.phase}
                    >
                      <h3
                        id={`${flowTitleId}-phase${phase.phase}`}
                        className={styles.phaseHeading}
                      >
                        <span>
                          {PHASE_MARKERS[phase.phase]} {phase.title}
                        </span>
                        <span className={styles.minutes}>
                          {phase.minutes}
                          {t("minuteSuffix")}
                        </span>
                      </h3>
                      <ol className={styles.steps}>
                        {phase.steps.map((step) => {
                          // 外したステップは並びから消し、行の間の＋と部品の一覧から足し戻す。
                          if (step.skipped) return null;
                          const after = previous;
                          previous = Number(step.number.split("-")[1]);
                          const gapId = `${phase.phase}:${after}`;
                          const gapSteps = editable
                            ? stepsInGap(
                                phase.phase,
                                after,
                                skipped,
                                startPhase,
                              )
                            : [];
                          const Icon = STEP_KIND_ICONS[step.kind];
                          const label = stepLabel(step.number);
                          const removable =
                            editable && isRemovableStep(step.number, skipped);
                          const movable = editable && !skipDisabled;
                          const dragging =
                            drag?.source.type === "step" &&
                            drag.source.key === step.number;
                          return (
                            <li
                              key={step.number}
                              className={styles.step}
                              data-kind={step.kind}
                              data-skippable={onSkipToggle ? true : undefined}
                              data-dragging={dragging || undefined}
                              data-flow-draggable={movable || undefined}
                              data-flow-step={step.number}
                              onPointerDownCapture={
                                boardSample
                                  ? () => {
                                      rowPressed.current = true;
                                    }
                                  : undefined
                              }
                              data-previewed={
                                // 狭い幅では見本を入れた行に印を残し、印と見本を離さない。
                                boardSample &&
                                (wideSample ? highlighted : previewed) ===
                                  step.number
                                  ? true
                                  : undefined
                              }
                              onClick={
                                boardSample
                                  ? (event) => {
                                      // 持って離した直後と、行の中の押せる所・見本の中は選ばない。
                                      if (
                                        consumeDragClick() ||
                                        !event.currentTarget.contains(
                                          event.target as Node,
                                        ) ||
                                        (event.target as Element).closest(
                                          "button, input, label, a, [data-no-drag]",
                                        )
                                      )
                                        return;
                                      setPreviewKey(step.number);
                                    }
                                  : undefined
                              }
                              onFocus={
                                boardSample
                                  ? (event) => {
                                      // 行そのものに入ったときだけ選ぶ。× や ＋ に入ったときに見本が動くと、
                                      // 押したボタンが押す前にずれてしまう。
                                      if (
                                        event.target !== event.currentTarget ||
                                        rowPressed.current
                                      )
                                        return;
                                      setPreviewKey(step.number);
                                    }
                                  : undefined
                              }
                              onPointerEnter={
                                wideSample
                                  ? (event) => {
                                      if (
                                        event.pointerType !== "mouse" ||
                                        drag ||
                                        playingKey
                                      )
                                        return;
                                      if (hoverTimer.current)
                                        clearTimeout(hoverTimer.current);
                                      hoverTimer.current = setTimeout(
                                        () => setPreviewKey(step.number),
                                        HOVER_SELECT_MS,
                                      );
                                    }
                                  : undefined
                              }
                              onPointerLeave={
                                wideSample
                                  ? () => {
                                      if (hoverTimer.current)
                                        clearTimeout(hoverTimer.current);
                                    }
                                  : undefined
                              }
                              // 行そのものを持つ。見えるつまみは置かず、キーボードでは外せる行にだけ Tab で止まり、
                              // Delete で外す。外せない行は止まらず、足した後のフォーカスの行き先にだけ使う。
                              tabIndex={
                                movable ? (removable ? 0 : -1) : undefined
                              }
                              aria-describedby={
                                movable && removable ? moveHintId : undefined
                              }
                              onPointerDown={
                                movable
                                  ? (event) => {
                                      // 時間の欄・×・＋などの押せる所からは持たない。
                                      // 指では一覧のスクロールとぶつかるので、＋と×で足し外しする。
                                      // 行の中から開いた小窓は body に出るが、React のイベントは行へ届くので弾く。
                                      if (
                                        !event.currentTarget.contains(
                                          event.target as Node,
                                        ) ||
                                        event.pointerType === "touch" ||
                                        (event.target as Element).closest(
                                          "button, input, label, a, [data-no-drag]",
                                        )
                                      )
                                        return;
                                      startDrag(event, {
                                        source: {
                                          type: "step",
                                          key: step.number,
                                        },
                                        // 並べ替えられるときの行の間は、今の並びの手前の行で名付ける。
                                        // 動かせない行は、その行の前（元の所）だけにする。
                                        targets: reorderable
                                          ? canMoveStep(
                                              currentSteps,
                                              step.number,
                                            )
                                            ? stepMoveTargets(
                                                currentSteps,
                                                step.number,
                                              ).flatMap(
                                                (id) => rowGapIds.get(id) ?? [],
                                              )
                                            : [
                                                rowGapIds.get(step.number),
                                              ].flatMap((id) => id ?? [])
                                          : flowDropTargets(
                                              {
                                                type: "step",
                                                key: step.number,
                                              },
                                              skipped,
                                              startPhase,
                                            ).map(gapIdOf),
                                        removable,
                                      });
                                    }
                                  : undefined
                              }
                              onKeyDown={
                                movable
                                  ? (event) => {
                                      if (event.target !== event.currentTarget)
                                        return;
                                      if (
                                        reorderable &&
                                        event.altKey &&
                                        (event.key === "ArrowUp" ||
                                          event.key === "ArrowDown")
                                      ) {
                                        const next = moveStepBy(
                                          currentSteps,
                                          step.number,
                                          event.key === "ArrowUp" ? -1 : 1,
                                        );
                                        if (!next) return;
                                        event.preventDefault();
                                        moveStep(step.number, next, true);
                                        return;
                                      }
                                      if (
                                        (event.key === "Delete" ||
                                          event.key === "Backspace") &&
                                        removable
                                      ) {
                                        event.preventDefault();
                                        removeStep(step.number);
                                      }
                                    }
                                  : undefined
                              }
                            >
                              {editable ? (
                                <FlowGap
                                  gapId={gapId}
                                  active={drag?.over === gapId}
                                  previousLabel={
                                    after > 0
                                      ? stepLabel(`${phase.phase}-${after}`)
                                      : null
                                  }
                                  steps={gapSteps}
                                  stepLabel={stepLabel}
                                  disabled={skipDisabled}
                                  onAdd={addStep}
                                />
                              ) : null}
                              <span aria-hidden="true" className={styles.icon}>
                                <Icon className="size-4" />
                              </span>
                              <span className={styles.name}>
                                <span className={styles.number}>
                                  {step.number}
                                </span>{" "}
                                {stepName(step.number) ?? step.name}
                              </span>
                              {onStepMinutesChange ? (
                                // 「分」まで含めた枠を押す先にし、1桁の数字だけより狙いやすくする。
                                <label
                                  htmlFor={`${minutesIdPrefix}-${step.number}`}
                                  className={`${styles.minutes} ${styles.minutesTarget}`}
                                >
                                  <MinutesInput
                                    id={`${minutesIdPrefix}-${step.number}`}
                                    label={translate("minutesLabel", {
                                      step: label,
                                    })}
                                    value={step.minutes}
                                    disabled={stepMinutesDisabled}
                                    onChange={(minutes) =>
                                      onStepMinutesChange(
                                        StepKeySchema.parse(step.number),
                                        minutes,
                                      )
                                    }
                                  />
                                  {t("minuteSuffix")}
                                </label>
                              ) : (
                                <span className={styles.minutes}>
                                  {step.minutes}
                                  {t("minuteSuffix")}
                                </span>
                              )}
                              {removable ? (
                                <button
                                  type="button"
                                  className={styles.skipToggle}
                                  aria-label={translate("skipStep", {
                                    step: label,
                                  })}
                                  title={translate("skipStepShort")}
                                  disabled={skipDisabled}
                                  onClick={() => removeStep(step.number)}
                                >
                                  <X aria-hidden="true" className="size-4" />
                                </button>
                              ) : null}
                              {/* 2軸評価を外しても、3-2 から2軸マップは出るので入口は残す（3-2 の行に置く）。 */}
                              {ideaMapSettings &&
                              onIdeaMapSettingsChange &&
                              step.number === ideaMapSettingsStep ? (
                                <span className={styles.stepExtra}>
                                  <IdeaMapSettingsPicker
                                    settings={ideaMapSettings}
                                    onChange={onIdeaMapSettingsChange}
                                    disabled={ideaMapSettingsDisabled}
                                  />
                                </span>
                              ) : null}
                              {!wideSample && previewed === step.number ? (
                                <div className={styles.stepSample} data-no-drag>
                                  {sample}
                                </div>
                              ) : null}
                            </li>
                          );
                        })}
                      </ol>
                    </li>
                  );
                })}
              </ol>
              {wideSample ? (
                <div ref={sampleColumnRef} className={styles.sampleColumn}>
                  <div
                    ref={samplePanelRef}
                    className={styles.samplePanel}
                    style={{ top: sampleTop }}
                  >
                    {sample}
                  </div>
                </div>
              ) : null}
            </div>
            {editable ? (
              <>
                <p id={moveHintId} className="sr-only">
                  {t(reorderable ? "moveHintReorder" : "moveHint")}
                </p>
                {/* 知らせの文だけを読み上げ、「元に戻す」はその隣に置く。 */}
                <div
                  className={styles.changeNotice}
                  data-shown={lastChange ? true : undefined}
                >
                  <span role="status">
                    {lastChange
                      ? translate(
                          lastChange.action === "removed"
                            ? "removedStep"
                            : lastChange.action === "added"
                              ? "addedStep"
                              : "movedStep",
                          {
                            step: stepLabel(lastChange.key),
                            position:
                              lastChange.action === "moved"
                                ? lastChange.position
                                : 0,
                          },
                        )
                      : null}
                  </span>
                  {lastChange ? (
                    <button
                      ref={undoRef}
                      type="button"
                      className={styles.undo}
                      onClick={undoChange}
                    >
                      <Undo2 aria-hidden="true" className="size-4" />
                      {t("undo")}
                    </button>
                  ) : null}
                </div>
                {/* 並べ替えた順は、外したステップを保ったままプリセットの順へ戻せる（ADR 0045）。 */}
                {arranged && onArrange ? (
                  <button
                    type="button"
                    className={styles.undo}
                    disabled={skipDisabled}
                    onClick={() => {
                      // ボタンは消えるので、フォーカスは動かせる最初の行へ移す。
                      const preset = presetOrderOf(arranged, startPhase);
                      setLastChange(null);
                      setMovedFocus(
                        preset.find((item) => canMoveStep(preset, item.id))
                          ?.id ?? null,
                      );
                      onArrange(preset);
                    }}
                  >
                    <RotateCcw aria-hidden="true" className="size-4" />
                    {t("resetOrder")}
                  </button>
                ) : null}
              </>
            ) : null}
            {drag
              ? createPortal(
                  <div
                    aria-hidden="true"
                    className={styles.ghost}
                    style={{
                      left: drag.x - drag.offsetX,
                      top: drag.y - drag.offsetY,
                      minWidth: drag.width,
                    }}
                    data-kind={
                      drag.source.type === "step"
                        ? kindOfKey(drag.source.key)
                        : drag.source.kind
                    }
                    data-over={
                      drag.over
                        ? drag.over === "remove"
                          ? "remove"
                          : "slot"
                        : undefined
                    }
                  >
                    <GhostContent
                      source={drag.source}
                      stepLabel={stepLabel}
                      partLabel={(kind) => t(`parts.${kind}`)}
                      minutesOf={minutesOf}
                      minuteSuffix={t("minuteSuffix")}
                    />
                  </div>,
                  document.body,
                )
              : null}
          </>
        )}
      </div>
    </ScrollRegion>
  );
}
