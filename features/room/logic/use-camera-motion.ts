import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CanvasCamera,
  type CanvasCameraGoal,
  stepCameraToward,
  zoomAtScreenPoint,
} from "./canvas-camera";
import type { LiveCamera } from "./live-camera";

type ScheduledFrame =
  | { type: "animation"; id: number }
  | { type: "timeout"; id: ReturnType<typeof setTimeout> };

type SmoothCamera = {
  goal: CanvasCameraGoal;
  frame: number;
  lastTime: number | null;
};

// ボタン・キーの拡大縮小の動き。押した直後がいちばん速く、減速して止まる。
// 毎フレーム、残りの 1 - exp(-経過/時定数) だけ近づける。約 0.2 秒で 95% 進み、約 0.3 秒で止まる。
const SMOOTH_ZOOM_TIME_CONSTANT_MS = 65;
// 最初のフレームは経過時間が分からないので、1 フレーム分として動き出す。
const SMOOTH_ZOOM_FIRST_FRAME_MS = 16;
// タブが裏から戻ったときなどに、1 フレームで飛びすぎない上限。
const SMOOTH_ZOOM_MAX_FRAME_MS = 64;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// パン・ズームが止まったとみなすまでの時間。止まったら camera（React の状態）をそろえる。
const CAMERA_SETTLE_DELAY_MS = 150;

/**
 * 決まったカメラを、画面へどう出すか。すぐ変える・次のフレームで変える・滑らかに寄せる・発表者を追い続ける、の 4 通り。
 * 盤面の描画を分けるときは、操作の途中は React を通さず liveCamera だけを進め、止まってから camera をそろえる。
 * 後から始めた動きが、前の動きを止める。どこへ動かすかは呼ぶ側が決める。
 */
export function useCameraMotion({
  baseZoom,
  deferCameraRender,
  smoothZoom,
  hasFitRef,
  panRef,
  gestureBlockedRef,
  onZoomChangeRef,
}: {
  baseZoom: number;
  deferCameraRender: boolean;
  smoothZoom: boolean;
  /** 位置を決め終えたか。動かしたら true にし、最初の表示で上書きさせない。 */
  hasFitRef: RefObject<boolean>;
  /** 手で盤面を動かしている間だけ入る。その間は自動の動きを止める。 */
  panRef: RefObject<unknown>;
  /** ほかの操作（付箋の移動など）が盤面を使っている間は true。 */
  gestureBlockedRef: RefObject<boolean>;
  onZoomChangeRef: RefObject<((zoom: number) => void) | undefined>;
}) {
  const [camera, setCamera] = useState<CanvasCamera>({ x: 0, y: 0, zoom: 1 });
  const cameraRef = useRef(camera);
  // 画面に今出しているカメラ。描画を分けるときは camera より先に進む。
  const liveRef = useRef(camera);
  const liveListenersRef = useRef(new Set<() => void>());
  const deferCameraRenderRef = useRef(deferCameraRender);
  deferCameraRenderRef.current = deferCameraRender;
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseZoomRef = useRef(baseZoom);
  baseZoomRef.current = baseZoom;
  const pendingCameraRef = useRef<CanvasCamera | null>(null);
  const frameRef = useRef<ScheduledFrame | null>(null);
  const followTargetRef = useRef<CanvasCamera | null>(null);
  const followFrameRef = useRef<number | null>(null);
  const smoothZoomRef = useRef(smoothZoom);
  smoothZoomRef.current = smoothZoom;
  const smoothCameraRef = useRef<SmoothCamera | null>(null);

  // 滑らかな動きを途中でやめる。倍率は伝え直さない（追従やアンマウントのように、呼ぶ側が倍率を決めるとき）。
  const abortSmoothCamera = useCallback((): SmoothCamera | null => {
    const smooth = smoothCameraRef.current;
    if (!smooth) return null;
    smoothCameraRef.current = null;
    if (typeof window !== "undefined")
      window.cancelAnimationFrame(smooth.frame);
    return smooth;
  }, []);

  // 手の操作などで途中でやめる。押した時に伝えた行き先の倍率ではなく、止まった倍率を伝え直す
  // （発表者の追従は伝えた倍率との比率で寄せるため）。
  const stopSmoothCamera = useCallback(() => {
    onZoomChangeRef.current?.(cameraRef.current.zoom);
  }, [onZoomChangeRef]);

  const cancelSmoothCamera = useCallback(() => {
    if (abortSmoothCamera()) stopSmoothCamera();
  }, [abortSmoothCamera, stopSmoothCamera]);

  const setCameraImmediately = useCallback(
    (next: CanvasCamera) => {
      cancelSmoothCamera();
      cameraRef.current = next;
      pendingCameraRef.current = null;
      setCamera(next);
    },
    [cancelSmoothCamera],
  );

  const showLiveCamera = useCallback((next: CanvasCamera) => {
    if (liveRef.current === next) return;
    liveRef.current = next;
    for (const listener of liveListenersRef.current) listener();
  }, []);

  // 操作が止まってから、camera（React の状態）を表示中のカメラにそろえる。
  const settleCamera = useCallback(() => {
    if (settleTimerRef.current !== null) {
      globalThis.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setCamera(cameraRef.current);
  }, []);

  const scheduleSettleCamera = useCallback(() => {
    if (settleTimerRef.current !== null)
      globalThis.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = globalThis.setTimeout(
      settleCamera,
      CAMERA_SETTLE_DELAY_MS,
    );
  }, [settleCamera]);

  const liveCamera = useMemo<LiveCamera>(
    () => ({
      get: () => liveRef.current,
      subscribe: (listener) => {
        liveListenersRef.current.add(listener);
        return () => {
          liveListenersRef.current.delete(listener);
        };
      },
      toDisplayZoom: (zoom) => zoom / baseZoomRef.current,
    }),
    [],
  );

  // React の状態で変えたカメラ（全体表示・追従など）も、表示中のカメラとして知らせる。
  useLayoutEffect(() => {
    showLiveCamera(camera);
  }, [camera, showLiveCamera]);

  useEffect(
    () => () => {
      if (settleTimerRef.current !== null)
        globalThis.clearTimeout(settleTimerRef.current);
    },
    [],
  );

  const scheduleCamera = useCallback(
    (next: CanvasCamera) => {
      // 以降の付箋追加・公開で初期フィットが走り、ユーザーの操作位置を
      // 不意に上書きしないよう、明示的なカメラ操作を記録する。
      hasFitRef.current = true;
      cameraRef.current = next;
      if (deferCameraRenderRef.current) {
        // React を通さないので、次のフレームを待たずにその場で画面へ出す
        // （ブラウザはホイールやポインターの移動を 1 フレームに 1 回へまとめて届ける）。
        pendingCameraRef.current = null;
        showLiveCamera(next);
        scheduleSettleCamera();
        return;
      }
      pendingCameraRef.current = next;
      if (frameRef.current !== null) return;
      const applyPendingCamera = () => {
        frameRef.current = null;
        const pending = pendingCameraRef.current;
        pendingCameraRef.current = null;
        if (pending) setCamera(pending);
      };
      if (typeof window !== "undefined" && window.requestAnimationFrame) {
        frameRef.current = {
          type: "animation",
          id: window.requestAnimationFrame(applyPendingCamera),
        };
      } else {
        frameRef.current = {
          type: "timeout",
          id: globalThis.setTimeout(applyPendingCamera, 0),
        };
      }
    },
    [hasFitRef, scheduleSettleCamera, showLiveCamera],
  );

  const cancelFollowAnimation = useCallback(() => {
    followTargetRef.current = null;

    if (followFrameRef.current !== null) {
      if (typeof window !== "undefined") {
        window.cancelAnimationFrame(followFrameRef.current);
      }
      followFrameRef.current = null;
    }
  }, []);

  const cancelScheduledCamera = useCallback(() => {
    const frame = frameRef.current;
    if (frame === null) return;

    if (frame.type === "animation") {
      if (typeof window !== "undefined") {
        window.cancelAnimationFrame(frame.id);
      }
    } else {
      globalThis.clearTimeout(frame.id);
    }

    frameRef.current = null;
    pendingCameraRef.current = null;
  }, []);

  // 滑らかに寄せる途中のカメラを画面へ出す。描画を分けるときは React を通さず表示中のカメラだけを進め、
  // 止まってから camera をそろえる（パン・ホイールと同じ道）。
  const showSmoothCamera = useCallback(
    (next: CanvasCamera) => {
      hasFitRef.current = true;
      cameraRef.current = next;
      pendingCameraRef.current = null;
      if (deferCameraRenderRef.current) {
        showLiveCamera(next);
        scheduleSettleCamera();
        return;
      }
      setCamera(next);
    },
    [hasFitRef, scheduleSettleCamera, showLiveCamera],
  );

  // ボタン・キーの拡大縮小。動きの途中でもう一度押されたら、止めずに目標だけを差し替える。
  // 「視差効果を減らす」設定や、滑らかにしない画面では、これまでどおりすぐに変える。
  const moveCameraSmoothly = useCallback(
    (goal: CanvasCameraGoal) => {
      cancelFollowAnimation();
      const canAnimate =
        smoothZoomRef.current &&
        typeof window !== "undefined" &&
        typeof window.requestAnimationFrame === "function" &&
        !prefersReducedMotion();
      if (!canAnimate) {
        cancelSmoothCamera();
        scheduleCamera(
          "camera" in goal
            ? goal.camera
            : zoomAtScreenPoint(
                cameraRef.current,
                goal.zoom,
                goal.anchor,
                baseZoom,
              ),
        );
        return;
      }
      const running = smoothCameraRef.current;
      if (running) {
        running.goal = goal;
        return;
      }
      cancelScheduledCamera();
      const tick = (now: number) => {
        const smooth = smoothCameraRef.current;
        if (!smooth) return;
        if (panRef.current || gestureBlockedRef.current) {
          smoothCameraRef.current = null;
          stopSmoothCamera();
          return;
        }
        const elapsed =
          smooth.lastTime === null
            ? SMOOTH_ZOOM_FIRST_FRAME_MS
            : Math.min(
                SMOOTH_ZOOM_MAX_FRAME_MS,
                Math.max(0, now - smooth.lastTime),
              );
        smooth.lastTime = now;
        const { camera: next, done } = stepCameraToward(
          cameraRef.current,
          smooth.goal,
          1 - Math.exp(-elapsed / SMOOTH_ZOOM_TIME_CONSTANT_MS),
          baseZoom,
        );
        showSmoothCamera(next);
        if (done) {
          smoothCameraRef.current = null;
          return;
        }
        smooth.frame = window.requestAnimationFrame(tick);
      };
      smoothCameraRef.current = {
        goal,
        lastTime: null,
        frame: window.requestAnimationFrame(tick),
      };
    },
    [
      baseZoom,
      cancelFollowAnimation,
      cancelScheduledCamera,
      cancelSmoothCamera,
      gestureBlockedRef,
      panRef,
      scheduleCamera,
      showSmoothCamera,
      stopSmoothCamera,
    ],
  );

  // 滑らかに寄せている途中なら、その行き先の倍率。続けて＋を押したときはここから掛ける。
  const targetZoom = useCallback((): number => {
    const goal = smoothCameraRef.current?.goal;
    if (!goal) return cameraRef.current.zoom;
    return "camera" in goal ? goal.camera.zoom : goal.zoom;
  }, []);

  // 外すときは動きを止めるだけにし、親へ倍率を伝え直さない。
  useEffect(
    () => () => {
      abortSmoothCamera();
    },
    [abortSmoothCamera],
  );

  // 発表者の視点を追い続ける。動いている途中で呼ばれたら、行き先だけを差し替える。
  const followCamera = useCallback(
    (goal: CanvasCamera) => {
      followTargetRef.current = goal;
      if (
        typeof window === "undefined" ||
        typeof window.requestAnimationFrame !== "function"
      ) {
        cameraRef.current = followTargetRef.current;
        setCamera(followTargetRef.current);
        followTargetRef.current = null;
        return;
      }

      // 追従アニメーションの開始時だけ、予約済みのカメラ更新を止める。
      if (followFrameRef.current !== null) return;
      cancelScheduledCamera();

      const animate = () => {
        followFrameRef.current = null;

        const target = followTargetRef.current;
        if (!target || panRef.current) return;

        const current = cameraRef.current;
        const dx = target.x - current.x;
        const dy = target.y - current.y;
        const dz = target.zoom - current.zoom;

        if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) < 0.3) {
          cameraRef.current = target;
          pendingCameraRef.current = null;
          setCamera(target);
          followTargetRef.current = null;
          return;
        }

        const next: CanvasCamera = {
          x: current.x + dx * 0.22,
          y: current.y + dy * 0.22,
          zoom: current.zoom + dz * 0.22,
        };

        cameraRef.current = next;
        pendingCameraRef.current = null;
        setCamera(next);

        followFrameRef.current = window.requestAnimationFrame(animate);
      };

      followFrameRef.current = window.requestAnimationFrame(animate);
    },
    [cancelScheduledCamera, panRef],
  );

  const settleAfterPan = useCallback(() => {
    if (deferCameraRenderRef.current) settleCamera();
  }, [settleCamera]);

  useEffect(
    () => () => {
      cancelScheduledCamera();
      cancelFollowAnimation();
    },
    [cancelFollowAnimation, cancelScheduledCamera],
  );

  return {
    /** React の状態のカメラ。描画を分けるときは、止まってからそろう。 */
    camera,
    /** 今のカメラ。どの動かし方でも、いちばん新しい位置が入る。 */
    cameraRef,
    liveCamera,
    setCameraImmediately,
    scheduleCamera,
    moveCameraSmoothly,
    followCamera,
    targetZoom,
    settleAfterPan,
    abortSmoothCamera,
    cancelSmoothCamera,
    cancelFollowAnimation,
    cancelScheduledCamera,
  };
}
