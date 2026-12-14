import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NextStep } from "@/contracts/outcome-follow-through";
import { formatOutcomeMapMarkdown } from "../logic/outcome-map";
import {
  ContinuationOutcomeLayer,
  type ContinuationOutcomeLayerProps,
} from "./continuation-outcome-layer";

const steps: NextStep[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    owner: "A さん",
    action: "同じ学部の 5 人に聞く",
    due: "2026-12-20",
    status: "doing",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    owner: "B さん",
    action: "募集の文を書く",
    due: null,
    status: "planned",
  },
];

function setup(overrides: Partial<ContinuationOutcomeLayerProps> = {}) {
  const props = {
    rects: new Map([
      ["map", { x: -900, y: 0, width: 480, height: 440 }],
      ["nextSteps", { x: -780, y: 488, width: 360, height: 320 }],
    ] as const),
    outcome: { issue: "課題", hmw: "問い", idea: "アイデア" },
    alternatives: { status: "idle", data: null, onLoad: vi.fn() },
    steps,
    getZoom: () => 2,
    onMove: vi.fn(),
    ...overrides,
  } satisfies ContinuationOutcomeLayerProps;
  render(<ContinuationOutcomeLayer {...props} />);
  return { props };
}

describe("ContinuationOutcomeLayer", () => {
  it("まとめマップの札から、検討の経緯を開ける（開く先があるときだけ）", () => {
    const onOpenHistory = vi.fn();
    setup({ onOpenHistory });
    const map = screen.getByRole("region", { name: "まとめマップ" });
    fireEvent.click(
      within(map).getByRole("button", { name: "検討の経緯を見る" }),
    );
    expect(onOpenHistory).toHaveBeenCalledTimes(1);
  });

  it("まとめマップの札の見出しのアイコンから、成果の画面と同じ Markdown をコピーする", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    setup();
    const map = screen.getByRole("region", { name: "まとめマップ" });
    fireEvent.click(
      within(map).getByRole("button", { name: "Markdown でコピー" }),
    );
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toBe(
      formatOutcomeMapMarkdown(
        { issue: "課題", hmw: "問い", idea: "アイデア" },
        null,
        "ja",
      ),
    );
    expect(await within(map).findByRole("status")).toHaveTextContent(
      "コピーしました",
    );
  });

  it("検討の経緯を開く先が無ければ、札にボタンを出さない", () => {
    setup();
    expect(
      screen.queryByRole("button", { name: "検討の経緯を見る" }),
    ).toBeNull();
  });

  it("まとめマップを 1 枚の読むだけの札にし、枝を開くとほかに出た案を読む", () => {
    const { props } = setup();
    const map = screen.getByRole("region", { name: "まとめマップ" });
    expect(map).toHaveStyle({ left: "-900px", top: "0px" });
    expect(within(map).getByText("課題")).toBeVisible();
    expect(within(map).getByText("アイデア")).toBeVisible();
    // 成果の画面の見出し・説明は出さない。コピーは見出しのアイコンだけにする。
    expect(
      within(map).getByRole("button", { name: "Markdown でコピー" }),
    ).toBeVisible();
    expect(within(map).queryByRole("textbox")).toBeNull();
    fireEvent.click(
      within(map).getByRole("button", { name: /ほかに出たアイデア/ }),
    );
    expect(props.alternatives.onLoad).toHaveBeenCalled();
  });

  it("次に試すことを、いつ・何をするかと進み具合で並べ、担当の名前は出さない（直せない）", () => {
    setup();
    const card = screen.getByRole("region", { name: "次に試すこと" });
    const items = within(card).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("になったら、同じ学部の 5 人に聞く");
    expect(items[0]).toHaveTextContent("途中");
    expect(items[1]).toHaveTextContent("募集の文を書く");
    expect(items[1]).toHaveTextContent("まだ");
    expect(card).not.toHaveTextContent("A さん");
    expect(card).not.toHaveTextContent("B さん");
    expect(within(card).queryByRole("textbox")).toBeNull();
  });

  it("見出しを引きずると札を動かし、離した所を板の座標で送る", () => {
    const { props } = setup();
    const handle = screen.getByRole("button", { name: "まとめマップを動かす" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(screen.getByRole("region", { name: "まとめマップ" })).toHaveStyle({
      left: "-880px",
      top: "30px",
    });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(props.onMove).toHaveBeenCalledWith("map", -880, 30);
  });

  it("見出しで方向キーを押すと、札を少しずつ動かせる", () => {
    const { props } = setup();
    const handle = screen.getByRole("button", { name: "まとめマップを動かす" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(props.onMove).toHaveBeenLastCalledWith("map", -880, 0);
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(props.onMove).toHaveBeenLastCalledWith("map", -900, -20);
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(props.onMove).toHaveBeenCalledTimes(2);
  });

  it("見出しを押すと札を選び（Shift で足す）、選んだ札に印と範囲選択で拾う鍵を付ける", () => {
    const onSelect = vi.fn();
    setup({ selected: new Set(["nextSteps"]), onSelect });
    const map = screen.getByRole("region", { name: "まとめマップ" });
    const steps = screen.getByRole("region", { name: "次に試すこと" });
    expect(map).toHaveAttribute("data-board-pick", "outcome:map");
    expect(steps).toHaveAttribute("data-board-pick", "outcome:nextSteps");
    expect(steps).toHaveAttribute("data-selected", "true");
    expect(map).not.toHaveAttribute("data-selected");
    const handle = screen.getByRole("button", { name: "まとめマップを動かす" });
    expect(handle).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: "次に試すことを動かす" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(handle, { detail: 1, shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith("map", true, false);
    fireEvent.click(handle, { detail: 0 });
    expect(onSelect).toHaveBeenLastCalledWith("map", false, true);
  });

  it("引きずって動かした後の click では選ばない", () => {
    const onSelect = vi.fn();
    setup({ onSelect });
    const handle = screen.getByRole("button", { name: "まとめマップを動かす" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    fireEvent.click(handle, { detail: 1 });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(handle, { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith("map", false, false);
  });

  it("つながっていないときは動かせない", () => {
    const { props } = setup({ disabled: true });
    const handle = screen.getByRole("button", {
      name: "次に試すことを動かす",
    });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 80, clientY: 0 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 80, clientY: 0 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("位置の無い札（読めていない・次に試すことが無い）は出さない", () => {
    setup({
      rects: new Map([["map", { x: 0, y: 0, width: 480, height: 440 }]]),
    });
    expect(screen.queryByRole("region", { name: "次に試すこと" })).toBeNull();
  });
});
