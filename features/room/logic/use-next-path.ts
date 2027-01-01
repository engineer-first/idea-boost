import { useEffect, useState } from "react";
import type { DemoThemeId } from "@/contracts/demo-theme-id";
import {
  type BoardArea,
  type BoardStartArea,
  unionBounds,
} from "./board-minimap";
import type { CanvasBounds } from "./canvas-camera";
import { DEMO_MOCKUP_IDS, loadDemoMockups } from "./demo-outcome";
import type { NextPathKey } from "./outcome-rim";
import type { useBoardImages } from "./use-board-images";
import type { RoomBoardInteractions } from "./use-room-board-interactions";

/**
 * 成果から続けた盤面で、次の道（画面案・AI に聞く・企画書・持って帰る）へ移る。
 * 札や地図から移った先の区画が空なら、そこで最初にすることを出す。
 */
export function useNextPath({
  areas,
  outcomeRim,
  pathTagRects,
  demoTheme,
  isPhoneBoard,
  onFitBounds,
  stitchPromptOpen,
  setStitchPromptOpen,
  images,
  hasMockup,
  getObstacles,
  onTake,
  onPrd,
}: {
  /** 右下の地図に出す区画。 */
  areas: readonly BoardArea[];
  outcomeRim: CanvasBounds | null;
  pathTagRects: readonly CanvasBounds[];
  /** 展示のデモの題材。デモでなければ undefined。 */
  demoTheme: DemoThemeId | undefined;
  isPhoneBoard: boolean;
  onFitBounds: RoomBoardInteractions["onFitBounds"];
  /** 画面案の依頼文の欄。 */
  stitchPromptOpen: boolean;
  setStitchPromptOpen: (open: boolean) => void;
  images: Pick<ReturnType<typeof useBoardImages>, "add" | "showNotice">;
  /** 画面案がもう盤面にあるか。 */
  hasMockup: boolean;
  getObstacles: () => readonly CanvasBounds[];
  /** 持って帰る。保存・共有を開く。 */
  onTake: () => void;
  /** 企画書へ。 */
  onPrd: () => void;
}) {
  // 地図で空いた区画へ移ったら、その区画で最初にすることを出す。物が置かれたら消える。
  const [visited, setVisited] = useState<BoardStartArea | null>(null);
  const emptyArea = visited
    ? areas.find((area) => area.key === visited && area.empty)
    : undefined;

  // 画面の指示の欄を開いてから寄せる区画。欄の幅を差し引いて、区画を欄に隠さない。
  const [fitAfterPanel, setFitAfterPanel] = useState<CanvasBounds | null>(null);
  useEffect(() => {
    if (!fitAfterPanel) return;
    // 欄を開けなかったとき（使えない部屋など）は、欄を待たずにそのまま寄せる。
    if (!stitchPromptOpen) {
      onFitBounds?.(fitAfterPanel, { smooth: true });
      setFitAfterPanel(null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      onFitBounds?.(fitAfterPanel, { smooth: true });
      setFitAfterPanel(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [fitAfterPanel, stitchPromptOpen, onFitBounds]);

  // 展示のデモの成果から続けたルームでは、外の AI へ移らず、用意した見本をその場に置く。
  const [demoMockupsPlacing, setDemoMockupsPlacing] = useState(false);
  const startMockup = (bounds: CanvasBounds | undefined) => {
    if (!demoTheme || !bounds) {
      setStitchPromptOpen(true);
      return;
    }
    if (demoMockupsPlacing || hasMockup) return;
    setDemoMockupsPlacing(true);
    void loadDemoMockups(demoTheme)
      .then((sources) =>
        images.add(sources, bounds, getObstacles(), "pick", DEMO_MOCKUP_IDS),
      )
      .catch(() => images.showNotice("failed"))
      .finally(() => setDemoMockupsPlacing(false));
  };

  return {
    /** 移った先の、まだ空の区画。 */
    emptyArea:
      visited && emptyArea ? { key: visited, bounds: emptyArea.bounds } : null,
    forgetEmptyArea: () => setVisited(null),
    startMockup,
    /** 地図の区画を押した。 */
    goToArea: (area: BoardArea) => {
      onFitBounds?.(area.bounds, { smooth: true });
      setVisited(area.empty && area.key !== "outcome" ? area.key : null);
    },
    /** 次の道の札を押した。持って帰るは保存・共有を開き、ほかはその区画へ移って最初にすることを始める。 */
    select: (key: NextPathKey) => {
      if (key === "take") {
        onTake();
        return;
      }
      const area = areas.find((item) => item.key === key);
      setVisited(null);
      if (key === "mockup") {
        // 依頼文は決めた事を見ながら書くので、欄の横に成果と道の札を残す。展示のデモだけは、絵を置く所へ移る。
        // スマホは欄が下から重なるだけなので盤面を動かさない（閉じたら押す前の見え方に戻る）。
        const beside = demoTheme
          ? area?.bounds
          : unionBounds([...(outcomeRim ? [outcomeRim] : []), ...pathTagRects]);
        if (beside && (demoTheme || !isPhoneBoard)) setFitAfterPanel(beside);
        startMockup(area?.bounds);
        return;
      }
      // 別の道へ進んだら、画面案の依頼文の欄は閉じる（書きかけは下書きに残る）。
      setStitchPromptOpen(false);
      if (area && !isPhoneBoard) onFitBounds?.(area.bounds, { smooth: true });
      onPrd();
    },
  };
}
