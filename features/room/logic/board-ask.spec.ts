import { describe, expect, it } from "vitest";
import {
  GRAPH_CONTEXT_ITEMS_MAX,
  GRAPH_CONTEXT_TEXT_MAX,
  GRAPH_PARENTS_MAX,
} from "@/contracts/outcome-graph";
import {
  askAnchors,
  askBubbleAnchor,
  askContext,
  askPanelAnchor,
  askParents,
  boardPickKind,
  placeAskCard,
  sidePanelLeft,
  visibleAskChips,
} from "./board-ask";
import { GRAPH_CARD_HEIGHT, GRAPH_CARD_WIDTH } from "./outcome-graph-layout";

describe("選んだ物から頼む", () => {
  it("選んだ物の鍵から種類を読み、知らない鍵は null にする", () => {
    expect(boardPickKind("note:a")).toEqual({ kind: "note", id: "a" });
    expect(boardPickKind("image:b")).toEqual({ kind: "image", id: "b" });
    expect(boardPickKind("graph:c")).toEqual({ kind: "graph", id: "c" });
    expect(boardPickKind("prd")).toEqual({ kind: "prd", id: "prd" });
    expect(boardPickKind("outcome:map")).toEqual({
      kind: "outcomeMap",
      id: "outcome:map",
    });
    expect(boardPickKind("outcome:nextSteps")).toEqual({
      kind: "nextSteps",
      id: "outcome:nextSteps",
    });
    expect(boardPickKind("other:x")).toBeNull();
  });

  it("札は決めた数まで並べ、残りは数でまとめる", () => {
    const chips = ["a", "b", "c", "d", "e", "f", "g"];
    expect(visibleAskChips(chips, 4)).toEqual({
      shown: ["a", "b", "c", "d"],
      rest: 3,
    });
    // 1 つだけ余るなら、まとめずに出す。
    expect(visibleAskChips(chips.slice(0, 5), 4)).toEqual({
      shown: ["a", "b", "c", "d", "e"],
      rest: 0,
    });
    expect(visibleAskChips([], 4)).toEqual({ shown: [], rest: 0 });
  });

  it("AI のカードは親の上限までを親にし、入りきらないカードと何も無いときは根から続ける", () => {
    const ids = ["1", "2", "3", "4", "5", "6"];
    expect(askParents(ids)).toEqual({
      parents: ids.slice(0, GRAPH_PARENTS_MAX),
      extra: ids.slice(GRAPH_PARENTS_MAX),
    });
    expect(askParents([])).toEqual({ parents: ["outcome"], extra: [] });
  });

  it("線を出す元には、選んだ物のうち盤面に残る物の鍵だけを、数の上限まで使う", () => {
    expect(
      askAnchors([
        "note:a",
        "graph:g1",
        "image:i-1",
        "prd",
        "outcome:map",
        "decision:2",
        "note:bad id",
      ]),
    ).toEqual(["note:a", "image:i-1", "prd", "outcome:map", "decision:2"]);
    const many = Array.from(
      { length: GRAPH_CONTEXT_ITEMS_MAX + 3 },
      (_, i) => `note:n${i}`,
    );
    expect(askAnchors(many)).toHaveLength(GRAPH_CONTEXT_ITEMS_MAX);
  });

  it("添える文は合計の上限に収まるよう後ろの物から切り、数の上限を超えた物は入れない", () => {
    const many = Array.from(
      { length: GRAPH_CONTEXT_ITEMS_MAX + 3 },
      (_, index) => ({ kind: "note" as const, text: `付箋${index}` }),
    );
    expect(askContext(many)).toHaveLength(GRAPH_CONTEXT_ITEMS_MAX);
    const long = askContext([
      { kind: "note", text: "あ".repeat(GRAPH_CONTEXT_TEXT_MAX - 10) },
      { kind: "nextSteps", text: "い".repeat(100) },
      { kind: "prd", text: "" },
    ]);
    expect(long.reduce((sum, item) => sum + item.text.length, 0)).toBe(
      GRAPH_CONTEXT_TEXT_MAX,
    );
    expect(long.map((item) => item.kind)).toEqual(["note", "nextSteps", "prd"]);
    expect(long[1]?.text.endsWith("…")).toBe(true);
    expect(askContext([])).toEqual([]);
  });

  it("頼んだカードは選んだ物の右に置き、ほかの物と重なれば下へずらす", () => {
    const sources = [
      { x: 0, y: 100, width: 200, height: 160 },
      { x: 300, y: 0, width: 280, height: 200 },
    ];
    expect(placeAskCard(sources, [])).toEqual({ x: 660, y: 0 });
    const blocked = placeAskCard(sources, [
      { x: 700, y: 50, width: GRAPH_CARD_WIDTH, height: GRAPH_CARD_HEIGHT },
    ]);
    expect(blocked.x).toBe(660);
    expect(blocked.y).toBeGreaterThanOrEqual(50 + GRAPH_CARD_HEIGHT);
  });

  it("頼む吹き出しは、頼んだカードを置く所（選んだ物の右、上をそろえる）に出す", () => {
    const camera = { x: 10, y: 20, zoom: 0.5 };
    const boxes = [
      { x: 100, y: 200, width: 280, height: 300 },
      { x: 120, y: 600, width: 200, height: 100 },
    ];
    const card = placeAskCard(boxes, []);
    expect(
      askBubbleAnchor(boxes, camera, {
        panelWidth: 320,
        panelHeight: 200,
        viewportHeight: 900,
      }),
    ).toEqual({
      left: camera.x + card.x * camera.zoom,
      top: camera.y + card.y * camera.zoom,
      placement: "right",
    });
  });

  it("選んだ物が無い（空いた区画の点から頼む）ときは、点の所に吹き出しを出す", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const point = [{ x: 300, y: 100, width: 320, height: 0 }];
    const options = { panelWidth: 320, panelHeight: 200, viewportHeight: 900 };
    expect(askBubbleAnchor(point, camera, options)).toEqual(
      askPanelAnchor(point, camera, options),
    );
  });

  it("右に入らない頼む吹き出しは、今までの欄の置き方（下・上）に戻す", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const boxes = [{ x: 100, y: 200, width: 280, height: 300 }];
    const options = { panelWidth: 320, panelHeight: 200, viewportHeight: 900 };
    expect(
      askBubbleAnchor(boxes, camera, { ...options, maxRight: 600 }),
    ).toEqual(askPanelAnchor(boxes, camera, { ...options, maxRight: 600 }));
    // 右の地図にかかるときも戻す。
    expect(
      askBubbleAnchor(boxes, camera, {
        ...options,
        avoid: [{ left: 500, right: 800, top: 100 }],
      }).placement,
    ).not.toBe("right");
  });

  describe("吹き出しから置いたカードがあるとき", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const boxes = [{ x: 100, y: 200, width: 280, height: 200 }];
    const spot = placeAskCard(boxes, []);
    const first = { ...spot, width: GRAPH_CARD_WIDTH, height: 60 };
    const second = { ...first, y: first.y + GRAPH_CARD_HEIGHT + 40 };
    const panel = { panelWidth: 320, panelHeight: 200 };
    const options = { ...panel, viewportHeight: 900, maxRight: 1280 };
    const covers = (
      anchor: { left: number; top: number; placement: string },
      card: typeof first,
    ) => {
      const top =
        anchor.placement === "above"
          ? anchor.top - panel.panelHeight
          : anchor.top;
      return (
        anchor.left < card.x + card.width &&
        card.x < anchor.left + panel.panelWidth &&
        top < card.y + card.height &&
        card.y < top + panel.panelHeight
      );
    };

    it("置いたカードのすぐ下へよける", () => {
      expect(
        askBubbleAnchor(boxes, camera, { ...options, placed: [first] }),
      ).toEqual({
        left: first.x,
        top: first.y + first.height + 8,
        placement: "right",
      });
    });

    it("2 枚続けて置いて間に入らなければ、どちらにもかからない所へよける", () => {
      const anchor = askBubbleAnchor(boxes, camera, {
        ...options,
        viewportHeight: 700,
        placed: [first, second],
      });
      expect(anchor.placement).toBe("right");
      expect(anchor.left).toBe(first.x + first.width + 8);
      expect(covers(anchor, first)).toBe(false);
      expect(covers(anchor, second)).toBe(false);
    });

    it("よけた先が右下の地図にかかるなら、地図の上に収める", () => {
      const anchor = askBubbleAnchor(boxes, camera, {
        ...options,
        viewportHeight: 700,
        placed: [first, second],
        avoid: [{ left: 1000, right: 1280, top: 380 }],
      });
      expect(anchor.top + panel.panelHeight).toBeLessThanOrEqual(380);
      expect(covers(anchor, first)).toBe(false);
    });

    it("右に入らず選んだ物の下に出すときも、置いたカードにかからない", () => {
      const below = {
        x: 120,
        y: 420,
        width: GRAPH_CARD_WIDTH,
        height: 60,
      };
      const anchor = askBubbleAnchor(boxes, camera, {
        ...options,
        maxRight: 600,
        placed: [below],
      });
      expect(covers(anchor, below)).toBe(false);
    });

    it("置いたカードを離れた所へ動かしたら、選んだ物の右に出す", () => {
      expect(
        askBubbleAnchor(boxes, camera, {
          ...options,
          placed: [{ ...first, x: 5000 }],
        }),
      ).toEqual(askBubbleAnchor(boxes, camera, options));
    });
  });

  it("頼む欄は選んだ物の下に出し、下に入らず上に入るなら上に出す。付箋の操作の列の分を空ける", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const boxes = [{ x: 100, y: 200, width: 280, height: 300 }];
    expect(
      askPanelAnchor(boxes, camera, { panelHeight: 200, viewportHeight: 900 }),
    ).toEqual({ left: 100, top: 508, placement: "below" });
    // 下に付箋の操作の列があれば、その下に出す。
    expect(
      askPanelAnchor(boxes, camera, {
        panelHeight: 200,
        viewportHeight: 900,
        reserveBelow: 48,
      }),
    ).toEqual({ left: 100, top: 564, placement: "below" });
    // 下に入らなければ上に出す。
    const low = [{ x: 100, y: 450, width: 280, height: 300 }];
    expect(
      askPanelAnchor(low, camera, { panelHeight: 400, viewportHeight: 800 }),
    ).toEqual({ left: 100, top: 442, placement: "above" });
    // 上に付箋の操作の列があれば、その上に出す。
    expect(
      askPanelAnchor(low, camera, {
        panelHeight: 300,
        viewportHeight: 800,
        reserveAbove: 48,
      }),
    ).toEqual({ left: 100, top: 386, placement: "above" });
    // 上にも入らなければ、画面の下の端に収める（選んだ物に少しかかっても、欄は隠さない）。
    expect(
      askPanelAnchor([{ x: 100, y: 50, width: 280, height: 600 }], camera, {
        panelHeight: 400,
        viewportHeight: 800,
      }),
    ).toEqual({ left: 100, top: 392, placement: "below" });
    // 上に出すと見出しの帯に隠れるなら、上には出さず、帯の下に収める。
    expect(
      askPanelAnchor(low, camera, {
        panelHeight: 400,
        viewportHeight: 800,
        minTop: 80,
      }),
    ).toEqual({ left: 100, top: 392, placement: "below" });
    expect(
      askPanelAnchor([{ x: 100, y: 50, width: 280, height: 700 }], camera, {
        panelHeight: 600,
        viewportHeight: 650,
        minTop: 80,
      }),
    ).toEqual({ left: 100, top: 80, placement: "below" });
    // 画面の左の外にある物でも、欄は左の端から出す。
    expect(
      askPanelAnchor([{ x: -500, y: 0, width: 100, height: 100 }], camera, {
        panelHeight: 100,
        viewportHeight: 800,
      }).left,
    ).toBe(8);
  });

  it("頼む欄は、右下の地図と横に重なるなら地図の上に収め、右の欄の下へは潜らせない", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const map = { left: 700, top: 640, right: 1000, bottom: 900 };
    const boxes = [{ x: 650, y: 300, width: 280, height: 300 }];
    // 欄が地図と横に重なる：下に出すと地図にかかるので、地図の上に収まる所（上）へ出す。
    expect(
      askPanelAnchor(boxes, camera, {
        panelHeight: 200,
        panelWidth: 500,
        viewportHeight: 900,
        avoid: [map],
      }),
    ).toEqual({ left: 650, top: 292, placement: "above" });
    // 地図と横に重ならない所なら、地図は気にしない。
    expect(
      askPanelAnchor([{ x: 100, y: 200, width: 280, height: 300 }], camera, {
        panelHeight: 200,
        panelWidth: 500,
        viewportHeight: 900,
        avoid: [map],
      }),
    ).toEqual({ left: 100, top: 508, placement: "below" });
    // 地図の上にも選んだ物の上にも入らなければ、地図の左へずらして選んだ物の下に出す。
    expect(
      askPanelAnchor([{ x: 750, y: 100, width: 100, height: 300 }], camera, {
        panelHeight: 300,
        panelWidth: 500,
        viewportHeight: 900,
        avoid: [map],
      }),
    ).toEqual({ left: 192, top: 408, placement: "below" });
    // 上にも下にも入らない縦長の物は、隠さずに横（まず左）に並べる。
    expect(
      askPanelAnchor([{ x: 900, y: 300, width: 160, height: 360 }], camera, {
        panelHeight: 300,
        panelWidth: 500,
        viewportHeight: 870,
        minTop: 80,
        maxRight: 1280,
        avoid: [{ left: 1040, top: 730, right: 1270 }],
      }),
    ).toEqual({ left: 392, top: 300, placement: "below" });
    // 右に欄があれば、その手前で止まるよう左へずらす。左の道具の列より左へは出さない。
    expect(
      askPanelAnchor(boxes, camera, {
        panelHeight: 100,
        panelWidth: 500,
        viewportHeight: 900,
        maxRight: 900,
      }).left,
    ).toBe(400);
    expect(
      askPanelAnchor([{ x: 0, y: 200, width: 100, height: 100 }], camera, {
        panelHeight: 100,
        panelWidth: 500,
        viewportHeight: 900,
        minLeft: 72,
      }).left,
    ).toBe(72);
  });

  it("上に出すときも、地図にかかるなら上には出さない", () => {
    const anchor = askPanelAnchor(
      [{ x: 750, y: 700, width: 100, height: 100 }],
      { x: 0, y: 0, zoom: 1 },
      {
        panelHeight: 200,
        panelWidth: 300,
        viewportHeight: 900,
        avoid: [{ left: 700, top: 640, right: 1000 }],
      },
    );
    const bottom = anchor.placement === "above" ? anchor.top : anchor.top + 200;
    const overlapsMap =
      anchor.left < 1000 && anchor.left + 300 > 700 && bottom > 640;
    expect(overlapsMap).toBe(false);
  });

  it("右の欄の左端は、高さの無い外の箱でなく、中で場所を取っている欄から測る", () => {
    const outer = document.createElement("div");
    const panel = document.createElement("aside");
    outer.append(panel);
    const rect = (left: number, width: number, height: number) =>
      ({
        left,
        width,
        height,
        right: left + width,
        top: 0,
        bottom: height,
      }) as DOMRect;
    outer.getBoundingClientRect = () => rect(0, 1280, 0);
    panel.getBoundingClientRect = () => rect(880, 400, 860);
    expect(sidePanelLeft(outer)).toBe(880);
    panel.getBoundingClientRect = () => rect(0, 0, 0);
    expect(sidePanelLeft(outer)).toBeNull();
  });
});
