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
  panTool = false,
}: {
  sizeLevel?: number;
  disabledReason?: string | null;
  panTool?: boolean;
} = {}) {
  const onResize = vi.fn();
  const view = render(
    <IdeaMapResizeFrame
      sizeLevel={sizeLevel}
      cameraZoom={ZOOM}
      disabledReason={disabledReason}
      panTool={panTool}
      onResize={onResize}
    />,
  );
  const frame = screen.getByTestId("idea-map-resize-frame");
  // 枠の画面上の大きさは、今の広さ（style の幅・高さ）から測る。ほかの人が広さを変えても追従する。
  frame.getBoundingClientRect = () => {
    const width = Number.parseFloat(frame.style.width) * ZOOM;
    const height = Number.parseFloat(frame.style.height) * ZOOM;
    return {
      left: SCREEN_CENTER.x - width / 2,
      top: SCREEN_CENTER.y - height / 2,
      right: SCREEN_CENTER.x + width / 2,
      bottom: SCREEN_CENTER.y + height / 2,
      width,
      height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
  };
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

// 今の段階 from の端（角なら角）を掴み、to まで動かす。
function drag(
  handle: IdeaMapResizeHandle,
  to: { clientX: number; clientY: number },
  from = 4,
) {
  const element = screen.getByTestId(`idea-map-resize-handle-${handle}`);
  const edge = screenEdge(from);
  const start = {
    clientX: handle.includes("e")
      ? edge.right
      : handle.includes("w")
        ? 2 * SCREEN_CENTER.x - edge.right
        : SCREEN_CENTER.x,
    clientY: handle.includes("s")
      ? edge.bottom
      : handle.includes("n")
        ? 2 * SCREEN_CENTER.y - edge.bottom
        : SCREEN_CENTER.y,
  };
  fireEvent.pointerDown(element, { pointerId: 1, button: 0, ...start });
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

  it("端の外側を掴んで少し動かしただけでは、広さを変えない", () => {
    const { onResize } = setup({ sizeLevel: 4 });
    const handle = screen.getByTestId("idea-map-resize-handle-s");
    // 下の端の当たり判定の外寄り（端から画面上 22px）を掴み、2px だけ動かす。
    const y = screenEdge(4).bottom + 22;
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: 500,
      clientY: y,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: 500,
      clientY: y + 2,
    });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("押してから動かさずに離すと、その間にほかの人が変えた広さを上書きしない", () => {
    const { onResize, rerender } = setup({ sizeLevel: 4 });
    const handle = screen.getByTestId("idea-map-resize-handle-e");
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: screenEdge(4).right,
      clientY: 400,
    });
    rerender(
      <IdeaMapResizeFrame
        sizeLevel={8}
        cameraZoom={ZOOM}
        disabledReason={null}
        onResize={onResize}
      />,
    );
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("角を内側へ引くと狭め、今と同じ段階で離したときは送らない", () => {
    const { onResize } = setup({ sizeLevel: 6 });
    const handle = drag(
      "se",
      { clientX: screenEdge(2).right, clientY: screenEdge(2).bottom },
      6,
    );
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).toHaveBeenCalledExactlyOnceWith(2);

    onResize.mockClear();
    const same = drag("s", { clientX: 0, clientY: screenEdge(6).bottom }, 6);
    fireEvent.pointerUp(same, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("最大より外へ引いても最大の段階で止まる", () => {
    const { onResize } = setup({ sizeLevel: 14 });
    const handle = drag("e", { clientX: 1e6, clientY: 0 }, 14);
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).toHaveBeenCalledExactlyOnceWith(
      IDEA_MAP_SIZE_LEVEL_RANGE.max,
    );
  });

  it("引いている途中で Escape を押すと、フォーカスがボードにあっても広さを変えずにやめ、ボードの Escape へ流さない", () => {
    const { onResize } = setup({ sizeLevel: 4 });
    const boardEscape = vi.fn();
    window.addEventListener("keydown", boardEscape);
    const handle = drag("e", { clientX: screenEdge(9).right, clientY: 0 });
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    window.removeEventListener("keydown", boardEscape);
    expect(onResize).not.toHaveBeenCalled();
    expect(boardEscape).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("idea-map-resize-preview"),
    ).not.toBeInTheDocument();
  });

  it.each(["pointercancel", "lostpointercapture"] as const)(
    "引いている途中に %s が届いたら、その後に離しても送らない",
    (type) => {
      const { onResize } = setup({ sizeLevel: 4 });
      const handle = drag("e", { clientX: screenEdge(9).right, clientY: 0 });
      if (type === "pointercancel")
        fireEvent.pointerCancel(handle, { pointerId: 1 });
      else fireEvent.lostPointerCapture(handle, { pointerId: 1 });
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(onResize).not.toHaveBeenCalled();
    },
  );

  it("引いている途中で変えられなくなったら、その後に離しても送らない", () => {
    const { onResize, rerender } = setup({ sizeLevel: 4 });
    const handle = drag("se", {
      clientX: screenEdge(9).right,
      clientY: screenEdge(9).bottom,
    });
    rerender(
      <IdeaMapResizeFrame
        sizeLevel={4}
        cameraZoom={ZOOM}
        disabledReason="付箋のドラッグ中は変更できません。"
        onResize={onResize}
      />,
    );
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("端を引いている途中で手のひらツールに変わったら、送らずにやめ、角でまた変えられる", () => {
    const { onResize, rerender } = setup({ sizeLevel: 4 });
    const handle = drag("e", { clientX: screenEdge(9).right, clientY: 0 });
    const frame = (panTool: boolean) => (
      <IdeaMapResizeFrame
        sizeLevel={4}
        cameraZoom={ZOOM}
        disabledReason={null}
        panTool={panTool}
        onResize={onResize}
      />
    );
    rerender(frame(true));
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("idea-map-resize-preview"),
    ).not.toBeInTheDocument();
    const corner = drag(
      "se",
      { clientX: screenEdge(7).right, clientY: screenEdge(7).bottom },
      4,
    );
    fireEvent.pointerUp(corner, { pointerId: 1 });
    expect(onResize).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("押している間にほかの人が広さを変え、そのあと少しぶれただけで離しても、古い段階で上書きしない", () => {
    const { onResize, rerender } = setup({ sizeLevel: 4 });
    const handle = screen.getByTestId("idea-map-resize-handle-e");
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: screenEdge(4).right,
      clientY: 400,
    });
    rerender(
      <IdeaMapResizeFrame
        sizeLevel={8}
        cameraZoom={ZOOM}
        disabledReason={null}
        onResize={onResize}
      />,
    );
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: screenEdge(4).right + 1,
      clientY: 400,
    });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("手のひらツールの間は端の帯を出さず、見える角のつまみだけで変える", () => {
    setup({ panTool: true });
    for (const handle of ["n", "s", "e", "w"]) {
      expect(
        screen.queryByTestId(`idea-map-resize-handle-${handle}`),
      ).not.toBeInTheDocument();
    }
    expect(screen.getByTestId("idea-map-resize-handle-se")).toBeInTheDocument();
  });

  it("PageUp・PageDown では4段階ずつ動かし、範囲の端で止める", () => {
    const { onResize } = setup({ sizeLevel: 13 });
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "PageUp" });
    fireEvent.keyDown(slider, { key: "PageDown" });
    expect(onResize.mock.calls).toEqual([[IDEA_MAP_SIZE_LEVEL_RANGE.max], [9]]);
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
