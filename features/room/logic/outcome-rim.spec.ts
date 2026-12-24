import { describe, expect, it } from "vitest";
import { BOARD_AREA_PADDING } from "./board-minimap";
import {
  besideTagsX,
  NEXT_PATH_HEIGHT,
  NEXT_PATH_OFFSET,
  nextPathClearArea,
  nextPathTags,
  outcomeImageArea,
  outcomeRimBounds,
  phoneOutcomeFitBounds,
  prdCardSpot,
} from "./outcome-rim";
import {
  PRD_CARD_DEFAULT_WIDTH,
  PRD_CARD_PLACED_HEIGHT,
} from "./prd-card-size";

describe("outcomeRimBounds", () => {
  it("成果の物の広がりを、地図の区画と同じだけ広げた範囲にする", () => {
    expect(
      outcomeRimBounds([
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 200, y: 300, width: 100, height: 50 },
      ]),
    ).toEqual({
      x: -BOARD_AREA_PADDING,
      y: -BOARD_AREA_PADDING,
      width: 300 + BOARD_AREA_PADDING * 2,
      height: 350 + BOARD_AREA_PADDING * 2,
    });
  });

  it("成果の物が無ければ台紙を敷かない", () => {
    expect(outcomeRimBounds([])).toBeNull();
  });
});

const decisions = [{ x: 0, y: 0, width: 480, height: 500 }];
const rim = { x: -40, y: -40, width: 560, height: 580 };
const boundsOf = (tags: ReturnType<typeof nextPathTags>) =>
  tags.map((tag) => tag.bounds);

describe("nextPathTags", () => {
  it("台紙のすぐ下に、持って帰る・モックアップ・PRD の順で、台紙の幅いっぱいに横 1 段で並べる", () => {
    const tags = nextPathTags(rim, decisions);
    expect(tags.map((tag) => tag.key)).toEqual(["take", "mockup", "prd"]);
    const [take, , prd] = boundsOf(tags);
    expect(take).toMatchObject({
      x: rim.x,
      y: rim.y + rim.height + NEXT_PATH_OFFSET,
      height: NEXT_PATH_HEIGHT,
    });
    expect((prd?.x ?? 0) + (prd?.width ?? 0)).toBeCloseTo(rim.x + rim.width);
    expect(prd?.y).toBe(take?.y);
  });

  it("左に次に試すことの札が並んで台紙が広がっても、決めた札の下から動かさず、大きさも変えない", () => {
    const wide = { x: -520, y: -40, width: 1040, height: 700 };
    const tags = boundsOf(nextPathTags(wide, decisions));
    expect(tags[0]).toMatchObject({
      x: rim.x,
      y: 660 + NEXT_PATH_OFFSET,
      width: boundsOf(nextPathTags(rim, decisions))[0]?.width,
    });
  });
});

describe("besideTagsX", () => {
  const tags = boundsOf(nextPathTags(rim, decisions));
  const size = { width: 280, height: 200 };
  it("頼んだカードが札の段にかかるときだけ、段の右へずらす", () => {
    const x = besideTagsX({ x: 400, y: 500 }, size, tags);
    expect(x).toBeGreaterThan(rim.x + rim.width);
    expect(besideTagsX({ x: 600, y: 500 }, size, tags)).toBe(600);
    expect(besideTagsX({ x: 400, y: 100 }, size, tags)).toBe(400);
    expect(besideTagsX({ x: 400, y: 500 }, size, [])).toBe(400);
  });
});

describe("nextPathClearArea", () => {
  const tags = boundsOf(nextPathTags(rim, decisions));
  const row = { x: -40, y: 552, width: 560, height: 72 };
  const note = { width: 200, height: 120 };
  const seen = { x: -500, y: -100, width: 1600, height: 900 };
  const hits = (a: typeof seen, b: typeof seen) =>
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height;

  it("見えている所のうち、台紙と札の段にかからない、いちばん広い側を返す", () => {
    const area = nextPathClearArea(seen, rim, tags, note, []);
    expect(area).toEqual({ x: 520, y: -100, width: 580, height: 900 });
  });

  it("広い側が埋まっていれば、空きのある側へ移す", () => {
    const filled = [{ x: 520, y: -100, width: 580, height: 900 }];
    const area = nextPathClearArea(seen, rim, tags, note, filled);
    expect(area.x + area.width).toBeLessThanOrEqual(rim.x);
  });

  it("成果で画面がいっぱいのときも、札の段にはかけない", () => {
    const tight = { x: -60, y: -60, width: 600, height: 720 };
    const area = nextPathClearArea(tight, rim, tags, note, decisions);
    expect(hits(area, row)).toBe(false);
    expect(area.height).toBeGreaterThanOrEqual(note.height);
  });

  it("成果の盤面でないとき・札から離れた所を見ているとき・入る側が無いときは、見えている所のまま", () => {
    expect(nextPathClearArea(seen, null, [], note, [])).toEqual(seen);
    const away = { ...seen, x: 3000 };
    expect(nextPathClearArea(away, rim, tags, note, [])).toEqual(away);
    const inRow = { x: 0, y: 540, width: 300, height: 100 };
    expect(nextPathClearArea(inRow, rim, tags, note, [])).toEqual(inRow);
  });
});

describe("outcomeImageArea", () => {
  const outcome = [rim, ...boundsOf(nextPathTags(rim, decisions))];
  const size = { width: 220, height: 480 };
  const tight = { x: -60, y: -60, width: 600, height: 720 };

  it("見えている所に空きがあれば、見えている所のまま", () => {
    const wide = { x: -60, y: -60, width: 1400, height: 720 };
    const pick = outcomeImageArea([size], wide, outcome, [], outcome, false);
    expect(pick).toBe(wide);
    const away = { ...tight, x: 3000 };
    expect(outcomeImageArea([size], away, outcome, [], [], false)).toBe(away);
    expect(outcomeImageArea([size], tight, [], [], [], false)).toBe(tight);
  });

  it("PC で成果がいっぱいなら成果の右に置き、2 枚目からは前の画面の右に続ける", () => {
    const first = outcomeImageArea([size], tight, outcome, [], outcome, false);
    expect(first).toMatchObject({ y: rim.y, ...size });
    expect(first.x).toBeGreaterThan(rim.x + rim.width);
    const second = outcomeImageArea(
      [size],
      tight,
      outcome,
      [first],
      [...outcome, first],
      false,
    );
    expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
    expect(second.y).toBe(first.y);
  });

  it("となりに AI の札などがあれば、よけた先に置く", () => {
    const card = { x: 600, y: 0, width: 300, height: 200 };
    const taken = [...outcome, card];
    const area = outcomeImageArea([size], tight, outcome, [], taken, false);
    expect(area.x).toBeGreaterThanOrEqual(card.x + card.width);
  });

  it("スマホ縦では道の札の下に置き、続けて貼るとさらに下へ続ける", () => {
    const first = outcomeImageArea([size], tight, outcome, [], outcome, true);
    expect(first.y).toBeGreaterThan(552 + NEXT_PATH_HEIGHT);
    const taken = [...outcome, first];
    const next = outcomeImageArea([size], tight, outcome, [first], taken, true);
    expect(next.y).toBeGreaterThan(first.y + first.height);
  });
});

describe("prdCardSpot", () => {
  const outcome = [rim, ...boundsOf(nextPathTags(rim, decisions))];
  const prdArea = { x: 1000, y: -40, width: 960, height: 660 };
  const card = (spot: { x: number; y: number } | null) => {
    if (!spot) throw new Error("置く所が無い");
    return {
      ...spot,
      width: PRD_CARD_DEFAULT_WIDTH,
      height: PRD_CARD_PLACED_HEIGHT,
    };
  };
  const covered = (
    rect: ReturnType<typeof card>,
    others: readonly ReturnType<typeof card>[],
  ) =>
    others.filter(
      (other) =>
        rect.x < other.x + other.width &&
        other.x < rect.x + rect.width &&
        rect.y < other.y + other.height &&
        other.y < rect.y + rect.height,
    );

  it("見えている所に空きがあれば、企画書の区画へ移らず見えている所に置く", () => {
    const wide = { x: -60, y: -60, width: 1400, height: 720 };
    const rect = card(prdCardSpot([wide, prdArea], outcome));
    expect(covered(rect, outcome)).toEqual([]);
    expect(rect.x + rect.width).toBeLessThanOrEqual(wide.x + wide.width);
  });

  it("見えている所が札より低く空きが無ければ、成果と道の札に重ねず企画書の区画に置く", () => {
    const low = { x: -60, y: 0, width: 1200, height: 560 };
    const rect = card(prdCardSpot([low, prdArea], outcome));
    expect(covered(rect, outcome)).toEqual([]);
    expect(rect.x).toBeGreaterThanOrEqual(prdArea.x);
    expect(rect.x + rect.width).toBeLessThanOrEqual(prdArea.x + prdArea.width);
  });

  it("札の頭は入っても、下へ伸びた先に付箋がある所には置かない", () => {
    const view = { x: 1000, y: 0, width: 1400, height: 700 };
    const note = { x: 1000, y: 720, width: 200, height: 200 };
    expect(covered(card(prdCardSpot([view], [note])), [note])).toEqual([]);
  });

  it("どの範囲も付箋でふさがっていれば、重ならない所まで右へずらす", () => {
    const low = { x: -60, y: 0, width: 1200, height: 560 };
    const taken = [
      ...outcome,
      { x: 1300, y: 100, width: 200, height: 200 },
      { x: 1900, y: 300, width: 200, height: 200 },
    ];
    expect(covered(card(prdCardSpot([low, prdArea], taken)), taken)).toEqual(
      [],
    );
  });

  it("置く範囲が無ければ null を返す", () => {
    expect(prdCardSpot([], outcome)).toBeNull();
  });
});

describe("phoneOutcomeFitBounds", () => {
  it("決めた札の台紙と、その下の道の札を全部入れる", () => {
    const fit = phoneOutcomeFitBounds(decisions, nextPathTags(rim, decisions));
    expect(fit?.width).toBeCloseTo(rim.width);
    expect(fit).toMatchObject({ x: rim.x, y: rim.y });
    expect(fit?.height).toBe(rim.height + NEXT_PATH_OFFSET + NEXT_PATH_HEIGHT);
  });

  it("道の札が無ければ台紙だけ、決めた札が無ければ null", () => {
    expect(phoneOutcomeFitBounds(decisions, [])).toEqual(rim);
    expect(phoneOutcomeFitBounds([], [])).toBeNull();
  });
});
