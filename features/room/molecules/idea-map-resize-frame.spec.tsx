import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IDEA_MAP_SIZE_LEVEL_RANGE } from "@/contracts/board";
import {
  getIdeaMapWorldLayout,
  type IdeaMapResizeHandle,
} from "../logic/idea-value-feasibility-map";
import { IdeaMapResizeFrame } from "./idea-map-resize-frame";

// 画面上ではマップ面の中心を (500, 400) に、倍率 0.5 で表示しているとする。
const SCREEN_CENTER = { x: 500, y: 400 };
const ZOOM = 0.5;

function setup({
  sizeLevel = 4,
  disabledReason = null,
}: {
  sizeLevel?: number;
  disabledReason?: string | null;
} = {}) {
  const onResize = vi.fn();
  const view = render(
    <IdeaMapResizeFrame
      sizeLevel={sizeLevel}
      cameraZoom={ZOOM}
      disabledReason={disabledReason}
      onResize={onResize}
    />,
  );
  const frame = screen.getByTestId("idea-map-resize-frame");
  const { plane } = getIdeaMapWorldLayout(sizeLevel);
  frame.getBoundingClientRect = () =>
    ({
      left: SCREEN_CENTER.x - (plane.width * ZOOM) / 2,
      top: SCREEN_CENTER.y - (plane.height * ZOOM) / 2,
      right: SCREEN_CENTER.x + (plane.width * ZOOM) / 2,
      bottom: SCREEN_CENTER.y + (plane.height * ZOOM) / 2,
      width: plane.width * ZOOM,
      height: plane.height * ZOOM,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  return { onResize, ...view };
}

// 段階 level のマップ面の端に当たる画面上の位置。
function screenEdge(level: number) {
  const { plane } = getIdeaMapWorldLayout(level);
  return {
    right: SCREEN_CENTER.x + (plane.width / 2) * ZOOM,
    bottom: SCREEN_CENTER.y + (plane.height / 2) * ZOOM,
  };
}

function drag(
  handle: IdeaMapResizeHandle,
  to: { clientX: number; clientY: number },
) {
  const element = screen.getByTestId(`idea-map-resize-handle-${handle}`);
  fireEvent.pointerDown(element, {
    pointerId: 1,
    button: 0,
    clientX: SCREEN_CENTER.x,
    clientY: SCREEN_CENTER.y,
  });
  fireEvent.pointerMove(element, { pointerId: 1, ...to });
  return element;
}

describe("IdeaMapResizeFrame", () => {
  it("右の端を引いている間は広さを送らず、離したときに引いた先の段階を1回だけ送る", () => {
    const { onResize } = setup({ sizeLevel: 4 });
    const handle = drag("e", { clientX: screenEdge(7).right, clientY: 0 });

    expect(onResize).not.toHaveBeenCalled();
    expect(screen.getByTestId("idea-map-resize-preview")).toHaveTextContent(
      "8",
    );

    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).toHaveBeenCalledExactlyOnceWith(7);
    expect(
      screen.queryByTestId("idea-map-resize-preview"),
    ).not.toBeInTheDocument();
  });

  it("角を内側へ引くと狭め、今と同じ段階で離したときは送らない", () => {
    const { onResize } = setup({ sizeLevel: 6 });
    const handle = drag("se", {
      clientX: screenEdge(2).right,
      clientY: screenEdge(2).bottom,
    });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).toHaveBeenCalledExactlyOnceWith(2);

    onResize.mockClear();
    const same = drag("s", { clientX: 0, clientY: screenEdge(6).bottom });
    fireEvent.pointerUp(same, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("最大より外へ引いても最大の段階で止まる", () => {
    const { onResize } = setup({ sizeLevel: 14 });
    const handle = drag("e", { clientX: 1e6, clientY: 0 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).toHaveBeenCalledExactlyOnceWith(
      IDEA_MAP_SIZE_LEVEL_RANGE.max,
    );
  });

  it("引いている途中で Escape を押すと、広さを変えずにやめる", () => {
    const { onResize } = setup({ sizeLevel: 4 });
    const handle = drag("e", { clientX: screenEdge(9).right, clientY: 0 });
    fireEvent.keyDown(handle, { key: "Escape" });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("idea-map-resize-preview"),
    ).not.toBeInTheDocument();
  });

  it("キーボードでは右下の角のつまみで、矢印キーで1段階ずつ、Home・Endで最小・最大にする", () => {
    const { onResize } = setup({ sizeLevel: 4 });
    const slider = screen.getByRole("slider", { name: /マップの広さ/ });
    expect(slider).toHaveAttribute("aria-valuenow", "5");
    expect(slider).toHaveAttribute("aria-valuemin", "1");
    expect(slider).toHaveAttribute(
      "aria-valuemax",
      String(IDEA_MAP_SIZE_LEVEL_RANGE.max + 1),
    );

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    fireEvent.keyDown(slider, { key: "ArrowDown" });
    fireEvent.keyDown(slider, { key: "Home" });
    fireEvent.keyDown(slider, { key: "End" });
    expect(onResize.mock.calls).toEqual([
      [5],
      [3],
      [IDEA_MAP_SIZE_LEVEL_RANGE.min],
      [IDEA_MAP_SIZE_LEVEL_RANGE.max],
    ]);
  });

  it("最小・最大の段階では、その先へ進めるキーで送らない", () => {
    const min = setup({ sizeLevel: IDEA_MAP_SIZE_LEVEL_RANGE.min });
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
    expect(min.onResize).not.toHaveBeenCalled();
    min.unmount();

    const max = setup({ sizeLevel: IDEA_MAP_SIZE_LEVEL_RANGE.max });
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowUp" });
    expect(max.onResize).not.toHaveBeenCalled();
  });

  it("変えられないときは、引いてもキーを押しても送らず、理由を伝える", () => {
    const { onResize } = setup({
      sizeLevel: 4,
      disabledReason: "付箋のドラッグ中は変更できません。",
    });
    const slider = screen.getByRole("slider", { name: /マップの広さ/ });
    expect(slider).toHaveAttribute("aria-disabled", "true");
    expect(slider).toHaveAccessibleDescription(
      /付箋のドラッグ中は変更できません。/,
    );
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(
      screen.queryByTestId("idea-map-resize-handle-e"),
    ).not.toBeInTheDocument();
    expect(onResize).not.toHaveBeenCalled();
  });

  it("つまみはボードの移動と範囲選択の対象にしない印を持つ", () => {
    setup();
    for (const handle of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
      expect(
        screen.getByTestId(`idea-map-resize-handle-${handle}`),
      ).toHaveAttribute("data-board-native-control");
    }
  });
});
