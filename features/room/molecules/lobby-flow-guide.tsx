import { Undo2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { ScrollRegion } from "@/components/ui/scroll-region";
import {
  BOARD_FEATURE_NAMES,
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
  isBoardFeatureOn,
} from "@/contracts/board-features";
import type { BoardMode } from "@/contracts/board-mode";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import {
  DEFAULT_NOTE_STYLE,
  NOTE_STYLES,
  type NoteStyle,
} from "@/contracts/note-style";
import {
  type SkippableStepKey,
  SkippableStepKeySchema,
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
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import { getLobbyFlowOverview } from "../logic/lobby-flow";
import { FlowStepTrack } from "./flow-step-track";
import { IdeaMapSettingsPicker } from "./idea-map-settings-picker";
import styles from "./lobby-flow-guide.module.css";
import { STEP_KIND_ICONS } from "./step-kind-icons";

// 開始待ちの画面で、始める前に「進み方」と「全体の流れ」を見せる説明パネル。
// ステップ名・目安時間は進行の定義から出す。変える操作を渡されたときだけ、
// 「◯分」の数字をその場で打ち替えられる（新しい部品は足さない、#1683）。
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
};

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
}: LobbyFlowGuideProps) {
  const locale = useLocale();
  const t = useTranslations("app.lobbyFlow");
  const features = useTranslations("app.freeBoard.features");
  const noteStyles = useTranslations("app.freeBoard.noteStyle");
  // 予告の帯の止めるボタンと同じ翻訳キーを使い、文言を1か所にそろえる（ADR 0037）。
  const notice = useTranslations("app.boardAdvanceNotice");
  // フェーズの短い名前は、ルームを作成の見本の絵と同じ文言を使う。
  const recipeText = useTranslations("app.createRoom.recipes");
  const translate = t as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const overview = getLobbyFlowOverview(
    locale === "en" ? "en" : "ja",
    stepMinutes,
    skippedSteps,
    startPhase,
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
            {/* いまの流れを 1 行の絵で。外したステップは絵からも消え、ルームを作成の見本と同じ色で読める。 */}
            <FlowStepTrack
              skippedSteps={skippedSteps ?? []}
              startPhase={startPhase}
              phaseNames={{
                1: recipeText("phases.1"),
                2: recipeText("phases.2"),
                3: recipeText("phases.3"),
              }}
              className={styles.track}
              data-testid="lobby-flow-track"
            />
            <ol aria-labelledby={flowTitleId} className={styles.phases}>
              {overview.phases.map((phase) => (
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
                      const Icon = STEP_KIND_ICONS[step.kind];
                      const stepName =
                        step.kind === "map" && mapAxes?.custom
                          ? translate("mapStepName", {
                              y: mapAxes.y,
                              x: mapAxes.x,
                            })
                          : step.name;
                      return (
                        <li
                          key={step.number}
                          className={styles.step}
                          data-kind={step.kind}
                          data-skipped={step.skipped || undefined}
                          data-skippable={onSkipToggle ? true : undefined}
                        >
                          <span aria-hidden="true" className={styles.icon}>
                            <Icon className="size-4" />
                          </span>
                          <span className={styles.name}>
                            <span className={styles.number}>{step.number}</span>{" "}
                            {stepName}
                          </span>
                          {step.skipped ? null : onStepMinutesChange ? (
                            // 「分」まで含めた枠を押す先にし、1桁の数字だけより狙いやすくする。
                            <label
                              htmlFor={`${minutesIdPrefix}-${step.number}`}
                              className={`${styles.minutes} ${styles.minutesTarget}`}
                            >
                              <MinutesInput
                                id={`${minutesIdPrefix}-${step.number}`}
                                label={translate("minutesLabel", {
                                  step: `${step.number} ${stepName}`,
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
                          {onSkipToggle && step.skippable ? (
                            <button
                              type="button"
                              className={styles.skipToggle}
                              aria-label={translate(
                                step.skipped ? "restoreStep" : "skipStep",
                                { step: `${step.number} ${stepName}` },
                              )}
                              title={translate(
                                step.skipped
                                  ? "restoreStepShort"
                                  : "skipStepShort",
                              )}
                              disabled={skipDisabled}
                              onClick={() =>
                                onSkipToggle(
                                  SkippableStepKeySchema.parse(step.number),
                                )
                              }
                            >
                              {step.skipped ? (
                                <Undo2 aria-hidden="true" className="size-4" />
                              ) : (
                                <X aria-hidden="true" className="size-4" />
                              )}
                            </button>
                          ) : null}
                          {/* 2軸評価を外しても、3-2 から2軸マップは出るので入口は残す。 */}
                          {step.kind === "map" &&
                          ideaMapSettings &&
                          onIdeaMapSettingsChange ? (
                            <span className={styles.stepExtra}>
                              <IdeaMapSettingsPicker
                                settings={ideaMapSettings}
                                onChange={onIdeaMapSettingsChange}
                                disabled={ideaMapSettingsDisabled}
                              />
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </ScrollRegion>
  );
}
