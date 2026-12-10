import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FreePresentationState } from "@/contracts/free-presentation";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { FreePresentationStatus } from "./free-presentation-status";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";
const NAMES = ["はな", "たろう", "じろう", "さぶ"];
const members: ProtocolMember[] = [A, B, C, D].map((userId, i) => ({
  userId,
  name: NAMES[i],
  color: "blue",
}));
const presentation: FreePresentationState = {
  id: "55555555-5555-4555-8555-555555555555",
  revision: "66666666-6666-4666-8666-666666666666",
  status: "active",
  order: [A, B, C, D].map((userId, i) => ({ userId, name: NAMES[i] })),
  currentIndex: 1,
  results: ["done"],
};

function setup(
  props: Partial<Parameters<typeof FreePresentationStatus>[0]> = {},
) {
  const handlers = { onAdvance: vi.fn(), onMove: vi.fn(), onStop: vi.fn() };
  render(
    <TooltipProvider>
      <FreePresentationStatus
        presentation={presentation}
        currentUserId={A}
        members={members}
        connectedUserIds={[A, B, C, D]}
        {...handlers}
        {...props}
      />
    </TooltipProvider>,
  );
  return handlers;
}

function openOrder() {
  fireEvent.click(screen.getByTestId("free-presentation-trigger"));
  return screen.getByRole("dialog", { name: "発表の順番" });
}

describe("フリーボードの発表の欄", () => {
  it("誰の発表中で何人目かが、閉じたままでも分かる", () => {
    setup();
    const trigger = screen.getByTestId("free-presentation-trigger");
    expect(trigger).toHaveAccessibleName(
      "発表の順番を開く。2人目、4人中：たろう",
    );
    expect(trigger).toHaveTextContent("発表 2/4");
    expect(trigger).toHaveTextContent("たろう");
  });

  it("発表者には隣に「次の人へ」が出て、押すと自分の番を終える", () => {
    const handlers = setup({ currentUserId: B });
    fireEvent.click(screen.getByRole("button", { name: "次の人へ" }));
    expect(handlers.onAdvance).toHaveBeenCalledWith("done");
  });

  it("最後の人は「発表を終える」", () => {
    setup({
      currentUserId: D,
      presentation: {
        ...presentation,
        currentIndex: 3,
        results: ["done", "done", "passed"],
      },
    });
    expect(
      screen.getByRole("button", { name: "発表を終える" }),
    ).toBeInTheDocument();
  });

  it("聞く人には「次の人へ」を出さず、欄の中のパスはつながっている人なら確かめてから送る", () => {
    const handlers = setup();
    expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
    const dialog = openOrder();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "たろうをパスする" }),
    );
    expect(handlers.onAdvance).not.toHaveBeenCalled();
    const confirm = screen.getByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "パスする" }));
    expect(handlers.onAdvance).toHaveBeenCalledWith("passed");
  });

  it("発表者が離れていれば、確かめずにすぐ送る", () => {
    const handlers = setup({ connectedUserIds: [A, C, D] });
    const dialog = openOrder();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "たろうをパスする" }),
    );
    expect(handlers.onAdvance).toHaveBeenCalledWith("passed");
  });

  it("順番と、それぞれの状態が並ぶ。抜けた人は抜けたと出る", () => {
    setup({ members: members.filter((m) => m.userId !== D) });
    const items = within(openOrder()).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("発表した"),
      expect.stringContaining("発表中"),
      expect.stringContaining("これから"),
      expect.stringContaining("抜けた"),
    ]);
  });

  it("まだの人は Alt＋↑↓ で並べ替えられ、今の発表者や終わった人は動かない", () => {
    const handlers = setup();
    const items = within(openOrder()).getAllByRole("listitem");
    fireEvent.keyDown(items[3], { key: "ArrowUp", altKey: true });
    expect(handlers.onMove).toHaveBeenCalledWith(D, 2);
    // まだの人の先頭からは、今の発表者の所へは上がらない。
    fireEvent.keyDown(items[2], { key: "ArrowUp", altKey: true });
    fireEvent.keyDown(items[1], { key: "ArrowDown", altKey: true });
    fireEvent.keyDown(items[3], { key: "ArrowDown", altKey: true });
    expect(handlers.onMove).toHaveBeenCalledTimes(1);
    // 並べ替えられる行だけ Tab で止まり、つまみは出さない。
    expect(items[2]).toHaveAttribute("tabindex", "0");
    expect(items[1]).not.toHaveAttribute("tabindex");
  });

  it("まだの人の行を持って動かすと、入る所に線が出て、離すとそこへ動かす", () => {
    const handlers = setup();
    const items = within(openOrder()).getAllByRole("listitem");
    items.forEach((item, index) => {
      item.getBoundingClientRect = () =>
        ({ top: index * 44, height: 44, bottom: index * 44 + 44 }) as DOMRect;
    });
    fireEvent.pointerDown(items[3], { pointerId: 1, button: 0, clientY: 150 });
    fireEvent.pointerMove(items[3], { pointerId: 1, clientY: 95 });
    expect(screen.getByTestId("free-presentation-insert-line")).toBeVisible();
    fireEvent.pointerUp(items[3], { pointerId: 1, clientY: 95 });
    expect(handlers.onMove).toHaveBeenCalledWith(D, 2);
  });

  it("持ち上げた行の下半分をつかんで動かしても、動いた行自身で入る所を決めない", () => {
    const handlers = setup();
    const items = within(openOrder()).getAllByRole("listitem");
    items.forEach((item, index) => {
      item.getBoundingClientRect = () => {
        const shift = Number(
          /translateY\((-?[\d.]+)px\)/.exec(item.style.transform)?.[1] ?? 0,
        );
        const top = index * 44 + shift;
        return { top, height: 44, bottom: top + 44 } as DOMRect;
      };
    });
    fireEvent.pointerDown(items[3], { pointerId: 1, button: 0, clientY: 164 });
    fireEvent.pointerMove(items[3], { pointerId: 1, clientY: 95 });
    fireEvent.pointerMove(items[3], { pointerId: 1, clientY: 94 });
    fireEvent.pointerUp(items[3], { pointerId: 1, clientY: 94 });
    expect(handlers.onMove).toHaveBeenCalledWith(D, 2);
  });

  it("欄を閉じたら、持ち上げていた行を元に戻す", () => {
    setup();
    let items = within(openOrder()).getAllByRole("listitem");
    fireEvent.pointerDown(items[3], { pointerId: 1, button: 0, clientY: 150 });
    fireEvent.pointerMove(items[3], { pointerId: 1, clientY: 100 });
    expect(items[3]).toHaveAttribute("data-dragging");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    items = within(openOrder()).getAllByRole("listitem");
    expect(
      items.filter((item) => item.hasAttribute("data-dragging")),
    ).toHaveLength(0);
  });

  it("持ち上げたままパスの確かめを開いて戻っても、持ち上げは残らない", () => {
    setup();
    const dialog = openOrder();
    const items = within(dialog).getAllByRole("listitem");
    fireEvent.pointerDown(items[3], { pointerId: 1, button: 0, clientY: 150 });
    fireEvent.pointerMove(items[3], { pointerId: 1, clientY: 100 });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "たろうをパスする" }),
    );
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "キャンセル",
      }),
    );
    const again = within(openOrder()).getAllByRole("listitem");
    expect(
      again.filter((item) => item.hasAttribute("data-dragging")),
    ).toHaveLength(0);
  });

  it("指では、すぐ動かすと欄のスクロールになり、長押ししてから動かすと並べ替えになる", () => {
    vi.useFakeTimers();
    try {
      const handlers = setup();
      const items = within(openOrder()).getAllByRole("listitem");
      items.forEach((item, index) => {
        item.getBoundingClientRect = () =>
          ({ top: index * 44, height: 44, bottom: index * 44 + 44 }) as DOMRect;
      });
      const touch = { pointerId: 2, pointerType: "touch", button: 0 };
      fireEvent.pointerDown(items[3], { ...touch, clientY: 150 });
      fireEvent.pointerMove(items[3], { ...touch, clientY: 95 });
      expect(screen.queryByTestId("free-presentation-insert-line")).toBeNull();
      fireEvent.pointerUp(items[3], { ...touch, clientY: 95 });
      expect(handlers.onMove).not.toHaveBeenCalled();
      expect(items[3].className).not.toContain("touch-none");

      fireEvent.pointerDown(items[3], { ...touch, clientY: 150 });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      fireEvent.pointerMove(items[3], { ...touch, clientY: 95 });
      expect(screen.getByTestId("free-presentation-insert-line")).toBeVisible();
      fireEvent.pointerUp(items[3], { ...touch, clientY: 95 });
      expect(handlers.onMove).toHaveBeenCalledWith(D, 2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("名前は今の参加者の名前で出し、退会して名前の無い人は「抜けた人」と出す", () => {
    setup({
      members: members
        .filter((m) => m.userId !== D)
        .map((m) => (m.userId === B ? { ...m, name: "たろう2" } : m)),
      presentation: {
        ...presentation,
        order: presentation.order.map((entry) =>
          entry.userId === D ? { ...entry, name: "" } : entry,
        ),
      },
    });
    expect(screen.getByTestId("free-presentation-trigger")).toHaveTextContent(
      "たろう2",
    );
    const items = within(openOrder()).getAllByRole("listitem");
    expect(items[3]).toHaveTextContent("抜けた人");
  });

  it("並べ替えの方法は読み上げにだけ伝える", () => {
    setup();
    const dialog = openOrder();
    const items = within(dialog).getAllByRole("listitem");
    expect(items[2]).toHaveAccessibleDescription(/Alt＋↑↓/);
    const hint = document.getElementById(
      items[2].getAttribute("aria-describedby") ?? "",
    );
    expect(hint?.className).toContain("sr-only");
  });

  it("誰でもいつでもやめられる", () => {
    const handlers = setup();
    fireEvent.click(
      within(openOrder()).getByRole("button", { name: "発表をやめる" }),
    );
    expect(handlers.onStop).toHaveBeenCalledTimes(1);
  });

  it("全員の番が終わった後は、結果と「閉じる」", () => {
    const handlers = setup({
      presentation: {
        ...presentation,
        status: "finished",
        currentIndex: null,
        results: ["done", "done", "passed", "done"],
      },
    });
    expect(screen.getByTestId("free-presentation-trigger")).toHaveTextContent(
      "発表おわり",
    );
    const dialog = openOrder();
    expect(within(dialog).queryByRole("button", { name: /パス/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    expect(handlers.onStop).toHaveBeenCalledTimes(1);
  });

  it("投資の途中は、自分が入れた額だけを順番の行に出す", () => {
    setup({
      presentation: {
        ...presentation,
        currentIndex: 2,
        results: ["done", "done"],
        invest: { budget: 20, openIndex: 1, closed: false },
      },
      investment: {
        mine: [{ turnIndex: 1, amount: 7 }],
        totals: null,
        onClose: vi.fn(),
      },
    });
    const dialog = openOrder();
    expect(
      within(dialog).getByLabelText("たろうの案に入れた額 $7"),
    ).toHaveTextContent("$7");
    expect(within(dialog).queryByText(/合計/)).toBeNull();
    // 最後の人が終えるまで締め切れない。
    expect(
      within(dialog).queryByRole("button", { name: "投資を締め切る" }),
    ).toBeNull();
  });

  it("全員が終えたら「投資を締め切る」が出て、締め切った後は案ごとの合計を出す", () => {
    const finished = {
      ...presentation,
      status: "finished" as const,
      currentIndex: null,
      results: ["done", "done", "passed", "done"] as ("done" | "passed")[],
      invest: { budget: 20 as const, openIndex: 3, closed: false },
    };
    const onClose = vi.fn();
    setup({
      presentation: finished,
      investment: { mine: [], totals: null, onClose },
    });
    const dialog = openOrder();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "投資を締め切る" }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("締め切った後は、締め切った案ごとの合計を出す", () => {
    setup({
      presentation: {
        ...presentation,
        status: "finished",
        currentIndex: null,
        results: ["done", "done", "passed", "done"],
        invest: { budget: 20, openIndex: null, closed: true },
      },
      investment: {
        mine: [],
        totals: [
          {
            turnIndex: 0,
            presenterUserId: A,
            name: "はな",
            amount: 12,
            imageIds: [],
          },
          {
            turnIndex: 1,
            presenterUserId: B,
            name: "たろう",
            amount: 0,
            imageIds: [],
          },
          {
            turnIndex: 3,
            presenterUserId: D,
            name: "さぶ",
            amount: 30,
            imageIds: [],
          },
        ],
        onClose: vi.fn(),
      },
    });
    const dialog = openOrder();
    expect(
      within(dialog).getByLabelText("はなの案の合計 $12"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByLabelText("さぶの案の合計 $30"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "締め切りました。結果を見て「決定する」で選べます",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "投資を締め切る" }),
    ).toBeNull();
  });
});
