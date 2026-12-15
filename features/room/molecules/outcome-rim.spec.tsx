import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NextPathTags, OutcomeRim } from "./outcome-rim";

// 続きの盤面で、成果の物の下に敷く台紙と、そのそばの次の道の札。
it("成果の範囲に台紙を敷き、左上の「成果」のつまみの … から保存・共有を開く", () => {
  const onOpenExport = vi.fn();
  render(
    <OutcomeRim
      bounds={{ x: 100, y: 200, width: 800, height: 500 }}
      onOpenExport={onOpenExport}
    />,
  );
  const rim = screen.getByTestId("outcome-rim");
  expect(rim).toHaveStyle({
    left: "100px",
    top: "200px",
    width: "800px",
    height: "500px",
  });
  expect(rim).toHaveTextContent("成果");
  fireEvent.click(screen.getByRole("button", { name: "成果を保存・共有する" }));
  expect(onOpenExport).toHaveBeenCalledTimes(1);
});

it("「次の一歩と検証の道具」は台紙の中の札にせず、つまみの小さな入口から開く", () => {
  const onOpenTools = vi.fn();
  render(
    <OutcomeRim
      bounds={{ x: 100, y: 200, width: 800, height: 500 }}
      onOpenExport={vi.fn()}
      onOpenTools={onOpenTools}
    />,
  );
  const entry = screen.getByRole("button", { name: "次の一歩と検証の道具" });
  // 見出しの文字を出さず、アイコンだけの入口にする。
  expect(entry).not.toHaveTextContent("次の一歩と検証の道具");
  fireEvent.click(entry);
  expect(onOpenTools).toHaveBeenCalledTimes(1);
});

it("道具を開けない人には、つまみに入口を出さない", () => {
  render(
    <OutcomeRim
      bounds={{ x: 100, y: 200, width: 800, height: 500 }}
      onOpenExport={vi.fn()}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "次の一歩と検証の道具" }),
  ).toBeNull();
});

it("まとめの文を渡すと、つまみから Markdown をコピーし、結果を読み上げで返す", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <OutcomeRim
      bounds={{ x: 100, y: 200, width: 800, height: 500 }}
      onOpenExport={vi.fn()}
      copyMarkdown="- 採用したアイデア：前日に通知する"
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Markdown でコピー" }));
  await vi.waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(
      "- 採用したアイデア：前日に通知する",
    ),
  );
  expect(await screen.findByRole("status")).toHaveTextContent("コピーしました");
});

it("検討の経緯を開く先があると、つまみから開ける", () => {
  const onOpenHistory = vi.fn();
  render(
    <OutcomeRim
      bounds={{ x: 100, y: 200, width: 800, height: 500 }}
      onOpenExport={vi.fn()}
      onOpenHistory={onOpenHistory}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "検討の経緯を見る" }));
  expect(onOpenHistory).toHaveBeenCalledTimes(1);
});

it("まとめの文も経緯を開く先も無ければ、つまみにコピーと経緯の入口を出さない", () => {
  render(
    <OutcomeRim
      bounds={{ x: 100, y: 200, width: 800, height: 500 }}
      onOpenExport={vi.fn()}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Markdown でコピー" }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: "検討の経緯を見る" })).toBeNull();
});

it("次の道の札を渡された所に並べ、押すとその道を返す", () => {
  const onSelect = vi.fn();
  render(
    <NextPathTags
      tags={[
        { key: "take", bounds: { x: 0, y: 0, width: 280, height: 72 } },
        { key: "mockup", bounds: { x: 0, y: 88, width: 280, height: 72 } },
        { key: "prd", bounds: { x: 0, y: 176, width: 280, height: 72 } },
      ]}
      onSelect={onSelect}
    />,
  );
  expect(screen.getByRole("button", { name: "持って帰る" })).toHaveStyle({
    top: "0px",
  });
  fireEvent.click(screen.getByRole("button", { name: "モックアップを考える" }));
  expect(onSelect).toHaveBeenCalledWith("mockup");
  fireEvent.click(screen.getByRole("button", { name: "PRD を作る" }));
  expect(onSelect).toHaveBeenLastCalledWith("prd");
});

it("つながっていないときは盤面に置く札だけ押せず、ブラウザの中で済む持って帰るは押せる", () => {
  render(
    <NextPathTags
      tags={[
        { key: "take", bounds: { x: 0, y: 0, width: 280, height: 72 } },
        { key: "prd", bounds: { x: 0, y: 88, width: 280, height: 72 } },
      ]}
      disabled
      onSelect={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "PRD を作る" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "持って帰る" })).toBeEnabled();
});

it("押せる札は実線で描き、破線は押せないときだけにする", () => {
  render(
    <NextPathTags
      tags={[{ key: "take", bounds: { x: 0, y: 0, width: 280, height: 72 } }]}
      onSelect={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "持って帰る" })).not.toHaveClass(
    "border-dashed",
  );
});
