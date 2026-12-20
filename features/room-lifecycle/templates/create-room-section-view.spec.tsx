import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOM_CREATION_NAME_MAX } from "@/contracts/room-creation";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import {
  readHomeReturnState,
  saveHomeReturnState,
} from "@/lib/room-client/home-return-state";
import en from "@/messages/en/app.json";
import ja from "@/messages/ja/app.json";
import { THEME_COUNT } from "../logic/theme-examples";
import { CreateRoomSectionView } from "./create-room-section-view";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

it("30文字を受け付け31文字でエラーと作成不可を示す", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
  fireEvent.change(input, { target: { value: "あ".repeat(30) } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "あ".repeat(31) } });
  expect(input).toHaveValue("あ".repeat(31));
  expect(screen.getByRole("alert")).toHaveTextContent("30文字以内");
  expect(
    screen.getByRole("button", { name: "新しいルームを作成" }),
  ).toBeDisabled();
});

it("テーマの例はプレースホルダーで示し、エラーが無い間は読み上げの説明を付けない", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
  expect(input).toHaveAttribute(
    "placeholder",
    "例：僕たちのアプリにAI機能を組み込むには",
  );
  expect(input).not.toHaveAttribute("aria-describedby");
});

it("テーマの例はそのまま入力しても文字数上限に収まる", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
  const example = (input.getAttribute("placeholder") ?? "").replace(
    /^例：/,
    "",
  );
  fireEvent.change(input, { target: { value: example } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  for (const placeholder of Object.values(ja.createRoom.placeholders))
    expect(placeholder.replace(/^例：/, "").length).toBeLessThanOrEqual(
      ROOM_CREATION_NAME_MAX,
    );
});

const themeInput = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "テーマ（任意）" });

afterEach(() => sessionStorage.clear());

describe("テーマの欄の薄い字の切り替え", () => {
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const setVisibility = (state: DocumentVisibilityState) => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("約 4 秒ごとに次の例へ替わり、同じ例も、下に並ぶ例と同じ題も続けて出ない", () => {
    render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    const chips = screen.getByRole("group", { name: "テーマの例" }).textContent;
    const seen = [themeInput().placeholder];
    wait(3900);
    expect(themeInput().placeholder).toBe(seen[0]);
    wait(400);
    for (let i = 0; i < 11; i++) {
      seen.push(themeInput().placeholder);
      expect(seen.at(-1)).not.toBe(seen.at(-2));
      wait(4000);
    }
    expect(new Set(seen).size).toBe(THEME_COUNT - 3);
    // 押す札は動かさない。
    expect(screen.getByRole("group", { name: "テーマの例" }).textContent).toBe(
      chips,
    );
  });

  it("欄にフォーカスしたら止まり、離れても動き出さない。薄れている途中でも字は戻る", () => {
    render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    const first = themeInput().placeholder;
    wait(4050);
    expect(themeInput()).toHaveAttribute("data-fading");
    act(() => themeInput().focus());
    expect(themeInput()).not.toHaveAttribute("data-fading");
    wait(20000);
    expect(themeInput().placeholder).toBe(first);
    act(() => themeInput().blur());
    wait(20000);
    expect(themeInput().placeholder).toBe(first);
  });

  it("文字が入っている間は替わらない", () => {
    render(<CreateRoomSectionView onSubmit={vi.fn()} intentName="書きかけ" />);
    const first = themeInput().placeholder;
    wait(20000);
    expect(themeInput().placeholder).toBe(first);
  });

  it("タブが裏にある間は替わらず、戻ると続きから替わる", () => {
    render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    const first = themeInput().placeholder;
    setVisibility("hidden");
    wait(20000);
    expect(themeInput().placeholder).toBe(first);
    setVisibility("visible");
    expect(themeInput().placeholder).toBe(first);
    wait(4300);
    expect(themeInput().placeholder).not.toBe(first);
  });
});

describe("押せるテーマの例", () => {
  it("例を押すとテーマの欄に入り、そのまま主ボタンでその題のルームを作れる", () => {
    const onSubmit = vi.fn();
    render(<CreateRoomSectionView onSubmit={onSubmit} />);
    const examples = screen.getByRole("group", { name: "テーマの例" });
    fireEvent.click(
      within(examples).getByRole("button", { name: "文化祭の出し物を決める" }),
    );
    const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
    expect(input).toHaveValue("文化祭の出し物を決める");
    // どの例を押したかを、例の種類だけで数える（テーマの文は送らない）。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("theme_example_used", {
      example: "festival",
    });
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("文化祭の出し物を決める", "thorough");
  });

  it("書きかけの欄でも、押した例に置き換え、続けて直せる", () => {
    const onSubmit = vi.fn();
    render(<CreateRoomSectionView onSubmit={onSubmit} />);
    const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
    fireEvent.change(input, { target: { value: "書きかけ" } });
    const [first] = within(
      screen.getByRole("group", { name: "テーマの例" }),
    ).getAllByRole("button");
    fireEvent.click(first);
    expect(input).toHaveValue(first.textContent);
    expect(input).toHaveFocus();
    fireEvent.change(input, {
      target: { value: `${first.textContent}（2年）` },
    });
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith(
      `${first.textContent}（2年）`,
      "thorough",
    );
  });

  it("どこから始めても、欄の薄い字と 3 つの例が別の題になり、始まりの題は毎回違う", () => {
    const starts = new Set<string>();
    for (let themeStart = 0; themeStart < THEME_COUNT; themeStart++) {
      render(
        <CreateRoomSectionView onSubmit={vi.fn()} themeStart={themeStart} />,
      );
      const buttons = within(
        screen.getByRole("group", { name: "テーマの例" }),
      ).getAllByRole("button");
      const placeholder = themeInput().placeholder;
      const key = Object.entries(ja.createRoom.placeholders).find(
        ([, text]) => text === placeholder,
      )?.[0] as keyof typeof ja.createRoom.examples.items;
      const texts = buttons.map((button) => button.textContent);
      expect(new Set(texts).size).toBe(3);
      expect(texts).not.toContain(ja.createRoom.examples.items[key]);
      starts.add(placeholder);
      cleanup();
    }
    expect(starts.size).toBe(THEME_COUNT);
  });

  it("どの例も、日本語でも英語でも文字数の上限に収まる", () => {
    for (const items of [
      ja.createRoom.examples.items,
      en.createRoom.examples.items,
    ])
      for (const example of Object.values(items))
        expect(example.length).toBeLessThanOrEqual(ROOM_CREATION_NAME_MAX);
  });

  it("作成中は例を出さない", () => {
    render(<CreateRoomSectionView onSubmit={vi.fn()} pending />);
    expect(screen.queryByRole("group", { name: "テーマの例" })).toBeNull();
  });
});

it("作成に失敗した後は、テーマの例を出さず再試行だけにする", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} message="失敗しました" />);
  expect(screen.queryByRole("group", { name: "テーマの例" })).toBeNull();
});

describe("流れの見本を選んで作る", () => {
  it("差し込んだ欄に組み立てた流れの設定一式があれば、それで作る。形が合わなければ既定で作る", () => {
    const onSubmit = vi.fn();
    const setup = { ...DEFAULT_ROOM_SETUP, skippedSteps: ["1-3" as const] };
    const { rerender } = render(
      <CreateRoomSectionView
        onSubmit={onSubmit}
        recipePicker={
          <input type="hidden" name="setup" value={JSON.stringify(setup)} />
        }
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenLastCalledWith("", { kind: "custom", setup });
    rerender(
      <CreateRoomSectionView
        onSubmit={onSubmit}
        recipePicker={<input type="hidden" name="setup" value="{broken" />}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenLastCalledWith("", "thorough");
  });

  it("見本の欄がなければ、おすすめの課題からアイデアまでで作る", () => {
    const onSubmit = vi.fn();
    render(<CreateRoomSectionView onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("", "thorough");
  });

  it("差し込んだ欄で選んだ見本で作り、作成中は欄の中を変えられない", () => {
    const onSubmit = vi.fn();
    const picker = (
      <input
        type="radio"
        name="recipe"
        value="quick"
        aria-label="投票だけで決める"
        defaultChecked
      />
    );
    const { rerender } = render(
      <CreateRoomSectionView onSubmit={onSubmit} recipePicker={picker} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("", "quick");
    rerender(
      <CreateRoomSectionView
        pending
        onSubmit={onSubmit}
        recipePicker={picker}
      />,
    );
    expect(
      screen.getByRole("radio", { name: "投票だけで決める" }),
    ).toBeDisabled();
  });

  it("フリーボードを選ぶと、流れの見本ではなくフリーボードで作る", () => {
    const onSubmit = vi.fn();
    render(
      <CreateRoomSectionView
        onSubmit={onSubmit}
        recipePicker={<input type="hidden" name="recipe" value="free-board" />}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("", "free-board");
  });
});

// Portal で body の下に出す、組み立てる欄の中の別のフォーム（2軸の名前を書く欄など）。
function InnerForm() {
  return createPortal(
    <form onSubmit={(event) => event.preventDefault()}>
      <button type="submit">当てる</button>
    </form>,
    document.body,
  );
}

describe("自分で流れを組み立てる画面の作成の欄", () => {
  it("組み立てる欄の中の別のフォーム（2軸の名前など）を送っても、ルームは作らない", () => {
    const onSubmit = vi.fn();
    render(
      <CreateRoomSectionView
        variant="custom"
        onSubmit={onSubmit}
        recipePicker={<InnerForm />}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "当てる" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("ホームで書きかけたテーマを引き継ぎ、見出しを出さず、組み立てる欄の後ろに作るボタンを置く", async () => {
    const onSubmit = vi.fn();
    const home = render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "テーマ（任意）" }), {
      target: { value: "文化祭の出し物を決める" },
    });
    home.unmount();
    render(
      <CreateRoomSectionView
        variant="custom"
        onSubmit={onSubmit}
        recipePicker={<p>組み立てる欄</p>}
      />,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(
      await screen.findByDisplayValue("文化祭の出し物を決める"),
    ).toHaveAccessibleName("テーマ（任意）");
    const submit = screen.getByRole("button", {
      name: "この流れでルームを作る",
    });
    expect(
      screen.getByText("組み立てる欄").compareDocumentPosition(submit) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith("文化祭の出し物を決める", "thorough");
  });

  it("ホームで作った後は、書きかけのテーマを次の組み立てへ持ち越さない", () => {
    const home = render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "テーマ（任意）" }), {
      target: { value: "前のテーマ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    home.unmount();
    render(<CreateRoomSectionView variant="custom" onSubmit={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "テーマ（任意）" })).toHaveValue(
      "",
    );
  });
});

describe("組み立ての画面からホームへ戻ったとき", () => {
  it("ホームで書いたテーマを、ホームを開き直しても欄に残す", async () => {
    const home = render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "テーマ（任意）" }), {
      target: { value: "文化祭の出し物を決める" },
    });
    home.unmount();
    render(<CreateRoomSectionView variant="custom" onSubmit={vi.fn()} />);
    cleanup();
    const onSubmit = vi.fn();
    render(<CreateRoomSectionView onSubmit={onSubmit} />);
    expect(
      await screen.findByDisplayValue("文化祭の出し物を決める"),
    ).toHaveAccessibleName("テーマ（任意）");
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("文化祭の出し物を決める", "thorough");
  });

  it("組み立ての画面で作った後は、ホームを開き直しても前のテーマとカスタマイズの状態を出さない", () => {
    const home = render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "テーマ（任意）" }), {
      target: { value: "前のテーマ" },
    });
    home.unmount();
    saveHomeReturnState({ customizeOpen: true, choice: "mind-map" });
    render(<CreateRoomSectionView variant="custom" onSubmit={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "この流れでルームを作る" }),
    );
    cleanup();
    render(<CreateRoomSectionView onSubmit={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "テーマ（任意）" })).toHaveValue(
      "",
    );
    expect(readHomeReturnState()).toEqual({});
  });
});

it("ホームの作成の欄は「困りごとから、使われるアイデアまで。」を見出しとして画面に出す（2026-12-10 オーナーの差し戻し）", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const heading = screen.getByRole("heading", {
    level: 2,
    name: "困りごとから、使われるアイデアまで。",
  });
  expect(heading).not.toHaveClass("sr-only");
});

it("自分でカスタマイズの画面には、ホームの見出しを出さない", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} variant="custom" />);
  expect(screen.queryByText(/使われるアイデアまで/)).toBeNull();
});
