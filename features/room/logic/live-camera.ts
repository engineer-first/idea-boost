"use client";

import { useSyncExternalStore } from "react";
import type { CanvasCamera } from "./canvas-camera";

/**
 * 画面に今出しているカメラ。パン・ズームの途中は 1 フレームごとに進むが、React の描画を通さない。
 * 盤面のうちカメラで位置が変わる部品（盤面の移動、方眼、ほかの人のカーソルなど）だけが購読する。
 */
export type LiveCamera = {
  get: () => CanvasCamera;
  subscribe: (listener: () => void) => () => void;
  /** カメラの倍率を、画面に出す表示倍率（100% 基準）へ直す。 */
  toDisplayZoom: (zoom: number) => number;
};

/** 表示中のカメラを購読する。購読先が無ければ渡されたカメラをそのまま使う。 */
export function useLiveCamera(
  live: LiveCamera | undefined,
  fallback: CanvasCamera,
): CanvasCamera {
  return useSyncExternalStore(
    live?.subscribe ?? noopSubscribe,
    () => (live ? live.get() : fallback),
    () => (live ? live.get() : fallback),
  );
}

function noopSubscribe(): () => void {
  return () => {};
}

export function cameraTransform(camera: CanvasCamera): string {
  return `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`;
}
