import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readHomeReturnState } from "@/lib/room-client/home-return-state";
import { RoomRecipePicker } from "./room-recipe-picker";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

import { RoomStartChoiceProvider } from "./room-start-choice-provider";
import { RoomStartSample } from "./room-start-sample";

// ホームと同じく、作成の欄（フォーム）と右のできあがりの例が、選んだ流れを分け合う。
function renderHome(
  onSubmit: (recipe: unknown) => void = vi.fn(),
  disabled = false,
) {
  const saved = <a href="/home/flow?flow=x">定例の30分</a>;
  render(
    <RoomStartChoiceProvider>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(new FormData(event.currentTarget).get("recipe"));
        }}
      >
        <RoomRecipePicker
          name="recipe"
          disabled={disabled}
          customHref="/home/flow"
          savedFlows={saved}
        />
        <button type="submit">作る</button>
      </form>
      <RoomStartSample />
    </RoomStartChoiceProvider>,
  );
}

// ホームでは、作成中に外側の作成の欄（fieldset）ごと押せなくなる。
function HomeWhileCreating({ pending }: { pending: boolean }) {
  return (
    <RoomStartChoiceProvider>
      <fieldset disabled={pending}>
        <RoomRecipePicker
          name="recipe"
          customHref="/home/flow"
          savedFlows={<a href="/home/flow?flow=x">定例の30分</a>}
        />
      </fieldset>
    </RoomStartChoiceProvider>
  );
}

// 作成中は外側の作成の欄ごと止まる。一覧はその外に出す。
function CreatingWithOutsidePanel({ pending }: { pending: boolean }) {
  return (
    <RoomStartChoiceProvider>
      <form>
        <fieldset disabled={pending}>
          <RoomRecipePicker
            name="recipe"
            customHref="/home/flow"
            panelContainerId="customize-host"
          />
        </fieldset>
      </form>
      <div data-testid="customize-host" id="customize-host" />
    </RoomStartChoiceProvider>
  );
}

// 開いた・選んだ状態はタブの控えに残るので、テストごとに消す。
afterEach(() => sessionStorage.clear());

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
    captureAnalyticsEvent.mockClear();
    fireEvent.click(customize());
    expect(customize()).toHaveAttribute("aria-expanded", "true");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      "room_customize_opened",
      {},
    );
    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("value"))).toEqual([
      "thorough",
      "ideas-only",
      "quick",
      "free-board",
      "mind-map",
    ]);
    expect(
      screen.getByRole("radio", { name: /マインドマップ/ }),
    ).toHaveAccessibleName(expect.stringContaining("テーマを真ん中に"));
    const main = screen.getByRole("radio", { name: /課題からアイデアまで/ });
    expect(main).toBeChecked();
    expect(main).toHaveAccessibleName(expect.stringContaining("84分"));
    const votes = screen.getByRole("radio", { name: /投票だけで決める/ });
    expect(votes).toHaveAccessibleName(expect.stringContaining("30分"));
    // 流れの絵は作るルームと同じ並び。課題からアイデアまでは、課題と問いの 2 つのグループ化を持つ。
    const groupIcons = (radio: HTMLElement) =>
      radio.closest("label")?.querySelectorAll('[data-kind="group"]').length;
    expect(groupIcons(main)).toBe(2);
    expect(groupIcons(votes)).toBe(0);
    fireEvent.click(votes);
    expect(screen.getByText("「投票だけで決める」で作ります")).toHaveAttribute(
      "aria-live",
      "polite",
    );
    submit();
    expect(onSubmit).toHaveBeenLastCalledWith("quick");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("room_preset_selected", {
      preset: "quick",
    });
    // 組み立ての画面と残した流れへ進んだことも数える（残した流れの名前や ID は送らない）。
    fireEvent.click(screen.getByRole("link", { name: /自分でカスタム/ }));
    fireEvent.click(screen.getByRole("link", { name: "定例の30分" }));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("room_flow_opened", {
      source: "custom",
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("room_flow_opened", {
      source: "saved",
    });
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

  it("できあがりの例は、選んだプリセットで通るステップの盤面を見せる", () => {
    renderHome();
    const steps = () => sample().getAttribute("data-steps")?.split(" ");
    expect(sample()).toHaveAttribute("data-shape", "flow");
    expect(steps()).toContain("1-3");
    expect(steps()).toContain("3-3");
    fireEvent.click(customize());
    fireEvent.click(screen.getByRole("radio", { name: /投票だけで決める/ }));
    expect(steps()).not.toContain("1-3");
    expect(steps()).not.toContain("3-3");
    fireEvent.click(screen.getByRole("radio", { name: /アイデアだけ出す/ }));
    expect(steps()?.[0]).toBe("3-1");
    fireEvent.click(screen.getByRole("radio", { name: /フリーボード/ }));
    expect(sample()).toHaveAttribute("data-shape", "free");
  });

  it("「自分でカスタム」は、選んでいるプリセットをもとにする組み立ての画面へのリンクで、テーマは URL に載せない", () => {
    renderHome();
    fireEvent.click(customize());
    expect(
      screen.getByRole("link", { name: /^自分でカスタム/ }),
    ).toHaveAttribute("href", "/home/flow?base=thorough");
    fireEvent.click(screen.getByRole("radio", { name: /投票だけで決める/ }));
    expect(
      screen.getByRole("link", { name: /^自分でカスタム/ }),
    ).toHaveAttribute("href", "/home/flow?base=quick");
  });

  it("残した流れは、開いたときだけ「自分でカスタム」の下に出す", () => {
    renderHome();
    expect(screen.queryByRole("link", { name: "定例の30分" })).toBeNull();
    fireEvent.click(customize());
    const custom = screen.getByRole("link", { name: /^自分でカスタム/ });
    const saved = screen.getByRole("link", { name: "定例の30分" });
    expect(
      custom.compareDocumentPosition(saved) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("開いたまま作成が始まったら、組み立ての画面へも残した流れへも移れない", () => {
    const { rerender } = render(<HomeWhileCreating pending={false} />);
    fireEvent.click(customize());
    rerender(<HomeWhileCreating pending />);
    for (const name of [/^自分でカスタム/, "定例の30分"]) {
      const link = screen.getByRole("link", { name });
      expect(fireEvent.click(link)).toBe(false);
    }
  });

  it("作成中は流れを変えられず、組み立ての画面へも移れない", () => {
    renderHome(vi.fn(), true);
    expect(customize()).toBeDisabled();
  });

  it("組み立ての画面から戻ってホームを開き直すと、開いていたカスタマイズと選んだプリセットを元のまま出す", () => {
    const first = render(
      <RoomStartChoiceProvider>
        <RoomRecipePicker name="recipe" customHref="/home/flow" />
        <RoomStartSample />
      </RoomStartChoiceProvider>,
    );
    fireEvent.click(customize());
    fireEvent.click(screen.getByRole("radio", { name: /マインドマップ/ }));
    fireEvent.click(screen.getByRole("link", { name: /^自分でカスタム/ }));
    first.unmount();

    const onSubmit = vi.fn();
    renderHome(onSubmit);
    expect(customize()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("radio", { name: /マインドマップ/ })).toBeChecked();
    expect(screen.getByText("「マインドマップ」で作ります")).toBeVisible();
    submit();
    expect(onSubmit).toHaveBeenLastCalledWith("mind-map");
  });

  it("閉じてから離れたホームは、開き直しても閉じたまま出す", () => {
    const first = render(<HomeWhileCreating pending={false} />);
    fireEvent.click(customize());
    fireEvent.click(customize());
    first.unmount();
    render(<HomeWhileCreating pending={false} />);
    expect(customize()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("一覧を出す場所を渡されたとき", () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  it("開いた一覧をその場所に出して見える所まで送り、選んだ流れを作成に渡す", async () => {
    const onSubmit = vi.fn();
    render(
      <RoomStartChoiceProvider>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(new FormData(event.currentTarget).get("recipe"));
          }}
        >
          <RoomRecipePicker
            name="recipe"
            customHref="/home/flow"
            panelContainerId="customize-host"
          />
          <button type="submit">作る</button>
        </form>
        <div data-testid="customize-host" id="customize-host" />
      </RoomStartChoiceProvider>,
    );
    fireEvent.click(customize());
    const host = screen.getByTestId("customize-host");
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    expect(scrollIntoView.mock.contexts[0]).toBe(host);
    fireEvent.click(
      within(host).getByRole("radio", { name: /投票だけで決める/ }),
    );
    submit();
    expect(onSubmit).toHaveBeenCalledWith("quick");
    fireEvent.click(customize());
    expect(within(host).queryByRole("radio")).toBeNull();
  });

  it("作成中に外側の欄が止まると、外に出した一覧の選択とリンクも止まる", async () => {
    const view = render(<CreatingWithOutsidePanel pending={false} />);
    fireEvent.click(customize());
    const host = screen.getByTestId("customize-host");
    expect(
      within(host).getByRole("radio", { name: /投票だけで決める/ }),
    ).toBeEnabled();
    view.rerender(<CreatingWithOutsidePanel pending />);
    await waitFor(() =>
      expect(
        within(host).getByRole("radio", { name: /投票だけで決める/ }),
      ).toBeDisabled(),
    );
    expect(
      within(host).getByRole("link", { name: /自分でカスタム/ }),
    ).toHaveAttribute("tabindex", "-1");
  });
});

it("作成の欄の外に開いた一覧は、閉じるボタンで閉じ、キーボードの位置を入口へ戻す", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  render(<CreatingWithOutsidePanel pending={false} />);
  const toggle = screen.getByRole("button", { name: "自分でカスタマイズ" });
  fireEvent.click(toggle);
  const host = within(screen.getByTestId("customize-host"));
  const ideasOnly = await host.findByRole("radio", {
    name: /アイデアだけ出す/,
  });
  // 選んでも開いたままにし、選び直せるようにする。
  fireEvent.click(ideasOnly);
  expect(ideasOnly).toBeChecked();
  fireEvent.click(host.getByRole("button", { name: "閉じる" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(host.queryByRole("radio")).toBeNull();
  expect(toggle).toHaveFocus();
  // ホームへ戻ったときも、閉じたままにする。
  expect(readHomeReturnState().customizeOpen).toBe(false);
});
