import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardBranch } from "@/contracts/board-branch";
import { useBranchDrafts } from "./use-branch-drafts";

type Note = { id: string; x: number; y: number; content: string; fontSize: 16 };
const root: Note = { id: "root", x: 0, y: 0, content: "文化祭", fontSize: 16 };

function setup(initial: Note[] = [root], branches: BoardBranch[] = []) {
  const settles: ((childId: string | null) => string[] | undefined)[] = [];
  const grow = vi.fn(
    (
      _parentId: string,
      _content: string,
      onSettled?: (id: string | null) => string[] | undefined,
      _side?: "left" | "right",
    ) => {
      if (onSettled) settles.push(onSettled);
      return true;
    },
  );
  const select = vi.fn();
  const reveal = vi.fn();
  const hook = renderHook(
    ({
      notes,
      branches: current = branches,
      left,
    }: {
      notes: Note[];
      branches?: BoardBranch[];
      left?: ReadonlySet<string>;
    }) =>
      useBranchDrafts({
        notes,
        branches: current,
        left,
        grow,
        select,
        reveal,
      }),
    {
      initialProps: { notes: initial } as {
        notes: Note[];
        branches?: BoardBranch[];
        left?: ReadonlySet<string>;
      },
    },
  );
  return { hook, grow, select, reveal, settles };
}
const yatai: Note = {
  id: "yatai",
  x: 300,
  y: 0,
  content: "屋台",
  fontSize: 16,
};

describe("useBranchDrafts", () => {
  describe("根の左へ伸ばす", () => {
    it("根の左の＋で開いた書きかけは左に出し、確定すると左へ伸ばすと送り、届くまでも左に並べる", () => {
      const { hook, grow, settles } = setup();
      act(() => hook.result.current.open("child", "root", { side: "left" }));
      expect(hook.result.current.draft).toMatchObject({ side: "left" });
      expect(hook.result.current.draft?.x).toBeLessThan(root.x);
      expect(hook.result.current.left()).toEqual(["branch-draft"]);
      act(() => hook.result.current.confirm("飾りつけ", null));
      expect(grow).toHaveBeenCalledWith(
        "root",
        "飾りつけ",
        expect.any(Function),
        "left",
      );
      const [pending] = hook.result.current.pending();
      expect(hook.result.current.left()).toEqual([pending.id]);
      act(() => settles[0]?.("deco"));
      hook.rerender({
        notes: [root, { ...yatai, id: "deco", content: "飾りつけ" }],
      });
      // 付箋だけ届いて枝がまだの間も、左に並べる。
      expect(hook.result.current.left()).toEqual(["deco"]);
    });

    it("左の枝の Enter（兄弟）は左のまま、Tab（子）は向きを持たない", () => {
      const { hook } = setup();
      act(() => hook.result.current.open("child", "root", { side: "left" }));
      act(() => hook.result.current.confirm("飾りつけ", "sibling"));
      expect(hook.result.current.draft).toMatchObject({ side: "left" });
      act(() => hook.result.current.confirm("看板", "child"));
      expect(hook.result.current.draft?.side).toBeUndefined();
    });

    it("板にある左の枝から Enter で兄弟を足すと、左に出す", () => {
      const { hook } = setup(
        [root, { ...yatai, x: -300 }],
        [{ parentId: "root", childId: "yatai" }],
      );
      hook.rerender({
        notes: [root, { ...yatai, x: -300 }],
        branches: [{ parentId: "root", childId: "yatai" }],
        left: new Set(["yatai"]),
      });
      act(() => hook.result.current.open("sibling", "yatai"));
      expect(hook.result.current.draft).toMatchObject({
        parentRef: "root",
        side: "left",
      });
    });
  });

  it("子の書きかけを親の右に出し、選択を外して見える所へ寄せる", () => {
    const { hook, select, reveal } = setup();
    act(() => hook.result.current.open("child", "root"));
    expect(hook.result.current.draft).toMatchObject({ x: expect.any(Number) });
    expect(hook.result.current.draft?.x).toBeGreaterThan(root.x);
    expect(select).toHaveBeenCalledWith(null);
    expect(reveal).toHaveBeenCalled();
  });

  it("確定したら親へ送り、Enter の続き（兄弟）はすぐ次の書きかけを出す", () => {
    const { hook, grow } = setup();
    act(() => hook.result.current.open("child", "root"));
    const first = hook.result.current.draft;
    act(() => hook.result.current.confirm("焼きそば", "sibling"));
    expect(grow).toHaveBeenCalledWith("root", "焼きそば", expect.any(Function));
    // 返事を待たずに次を書ける。前の書きかけとは重ならない。
    const next = hook.result.current.draft;
    expect(next).not.toBeNull();
    expect(next?.y).toBeGreaterThan(first?.y ?? 0);
  });

  it("Tab の続き（子）は、親が届いてから送る", () => {
    const { hook, grow, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    act(() => hook.result.current.confirm("焼きそば", null));
    // 親「屋台」はまだ届いていないので、子はまだ送らない。
    expect(grow).toHaveBeenCalledTimes(1);
    act(() => settles[0]?.("yatai"));
    expect(grow).toHaveBeenLastCalledWith(
      "yatai",
      "焼きそば",
      expect.any(Function),
    );
  });

  it("書きかけの親が届いたら、書きかけの親を届いた付箋に直す", () => {
    const { hook, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    expect(hook.result.current.draft?.parentRef).not.toBe("yatai");
    act(() => settles[0]?.("yatai"));
    expect(hook.result.current.draft?.parentRef).toBe("yatai");
  });

  it("Tab で下りた先の Enter は、親が先に届いていても、その付箋の兄弟を足す", () => {
    const { hook, grow, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    // 「屋台」が届いた（板と枝はまだ描き直していない）。
    act(() => settles[0]?.("yatai"));
    act(() => hook.result.current.confirm("焼きそば", "sibling"));
    act(() => hook.result.current.confirm("たこ焼き", null));
    expect(grow).toHaveBeenNthCalledWith(
      2,
      "yatai",
      "焼きそば",
      expect.any(Function),
    );
    expect(grow).toHaveBeenNthCalledWith(
      3,
      "yatai",
      "たこ焼き",
      expect.any(Function),
    );
  });

  it("届いた付箋から兄弟を足すとき、枝がまだ描き直されていなくても親を覚えている", () => {
    const { hook, grow, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", null));
    act(() => settles[0]?.("yatai"));
    hook.rerender({
      notes: [
        root,
        { id: "yatai", x: 300, y: 0, content: "屋台", fontSize: 16 },
      ],
    });
    act(() => hook.result.current.open("sibling", "yatai"));
    act(() => hook.result.current.confirm("展示", null));
    expect(grow).toHaveBeenLastCalledWith("root", "展示", expect.any(Function));
  });

  it("続けずに確定したら、届いた付箋を板に描いてから選ぶ", () => {
    const { hook, select, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("焼きそば", null));
    expect(hook.result.current.draft).toBeNull();
    act(() => settles[0]?.("yakisoba"));
    // 届いた知らせは板に描く前に来る。描く前の付箋は選べない。
    expect(select).not.toHaveBeenCalledWith("yakisoba");
    hook.rerender({
      notes: [
        root,
        { id: "yakisoba", x: 300, y: 0, content: "焼きそば", fontSize: 16 },
      ],
    });
    expect(select).toHaveBeenLastCalledWith("yakisoba");
  });

  it("書きかけを捨てたら、最後に足した付箋（無ければ始めた付箋）を選び直す", () => {
    const cancelled = setup();
    act(() => cancelled.hook.result.current.open("child", "root"));
    act(() => cancelled.hook.result.current.cancel());
    expect(cancelled.hook.result.current.draft).toBeNull();
    expect(cancelled.select).toHaveBeenLastCalledWith("root");

    const { hook, select, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("焼きそば", "sibling"));
    act(() => hook.result.current.cancel());
    act(() => settles[0]?.("yakisoba"));
    hook.rerender({
      notes: [
        root,
        { id: "yakisoba", x: 300, y: 0, content: "焼きそば", fontSize: 16 },
      ],
    });
    expect(select).toHaveBeenLastCalledWith("yakisoba");
  });

  it("断られた付箋の子は送らず、始めた付箋を選び直す", () => {
    const { hook, grow, select, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    act(() => hook.result.current.confirm("焼きそば", null));
    act(() => settles[0]?.(null));
    expect(grow).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenLastCalledWith("root");
  });

  it("書いている途中に親が断られても、同じ書きかけを断られた付箋の親へ付け替えて残す", () => {
    const { hook, grow, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    const first = hook.result.current.draft;
    act(() => hook.result.current.confirm("屋台", "child"));
    act(() => hook.result.current.confirm("焼きそば", "child"));
    const writing = hook.result.current.draft;
    let dropped: string[] | undefined;
    act(() => {
      dropped = settles[0]?.(null);
    });
    expect(dropped).toEqual(["焼きそば"]);
    expect(hook.result.current.draft).toEqual({
      id: writing?.id,
      parentRef: "root",
      x: first?.x,
      y: first?.y,
    });
    act(() => hook.result.current.confirm("ソース", null));
    expect(grow).toHaveBeenLastCalledWith(
      "root",
      "ソース",
      expect.any(Function),
    );
  });

  it("親が届いたのに続きを送れなかったら、待っていた子・孫の文を返す", () => {
    const { hook, grow, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    act(() => hook.result.current.confirm("焼きそば", "child"));
    act(() => hook.result.current.confirm("ソース", null));
    grow.mockReturnValueOnce(false);
    let dropped: string[] | undefined;
    act(() => {
      dropped = settles[0]?.("yatai");
    });
    expect(dropped).toEqual(["焼きそば", "ソース"]);
  });

  it("板に無い付箋からは書きかけを出さない", () => {
    const { hook } = setup();
    act(() => hook.result.current.open("child", "missing"));
    expect(hook.result.current.draft).toBeNull();
  });

  it("書きかけの親が届いても、同じ書きかけのまま（書いている字を消さない）", () => {
    const { hook, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    const opened = hook.result.current.draft?.id;
    expect(opened).toEqual(expect.any(Number));
    act(() => settles[0]?.("yatai"));
    expect(hook.result.current.draft?.id).toBe(opened);
  });

  it("届いた付箋の枝が外れたら、前の親の兄弟にしない", () => {
    const { hook, grow, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", null));
    act(() => settles[0]?.("yatai"));
    hook.rerender({
      notes: [root, yatai],
      branches: [{ parentId: "root", childId: "yatai" }],
    });
    // 枝が外れた（屋台は親の無い付箋）。
    hook.rerender({ notes: [root, yatai], branches: [] });
    act(() => hook.result.current.open("sibling", "yatai"));
    act(() => hook.result.current.confirm("焼きそば", null));
    expect(grow).toHaveBeenLastCalledWith(
      "yatai",
      "焼きそば",
      expect.any(Function),
    );
  });

  it("外を押して閉じたときは、届いた付箋も元の付箋も選び直さない", () => {
    const { hook, select, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", null, { stay: true }));
    act(() => settles[0]?.("yatai"));
    hook.rerender({ notes: [root, yatai] });
    expect(select).not.toHaveBeenCalledWith("yatai");
    act(() => hook.result.current.open("child", "root"));
    select.mockClear();
    act(() => hook.result.current.cancel({ stay: true }));
    expect(select).not.toHaveBeenCalled();
    expect(hook.result.current.draft).toBeNull();
  });

  it("送れなかったら書きかけを残し、確定しなかったと返す", () => {
    const { hook, grow } = setup();
    grow.mockReturnValueOnce(false);
    act(() => hook.result.current.open("child", "root"));
    const opened = hook.result.current.draft;
    let sent = true;
    act(() => {
      sent = hook.result.current.confirm("屋台", "sibling");
    });
    expect(sent).toBe(false);
    expect(hook.result.current.draft).toEqual(opened);
  });

  it("親が断られたら、待っていた子・孫の文を返す（知らせに使う）", () => {
    const { hook, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    act(() => hook.result.current.confirm("焼きそば", "child"));
    act(() => hook.result.current.confirm("ソース", null));
    let dropped: string[] | undefined;
    act(() => {
      dropped = settles[0]?.(null);
    });
    expect(dropped).toEqual(["焼きそば", "ソース"]);
  });

  it("見せる所へ寄せないと頼まれたら、カメラを動かさない", () => {
    const { hook, reveal } = setup();
    act(() => hook.result.current.open("child", "root", { reveal: false }));
    expect(hook.result.current.draft).not.toBeNull();
    expect(reveal).not.toHaveBeenCalled();
  });

  it("送ってまだ板に届いていない付箋を、文と親つきで返す。届いて描かれたら返さず、後で消えても戻さない", () => {
    const { hook, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "sibling"));
    expect(hook.result.current.pending()).toEqual([
      expect.objectContaining({ content: "屋台", parentRef: "root" }),
    ]);
    act(() => settles[0]?.("yatai"));
    expect(hook.result.current.pending()).toEqual([
      expect.objectContaining({ id: "yatai", parentRef: "root" }),
    ]);
    hook.rerender({ notes: [root, yatai] });
    expect(hook.result.current.pending()).toEqual([]);
    hook.rerender({ notes: [root] });
    expect(hook.result.current.pending()).toEqual([]);
  });

  it("届く前の付箋の親が先に届いたら、親を届いた付箋の id で返す", () => {
    const { hook, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "child"));
    act(() => hook.result.current.confirm("焼きそば", "sibling"));
    act(() => settles[0]?.("yatai"));
    expect(hook.result.current.pending()).toContainEqual(
      expect.objectContaining({ content: "焼きそば", parentRef: "yatai" }),
    );
  });

  it("断られた付箋は返さない", () => {
    const { hook, settles } = setup();
    act(() => hook.result.current.open("child", "root"));
    act(() => hook.result.current.confirm("屋台", "sibling"));
    act(() => settles[0]?.(null));
    expect(hook.result.current.pending()).toEqual([]);
  });
});
