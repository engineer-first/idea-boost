import { describe, expect, it } from "vitest";
import { getBoardFitInsets } from "./board-fit-insets";

describe("fit HUDの可視境界", () => {
  it("長いhelp/privateのclip外本文と透過wrapperを占有に数えず、スクロール後も可視領域を使う", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 390, 844);
    root.append(viewport);
    for (const edge of ["top", "bottom"]) {
      const wrapper = document.createElement("div");
      wrapper.dataset.boardFitEdge = edge;
      wrapper.style.pointerEvents = "none";
      wrapper.style.overflowX = "hidden";
      wrapper.style.overflowY = "hidden";
      wrapper.getBoundingClientRect = () =>
        new DOMRect(12, edge === "top" ? 12 : 650, 366, 140);
      const panel = document.createElement("div");
      panel.style.pointerEvents = "auto";
      panel.style.overflowX = "auto";
      panel.style.overflowY = "auto";
      panel.getBoundingClientRect = () =>
        new DOMRect(12, edge === "top" ? 12 : 300, 366, 1000);
      const content = document.createElement("button");
      content.style.pointerEvents = "auto";
      content.getBoundingClientRect = () =>
        new DOMRect(12, edge === "top" ? 500 : -300, 366, 1000);
      panel.append(content);
      wrapper.append(panel);
      root.append(wrapper);
    }
    document.body.append(root);
    try {
      expect(getBoardFitInsets(viewport)).toEqual({
        top: 152,
        right: 0,
        bottom: 194,
        left: 0,
      });
    } finally {
      root.remove();
    }
  });
});

describe("フェーズの変わり目の動きの間の fit HUD", () => {
  it("盤面を縮めて横へ動かしている間も、動き終えたときの盤面の位置で上の HUD の占有を数える", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const stage = document.createElement("div");
    stage.dataset.phaseTransitionStage = "active";
    stage.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    const layer = document.createElement("div");
    layer.dataset.phaseTransitionLayer = "active";
    Object.defineProperty(layer, "offsetWidth", { value: 1280 });
    // 動き始め：盤面は等倍のまま、右へ 1536px ずれている。
    layer.getBoundingClientRect = () => new DOMRect(1536, 0, 1280, 800);
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(1536, 0, 1280, 800);
    layer.append(viewport);
    stage.append(layer);
    const hud = document.createElement("div");
    hud.dataset.boardFitEdge = "top";
    hud.getBoundingClientRect = () => new DOMRect(12, 12, 360, 140);
    root.append(stage, hud);
    document.body.append(root);
    try {
      expect(getBoardFitInsets(viewport).top).toBe(152);
    } finally {
      root.remove();
    }
  });
});

describe("fit HUDの押せない表示", () => {
  it("押せない表示でも占有を示した要素は、付箋が下に入らないよう上の占有に数える", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1440, 900);
    root.append(viewport);
    const wrapper = document.createElement("div");
    wrapper.dataset.boardFitEdge = "top";
    wrapper.style.pointerEvents = "none";
    const banner = document.createElement("div");
    banner.dataset.boardFitOccupy = "true";
    banner.style.pointerEvents = "none";
    banner.getBoundingClientRect = () => new DOMRect(560, 96, 320, 56);
    const decoration = document.createElement("div");
    decoration.style.pointerEvents = "none";
    decoration.getBoundingClientRect = () => new DOMRect(0, 0, 100, 400);
    wrapper.append(banner, decoration);
    root.append(wrapper);
    document.body.append(root);
    try {
      expect(getBoardFitInsets(viewport).top).toBe(152);
    } finally {
      root.remove();
    }
  });
});

describe("fit HUDの右の欄", () => {
  it("右に置いた欄は、画面の右端から欄の左端までを右の占有に数える", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    root.append(viewport);
    const wrapper = document.createElement("div");
    wrapper.dataset.boardFitEdge = "right";
    wrapper.style.pointerEvents = "none";
    const dock = document.createElement("div");
    dock.style.pointerEvents = "auto";
    dock.getBoundingClientRect = () => new DOMRect(1044, 160, 224, 600);
    wrapper.append(dock);
    root.append(wrapper);
    document.body.append(root);
    try {
      expect(getBoardFitInsets(viewport)).toEqual({
        top: 0,
        right: 236,
        bottom: 0,
        left: 0,
      });
    } finally {
      root.remove();
    }
  });
});

describe("fit HUDの左の縦の道具の列", () => {
  function render(area: DOMRect) {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => area;
    root.append(viewport);
    const wrapper = document.createElement("div");
    wrapper.dataset.boardFitEdge = "bottom";
    wrapper.style.pointerEvents = "none";
    // 左下の縦の道具の列と、その下の横のズームの列。
    const column = document.createElement("fieldset");
    column.dataset.boardFitSide = "left";
    column.style.pointerEvents = "auto";
    column.getBoundingClientRect = () =>
      new DOMRect(12, area.height - 176, 54, 100);
    const zoom = document.createElement("fieldset");
    zoom.style.pointerEvents = "auto";
    zoom.getBoundingClientRect = () =>
      new DOMRect(12, area.height - 64, 226, 52);
    wrapper.append(column, zoom);
    root.append(wrapper);
    document.body.append(root);
    return { root, viewport };
  }

  it("縦の列は、高さで数えるより幅で数えるほうが狭いので、左の占有に数える", () => {
    const { root, viewport } = render(new DOMRect(0, 0, 1180, 820));
    try {
      expect(getBoardFitInsets(viewport)).toEqual({
        top: 0,
        right: 0,
        bottom: 64,
        left: 66,
      });
    } finally {
      root.remove();
    }
  });
});

describe("fit HUDの右の欄（左へ動かした浮動要素）", () => {
  it("右の欄の要素でも、画面の左半分にあるものは右の占有に数えない", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    root.append(viewport);
    const timer = document.createElement("fieldset");
    timer.dataset.boardFitEdge = "right";
    timer.dataset.boardFitMovable = "true";
    timer.style.pointerEvents = "auto";
    // タイマーを左上へ動かした状態。
    timer.getBoundingClientRect = () => new DOMRect(40, 80, 80, 80);
    root.append(timer);
    document.body.append(root);
    try {
      expect(getBoardFitInsets(viewport).right).toBe(0);
    } finally {
      root.remove();
    }
  });
  it("動かせる浮動要素を画面の中央をまたぐ位置へ動かしたときも、右の占有に数えない", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    root.append(viewport);
    const timer = document.createElement("fieldset");
    timer.dataset.boardFitEdge = "right";
    timer.dataset.boardFitMovable = "true";
    timer.style.pointerEvents = "auto";
    timer.getBoundingClientRect = () => new DOMRect(600, 20, 80, 80);
    root.append(timer);
    document.body.append(root);
    try {
      expect(getBoardFitInsets(viewport).right).toBe(0);
    } finally {
      root.remove();
    }
  });

  it("スマホ縦幅で左半分まで広がる右の欄も、右の占有に数える", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 360, 720);
    root.append(viewport);
    const dock = document.createElement("div");
    dock.dataset.boardFitEdge = "right";
    dock.style.pointerEvents = "auto";
    dock.getBoundingClientRect = () => new DOMRect(108, 160, 240, 400);
    root.append(dock);
    document.body.append(root);
    try {
      // 欄の幅は252pxだが、マップを収める幅を半分は残す。
      expect(getBoardFitInsets(viewport).right).toBe(180);
    } finally {
      root.remove();
    }
  });
});

describe("fit HUDの占有上限", () => {
  it("縦長のbottom要素があっても、付箋を置ける高さを必ず残す", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1200, 800);
    root.append(viewport);
    const tall = document.createElement("div");
    tall.dataset.boardFitEdge = "bottom";
    tall.style.pointerEvents = "auto";
    tall.getBoundingClientRect = () => new DOMRect(880, 0, 300, 800);
    root.append(tall);
    document.body.append(root);
    try {
      const insets = getBoardFitInsets(viewport);
      expect(800 - insets.top - insets.bottom).toBeGreaterThanOrEqual(200);
    } finally {
      root.remove();
    }
  });
});
