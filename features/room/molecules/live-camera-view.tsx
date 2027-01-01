"use client";

import type { ReactNode } from "react";
import type { CanvasCamera } from "../logic/canvas-camera";
import { type LiveCamera, useLiveCamera } from "../logic/live-camera";

// カメラで位置が変わる部品だけを、表示中のカメラで描き直す。盤面全体は描き直さない。
export function LiveCameraView({
  live,
  fallback,
  children,
}: {
  live: LiveCamera | undefined;
  fallback: CanvasCamera;
  children: (camera: CanvasCamera) => ReactNode;
}) {
  return children(useLiveCamera(live, fallback));
}
