import { describe, expect, it } from "vitest";
import {
  applyMindMapLayout,
  followMovingNotes,
  layoutMindMap,
  MIND_MAP_GAP_X,
  MIND_MAP_GAP_Y,
} from "./mind-map-layout";

const box = (id: string, x: number, y: number, height = 100, width = 200) => ({
  id,
  x,
  y,
  width,
  height,
});
const branch = (parentId: string, childId: string) => ({ parentId, childId });
const center = (position: { y: number }, height = 100) =>
  position.y + height / 2;

describe("マインドマップの並べ方", () => {
  it("根の左へ伸ばした枝は根の左に並び、その子孫も左へ伸びる。左右それぞれの並びの真ん中に根が来る", () => {
    const positions = layoutMindMap(
      [
        box("root", 0, 0),
        box("r1", 0, 0),
        box("l1", 0, 0),
        box("l2", 0, 0),
        box("l1a", 0, 0, 100, 120),
      ],
      [
        branch("root", "r1"),
        branch("root", "l1"),
        branch("root", "l2"),
        branch("l1", "l1a"),
      ],
      { left: new Set(["l1", "l2"]) },
    );
    const get = (id: string) => positions.get(id) as { x: number; y: number };
    expect(get("r1")).toEqual({ x: 200 + MIND_MAP_GAP_X, y: 0 });
    expect(get("l1").x).toBe(-MIND_MAP_GAP_X - 200);
    expect(get("l2").x).toBe(-MIND_MAP_GAP_X - 200);
    // 左の子の子は、さらに左へ（右端が親の左端から GAP だけ離れる）。
    expect(get("l1a").x).toBe(get("l1").x - MIND_MAP_GAP_X - 120);
    // 左の 2 本の並びの真ん中が根の真ん中。
    expect((center(get("l1")) + center(get("l2"))) / 2).toBe(50);
  });

  it("根の子でない付箋に左の印があっても、親と同じ向きに伸ばす", () => {
    const positions = layoutMindMap(
      [box("root", 0, 0), box("a", 0, 0), box("a1", 0, 0)],
      [branch("root", "a"), branch("a", "a1")],
      { left: new Set(["a1"]) },
    );
    expect(positions.get("a1")?.x).toBe((200 + MIND_MAP_GAP_X) * 2);
  });

  it("子は親の右に、枝の並びの順で上から並び（保存した位置によらない）、親は子の真ん中に来る", () => {
    const positions = layoutMindMap(
      [
        box("root", 0, 0),
        box("b", 900, 500),
        box("a", 400, 900),
        box("c", -200, -300),
      ],
      [branch("root", "a"), branch("root", "b"), branch("root", "c")],
    );
    expect(positions.has("root")).toBe(false);
    const [a, b, c] = ["a", "b", "c"].map((id) => positions.get(id));
    for (const child of [a, b, c])
      expect(child?.x).toBe(0 + 200 + MIND_MAP_GAP_X);
    expect(b && a && b.y - a.y).toBe(100 + MIND_MAP_GAP_Y);
    expect(c && b && c.y - b.y).toBe(100 + MIND_MAP_GAP_Y);
    // 親（root）の真ん中が、子の並びの真ん中と同じ高さ。
    expect(b && center(b)).toBe(50);
  });

  it("孫のある子も、孫の真ん中に来て、となりの枝と重ならない", () => {
    const positions = layoutMindMap(
      [
        box("root", 0, 0),
        box("a", 0, 0),
        box("b", 0, 10),
        box("a1", 0, 0),
        box("a2", 0, 10),
        box("a3", 0, 20),
      ],
      [
        branch("root", "a"),
        branch("root", "b"),
        branch("a", "a1"),
        branch("a", "a2"),
        branch("a", "a3"),
      ],
    );
    const get = (id: string) => positions.get(id) as { x: number; y: number };
    expect(get("a1").x).toBe(get("a").x + 200 + MIND_MAP_GAP_X);
    expect(center(get("a"))).toBe((center(get("a1")) + center(get("a3"))) / 2);
    // a の枝（a1〜a3）の下端より下に b が来る。
    expect(get("b").y).toBeGreaterThanOrEqual(
      get("a3").y + 100 + MIND_MAP_GAP_Y,
    );
    // 全体は root の真ん中を挟む。
    const top = get("a1").y;
    const bottom = get("b").y + 100;
    expect((top + bottom) / 2).toBe(50);
  });

  it("高さの違う付箋も、それぞれの高さで積む", () => {
    const positions = layoutMindMap(
      [box("root", 0, 0, 60), box("a", 0, 0, 40), box("b", 0, 1, 120)],
      [branch("root", "a"), branch("root", "b")],
    );
    const a = positions.get("a") as { y: number };
    const b = positions.get("b") as { y: number };
    expect(b.y - a.y).toBe(40 + MIND_MAP_GAP_Y);
    expect((a.y + b.y + 120) / 2).toBe(30);
  });

  it("幅の違う親からは、親の右端から同じ間をあけて子を置く", () => {
    const positions = layoutMindMap(
      [box("root", 10, 0, 100, 120), box("a", 0, 0)],
      [branch("root", "a")],
    );
    expect(positions.get("a")?.x).toBe(10 + 120 + MIND_MAP_GAP_X);
  });

  it("枝のない付箋と、根の付箋は動かさない", () => {
    const positions = layoutMindMap(
      [box("root", 0, 0), box("a", 0, 0), box("free", 50, 50)],
      [branch("root", "a")],
    );
    expect([...positions.keys()]).toEqual(["a"]);
  });

  it("後ろに置く子は、元の位置にかかわらず最後に並べる", () => {
    const positions = layoutMindMap(
      [box("root", 0, 0), box("draft", 0, -999), box("a", 0, 0)],
      [branch("root", "draft"), branch("root", "a")],
      { last: "draft" },
    );
    const a = positions.get("a") as { y: number };
    const draft = positions.get("draft") as { y: number };
    expect(draft.y).toBeGreaterThan(a.y);
  });

  it("輪になった枝や、板に無い付箋への枝があっても止まる", () => {
    const positions = layoutMindMap(
      [box("a", 0, 0), box("b", 0, 0), box("root", 0, 0), box("c", 0, 0)],
      [
        branch("a", "b"),
        branch("b", "a"),
        branch("root", "c"),
        branch("root", "gone"),
      ],
    );
    expect(positions.has("c")).toBe(true);
    expect(positions.has("gone")).toBe(false);
  });

  it("並べた位置を付箋に当て、変わらない付箋はそのまま返す", () => {
    const notes = [
      { id: "root", x: 0, y: 0, content: "" },
      { id: "a", x: 1, y: 2, content: "" },
    ];
    const next = applyMindMapLayout(notes, new Map([["a", { x: 5, y: 6 }]]));
    expect(next[0]).toBe(notes[0]);
    expect(next[1]).toEqual({ id: "a", x: 5, y: 6, content: "" });
    expect(applyMindMapLayout(notes, new Map())).toBe(notes);
  });

  it("掴んでいる子は掴んだ位置に置き、その子孫も同じだけずらす（ほかの枝は並びのまま）", () => {
    const boxes = [
      box("root", 0, 0),
      box("a", 0, 0),
      box("a1", 0, 0),
      box("b", 0, 0),
    ];
    const branches = [
      branch("root", "a"),
      branch("a", "a1"),
      branch("root", "b"),
    ];
    const laid = layoutMindMap(boxes, branches);
    const get = (
      map: ReadonlyMap<string, { x: number; y: number }>,
      id: string,
    ) => map.get(id) as { x: number; y: number };
    const held = { x: get(laid, "a").x + 40, y: get(laid, "a").y + 300 };
    const followed = followMovingNotes(laid, new Map([["a", held]]), branches);
    expect(get(followed, "a")).toEqual(held);
    expect(get(followed, "a1")).toEqual({
      x: get(laid, "a1").x + 40,
      y: get(laid, "a1").y + 300,
    });
    expect(get(followed, "b")).toEqual(get(laid, "b"));
    // 掴む前の場所が分からない付箋は動かさない。
    expect(
      followMovingNotes(laid, new Map([["root", { x: 9, y: 9 }]]), branches),
    ).toBe(laid);
  });
});
