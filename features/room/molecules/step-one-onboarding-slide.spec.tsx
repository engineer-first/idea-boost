import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { StepOneOnboardingSlide } from "./step-one-onboarding-slide";

describe("StepOneOnboardingSlide", () => {
  it.each(["1-2", "1-3", "1-4", "1-5", "2-1", "3-1", "3-3"])(
    "%sへ初めて進むと案内を自動表示し、再接続では再表示しない",
    async (phaseKey) => {
      const props = { userId: `auto-${phaseKey}`, isReady: true };
      const { rerender } = render(
        <StepOneOnboardingSlide {...props} phaseKey="2-2" />,
      );
      rerender(<StepOneOnboardingSlide {...props} phaseKey={phaseKey} />);
      expect(screen.getByRole("dialog")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
      rerender(
        <StepOneOnboardingSlide
          {...props}
          phaseKey={phaseKey}
          isReady={false}
        />,
      );
      rerender(<StepOneOnboardingSlide {...props} phaseKey={phaseKey} />);
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );
  it("一度閉じた案内は、タブを閉じて開き直した後（sessionStorageが空）でも再表示しない", () => {
    const props = { userId: "revisit", phaseKey: "1-2", isReady: true };
    const first = render(<StepOneOnboardingSlide {...props} />);
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    first.unmount();
    sessionStorage.clear();
    render(<StepOneOnboardingSlide {...props} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it.each([
    ["2-2", "自分の付箋を共有し、みんなの考えを知ろう。"],
    ["3-2", "自分の付箋を共有し、みんなの考えを知ろう。"],
    ["2-3", "取り組みたい付箋に投票しよう。"],
    ["3-4", "取り組みたい付箋に投票しよう。"],
    ["2-4", "話し合って、チームで1つに決めよう。"],
    ["3-5", "話し合って、チームで1つに決めよう。"],
  ])(
    "%sでは案内を自動表示せず、「進め方」から同じ種類のステップの案内を開ける",
    async (phaseKey, title) => {
      render(
        <StepOneOnboardingSlide
          phaseKey={phaseKey}
          userId={`reference-${phaseKey}`}
          isReady
        />,
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "進め方" }));
      expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
    },
  );
  it.each([
    ["2-3", "いいね", "需要ありそう"],
    ["3-4", "需要ありそう", "いいね"],
  ])(
    "%sの投票の案内は、図の中のシールも「%s」と呼ぶ",
    async (phaseKey, label, otherLabel) => {
      render(
        <StepOneOnboardingSlide
          phaseKey={phaseKey}
          userId={`vote-label-${phaseKey}`}
          isReady
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "進め方" }));
      const dialog = await screen.findByRole("dialog", {
        name: "取り組みたい付箋に投票しよう。",
      });
      expect(dialog).toHaveTextContent(label);
      expect(dialog).not.toHaveTextContent(otherLabel);
    },
  );
  it.each(["1-5", "2-4", "3-5"])(
    "%sの決定の案内は、最後の3-5でも当てはまる言い方で次へ進むよう促す",
    async (phaseKey) => {
      render(
        <StepOneOnboardingSlide
          phaseKey={phaseKey}
          userId={`decision-next-${phaseKey}`}
          isReady
        />,
      );
      if (!screen.queryByRole("dialog"))
        fireEvent.click(screen.getByRole("button", { name: "進め方" }));
      fireEvent.click(await screen.findByRole("button", { name: "次へ" }));
      const dialog = await screen.findByRole("dialog", {
        name: "「採用する付箋を選ぶ」から1枚選ぼう。",
      });
      expect(dialog).not.toHaveTextContent("次のフェーズ");
      expect(dialog).toHaveTextContent(
        "決定したら、右上のボタンで次へ進みましょう。",
      );
    },
  );
  it("投票の案内は2種類のシールの名前と基準を並べて示す", async () => {
    render(
      <StepOneOnboardingSlide phaseKey="1-4" userId="vote-criteria" isReady />,
    );
    const dialog = await screen.findByRole("dialog", {
      name: "取り組みたい付箋に投票しよう。",
    });
    expect(dialog).toHaveTextContent("イチオシ！");
    expect(dialog).toHaveTextContent("激しく共感する、取り組みたい");
    // 課題フェーズでは「需要ありそう」の枠を「いいね」と呼ぶ。
    expect(dialog).toHaveTextContent("いいね");
    expect(dialog).not.toHaveTextContent("需要ありそう");
    expect(dialog).toHaveTextContent("自分以外の人にも価値がありそう");
  });
  it("1-2の操作スライドは古いボタンが映る動画でなく、「次の人へ」で交代する図を表示する", async () => {
    render(
      <StepOneOnboardingSlide phaseKey="1-2" userId="share-diagram" isReady />,
    );
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    await screen.findByRole("button", { name: "はじめる" });
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("video")).toBeNull();
    expect(
      within(dialog).getByRole("region", {
        name: "前の人の発表を待ち、自分の番に付箋を共有して発表し、「次の人へ」で交代する流れ",
      }),
    ).toHaveTextContent("次の人へ");
  });
  it.each(["1-3", "1-4", "1-5", "3-3"])(
    "%sの操作スライドは実操作動画を音なしで繰り返し再生する",
    async (phaseKey) => {
      render(
        <StepOneOnboardingSlide
          phaseKey={phaseKey}
          userId={`video-${phaseKey}`}
          isReady
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "次へ" }));
      await screen.findByRole("button", { name: "はじめる" });
      const video = screen.getByRole("dialog").querySelector("video");
      expect(video).not.toBeNull();
      expect(video).toHaveAttribute("src", `/onboarding/step-${phaseKey}.webm`);
      expect(video).toHaveProperty("muted", true);
      expect(video).toHaveProperty("loop", true);
      expect(video).toHaveProperty("playsInline", true);
    },
  );
  it("動きを減らす設定では操作動画を自動再生せず、再生コントロールを表示する", async () => {
    const matchMedia = window.matchMedia;
    const reduceMotionQuery = {
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList;
    window.matchMedia = ((query: string) =>
      query === "(prefers-reduced-motion: reduce)"
        ? reduceMotionQuery
        : ({ matches: false } as MediaQueryList)) as typeof window.matchMedia;
    try {
      render(
        <StepOneOnboardingSlide
          phaseKey="1-3"
          userId="reduced-motion-video"
          isReady
        />,
      );
      const next = screen.getByRole("button", { name: "次へ" });
      fireEvent.click(next);
      const video = await screen.findByLabelText(
        "離れた付箋を近づけ、似た困りごとをまとめる流れ",
      );
      expect(video).toBeVisible();
      expect(video).not.toHaveAttribute("autoplay");
      expect(video).toHaveAttribute("controls");
    } finally {
      window.matchMedia = matchMedia;
    }
  });
  it("1-1の3枚目へ移動中に2枚構成の工程へ変わっても落ちず、案内を閉じる", async () => {
    const props = { userId: "moving-phase-change", isReady: true };
    const { rerender } = render(
      <StepOneOnboardingSlide {...props} phaseKey="1-1" />,
    );
    for (let index = 0; index < 1; index++) {
      fireEvent.click(screen.getByRole("button", { name: "次へ" }));
      await waitFor(() =>
        expect(
          screen.getByTestId("step-one-onboarding-slide-content"),
        ).toHaveAttribute("data-slide-transition", "idle"),
      );
    }
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    rerender(<StepOneOnboardingSlide {...props} phaseKey="1-4" />);
    await screen.findByRole("dialog", {
      name: "取り組みたい付箋に投票しよう。",
    });
    expect(
      screen.getByRole("dialog", { name: "取り組みたい付箋に投票しよう。" }),
    ).toBeVisible();
  });
  it.each(["1-2", "1-3", "1-4", "1-5", "2-1", "3-1", "3-3"])(
    "%sは初回に2枚を開き、戻る・閉じる・再表示ができ、既読の再接続や再入場では開かない",
    async (phaseKey) => {
      const props = {
        phaseKey,
        userId: `manual-${phaseKey}`,
        isReady: true,
      };
      const { rerender } = render(<StepOneOnboardingSlide {...props} />);
      expect(screen.getByRole("dialog")).toBeVisible();
      const firstTitle = screen
        .getByRole("dialog")
        .getAttribute("aria-labelledby");
      expect(firstTitle).toBeTruthy();
      const title = screen.getByRole("heading").textContent;
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "次へ" }));
      const content = screen.getByTestId("step-one-onboarding-slide-content");
      await screen.findByRole("button", { name: "はじめる" });
      await waitFor(() =>
        expect(content).toHaveAttribute("data-slide-transition", "idle"),
      );
      expect(screen.getByRole("heading").textContent).not.toBe(title);
      expect(screen.getByRole("button", { name: "はじめる" })).toBeVisible();
      if (phaseKey === "2-1") {
        expect(
          screen.getByText(
            "頭で覚えることを、別の確認方法に置き換えられない？",
          ),
        ).toBeVisible();
        expect(
          screen.getByText(
            "どうしたら、記憶に頼らず持ち物を確認できるだろう？",
          ),
        ).toBeVisible();
        expect(
          screen.getByText("どうしたら、出発前に慌てて準備せずに済むだろう？"),
        ).toBeVisible();
      }
      if (phaseKey === "1-4") {
        expect(screen.getByRole("dialog")).toHaveTextContent(
          "イチオシ！1票・いいね3票",
        );
        expect(screen.getByRole("dialog")).toHaveTextContent(
          "投票中は他の人の票は見えません。",
        );
      }
      if (phaseKey === "3-1") {
        expect(screen.getByRole("dialog")).toHaveTextContent(
          "出発前に持ち物を知らせる仕組み。",
        );
      }
      fireEvent.click(screen.getByRole("button", { name: "1枚目に戻る" }));
      await waitFor(() =>
        expect(screen.getByRole("heading").textContent).toBe(title),
      );
      await waitFor(() =>
        expect(content).toHaveAttribute("data-slide-transition", "idle"),
      );
      expect(screen.getByRole("heading").textContent).toBe(title);
      fireEvent.keyDown(screen.getByRole("button", { name: "次へ" }), {
        key: "Escape",
      });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "進め方" }));
      expect(screen.getByRole("heading").textContent).toBe(title);
      rerender(<StepOneOnboardingSlide {...props} isReady={false} />);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      rerender(<StepOneOnboardingSlide {...props} />);
      expect(screen.queryByRole("dialog")).toBeNull();
      rerender(<StepOneOnboardingSlide {...props} phaseKey="2-2" />);
      rerender(<StepOneOnboardingSlide {...props} />);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(
        localStorage.getItem(stepGuideSeenStorageKey(props.userId, phaseKey)),
      ).toBe("seen");
    },
  );

  it.each(["lobby"])("%sでは進め方の入口も案内も表示しない", (phaseKey) => {
    render(
      <StepOneOnboardingSlide
        phaseKey={phaseKey}
        userId="unsupported"
        isReady
      />,
    );
    expect(screen.queryByRole("button", { name: "進め方" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("開いたまま対象工程へ変わっても閉じ、新しい工程の先頭から開ける", async () => {
    const props = { userId: "phase-change", isReady: true };
    const { rerender } = render(
      <StepOneOnboardingSlide {...props} phaseKey="1-1" />,
    );
    rerender(<StepOneOnboardingSlide {...props} phaseKey="1-4" />);
    await screen.findByRole("dialog", {
      name: "取り組みたい付箋に投票しよう。",
    });
    expect(
      screen.getByRole("dialog", { name: "取り組みたい付箋に投票しよう。" }),
    ).toBeVisible();
  });

  it("1-1は困りごとの案内から始まり、2枚目に本文入力の図、3枚目にタイマーの説明を表示する", async () => {
    render(
      <StepOneOnboardingSlide phaseKey="1-1" userId="timer-first" isReady />,
    );
    expect(screen.getByRole("dialog", { name: /困ったこと/ })).toBeVisible();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    const next = screen.getByRole("button", { name: "次へ" });
    expect(screen.getByLabelText("困ったことを書いた3枚の付箋")).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByTestId("step-one-onboarding-slide-content"),
      ).toHaveAttribute("data-slide-transition", "idle"),
    );
    fireEvent.click(next);
    expect(
      await screen.findByRole("img", {
        name: "付箋を書く欄に本文を入力し、付箋を追加する操作",
      }),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.getByTestId("step-one-onboarding-slide-content"),
      ).toHaveAttribute("data-slide-transition", "idle"),
    );
    fireEvent.click(next);
    expect(
      await screen.findByRole("dialog", { name: /タイマー/ }),
    ).toBeVisible();
  });

  it("次へは遷移中も有効で、連続して押してもスライドを飛ばさない", async () => {
    render(
      <StepOneOnboardingSlide
        phaseKey="1-1"
        userId="transition-focus"
        isReady
      />,
    );
    const next = screen.getByRole("button", { name: "次へ" });
    const content = screen.getByTestId("step-one-onboarding-slide-content");
    next.focus();
    fireEvent.click(next);
    expect(next).toBeEnabled();
    expect(next).toHaveFocus();
    fireEvent.click(next);
    expect(
      await screen.findByRole("img", {
        name: "付箋を書く欄に本文を入力し、付箋を追加する操作",
      }),
    ).toBeVisible();
    fireEvent.click(next);
    await waitFor(() =>
      expect(content).toHaveAttribute("data-slide-transition", "idle"),
    );
    expect(
      screen.getByRole("img", {
        name: "困ったことを書いた複数の付箋",
      }),
    ).toBeVisible();
    expect(next).toBeEnabled();
    expect(next).toHaveFocus();
  });

  it("StrictModeでも初回案内を表示し、閉じた後の再マウントでは自動表示しない", async () => {
    const props = {
      phaseKey: "1-1",
      userId: "strict-visit",
      isReady: true,
    };
    const { unmount } = render(
      <StrictMode>
        <StepOneOnboardingSlide {...props} />
      </StrictMode>,
    );
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    unmount();
    render(
      <StrictMode>
        <StepOneOnboardingSlide {...props} />
      </StrictMode>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([false, true])(
    "再表示=%sでEscapeを押すと進め方へフォーカスを戻す",
    async (reopen) => {
      render(
        <StepOneOnboardingSlide
          phaseKey="1-1"
          userId={`focus-${reopen}`}
          isReady
        />,
      );
      if (reopen) {
        fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "進め方" }));
      }
      const next = screen.getByRole("button", { name: "次へ" });
      next.focus();
      fireEvent.keyDown(next, { key: "Escape", code: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "進め方" })).toHaveFocus(),
      );
    },
  );

  it("他工程から1-1へ戻っても既読の案内を自動表示しない", async () => {
    const props = {
      phaseKey: "1-1",
      userId: "return-visit",
      isReady: true,
    };
    const { rerender } = render(<StepOneOnboardingSlide {...props} />);
    expect(screen.getByRole("dialog")).toBeVisible();
    rerender(<StepOneOnboardingSlide {...props} phaseKey="1-2" />);
    expect(screen.getByRole("dialog")).toBeVisible();
    rerender(<StepOneOnboardingSlide {...props} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("スライドの中身が枠に収まらないとき", () => {
    afterEach(() => vi.restoreAllMocks());

    it("中身がスクロールする時は、スライドの枠にキーボードで入れて見出しの名前が付く", () => {
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(
        600,
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
        300,
      );
      render(
        <StepOneOnboardingSlide
          phaseKey="1-3"
          userId="scroll-overflow"
          isReady
        />,
      );
      const dialog = screen.getByRole("dialog");
      const title = within(dialog).getByRole("heading").textContent ?? "";
      const page = within(dialog).getByRole("group", { name: title });
      expect(page).toHaveAttribute("tabindex", "0");
      expect(within(page).getByRole("heading", { name: title })).toBeVisible();
    });

    it("中身が枠に収まる時は、スライドの枠をフォーカスの行き先にしない", () => {
      render(
        <StepOneOnboardingSlide phaseKey="1-3" userId="scroll-fits" isReady />,
      );
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).queryByRole("group")).toBeNull();
      expect(dialog.querySelector("[tabindex='0']")).toBeNull();
    });

    it("スライドを送った先の中身があふれる時は、送った後の枠にキーボードで入れる", async () => {
      let overflowing = false;
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
        () => (overflowing ? 600 : 300),
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
        300,
      );
      render(
        <StepOneOnboardingSlide
          phaseKey="1-3"
          userId="scroll-next-slide"
          isReady
        />,
      );
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).queryByRole("group")).toBeNull();
      overflowing = true;
      fireEvent.click(within(dialog).getByRole("button", { name: "次へ" }));
      await waitFor(() =>
        expect(within(dialog).getByRole("group")).toHaveAttribute(
          "tabindex",
          "0",
        ),
      );
    });

    it("枠にフォーカスがある間に中身が収まっても、枠をフォーカスの行き先から外さない", () => {
      let overflowing = true;
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
        () => (overflowing ? 600 : 300),
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
        300,
      );
      const { rerender } = render(
        <StepOneOnboardingSlide
          phaseKey="1-3"
          userId="scroll-focused"
          isReady
        />,
      );
      const page = within(screen.getByRole("dialog")).getByRole("group");
      page.focus();
      overflowing = false;
      rerender(
        <StepOneOnboardingSlide
          phaseKey="1-3"
          userId="scroll-focused"
          isReady
        />,
      );
      expect(page).toHaveAttribute("tabindex", "0");
      expect(page).toHaveFocus();
      fireEvent.blur(page);
      page.blur();
      rerender(
        <StepOneOnboardingSlide
          phaseKey="1-3"
          userId="scroll-focused"
          isReady
        />,
      );
      expect(page).not.toHaveAttribute("tabindex");
    });
  });
});
