import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { RoomRecipePicker } from "./room-recipe-picker";
import { RoomStartChoiceProvider } from "./room-start-choice-provider";
import { RoomStartSample } from "./room-start-sample";

// ホームと同じく、作成の欄（フォーム）と右のできあがりの例が、選んだ流れを分け合う。
function renderHome(
  onSubmit: (recipe: unknown) => void = vi.fn(),
  disabled = false,
) {
  render(
    <RoomStartChoiceProvider>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(new FormData(event.currentTarget).get("recipe"));
        }}
      >
        <input name="name" aria-label="テーマ" defaultValue="" />
        <RoomRecipePicker name="recipe" disabled={disabled} />
        <button type="submit">作る</button>
      </form>
      <RoomStartSample />
    </RoomStartChoiceProvider>,
  );
}

const customize = () =>
  screen.getByRole("button", { name: "自分でカスタマイズ" });
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "作る" }));
const sample = () =>
  screen.getByRole("img", { name: "これからすることとできあがりの例" });

describe("ルームを作るときの流れ", () => {
  it("何も選ばずに作ると課題からアイデアまでの流れになり、時間もダイアログも出さない", () => {
    const onSubmit = vi.fn();
    renderHome(onSubmit);
    expect(customize()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "流れ" })).not.toHaveTextContent(
      /\d+分/,
    );
    submit();
    expect(onSubmit).toHaveBeenCalledWith("thorough");
  });

  it("「自分でカスタマイズ」を開くと、プリセットを時間つきで並べ、選んだもので作る", () => {
    const onSubmit = vi.fn();
    renderHome(onSubmit);
    fireEvent.click(customize());
    expect(customize()).toHaveAttribute("aria-expanded", "true");
    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("value"))).toEqual([
      "thorough",
      "ideas-only",
      "quick",
      "free-board",
    ]);
    const main = screen.getByRole("radio", { name: /課題からアイデアまで/ });
    expect(main).toBeChecked();
    expect(main).toHaveAccessibleName(expect.stringContaining("80分"));
    const votes = screen.getByRole("radio", { name: /投票だけで決める/ });
    expect(votes).toHaveAccessibleName(expect.stringContaining("30分"));
    fireEvent.click(votes);
    expect(screen.getByText("「投票だけで決める」で作ります")).toHaveAttribute(
      "aria-live",
      "polite",
    );
    submit();
    expect(onSubmit).toHaveBeenLastCalledWith("quick");
  });

  it("「戻す」で課題からアイデアまでの流れに戻す", () => {
    const onSubmit = vi.fn();
    renderHome(onSubmit);
    fireEvent.click(customize());
    fireEvent.click(screen.getByRole("radio", { name: /投票だけで決める/ }));
    fireEvent.click(screen.getByRole("button", { name: /戻す/ }));
    // 押したボタンは消えるので、キーボードの位置は入口へ戻る。
    expect(customize()).toHaveFocus();
    expect(screen.queryByText(/で作ります/)).toBeNull();
    expect(
      screen.getByRole("radio", { name: /課題からアイデアまで/ }),
    ).toBeChecked();
    expect(screen.queryByRole("button", { name: /戻す/ })).toBeNull();
    submit();
    expect(onSubmit).toHaveBeenLastCalledWith("thorough");
  });

  it("アイデアだけ出すは、アイデアのフェーズの時間を出し、選ぶとその流れで作る", () => {
    const onSubmit = vi.fn();
    renderHome(onSubmit);
    fireEvent.click(customize());
    const ideas = screen.getByRole("radio", { name: /アイデアだけ出す/ });
    expect(ideas).toHaveAccessibleName(expect.stringContaining("31分"));
    fireEvent.click(ideas);
    submit();
    expect(onSubmit).toHaveBeenLastCalledWith("ideas-only");
  });

  it("フリーボードを選ぶと、流れを決めずに作る", () => {
    const onSubmit = vi.fn();
    renderHome(onSubmit);
    fireEvent.click(customize());
    fireEvent.click(screen.getByRole("radio", { name: /フリーボード/ }));
    submit();
    expect(onSubmit).toHaveBeenLastCalledWith("free-board");
  });

  it("できあがりの例は、選んだプリセットでやることに合わせて変わる", () => {
    renderHome();
    expect(within(sample()).getByText("決まった課題")).toBeInTheDocument();
    expect(sample()).toHaveTextContent(
      "みんなで書いて、整理して、投票して決める",
    );
    expect(sample()).toHaveTextContent(
      "みんなで書いて、2軸で比べて、投票して決める",
    );
    fireEvent.click(customize());
    fireEvent.click(screen.getByRole("radio", { name: /投票だけで決める/ }));
    expect(sample()).not.toHaveTextContent("整理して");
    expect(sample()).not.toHaveTextContent("2軸で比べて");
    fireEvent.click(screen.getByRole("radio", { name: /アイデアだけ出す/ }));
    expect(within(sample()).queryByText("決まった課題")).toBeNull();
    expect(within(sample()).queryByText("決まった問い")).toBeNull();
    expect(within(sample()).getByText("選ばれたアイデア")).toBeInTheDocument();
    // テーマは問いの形ではなく、入力欄の例と同じ「〜には」の形で見せる。
    expect(
      within(sample()).getByText("準備を前倒しするには"),
    ).toBeInTheDocument();
    expect(sample()).not.toHaveTextContent("どうすれば");
    fireEvent.click(screen.getByRole("radio", { name: /フリーボード/ }));
    expect(within(sample()).queryByText("決まった課題")).toBeNull();
    expect(sample()).toHaveTextContent("流れを決めず");
  });

  it("「自分でカスタム」は、選んでいるプリセットと書きかけのテーマを持って、同じタブで組み立てる画面へ移る", () => {
    renderHome();
    fireEvent.change(screen.getByRole("textbox", { name: "テーマ" }), {
      target: { value: "文化祭の出し物を決める" },
    });
    fireEvent.click(customize());
    fireEvent.click(screen.getByRole("radio", { name: /投票だけで決める/ }));
    fireEvent.click(screen.getByRole("button", { name: /^自分でカスタム/ }));
    expect(push).toHaveBeenCalledWith(
      `/home/flow?base=quick&name=${encodeURIComponent("文化祭の出し物を決める")}`,
    );
  });

  it("作成中は流れを変えられない", () => {
    renderHome(vi.fn(), true);
    expect(customize()).toBeDisabled();
  });
});
