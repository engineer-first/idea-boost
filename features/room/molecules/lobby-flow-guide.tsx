import { Info, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type CSSProperties,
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
import { Hint } from "@/components/ui/tooltip";
import type { BoardMode } from "@/contracts/board-mode";
import {
  boardFlowStepsOf,
  defaultFlowSteps,
  type FlowSteps,
  listOrderedFlowSteps,
} from "@/contracts/flow-steps";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import { DEFAULT_NOTE_STYLE, type NoteStyle } from "@/contracts/note-style";
import {
  listFlowPhases,
  type PhaseNumber,
  STEP_KINDS,
  type StepKind,
} from "@/contracts/room-flow";
import { ADVANCE_NOTICE_SECONDS } from "@/contracts/room-protocol";
import {
  isSkippableStepKey,
  type SkippableStepKey,
  type SkippedSteps,
} from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";
import {
  STEP_MINUTES_MAX,
  STEP_MINUTES_MIN,
  type StepMinutesKey,
  StepMinutesKeySchema,
  type StepMinutesMap,
} from "@/contracts/step-minutes";
import {
  addStepOfKind,
  canAddStep,
  canRemoveStep,
  FLOW_PART_KINDS,
  type FlowDragSource,
  type FlowWarning,
  flowGapsOf,
  flowWarningsOf,
  moveStepBy,
  moveStepToGap,
  presetOrderOf,
  removeStepFrom,
  restoreStep,
  skippedStepGapOf,
  skippedStepsOf,
  stepMoveTargets,
} from "../logic/flow-step-order";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import {
  getArrangedFlowOverview,
  getLobbyFlowOverview,
} from "../logic/lobby-flow";
import { useElementWidth } from "../logic/use-element-width";
import { useFlowStepDrag } from "../logic/use-flow-step-drag";
import { BoardSampleStage } from "./board-sample-stage";
import { FlowBoardSample } from "./flow-board-sample";
import { FlowTimeBand } from "./flow-time-band";
import { IdeaMapSettingsPicker } from "./idea-map-settings-picker";
import styles from "./lobby-flow-guide.module.css";
import { NoteStylePicker } from "./note-style-picker";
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
  // スクロールする枠。中身を変えた後に、流れの先頭へ戻すために使う。
  ref?: Ref<HTMLElement>;
  className?: string;
  // 進み方がまだ決まっていない（ルームの状態が届く前・作るときに選んだ進み方を当てる前）。
  // 既定の本流を仮に描くと、フリーボードなどを選んだ人に違う進み方が一瞬見えるので、見出しだけを出す。
  loading?: boolean;
  // ルームの中の進み方（次へ・まって！）の説明を出すか。ホームで流れを組み立てる画面では出さない。
  showHowTo?: boolean;
  // 全体の流れの合計のすぐ下に置く操作（流れを組み立てる画面の「全体の時間を合わせる」）。
  totalAction?: ReactNode;
  // 待機室で変えたステップの時間。変えていないステップは既定の時間を出す。
  stepMinutes?: StepMinutesMap;
  onStepMinutesChange?: (step: StepMinutesKey, minutes: number) => void;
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
  // ステップの並びの下に置く欄（開始待ちの「AI に相談」）。あまり使われないので、流れを
  // 組み立てる欄より後ろにする（2026-12-11 オーナーの指摘）。
  consult?: ReactNode;
  // 見本や AI の案で流れ全体を替えるたびに変える数。変わったら、前の変更を戻す知らせを消す。
  replacedCount?: number;
  // 見本の流れを直接当てるチップ。list では全体の流れの上、timeline では部品の下の種類の隣に置く。
  recipes?: ReactNode;
  // 進め方（課題からアイデアまで／アイデアだけ出す／フリーボード）。変える操作を渡されたときだけ選ぶ欄を出す。
  boardMode?: BoardMode;
  onBoardModeChange?: (boardMode: BoardMode) => void;
  boardModeDisabled?: boolean;
  // 始めるフェーズ。アイデアから始める（3）ときは、全体の流れにアイデアのフェーズだけを並べる。
  // 変える操作が無い（旧サーバー）ときは、アイデアだけ出すを選べない。
  startPhase?: StartPhase;
  onStartPhaseChange?: (startPhase: StartPhase) => void;
  startPhaseDisabled?: boolean;
  // フリーボードの付箋の形（作るときの設定）。変える操作を渡されたときだけ、フリーボードを選んだ間に出す。
  // ペン・置き場所を選ぶ・枝はフリーボードでいつも使うので、選ばせない。
  noteStyle?: NoteStyle;
  onNoteStyleChange?: (noteStyle: NoteStyle) => void;
  noteStyleDisabled?: boolean;
  // 行を選ぶと、そのステップのルームの画面を見本で見せる（流れを組み立てる画面）。
  boardSample?: boolean;
  // list は設定から順に並べる組み立ての画面の形。timeline は開始待ちの形で、流れを一番上に置き、
  // 行の高さを時間に合わせ、部品を枠の下に留める（オーナー指示の見比べで決定、2026-12-23）。
  layout?: "list" | "timeline";
  // 組み立ての画面の枠の中に、自分の枠と余白を持たずに置く。枠は親が送るので、持った行を端へ
  // 運ぶと枠を送り、行に重なる「元に戻す」の知らせは少し経ったら引く。
  embedded?: boolean;
  // 広い画面で、見本を行の中ではなくこの id の要素（FlowSampleSlot）へ大きく出す。
  sampleSlotId?: string;
};

// 見本を一覧の右の列に置ける組み立ての欄の幅。狭いときは選んだ行の下に出す。
const SIDE_SAMPLE_MIN_WIDTH = 940;
// マウスが行の上を通り過ぎただけで見本が切り替わらないよう、少し止まってから選ぶ。
const HOVER_SELECT_MS = 120;
// 見本を置き場所へ出す画面の幅。
const SAMPLE_SLOT_QUERY = "(min-width: 1024px)";
// 行に重なる知らせ（元に戻す）を引くまでの時間。
const NOTICE_MS = 8000;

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

// 部品を押したときに足す先（通るフェーズごと、または外した既定のステップごと）。
type FlowPartChoice = { key: string; label: string; add: () => void };

// 行の間。持ったものを入れられる所に青い線を出し、外したステップが入る所なら＋を置く。
function FlowGap({
  gapId,
  active,
  addLabel,
  steps,
  stepLabel,
  disabled,
  onAdd,
}: {
  gapId: string;
  active: boolean;
  // ＋の読み上げ（「◯の後ろに足す」）。
  addLabel: string;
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
      {steps.length > 0 ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={styles.gapAdd}
              aria-label={addLabel}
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

// 左の部品の一覧。押すと足し（足す先が 2 つ以上なら選ぶ）、持って行の間へ運んでも足せる。
// 行を持ってきて離すと外れる。
function FlowParts({
  ref,
  kinds,
  choicesOf,
  disabled,
  dropActive,
  dragging,
  edge,
  onDragStart,
  consumeDragClick,
}: {
  ref: Ref<HTMLFieldSetElement>;
  kinds: readonly StepKind[];
  choicesOf: (kind: StepKind) => FlowPartChoice[];
  disabled: boolean;
  dropActive: boolean;
  dragging: FlowDragSource | null;
  // 枠の端で送っている間は、離しても外れないので「ここで離すと外す」を出さない。
  edge: boolean;
  onDragStart: (event: ReactPointerEvent<HTMLElement>, kind: StepKind) => void;
  consumeDragClick: () => boolean;
}) {
  const t = useTranslations("app.lobbyFlow");
  const [openKind, setOpenKind] = useState<StepKind | null>(null);
  const added = useRef(false);
  return (
    <fieldset
      ref={ref}
      className={styles.parts}
      data-drop-active={dropActive || undefined}
      data-holding-step={(dragging?.type === "step" && !edge) || undefined}
    >
      <legend className={styles.partsTitle}>{t("parts.title")}</legend>
      <div className={styles.partsList}>
        {kinds.map((kind) => {
          const Icon = STEP_KIND_ICONS[kind];
          const choices = choicesOf(kind);
          const label = t(`parts.${kind}`);
          const common = {
            type: "button" as const,
            className: styles.part,
            "data-kind": kind,
            "data-dragging":
              (dragging?.type === "part" && dragging.kind === kind) ||
              undefined,
            "aria-label": t("parts.add", { kind: label }),
            disabled: disabled || choices.length === 0,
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
          if (choices.length <= 1)
            return (
              <button
                key={kind}
                {...common}
                onClick={() => {
                  if (consumeDragClick()) return;
                  choices[0]?.add();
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
                {choices.map((choice) => (
                  <button
                    key={choice.key}
                    type="button"
                    className={styles.addMenuItem}
                    onClick={() => {
                      added.current = true;
                      setOpenKind(null);
                      choice.add();
                    }}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    {choice.label}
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

// フェーズの見出しの下の、成り立ちにくい並びの控えめな知らせ。拒まず、そのまま始められる。
function FlowWarnings({ warnings }: { warnings: readonly FlowWarning[] }) {
  const t = useTranslations("app.lobbyFlow.warnings");
  if (warnings.length === 0) return null;
  return (
    <ul className={styles.warnings} data-testid="flow-warnings">
      {warnings.map((warning) => (
        <li
          key={`${warning.type}-${"kind" in warning ? warning.kind : ""}`}
          className={styles.warning}
        >
          <Info aria-hidden="true" className="size-4" />
          {warning.type === "offPhase"
            ? t(`offPhase.${warning.kind}`)
            : t(warning.type)}
        </li>
      ))}
    </ul>
  );
}

// 持ち上げている間、指についてくる行の写し。
function GhostContent({
  source,
  kind,
  stepLabel,
  partLabel,
  minutesOf,
  minuteSuffix,
}: {
  source: FlowDragSource;
  kind: StepKind;
  stepLabel: (key: string) => string;
  partLabel: (kind: StepKind) => string;
  minutesOf: (key: string) => number | null;
  minuteSuffix: string;
}) {
  const Icon = STEP_KIND_ICONS[kind];
  const minutes = source.type === "step" ? minutesOf(source.key) : null;
  return (
    <>
      <span className={styles.kindIcon}>
        <Icon className="size-4" />
      </span>
      <span className={styles.name}>
        {source.type === "step" ? stepLabel(source.key) : partLabel(kind)}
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

export function LobbyFlowGuide(props: LobbyFlowGuideProps) {
  return props.loading ? (
    <LobbyFlowGuideLoading
      ref={props.ref}
      className={props.className}
      layout={props.layout}
    />
  ) : (
    <LobbyFlowGuideContent {...props} />
  );
}

// 決まる前の欄。枠と見出しはどの進み方でも同じなので、そこだけを同じ位置に描く。
function LobbyFlowGuideLoading({
  ref,
  className,
  layout = "list",
}: Pick<LobbyFlowGuideProps, "ref" | "className" | "layout">) {
  const t = useTranslations("app.lobbyFlow");
  return (
    <ScrollRegion
      ref={ref}
      aria-label={t("aria")}
      aria-busy="true"
      className={className ? `${styles.guide} ${className}` : styles.guide}
      data-layout={layout}
      data-testid="lobby-flow-guide"
    >
      <div className={styles.inner}>
        <h2 className={styles.title}>{t("howTo")}</h2>
      </div>
    </ScrollRegion>
  );
}

function LobbyFlowGuideContent({
  ref,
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
  recipes,
  boardMode = "flow",
  onBoardModeChange,
  boardModeDisabled = false,
  replacedCount = 0,
  startPhase = DEFAULT_START_PHASE,
  onStartPhaseChange,
  startPhaseDisabled = false,
  noteStyle = DEFAULT_NOTE_STYLE,
  onNoteStyleChange,
  noteStyleDisabled = false,
  boardSample = false,
  layout = "list",
  embedded = false,
  sampleSlotId,
}: LobbyFlowGuideProps) {
  const timeline = layout === "timeline";
  const locale = useLocale();
  const t = useTranslations("app.lobbyFlow");
  // 予告の帯の止めるボタンと同じ翻訳キーを使い、文言を1か所にそろえる（ADR 0037）。
  const notice = useTranslations("app.boardAdvanceNotice");
  const translate = t as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  // 並べ替えを送れるときは、ルームの並びが正（ADR 0045）。どの行も動かす・外す・足すができ、
  // 並び全体を送る（プリセットの順に戻った並びを外したステップとして送るかは、渡した側が決める）。
  // 並びを配らない旧サーバーでは、外せるステップを元の位置で外す・足すだけを、外したステップとして送る。
  const reorderable = !!onSkipToggle && !!onArrange && !!roomFlowSteps;
  const currentSteps: FlowSteps = (
    roomFlowSteps ?? defaultFlowSteps(skippedSteps ?? [], startPhase)
  ).filter((item) => item.phase >= startPhase);
  const skipped: SkippableStepKey[] = skippedStepsOf(
    currentSteps,
    startPhase,
    skippedSteps ?? [],
  );
  const overview = getArrangedFlowOverview(
    locale === "en" ? "en" : "ja",
    stepMinutes ?? {},
    currentSteps,
    startPhase,
  );
  // 外した既定のステップの名前（＋のメニューと部品の一覧）。並びに無いので既定の一覧から引く。
  const presetSteps = new Map(
    getLobbyFlowOverview(locale === "en" ? "en" : "ja")
      .phases.flatMap((phase) => phase.steps)
      .map((step) => [step.number, step] as const),
  );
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
  const rows = new Map(
    overview.phases.flatMap((phase) =>
      phase.steps.map((step) => [step.id, step] as const),
    ),
  );
  const nameOf = (step: { kind: StepKind; name: string }) =>
    step.kind === "map" && mapAxes?.custom
      ? translate("mapStepName", { y: mapAxes.y, x: mapAxes.x })
      : step.name;
  const stepName = (id: string): string | undefined => {
    const step = rows.get(id) ?? presetSteps.get(id);
    return step ? nameOf(step) : undefined;
  };
  // 並んでいる行は今の番号、外した既定のステップは既定の番号で示す。
  const stepLabel = (id: string) =>
    `${rows.get(id)?.number ?? (presetSteps.has(id) ? id : "")} ${stepName(id) ?? ""}`.trim();
  const minutesOf = (id: string) => rows.get(id)?.minutes ?? null;
  const kindOfId = (id: string): StepKind | undefined =>
    currentSteps.find((item) => item.id === id)?.kind ??
    presetSteps.get(id)?.kind;
  const phaseTitle = (phase: PhaseNumber) =>
    `${PHASE_MARKERS[phase]} ${
      overview.phases.find((entry) => entry.phase === phase)?.title ?? ""
    }`;
  const canRemove = (id: string) =>
    editable &&
    (reorderable
      ? canRemoveStep(currentSteps, id)
      : isSkippableStepKey(id) && !skipped.includes(id));
  // 外した既定のステップが入る行の間ごとの、足せるステップ（行の間の＋）。
  const gapSteps = new Map<string, SkippableStepKey[]>();
  for (const key of skipped) {
    const gap = skippedStepGapOf(currentSteps, key);
    gapSteps.set(gap, [...(gapSteps.get(gap) ?? []), key]);
  }
  // 2軸の名前の入口は、最初の2軸評価の行に置く。2軸評価を外しても 3-2 から2軸マップは出るので、
  // そのときは 3-2 の行へ移す。
  const ideaMapSettingsStep =
    currentSteps.find((item) => item.kind === "map")?.id ?? "3-2";
  const warnings = editable ? flowWarningsOf(currentSteps, startPhase) : [];

  // 直前に外した・足した・動かしたステップ。「元に戻す」で変える前の並び（before）へ戻す。
  // 名前は変えた時点のものを持つ（外した行は一覧から消え、番号も変わるため）。
  const [lastChange, setLastChange] = useState<{
    id: string;
    // 動かす前の識別子（別のフェーズへ動かすと付け直すことがある）。
    fromId: string;
    label: string;
    action: "removed" | "added" | "moved";
    item: FlowSteps[number];
    before: FlowSteps;
    // 変えた後の並び。ほかの人がその後に変えていたら、並び全体は戻さない。
    after: FlowSteps;
    // 動かした先の、フェーズの中の何番目か。続けて動かしても知らせの文が変わるようにする。
    position: number;
  } | null>(null);
  // 始めるフェーズを変えたら、見えなくなったステップを戻す知らせは消す。
  const [lastChangePhase, setLastChangePhase] = useState(startPhase);
  if (lastChangePhase !== startPhase) {
    setLastChangePhase(startPhase);
    setLastChange(null);
  }
  // 見本や AI の案に替えたときも、前の並びへ戻す知らせは消す。
  const [lastReplacedCount, setLastReplacedCount] = useState(replacedCount);
  if (lastReplacedCount !== replacedCount) {
    setLastReplacedCount(replacedCount);
    setLastChange(null);
  }
  const undoRef = useRef<HTMLButtonElement>(null);
  // 見ている・押そうとしている間（マウスを乗せた・キーボードで入った）は引かず、離れてから数え直す。
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!embedded || !lastChange) return;
    let leftAt = Date.now();
    const timer = setInterval(() => {
      if (noticeRef.current?.matches(":hover, :has(:focus-visible)"))
        leftAt = Date.now();
      else if (Date.now() - leftAt >= NOTICE_MS) setLastChange(null);
    }, 500);
    return () => clearInterval(timer);
  }, [embedded, lastChange]);
  const partsRef = useRef<HTMLFieldSetElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // 足した・外した行が出入りして行き場を失ったフォーカスを、足した行か「元に戻す」へ渡す。
  // ルームでは変更がサーバーを回って届くので、並びが変わってから移す。
  // shown: 並びに出たら（true）か消えたら（false）移す。to: 移す先（行・元に戻す・行の間の＋・部品）。
  const [pendingFocus, setPendingFocus] = useState<{
    id: string;
    shown: boolean;
    to: "row" | "undo" | { gap: string } | { part: StepKind };
  } | null>(null);
  const listedNow = pendingFocus
    ? currentSteps.some((item) => item.id === pendingFocus.id)
    : false;
  useEffect(() => {
    if (!pendingFocus || listedNow !== pendingFocus.shown) return;
    setPendingFocus(null);
    // 足したメニュー（閉じかけの小窓）の中のフォーカスは、行き場を失ったものとして移す。
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      !active.closest("[data-radix-popper-content-wrapper]")
    )
      return;
    const to = pendingFocus.to;
    if (to === "row")
      listRef.current
        ?.querySelector<HTMLElement>(`[data-flow-step="${pendingFocus.id}"]`)
        ?.focus();
    else if (to === "undo") undoRef.current?.focus();
    else if ("gap" in to)
      listRef.current
        ?.querySelector<HTMLElement>(`[data-flow-gap="${to.gap}"] button`)
        ?.focus();
    else
      partsRef.current
        ?.querySelector<HTMLElement>(`[data-kind="${to.part}"]`)
        ?.focus();
  }, [pendingFocus, listedNow]);
  // 並びを送る。旧サーバーには、切り替えた外せるステップとして送る。
  const send = (next: FlowSteps, toggled: string) => {
    if (reorderable) onArrange?.(next);
    else if (isSkippableStepKey(toggled)) onSkipToggle?.(toggled);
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
  const positionKeyIn = (steps: FlowSteps, id: string) =>
    listOrderedFlowSteps(steps).find((item) => item.id === id)?.positionKey ??
    "";
  const positionIn = (steps: FlowSteps, id: string) => {
    const item = steps.find((candidate) => candidate.id === id);
    return (
      steps
        .filter((candidate) => candidate.phase === item?.phase)
        .findIndex((candidate) => candidate.id === id) + 1
    );
  };
  const moveStep = (id: string, next: FlowSteps | null, keepFocus: boolean) => {
    if (!next || !reorderable || skipDisabled) return;
    // 別のフェーズへ移ると識別子が変わることがある。動かした行は同じ位置の行で追う。
    const index = currentSteps.findIndex((item) => item.id === id);
    const movedIndex = next.findIndex(
      (item, position) =>
        !currentSteps.some((candidate) => candidate.id === item.id) ||
        (item.id === id && position !== index),
    );
    const moved = next[movedIndex] ?? next.find((item) => item.id === id);
    if (!moved) return;
    setLastChange({
      id: moved.id,
      fromId: id,
      label: stepLabel(id),
      action: "moved",
      item: moved,
      before: currentSteps,
      after: next,
      position: positionIn(next, moved.id),
    });
    setMovedFocus(keepFocus ? moved.id : null);
    onArrange?.(next);
  };
  const removeStep = (id: string) => {
    const item = currentSteps.find((candidate) => candidate.id === id);
    if (!item || skipDisabled || !canRemove(id)) return;
    setMovedFocus(null);
    const after = removeStepFrom(currentSteps, id);
    setLastChange({
      id,
      fromId: id,
      label: stepLabel(id),
      action: "removed",
      item,
      before: currentSteps,
      after,
      position: 0,
    });
    send(after, id);
    setPendingFocus({ id, shown: false, to: "undo" });
  };
  // 足す。並べ替えを送れないときは、外した既定のステップを元の位置へ戻すだけ。
  const addStep = (kind: StepKind, phase: PhaseNumber, gap: string | null) => {
    if (!editable || skipDisabled || !canAddStep(currentSteps)) return;
    const next = addStepOfKind(currentSteps, kind, phase, gap);
    const added = next.find(
      (item) => !currentSteps.some((candidate) => candidate.id === item.id),
    );
    if (!added) return;
    if (!reorderable && !skipped.includes(added.id as SkippableStepKey)) return;
    setMovedFocus(null);
    setLastChange({
      id: added.id,
      fromId: added.id,
      label: `${positionKeyIn(next, added.id)} ${nameOf(
        getArrangedFlowOverview(
          locale === "en" ? "en" : "ja",
          {},
          next,
          startPhase,
        )
          .phases.flatMap((entry) => entry.steps)
          .find((step) => step.id === added.id) ?? {
          kind,
          name: "",
        },
      )}`.trim(),
      action: "added",
      item: added,
      before: currentSteps,
      after: next,
      position: 0,
    });
    send(next, added.id);
    setPendingFocus({ id: added.id, shown: true, to: "row" });
  };
  const addSkipped = (key: SkippableStepKey, gap?: string) => {
    const [phase] = key.split("-").map(Number) as [PhaseNumber];
    const kind = kindOfId(key);
    if (kind) addStep(kind, phase, gap ?? skippedStepGapOf(currentSteps, key));
  };
  const undoChange = () => {
    if (!lastChange || !onSkipToggle) return;
    const same = lastChange.after.map((item) => item.id).join(",") === order;
    const listed = currentSteps.some((item) => item.id === lastChange.id);
    if (lastChange.action === "moved") {
      // 動かす前の並びへ戻す。「元に戻す」は消えるので、フォーカスは動かした行へ移す。
      if (same) onArrange?.(lastChange.before);
      setMovedFocus(same ? lastChange.fromId : lastChange.id);
      setLastChange(null);
      return;
    }
    // ほかの人がもう戻していたら、渡し直さない（渡すと逆の変更になる）。
    if (lastChange.action === "removed" ? !listed : listed) {
      // 変えた後にほかの人が並びを変えていたら、並び全体は戻さず、その行だけを戻す。
      const next = same
        ? lastChange.before
        : lastChange.action === "removed"
          ? restoreStep(currentSteps, lastChange.item, lastChange.before)
          : removeStepFrom(currentSteps, lastChange.id);
      send(next, lastChange.id);
    }
    // 「元に戻す」は消えるので、戻した行か、外した行が入る行の間の＋（無ければ部品）へ移す。
    const gap =
      isSkippableStepKey(lastChange.id) &&
      skippedStepGapOf(
        removeStepFrom(currentSteps, lastChange.id),
        lastChange.id,
      );
    setPendingFocus(
      lastChange.action === "removed"
        ? { id: lastChange.id, shown: true, to: "row" }
        : {
            id: lastChange.id,
            shown: false,
            to: gap ? { gap } : { part: lastChange.item.kind },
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
    partsOverlap: timeline,
    edgeScroll: embedded,
    disabled: !editable || skipDisabled,
    onDropAt: (source, gap) => {
      if (source.type === "step") {
        moveStep(
          source.key,
          moveStepToGap(currentSteps, source.key, gap),
          false,
        );
        return;
      }
      const [phase] = gap.split(":").map(Number) as [PhaseNumber];
      if (reorderable) {
        addStep(source.kind, phase, gap);
        return;
      }
      const key = skipped.find(
        (candidate) =>
          kindOfId(candidate) === source.kind &&
          skippedStepGapOf(currentSteps, candidate) === gap,
      );
      if (key) addSkipped(key, gap);
    },
    onDropRemove: (source) => {
      if (source.type === "step") removeStep(source.key);
    },
  });
  // 持った部品を入れられる所。並べ替えを送れないときは、外したその種類のステップの元の位置だけ。
  const partTargets = (kind: StepKind): string[] =>
    reorderable
      ? canAddStep(currentSteps)
        ? flowGapsOf(currentSteps, startPhase)
        : []
      : skipped
          .filter((key) => kindOfId(key) === kind)
          .map((key) => skippedStepGapOf(currentSteps, key));
  // 部品の一覧に並べる種類と、押したときに足す先。並べ替えを送れるときはどの種類も、
  // 通るフェーズごとに足せる。送れないときは、外した既定のステップだけ。
  const partKinds: readonly StepKind[] = reorderable
    ? STEP_KINDS
    : FLOW_PART_KINDS;
  const partChoices = (kind: StepKind): FlowPartChoice[] =>
    reorderable
      ? canAddStep(currentSteps)
        ? listFlowPhases(startPhase).map((phase) => ({
            key: `${phase}`,
            label: translate("parts.addTo", {
              kind: translate(`parts.${kind}`),
              phase: phaseTitle(phase),
            }),
            add: () => addStep(kind, phase, null),
          }))
        : []
      : skipped
          .filter((key) => kindOfId(key) === kind)
          .map((key) => ({
            key,
            label: translate("addStep", { step: stepLabel(key) }),
            add: () => addSkipped(key),
          }));
  // 盤面の見本で見せるステップ。外したら先頭へ戻す。並べ替えた順で、見本の盤面も変わる。
  const flowSteps = boardSample
    ? boardFlowStepsOf(currentSteps, skipped, startPhase)
    : [];
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const previewed = flowSteps.some((step) => step.key === previewKey)
    ? previewKey
    : // 大きく見せる画面では、決まった所（最後のステップ）から見せる。
      ((sampleSlotId ? flowSteps.at(-1) : flowSteps[0])?.key ?? null);
  // 通しで見ている間に映しているステップ。行の印はこちらを追う。
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const highlighted = playingKey ?? previewed;
  // 組み立ての欄はフリーボードの間は描かないので、要素そのものを持って見張り直す。
  const [builderElement, setBuilderElement] = useState<HTMLDivElement | null>(
    null,
  );
  const builderWidth = useElementWidth(boardSample ? builderElement : null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!sampleSlotId || typeof window.matchMedia !== "function") return;
    const wide = window.matchMedia(SAMPLE_SLOT_QUERY);
    const update = () =>
      setSlot(wide.matches ? document.getElementById(sampleSlotId) : null);
    update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, [sampleSlotId]);
  const sideSample =
    boardSample && !sampleSlotId && builderWidth >= SIDE_SAMPLE_MIN_WIDTH;
  const wideSample = slot !== null || sideSample;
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
        fit={slot ? "board" : undefined}
        steps={flowSteps}
        skippedSteps={skipped}
        flowSteps={currentSteps}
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
  const minutesIdPrefix = useId();
  // 並べる順だけが layout で変わる塊。中身はどちらの形でも同じ。
  const howToBlock = (
    <>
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
              {t("notice", { seconds: ADVANCE_NOTICE_SECONDS })}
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
    </>
  );
  const modeBlock = onBoardModeChange && (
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
  );
  const partsBlock = editable ? (
    <FlowParts
      ref={partsRef}
      kinds={partKinds}
      choicesOf={partChoices}
      disabled={skipDisabled}
      dropActive={drag?.over === "remove"}
      dragging={drag?.source ?? null}
      edge={drag?.edge ?? false}
      onDragStart={(event, kind) =>
        startDrag(event, {
          source: { type: "part", kind },
          targets: partTargets(kind),
          removable: false,
        })
      }
      consumeDragClick={consumeDragClick}
    />
  ) : null;
  const noteStyleBlock = onNoteStyleChange ? (
    <NoteStylePicker
      value={noteStyle}
      onChange={onNoteStyleChange}
      disabled={noteStyleDisabled}
    />
  ) : null;
  // 見本はどれも 3 フェーズの流れなので、アイデアだけ出す間は出さない。AI に相談も同じ。
  const recipesBlock =
    boardMode !== "free" && startPhase !== 3 ? recipes : null;
  const consultBlock =
    boardMode !== "free" && startPhase !== 3 && consult ? (
      <div className={styles.consult}>{consult}</div>
    ) : null;
  // どんな並びからでも、おすすめの並び（問いのフェーズにもグループ化を持つ並び）へ戻せる（ADR 0045）。
  const resetBlock = reorderable ? (
    <button
      type="button"
      className={styles.undo}
      disabled={
        skipDisabled ||
        order ===
          presetOrderOf(startPhase)
            .map((item) => item.id)
            .join(",")
      }
      onClick={() => {
        // 戻すとボタンは押せなくなるので、フォーカスは最初の行へ移す。
        const preset = presetOrderOf(startPhase);
        setLastChange(null);
        setMovedFocus(preset[0]?.id ?? null);
        onArrange?.(preset);
      }}
    >
      <RotateCcw aria-hidden="true" className="size-4" />
      {t("resetOrder")}
    </button>
  ) : null;
  return (
    <ScrollRegion
      ref={ref}
      aria-label={t("aria")}
      className={className ? `${styles.guide} ${className}` : styles.guide}
      data-layout={layout}
      data-embedded={embedded || undefined}
      data-testid="lobby-flow-guide"
    >
      <div className={styles.inner}>
        {timeline ? null : howToBlock}
        {timeline ? null : modeBlock}
        {boardMode === "free" ? (
          timeline ? null : (
            noteStyleBlock
          )
        ) : (
          <>
            {timeline ? null : recipesBlock}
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
            {/* どこに時間を使うかを長さで。足す・外す・時間を変えるたびにその場で変わる。
                timeline では行の高さがそれを表すので、帯は重ねない。 */}
            {timeline ? null : (
              <FlowTimeBand
                phases={overview.phases.map((phase) => ({
                  phase: phase.phase,
                  steps: phase.steps
                    .filter((step) => !step.skipped)
                    .map((step) => ({
                      key: step.id,
                      kind: step.kind,
                      minutes: step.minutes,
                    })),
                }))}
                className={styles.band}
                data-testid="lobby-flow-band"
              />
            )}
            <div
              ref={setBuilderElement}
              className={styles.builder}
              data-editable={editable || undefined}
              data-side-sample={sideSample || undefined}
              data-holding={drag ? true : undefined}
            >
              {timeline ? null : partsBlock}
              <ol
                ref={listRef}
                aria-labelledby={flowTitleId}
                className={styles.phases}
              >
                {overview.phases.map((phase) => {
                  const endGap = `${phase.phase}:end`;
                  const lastStep = phase.steps.at(-1);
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
                      <FlowWarnings
                        warnings={warnings.filter(
                          (warning) => warning.phase === phase.phase,
                        )}
                      />
                      <ol className={styles.steps}>
                        {phase.steps.map((step, index) => {
                          const gapId = `${phase.phase}:${step.id}`;
                          const previousStep = phase.steps[index - 1];
                          const Icon = STEP_KIND_ICONS[step.kind];
                          const label = stepLabel(step.id);
                          const removable = canRemove(step.id);
                          const movable = editable && !skipDisabled;
                          const minutesKey = StepMinutesKeySchema.safeParse(
                            step.id,
                          );
                          const dragging =
                            drag?.source.type === "step" &&
                            drag.source.key === step.id;
                          return (
                            <li
                              key={step.id}
                              // timeline の行の高さは、この時間から決める。
                              style={
                                {
                                  "--step-minutes": step.minutes,
                                } as CSSProperties
                              }
                              className={styles.step}
                              data-kind={step.kind}
                              data-skippable={onSkipToggle ? true : undefined}
                              data-dragging={dragging || undefined}
                              data-flow-draggable={movable || undefined}
                              data-flow-step={step.id}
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
                                  step.id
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
                                      setPreviewKey(step.id);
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
                                      setPreviewKey(step.id);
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
                                        () => setPreviewKey(step.id),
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
                              // 行そのものを持つ。見えるつまみは置かず、キーボードでは動かせる・外せる行に
                              // Tab で止まり、Alt＋↑↓で動かし、Delete で外す。止まらない行は、足した後の
                              // フォーカスの行き先にだけ使う。
                              tabIndex={
                                movable
                                  ? removable || reorderable
                                    ? 0
                                    : -1
                                  : undefined
                              }
                              aria-describedby={
                                movable && (removable || reorderable)
                                  ? moveHintId
                                  : undefined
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
                                        source: { type: "step", key: step.id },
                                        // 並べ替えを送れないときは、その行の前（元の所）だけにする。
                                        targets: reorderable
                                          ? stepMoveTargets(
                                              currentSteps,
                                              step.id,
                                              startPhase,
                                            )
                                          : [gapId],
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
                                          step.id,
                                          event.key === "ArrowUp" ? -1 : 1,
                                          startPhase,
                                        );
                                        if (!next) return;
                                        event.preventDefault();
                                        moveStep(step.id, next, true);
                                        return;
                                      }
                                      if (
                                        (event.key === "Delete" ||
                                          event.key === "Backspace") &&
                                        removable
                                      ) {
                                        event.preventDefault();
                                        removeStep(step.id);
                                      }
                                    }
                                  : undefined
                              }
                            >
                              {editable ? (
                                <FlowGap
                                  gapId={gapId}
                                  active={drag?.over === gapId}
                                  addLabel={
                                    previousStep
                                      ? translate("addAfter", {
                                          step: stepLabel(previousStep.id),
                                        })
                                      : translate("addToPhase", {
                                          phase: phaseTitle(phase.phase),
                                        })
                                  }
                                  steps={gapSteps.get(gapId) ?? []}
                                  stepLabel={stepLabel}
                                  disabled={skipDisabled}
                                  onAdd={(key) => addSkipped(key, gapId)}
                                />
                              ) : null}
                              <span aria-hidden="true" className={styles.icon}>
                                <Icon className="size-4" />
                              </span>
                              <span className={styles.name}>
                                <span className={styles.number}>
                                  {step.number}
                                </span>{" "}
                                {stepName(step.id) ?? step.name}
                              </span>
                              {onStepMinutesChange && minutesKey.success ? (
                                // 「分」まで含めた枠を押す先にし、1桁の数字だけより狙いやすくする。
                                <label
                                  htmlFor={`${minutesIdPrefix}-${step.id}`}
                                  className={`${styles.minutes} ${styles.minutesTarget}`}
                                >
                                  <MinutesInput
                                    id={`${minutesIdPrefix}-${step.id}`}
                                    label={translate("minutesLabel", {
                                      step: label,
                                    })}
                                    value={step.minutes}
                                    disabled={stepMinutesDisabled}
                                    onChange={(minutes) =>
                                      onStepMinutesChange(
                                        minutesKey.data,
                                        minutes,
                                      )
                                    }
                                  />
                                  {t("minuteSuffix")}
                                </label>
                              ) : (
                                // 時間を変えられないとき（変える手段を持たない表示）は数字だけを出す。
                                <span className={styles.minutes}>
                                  {step.minutes}
                                  {t("minuteSuffix")}
                                </span>
                              )}
                              {removable ? (
                                <Hint label={translate("skipStepShort")}>
                                  <button
                                    type="button"
                                    className={styles.skipToggle}
                                    aria-label={translate("skipStep", {
                                      step: label,
                                    })}
                                    disabled={skipDisabled}
                                    onClick={() => removeStep(step.id)}
                                  >
                                    <X aria-hidden="true" className="size-4" />
                                  </button>
                                </Hint>
                              ) : null}
                              {ideaMapSettings &&
                              onIdeaMapSettingsChange &&
                              step.id === ideaMapSettingsStep ? (
                                <span className={styles.stepExtra}>
                                  <IdeaMapSettingsPicker
                                    settings={ideaMapSettings}
                                    onChange={onIdeaMapSettingsChange}
                                    disabled={ideaMapSettingsDisabled}
                                  />
                                </span>
                              ) : null}
                              {!wideSample && previewed === step.id ? (
                                <div className={styles.stepSample} data-no-drag>
                                  {sample}
                                </div>
                              ) : null}
                            </li>
                          );
                        })}
                      </ol>
                      {/* フェーズの最後の後ろ。ステップの無いフェーズにも、入れる所を残す。 */}
                      {editable ? (
                        <div className={styles.endGap}>
                          <FlowGap
                            gapId={endGap}
                            active={drag?.over === endGap}
                            addLabel={
                              lastStep
                                ? translate("addAfter", {
                                    step: stepLabel(lastStep.id),
                                  })
                                : translate("addToPhase", {
                                    phase: phaseTitle(phase.phase),
                                  })
                            }
                            steps={gapSteps.get(endGap) ?? []}
                            stepLabel={stepLabel}
                            disabled={skipDisabled}
                            onAdd={(key) => addSkipped(key, endGap)}
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {sideSample ? (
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
                  ref={noticeRef}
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
                            step: lastChange.label,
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
                {timeline ? null : resetBlock}
              </>
            ) : null}
            {/* 知らせは部品のすぐ上に出す。下に置くと、枠の底に留めた部品に重なる。 */}
            {timeline ? partsBlock : null}
            {timeline ? null : consultBlock}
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
                        ? kindOfId(drag.source.key)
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
                      kind={
                        (drag.source.type === "step"
                          ? kindOfId(drag.source.key)
                          : drag.source.kind) ?? "write"
                      }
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
        {slot
          ? createPortal(
              boardMode === "free" ? (
                <div className={styles.freeSample}>
                  <BoardSampleStage
                    fit="board"
                    picture={{ shape: "free", noteStyle }}
                    label={t("boardMode.free")}
                    testId="flow-board-sample"
                  />
                </div>
              ) : (
                sample
              ),
              slot,
            )
          : null}
        {timeline ? (
          <>
            {/* 種類を選ぶ欄は、どの種類の間も同じ場所に置く。置き直すと選んだ欄のフォーカスが外れる。 */}
            <div className={styles.settings}>
              {boardMode === "free" ? howToBlock : null}
              {modeBlock}
              {boardMode === "free" ? noteStyleBlock : recipesBlock}
              {boardMode === "free" ? null : resetBlock}
            </div>
            {boardMode === "free" || !showHowTo ? null : howToBlock}
            {consultBlock}
          </>
        ) : null}
      </div>
    </ScrollRegion>
  );
}
