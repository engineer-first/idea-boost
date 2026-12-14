import { afterEach, describe, expect, it } from "vitest";
import { getSettledRect } from "./settled-rect";

function box(element: HTMLElement, rect: DOMRectInit, width?: number) {
  element.getBoundingClientRect = () => DOMRect.fromRect(rect);
  if (width !== undefined)
    Object.defineProperty(element, "offsetWidth", { value: width });
}

function stage(state: "active" | "idle") {
  const stageElement = document.createElement("div");
  stageElement.dataset.phaseTransitionStage = state;
  const zoom = document.createElement("div");
  const layer = document.createElement("div");
  layer.dataset.phaseTransitionLayer = state;
  const viewport = document.createElement("div");
  layer.append(viewport);
  zoom.append(layer);
  stageElement.append(zoom);
  document.body.append(stageElement);
  return { stageElement, layer, viewport };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("getSettledRect", () => {
  it("フェーズの変わり目で盤面を縮めて動かしている間は、動き終えたときの位置と大きさを返す", () => {
    const { stageElement, layer, viewport } = stage("active");
    // 盤面（1000×600）は今 0.5 倍に縮み、右へ 1200px ずれている。
    box(stageElement, { x: 0, y: 40, width: 1000, height: 600 });
    box(layer, { x: 1200, y: 190, width: 500, height: 300 }, 1000);
    box(viewport, { x: 1210, y: 200, width: 400, height: 250 });

    expect(getSettledRect(viewport)).toEqual(
      DOMRect.fromRect({ x: 20, y: 60, width: 800, height: 500 }),
    );
  });

  it("動いていない盤面や盤面の外の要素は、そのままの箱を返す", () => {
    const { layer, viewport } = stage("idle");
    box(layer, { x: 0, y: 0, width: 1000, height: 600 }, 1000);
    box(viewport, { x: 10, y: 20, width: 300, height: 200 });
    const outside = document.createElement("div");
    document.body.append(outside);
    box(outside, { x: 5, y: 6, width: 7, height: 8 });

    expect(getSettledRect(viewport)).toEqual(
      DOMRect.fromRect({ x: 10, y: 20, width: 300, height: 200 }),
    );
    expect(getSettledRect(outside)).toEqual(
      DOMRect.fromRect({ x: 5, y: 6, width: 7, height: 8 }),
    );
  });
});
