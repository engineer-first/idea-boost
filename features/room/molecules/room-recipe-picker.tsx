"use client";

import { ArrowRight, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  getRoomRecipe,
  roomRecipeFlowSteps,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import {
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
  type RoomStartChoice,
} from "@/contracts/room-start-choice";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  readHomeReturnState,
  saveHomeReturnState,
} from "@/lib/room-client/home-return-state";
import {
  ROOM_START_DEFAULT,
  ROOM_START_PRESETS,
  useRoomStartChoice,
} from "../logic/room-start-choice";
import { FlowStepTrack } from "./flow-step-track";
import styles from "./room-recipe-picker.module.css";
import { STEP_KIND_ICONS } from "./step-kind-icons";

// 入口のボタンに置くブロック。流れを組み替えられることを、ステップの種類の絵で見せる。
const TOGGLE_BLOCKS = ["write", "vote", "decide"] as const;

export type RoomRecipePickerProps = {
  // フォームに載せる名前。選んだプリセットの ID がこの名前で送られる。
  name: string;
  disabled?: boolean;
  // 「自分でカスタム」で移る組み立ての画面。画面（app/）が渡す。無ければ入口を出さない。
  customHref?: string;
  // 本人が名前をつけて残した流れの一覧。画面（app/）が渡す。開いている間だけ出す。
  savedFlows?: ReactNode;
  // 開いた一覧を出す場所の要素の id。画面（app/）が、作成の欄の外（盤面の下・全幅など）に
  // 置くときに渡す。無ければ入口のすぐ下に出す。
  panelContainerId?: string;
};

// ルームを作るときの流れ。初めての人は何も選ばずに主ボタンで作れば、すべてのステップの流れになる。
// 慣れた人だけが「自分でカスタマイズ」を開き、プリセットを選ぶ。主役の所には時間を出さず、
// 開いたプリセットの所だけに時間を出す（2026-12-08 のオーナーの決定）。
export function RoomRecipePicker({
  name,
  disabled,
  customHref,
  savedFlows,
  panelContainerId,
}: RoomRecipePickerProps) {
  const [panelContainer, setPanelContainer] = useState<HTMLElement | null>(
    null,
  );
  useEffect(() => {
    setPanelContainer(
      panelContainerId ? document.getElementById(panelContainerId) : null,
    );
  }, [panelContainerId]);
  // 作成の欄の外に出した一覧には、作成中に外側の欄（fieldset）を止めた効き目が届かない。
  // 入口のボタンが止まったかを見て、一覧も同じく止める。
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const toggle = toggleRef.current;
    if (!panelContainer || !toggle) return;
    const update = () => setLocked(toggle.matches(":disabled"));
    update();
    const observer = new MutationObserver(update);
    observer.observe(toggle.closest("form") ?? document.body, {
      attributes: true,
      attributeFilter: ["disabled"],
      subtree: true,
    });
    return () => observer.disconnect();
  }, [panelContainer]);
  const t = useTranslations("app.createRoom.recipes");
  const { choice, setChoice } = useRoomStartChoice();
  const [open, setOpen] = useState(false);
  // 開いたまま「自分でカスタム」の画面などへ移って戻ったら、開いたまま見せる（描画の後に読む）。
  useEffect(() => {
    if (readHomeReturnState().customizeOpen) setOpen(true);
  }, []);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const phaseNames = { 1: t("phases.1"), 2: t("phases.2"), 3: t("phases.3") };

  const nameOf = (id: RoomStartChoice) =>
    id === ROOM_START_FREE_BOARD
      ? t("freeBoard.name")
      : id === ROOM_START_MIND_MAP
        ? t("mindMap.name")
        : id === ROOM_START_IDEAS_ONLY
          ? t("ideasOnly.name")
          : t(`names.${id}`);
  const descriptionOf = (id: RoomStartChoice) =>
    id === ROOM_START_FREE_BOARD
      ? t("freeBoard.description")
      : id === ROOM_START_MIND_MAP
        ? t("mindMap.description")
        : id === ROOM_START_IDEAS_ONLY
          ? t("ideasOnly.description")
          : t(`descriptions.${id}`);
  const minutesOf = (id: RoomStartChoice) => {
    if (isFreeBoardStart(id)) return null;
    const flow = startFlowOf(id);
    return t("minutes", {
      minutes: roomRecipeTotalMinutes(flow.recipe, flow.startPhase),
    });
  };

  const panel = (
    <div
      id={panelId}
      className={styles.panel}
      hidden={!open}
      onClickCapture={(event) => {
        const link =
          event.target instanceof Element ? event.target.closest("a") : null;
        if (!link) return;
        if (locked || event.currentTarget.closest("fieldset:disabled")) {
          event.preventDefault();
          return;
        }
        // 組み立ての画面へ進んだか、残した流れを使ったかを数える。流れの名前や ID は送らない。
        void captureAnalyticsEvent("room_flow_opened", {
          source: new URL(link.href, window.location.href).searchParams.has(
            "flow",
          )
            ? "saved"
            : "custom",
        });
      }}
    >
      {open && (
        <>
          {/* PC の幅では盤面の上に重ねて開くので、見出しと閉じるボタンを付ける。狭い幅では入口の
              すぐ近くに開くため出さない。 */}
          {panelContainer && (
            <div className={styles.panelHeader}>
              <b>{t("customize")}</b>
              <button
                type="button"
                className={styles.close}
                aria-label={t("close")}
                onClick={() => {
                  setOpen(false);
                  saveHomeReturnState({ customizeOpen: false });
                  // 押したボタンが消えるので、キーボードの位置を入口へ戻す。
                  toggleRef.current?.focus();
                }}
              >
                <X aria-hidden />
              </button>
            </div>
          )}
          <div className={styles.options}>
            {ROOM_START_PRESETS.map((id) => {
              const minutes = minutesOf(id);
              return (
                <label key={id} className={styles.option}>
                  <input
                    type="radio"
                    name={`${name}-option`}
                    value={id}
                    checked={choice === id}
                    onChange={() => {
                      setChoice(id);
                      void captureAnalyticsEvent("room_preset_selected", {
                        preset: id,
                      });
                    }}
                    aria-label={[nameOf(id), minutes, descriptionOf(id)]
                      .filter(Boolean)
                      .join(" ")}
                    className="sr-only"
                  />
                  <span className={styles.heading}>
                    <b className={styles.name}>{nameOf(id)}</b>
                    {id === ROOM_START_DEFAULT && (
                      <span className={styles.pill}>{t("sameAsMain")}</span>
                    )}
                    {minutes && (
                      <span className={styles.minutes}>{minutes}</span>
                    )}
                  </span>
                  <span className={styles.description}>
                    {descriptionOf(id)}
                  </span>
                  {!isFreeBoardStart(id) && (
                    <FlowStepTrack
                      skippedSteps={startFlowOf(id).recipe.skippedSteps}
                      steps={roomRecipeFlowSteps(
                        startFlowOf(id).recipe,
                        startFlowOf(id).startPhase,
                      )}
                      startPhase={startFlowOf(id).startPhase}
                      phaseNames={phaseNames}
                      layout="row"
                    />
                  )}
                </label>
              );
            })}
            {customHref && (
              // プリセットと同じ並びの最後のカードにする。選んでいるプリセットをもとに、同じタブで組み立ての画面へ移る。テーマは控えで引き継ぐ。
              <Link
                href={`${customHref}?base=${choice}`}
                className={styles.custom}
                tabIndex={disabled || locked ? -1 : undefined}
              >
                <span className={styles.customText}>
                  <b className={styles.name}>{t("custom.name")}</b>
                  <span className={styles.description}>
                    {t("custom.description")}
                  </span>
                </span>
                <ArrowRight aria-hidden className={styles.customArrow} />
              </Link>
            )}
          </div>
          {savedFlows}
          <p className={styles.later}>{t("later")}</p>
        </>
      )}
    </div>
  );

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className="sr-only">{t("legend")}</legend>
      {/* 閉じていても選んだプリセットを作成に渡す。 */}
      <input type="hidden" name={name} value={choice} />
      <button
        ref={toggleRef}
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (!open) void captureAnalyticsEvent("room_customize_opened", {});
          setOpen(!open);
          saveHomeReturnState({ customizeOpen: !open });
          // 作成の欄の外に開くときは、開いた一覧が見える所まで送る。
          if (!open && panelContainer)
            requestAnimationFrame(() =>
              panelContainer.scrollIntoView({
                behavior: "smooth",
                block: "nearest",
              }),
            );
        }}
      >
        <ChevronRight aria-hidden className={styles.chevron} />
        <span aria-hidden className={styles.blocks}>
          {TOGGLE_BLOCKS.map((kind) => {
            const Icon = STEP_KIND_ICONS[kind];
            return (
              <span key={kind} className={styles.block} data-kind={kind}>
                <Icon />
              </span>
            );
          })}
        </span>
        {t("customize")}
      </button>
      {/* 開いたまま作成が始まると、外側の作成の欄（fieldset）ごと押せなくなる。リンクは
          fieldset で止まらないので、押せない間は組み立ての画面・残した流れへ移らない。 */}
      {panelContainer
        ? createPortal(
            <fieldset className={styles.portal} disabled={disabled || locked}>
              {panel}
            </fieldset>,
            panelContainer,
          )
        : panel}
      {/* 選んだプリセットを、一覧の下（押した所より後ろ）に出し、選んでも一覧をずらさない。
          読み上げの領域は常に置き、文だけを入れ替える。「戻す」は領域の外に置く。
          ホームの連携結果のお知らせ（role="status"）と重ねないよう、役割は付けず aria-live だけにする。 */}
      <div className={styles.current}>
        <p aria-live="polite">
          {choice === ROOM_START_DEFAULT
            ? ""
            : t("current", { name: nameOf(choice) })}
        </p>
        {choice !== ROOM_START_DEFAULT && (
          <button
            type="button"
            className={styles.reset}
            aria-label={t("resetAria", { name: nameOf(ROOM_START_DEFAULT) })}
            onClick={() => {
              setChoice(ROOM_START_DEFAULT);
              // 押したボタンが消えるので、キーボードの位置を入口へ戻す。
              toggleRef.current?.focus();
            }}
          >
            {t("reset")}
          </button>
        )}
      </div>
    </fieldset>
  );
}

// フリーボードとマインドマップは流れを決めないので、時間とステップの列を出さない。
function isFreeBoardStart(
  id: RoomStartChoice,
): id is typeof ROOM_START_FREE_BOARD | typeof ROOM_START_MIND_MAP {
  return id === ROOM_START_FREE_BOARD || id === ROOM_START_MIND_MAP;
}

// アイデアだけ出すは、課題からアイデアまでの見本のうち、アイデアのフェーズだけを行う。
function startFlowOf(
  id: Exclude<
    RoomStartChoice,
    typeof ROOM_START_FREE_BOARD | typeof ROOM_START_MIND_MAP
  >,
) {
  return id === ROOM_START_IDEAS_ONLY
    ? { recipe: getRoomRecipe(ROOM_START_DEFAULT), startPhase: 3 as const }
    : { recipe: getRoomRecipe(id), startPhase: 1 as const };
}
