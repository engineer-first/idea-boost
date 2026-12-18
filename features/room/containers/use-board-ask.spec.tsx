// 続きのキャンバスで、付箋・貼った画面・PRD とまとめマップ・次に試すことの札を、AI のカードと一緒に選んで頼む。
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { type BoardAskOptions, useBoardAsk } from "./use-board-ask";

const note = buildNote({ id: "note-1", content: "夜でも使いたい", x: 0, y: 0 });
const image = buildBoardImage({ x: 400, y: 0, width: 200, height: 100 });

function setup(overrides: Partial<BoardAskOptions> = {}) {
  const graph = { selected: [] as string[], replace: vi.fn() };
  const options: BoardAskOptions = {
    enabled: true,
    notes: [note],
    images: [image],
    imageSelectedIds: new Set(),
    imageTexts: {},
    replaceImages: vi.fn(),
    prdRect: { x: 800, y: 0, width: 400, height: 500 },
    outcomeRects: new Map([
      ["map", { x: -900, y: 0, width: 420, height: 520 }],
      ["nextSteps", { x: -900, y: 600, width: 360, height: 320 }],
    ]),
    outcomeTexts: { map: "# まとめマップ", nextSteps: "- 3 人に見せる" },
    graph: () => graph,
    ...overrides,
  };
  const hook = renderHook((props: BoardAskOptions) => useBoardAsk(props), {
    initialProps: options,
  });
  return { hook, options, graph };
}

describe("useBoardAsk", () => {
  it("選んだ付箋と札を、札（チップ）・枠・添える中身にする。名前は入れない", () => {
    const { hook } = setup();
    act(() =>
      hook.result.current.boardPicks?.onNoteSelectionChange(["note-1"]),
    );
    act(() => hook.result.current.prd.onSelect(true, false));
    act(() => hook.result.current.outcome.onSelect("nextSteps", true, false));
    const others = hook.result.current.others;
    if (!others) throw new Error("選んだ物がありません");
    expect(others.chips.map((chip) => chip.label)).toEqual([
      "夜でも使いたい",
      "企画書",
      "次に試すこと",
    ]);
    expect(others.boxes).toHaveLength(3);
    expect(others.context()).toEqual([
      { kind: "note", text: "夜でも使いたい" },
      { kind: "prd", text: "" },
      { kind: "nextSteps", text: "- 3 人に見せる" },
    ]);
    expect(hook.result.current.prd.selected).toBe(true);
    expect(hook.result.current.outcome.selected.has("nextSteps")).toBe(true);
  });

  it("選んだ物の鍵を線の元として渡し、盤面に残る物の今の枠を引けるようにする", () => {
    const { hook } = setup({ imageSelectedIds: new Set([image.id]) });
    act(() =>
      hook.result.current.boardPicks?.onNoteSelectionChange(["note-1"]),
    );
    act(() => hook.result.current.prd.onSelect(true, false));
    const others = hook.result.current.others;
    if (!others) throw new Error("選んだ物がありません");
    expect(others.anchors).toEqual(["note:note-1", `image:${image.id}`, "prd"]);
    expect(others.anchorBox("prd")).toEqual({
      x: 800,
      y: 0,
      width: 400,
      height: 500,
    });
    expect(others.anchorBox(`image:${image.id}`)).toMatchObject({
      x: 400,
      width: 200,
    });
    expect(others.anchorBox("note:note-1")).toMatchObject({ x: 0, y: 0 });
    expect(others.anchorBox("outcome:map")).toMatchObject({ x: -900 });
    expect(others.anchorBox("note:gone")).toBeNull();
  });

  it("範囲選択の結果を、カード・画面・札のそれぞれの選びに分けて渡す", () => {
    const { hook, options, graph } = setup();
    const picks = hook.result.current.boardPicks?.picks;
    if (!picks) throw new Error("範囲選択の口がありません");
    act(() =>
      picks.set([`graph:g1`, `image:${image.id}`, "prd", "outcome:map"]),
    );
    expect(graph.replace).toHaveBeenCalledWith(["g1"]);
    expect(options.replaceImages).toHaveBeenCalledWith([image.id]);
    expect(hook.result.current.prd.selected).toBe(true);
    expect(hook.result.current.outcome.selected.has("map")).toBe(true);
    expect(picks.get()).toEqual(["prd", "outcome:map"]);
  });

  it("札を Shift なしで押すと、付箋・画面・カードの選びを外し、キーボードなら頼む欄へ移る", () => {
    const { hook, options, graph } = setup({
      imageSelectedIds: new Set([image.id]),
    });
    graph.selected = ["g1"];
    act(() =>
      hook.result.current.boardPicks?.onNoteSelectionChange(["note-1"]),
    );
    const focusBefore = hook.result.current.others?.focusKey ?? 0;
    act(() => hook.result.current.prd.onSelect(false, true));
    expect(hook.result.current.boardPicks?.noteRequest.ids).toEqual([]);
    expect(options.replaceImages).toHaveBeenCalledWith([]);
    expect(graph.replace).toHaveBeenCalledWith([]);
    expect(hook.result.current.others?.focusKey).toBe(focusBefore + 1);
  });

  it("札の × で 1 つずつ外し、まとめてやめると全部外す", () => {
    const { hook, options } = setup({
      imageSelectedIds: new Set([image.id]),
    });
    act(() =>
      hook.result.current.boardPicks?.onNoteSelectionChange(["note-1"]),
    );
    act(() => hook.result.current.prd.onSelect(true, false));
    act(() => hook.result.current.others?.remove("note:note-1"));
    expect(hook.result.current.boardPicks?.noteRequest.ids).toEqual([]);
    act(() => hook.result.current.others?.remove(`image:${image.id}`));
    expect(options.replaceImages).toHaveBeenLastCalledWith([]);
    act(() => hook.result.current.others?.remove("prd"));
    expect(hook.result.current.prd.selected).toBe(false);
    act(() => hook.result.current.prd.onSelect(true, false));
    act(() => hook.result.current.others?.clear());
    expect(hook.result.current.prd.selected).toBe(false);
  });

  it("成果の台紙の決定カードも、ほかの物と一緒に選んで頼める（範囲選択でも拾う）", () => {
    const { hook } = setup({
      decisions: [
        {
          phase: 1,
          label: "課題",
          content: "朝会が長い",
          rect: { x: -400, y: 0, width: 240, height: 160 },
        },
        {
          phase: 3,
          label: "アイデア",
          content: "前日にチャットで共有",
          rect: { x: -400, y: 400, width: 240, height: 160 },
        },
      ],
    });
    act(() => hook.result.current.prd.onSelect(true, false));
    act(() => hook.result.current.decision.onSelect(3, true, false));
    const others = hook.result.current.others;
    if (!others) throw new Error("選んだ物がありません");
    expect(others.chips.map((chip) => chip.label)).toEqual([
      "企画書",
      "アイデア",
    ]);
    expect(others.boxes).toHaveLength(2);
    expect(others.context()).toEqual([
      { kind: "prd", text: "" },
      { kind: "note", text: "アイデア：前日にチャットで共有" },
    ]);
    expect(hook.result.current.decision.selected.has(3)).toBe(true);
    const picks = hook.result.current.boardPicks?.picks;
    if (!picks) throw new Error("範囲選択の口がありません");
    act(() => picks.set(["decision:1", "outcome:map"]));
    expect([...hook.result.current.decision.selected]).toEqual([1]);
    expect(hook.result.current.prd.selected).toBe(false);
    expect(picks.get()).toEqual(["decision:1", "outcome:map"]);
  });

  it("続きのキャンバスでなければ何も出さない", () => {
    const { hook } = setup({ enabled: false });
    expect(hook.result.current.others).toBeUndefined();
    expect(hook.result.current.boardPicks).toBeUndefined();
  });
});
