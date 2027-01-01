import { type RefObject, useEffect } from "react";
import type { RoomPhase } from "@/contracts/phase";
import type { PresenterView } from "@/contracts/room-protocol";
import { getBoardFitInsets } from "./board-fit-insets";
import {
  type CanvasCamera,
  clampCanvasCoordinate,
  screenToWorld,
} from "./canvas-camera";
import { isIdeaMapViewportStep } from "./idea-value-feasibility-map";
import type { LiveCamera } from "./live-camera";
import type { Member } from "./room-reducer";

/** 自分が発表している間、自分の見ている所を、合わせて見る人へ送る。 */
export function usePublishPresenterView({
  enabled,
  heldRef,
  currentUserId,
  phase,
  members,
  connectedUserIds,
  camera,
  boardScrollerRef,
  onView,
}: {
  /** 自分が発表していて、視点を送ってよいか。 */
  enabled: boolean;
  /** 付箋の検索で動いている間 true。描き直しを待たずに止める。 */
  heldRef: RefObject<boolean>;
  currentUserId: string;
  phase: RoomPhase;
  members: readonly Member[];
  connectedUserIds: readonly string[];
  /** 表示中のカメラがあれば、それを購読して送る（camera の描き直しを待たない）。 */
  camera: LiveCamera | CanvasCamera;
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  onView: (view: PresenterView) => void;
}): void {
  // だれかが入り直すと、その人は snapshot で視点を失う。動かすのを待たずに送り直す。
  const connectedUserKey = connectedUserIds.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: つながっている人が変わったら視点を送り直す
  useEffect(() => {
    if (
      !enabled ||
      isIdeaMapViewportStep(phase) ||
      !members.some((member) => member.userId === currentUserId)
    )
      return;

    const viewport = boardScrollerRef.current;
    if (!viewport) return;

    let frameId: number | null = null;
    let observer: ResizeObserver | null = null;
    let disposed = false;
    let publishedSize: { width: number; height: number } | null = null;

    const publishView = (): void => {
      if (disposed || heldRef.current) return;

      const rect = viewport.getBoundingClientRect();

      // 表示領域がまだレイアウトされていない場合は、
      // サイズが決まったあとで再試行する。
      if (rect.width <= 0 || rect.height <= 0) return;

      // 同じ大きさのままの通知では、同じ視点を送り直さない。
      if (
        publishedSize?.width === rect.width &&
        publishedSize.height === rect.height
      )
        return;
      publishedSize = { width: rect.width, height: rect.height };

      const insets = getBoardFitInsets(viewport);

      const centerScreen = {
        x: (insets.left + rect.width - insets.right) / 2,
        y: (insets.top + rect.height - insets.bottom) / 2,
      };

      const current = "get" in camera ? camera.get() : camera;
      const center = screenToWorld(centerScreen, current);

      onView({
        coordinateSpace: "canvas",
        centerX: clampCanvasCoordinate(center.x),
        centerY: clampCanvasCoordinate(center.y),
        zoom: current.zoom,
      });
    };

    // 発表者の切り替え直後ではなく、レイアウトが反映された
    // 次のフレームで表示領域を測定する。
    frameId = window.requestAnimationFrame(() => {
      frameId = null;
      publishView();

      // サイズが未確定なら確定したとき、画面を回す・窓を広げるなどで
      // 大きさが変わったときも、スクロールを待たずに視点を送り直す。
      observer = new ResizeObserver(publishView);
      observer.observe(viewport);
    });
    // パン・ズームの途中も、画面に出している視点をそのまま送る。
    const unsubscribeCamera = (
      "subscribe" in camera ? camera : undefined
    )?.subscribe(() => {
      publishedSize = null;
      publishView();
    });

    return () => {
      disposed = true;
      unsubscribeCamera?.();
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      observer?.disconnect();
      observer = null;
    };
  }, [
    enabled,
    connectedUserKey,
    phase,
    members,
    currentUserId,
    camera,
    boardScrollerRef,
    onView,
  ]);
}
