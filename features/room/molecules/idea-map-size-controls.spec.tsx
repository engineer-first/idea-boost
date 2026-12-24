import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IDEA_MAP_SIZE_LEVEL_RANGE } from "@/contracts/board";
import { IdeaMapSettingsProvider } from "./idea-map-settings-context";
import { IdeaMapSizeControls } from "./idea-map-size-controls";

describe("IdeaMapSizeControls", () => {
  it("参加者にも広さの操作と説明を表示する", () => {
    const onResize = vi.fn();
    render(
      <IdeaMapSizeControls
        sizeLevel={2}
        initialized
        isDisconnected={false}
        isDragging={false}
        onResize={onResize}
      />,
    );
    const help = screen.getByRole("button", {
      name: "マップの広さ 全員に反映",
    });
    expect(help).toHaveAttribute("aria-description", "マップの広さについて");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(help);
    const explanation = screen.getByRole("dialog", {
      name: "マップの広さについて",
    });
    expect(explanation).toHaveTextContent("全員に反映");
    expect(explanation).toHaveTextContent(
      "付箋の配置位置と評価値は変わりません",
    );
    expect(explanation).toHaveTextContent("個人用ズーム");
    expect(explanation).toHaveTextContent("付箋は小さく");
    expect(explanation).toHaveTextContent("価値");
    fireEvent.keyDown(explanation, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onResize).not.toHaveBeenCalled();
  });

  it("ホスト以外の参加者も広さを変更できる", () => {
    const onResize = vi.fn();
    render(
      <IdeaMapSizeControls
        sizeLevel={2}
        initialized
        isDisconnected={false}
        isDragging={false}
        onResize={onResize}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "マップを広くする" }));
    expect(onResize).toHaveBeenCalledWith(3);
  });

  it("ホストは現在の段階から隣の段階へ変更できる", () => {
    const onResize = vi.fn();
    render(
      <IdeaMapSizeControls
        sizeLevel={2}
        initialized
        isDisconnected={false}
        isDragging={false}
        onResize={onResize}
      />,
    );

    expect(screen.getByText("マップの広さ")).toBeInTheDocument();
    expect(screen.queryByText("広さ 3 / 9")).not.toBeInTheDocument();
    expect(
      screen.queryByText("付箋数に合わせて調整できます。"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "マップを狭くする" }));
    fireEvent.click(screen.getByRole("button", { name: "マップを広くする" }));
    expect(onResize.mock.calls).toEqual([[1], [3]]);
  });

  it.each([
    ["ドラッグ中", { isDragging: true }, "付箋のドラッグ中は変更できません。"],
    ["切断中", { isDisconnected: true }, "接続が回復すると変更できます。"],
    ["未初期化", { initialized: false }, "初期サイズを準備しています。"],
  ])("%sは理由を読み上げて変更を無効化する", (_label, overrides, reason) => {
    render(
      <IdeaMapSizeControls
        sizeLevel={1}
        initialized
        isDisconnected={false}
        isDragging={false}
        onResize={vi.fn()}
        {...overrides}
      />,
    );

    expect(screen.getByText(reason)).toHaveClass("sr-only");
    expect(
      screen.getByRole("button", { name: "マップを狭くする" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "マップを広くする" }),
    ).toBeDisabled();
  });

  it("最小・最大の段階ではそれぞれ一方向だけを無効化する", () => {
    const { rerender } = render(
      <IdeaMapSizeControls
        sizeLevel={0}
        initialized
        isDisconnected={false}
        isDragging={false}
        onResize={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "マップを狭くする" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "マップを広くする" }),
    ).toBeEnabled();

    rerender(
      <IdeaMapSizeControls
        sizeLevel={IDEA_MAP_SIZE_LEVEL_RANGE.max}
        initialized
        isDisconnected={false}
        isDragging={false}
        onResize={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "マップを狭くする" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "マップを広くする" }),
    ).toBeDisabled();
  });
});

describe("開始待ちで軸の名前を変えた部屋", () => {
  it("マップの説明の向きを、選んだ軸の名前で言う", () => {
    render(
      <IdeaMapSettingsProvider
        settings={{
          axisLabels: { y: "効果", x: "手軽さ" },
          background: "grid",
        }}
      >
        <IdeaMapSizeControls
          sizeLevel={2}
          initialized
          isDisconnected={false}
          isDragging={false}
          onResize={vi.fn()}
        />
      </IdeaMapSettingsProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "マップの広さ 全員に反映" }),
    );
    expect(
      screen.getByText(/上ほど効果が高く、右ほど手軽さが高いアイデアです。/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/価値が高く/)).toBeNull();
  });
});
