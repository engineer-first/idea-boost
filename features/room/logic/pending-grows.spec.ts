import { describe, expect, it } from "vitest";
import { savedGrowNoteIds } from "./pending-grows";

const note = (id: string, content: string, authorId = "me") => ({
  id,
  content,
  authorId,
});

describe("savedGrowNoteIds", () => {
  it("待っていた文が自分の付箋になっていれば id を、なっていなければ null を、待っていた順に返す", () => {
    expect(
      savedGrowNoteIds(
        [{ content: "屋台" }, { content: "焼きそば" }],
        [note("root", "文化祭"), note("yakisoba", "焼きそば")],
        "me",
        new Set(["root"]),
      ),
    ).toEqual([null, "yakisoba"]);
  });

  it("ほかの人の付箋と、切れる前に届いていた付箋は、同じ文でも数えない", () => {
    expect(
      savedGrowNoteIds(
        [{ content: "屋台" }],
        [note("theirs", "屋台", "other"), note("before", "屋台")],
        "me",
        new Set(["before"]),
      ),
    ).toEqual([null]);
  });

  it("同じ文を 2 枚送って 1 枚だけ保存されていたら、1 枚だけを当てる", () => {
    expect(
      savedGrowNoteIds(
        [{ content: "屋台" }, { content: "屋台" }],
        [note("yatai", "屋台")],
        "me",
        new Set(),
      ),
    ).toEqual(["yatai", null]);
  });
});
