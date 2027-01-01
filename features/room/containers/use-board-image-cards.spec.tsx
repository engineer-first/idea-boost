import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import { useBoardImageCards } from "./use-board-image-cards";

type Input = Parameters<typeof useBoardImageCards>[0];

const image = buildBoardImage({ x: 400, y: 0, width: 200, height: 100 });
const area = { x: 0, y: 0, width: 1_000, height: 800 };
const obstacles = [{ x: 0, y: 0, width: 10, height: 10 }];

function setup(overrides: Partial<Input> = {}) {
  const add = vi.fn(async () => {});
  const boardImagesOf = (images = [image]) =>
    ({
      images,
      selectedIds: new Set([image.id]),
      add,
      reject: vi.fn(),
      select: vi.fn(),
    }) as unknown as Input["boardImages"];
  const input: Input = {
    roomId: "room-1",
    boardImages: boardImagesOf(),
    contents: { texts: {}, htmlWidths: {} },
    enabled: true,
    isPhoneBoard: false,
    getPlacementArea: () => area,
    getObstacles: () => obstacles,
    outcomeRim: null,
    pathTagRects: [],
    mockupRects: [],
    onRevealBounds: vi.fn(),
    getZoom: () => 1,
    onPick: vi.fn(),
    keepSelectionOnModifier: false,
    investmentTotals: {},
    ...overrides,
  };
  const view = renderHook((props: Input) => useBoardImageCards(props), {
    initialProps: input,
  });
  return {
    input,
    add,
    ...view,
    showImages: (images: (typeof image)[]) =>
      view.rerender({ ...input, boardImages: boardImagesOf(images) }),
  };
}

const paste = () => {
  const file = new File(["x"], "a.png", { type: "image/png" });
  const event = Object.assign(new Event("paste", { bubbles: true }), {
    clipboardData: {
      files: [file],
      items: [{ kind: "file", type: file.type, getAsFile: () => file }],
      types: ["Files"],
      getData: () => "",
    },
  });
  act(() => {
    document.body.dispatchEvent(event);
  });
};
/** add に渡した、置く所を決める関数を呼ぶ。 */
const placeOf = (add: ReturnType<typeof setup>["add"]) => {
  const args = add.mock.calls[0] as unknown as [
    unknown,
    (sizes: { width: number; height: number }[]) => unknown,
    unknown,
    string,
  ];
  return { spot: args[1]([{ width: 600, height: 400 }]), rest: args.slice(2) };
};

describe("useBoardImageCards", () => {
  it("開いて見ていた画面がほかの人に消されたら閉じ、戻されても開き直さない", () => {
    const { result, showImages } = setup();
    act(() => result.current.layer.props.onOpen(image.id));
    expect(result.current.viewer.props.image).toBe(image);
    showImages([]);
    expect(result.current.viewer.props.image).toBeNull();
    showImages([image]);
    expect(result.current.viewer.props.image).toBeNull();
  });

  it("引きずっている間は、選んだ画面の操作の列を出さない", () => {
    const { result } = setup();
    expect(result.current.actions?.boxes).toHaveLength(1);
    act(() => result.current.layer.props.onDraggingChange(true));
    expect(result.current.actions).toBeNull();
    act(() => result.current.layer.props.onDraggingChange(false));
    expect(result.current.actions).not.toBeNull();
  });

  it("貼った画面は、見えている所へ、ほかの物を避けて置く。見えている所なら視点を動かさない", () => {
    const { input, add } = setup();
    paste();
    expect(add).toHaveBeenCalledOnce();
    expect(placeOf(add)).toEqual({ spot: area, rest: [obstacles, "paste"] });
    expect(input.onRevealBounds).not.toHaveBeenCalled();
  });

  it("見えている所が成果でいっぱいなら、となりに置いて、そこへ視点を動かす", () => {
    const rim = { x: -500, y: -500, width: 2_000, height: 2_000 };
    const { input, add } = setup({
      outcomeRim: rim,
      getObstacles: () => [rim],
    });
    paste();
    const { spot } = placeOf(add);
    expect(spot).not.toBe(area);
    expect(input.onRevealBounds).toHaveBeenCalledWith(spot, expect.any(Number));
  });

  it("置けないとき（切れている・成果を公開した後）は、貼っても何もしない", () => {
    const { add } = setup({ enabled: false });
    paste();
    expect(add).not.toHaveBeenCalled();
  });
});
