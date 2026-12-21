import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getIdeaMapWorldLayout } from "../logic/idea-value-feasibility-map";
import { IdeaMapEdgeLabels } from "./idea-map-edge-labels";

const area = { left: 0, top: 120, right: 402, bottom: 700 };
const { plane } = getIdeaMapWorldLayout(0);
// 読める倍率（0.8）で、マップ面の右上を画面の右上に合わせたカメラ。
const zoomed = {
  zoom: 0.8,
  x: 402 - 8 - (plane.x + plane.width) * 0.8,
  y: 128 - plane.y * 0.8,
};

describe("IdeaMapEdgeLabels", () => {
  it("寄っている間は、見えている範囲の上下左右に軸の名前を出す", () => {
    render(
      <IdeaMapEdgeLabels
        live={undefined}
        camera={zoomed}
        sizeLevel={0}
        getArea={() => area}
      />,
    );
    expect(screen.getByTestId("idea-map-edge-label-top")).toHaveTextContent(
      "価値が高い",
    );
    expect(screen.getByTestId("idea-map-edge-label-bottom")).toHaveTextContent(
      "価値が低い",
    );
    expect(screen.getByTestId("idea-map-edge-label-left")).toHaveTextContent(
      "しにくい",
    );
    expect(screen.getByTestId("idea-map-edge-label-right")).toHaveTextContent(
      "実現しやすい",
    );
  });

  it("軸の名前を変えたマップでは、その名前で高い・低いを出す", () => {
    render(
      <IdeaMapEdgeLabels
        live={undefined}
        camera={zoomed}
        sizeLevel={0}
        settings={{
          axisLabels: { y: "効果", x: "手軽さ" },
          background: "grid",
        }}
        getArea={() => area}
      />,
    );
    expect(screen.getByTestId("idea-map-edge-label-top")).toHaveTextContent(
      "効果が高い",
    );
    expect(screen.getByTestId("idea-map-edge-label-right")).toHaveTextContent(
      "手軽さが高い",
    );
    expect(screen.getByTestId("idea-map-edge-label-left")).toHaveTextContent(
      "手軽さが低い",
    );
  });

  it("マップ全体が見えている間は、軸の名前を出さない", () => {
    render(
      <IdeaMapEdgeLabels
        live={undefined}
        camera={{ zoom: 0.3, x: 201, y: 400 }}
        sizeLevel={0}
        getArea={() => area}
      />,
    );
    expect(
      screen.queryByTestId("idea-map-edge-labels"),
    ).not.toBeInTheDocument();
  });
});
